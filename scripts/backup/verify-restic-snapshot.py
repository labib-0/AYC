#!/usr/bin/env python3
"""Validate one AYC Restic snapshot and its restored files without shell parsing.

Restic 0.16.4 emits JSON Lines for backup and ls (ls uses struct_type).
An index coverage check is not a restore proof: the restored command also hashes
every restored regular file and validates the captured active configuration.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import tempfile


class InvalidBackup(ValueError):
    pass


def pairs_without_duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise InvalidBackup("Duplicate JSON key")
        result[key] = value
    return result


def read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle, object_pairs_hook=pairs_without_duplicates)


def json_lines(path):
    records = []
    with open(path, encoding="utf-8") as handle:
        for number, line in enumerate(handle, 1):
            if not line.strip():
                continue
            try:
                value = json.loads(line, object_pairs_hook=pairs_without_duplicates)
            except (ValueError, json.JSONDecodeError) as error:
                raise InvalidBackup(f"Malformed JSON on line {number}") from error
            if not isinstance(value, dict):
                raise InvalidBackup(f"Expected JSON object on line {number}")
            records.append(value)
    if not records:
        raise InvalidBackup("Empty Restic output")
    return records


def full_snapshot(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{64}", value):
        raise InvalidBackup("An exact full 64-character snapshot ID is required")
    return value


def absolute_path(value):
    if (not isinstance(value, str) or not value.startswith("/") or value == "/"
            or "\0" in value or str(PurePosixPath(value)) != value
            or ".." in PurePosixPath(value).parts):
        raise InvalidBackup("Non-canonical absolute path in coverage")
    return value


def inside(path, root):
    return path == root or path.startswith(root + "/")


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def config_summary(path):
    helper = Path(__file__).with_name("verify-backup-generation.py")
    result = subprocess.run(
        [sys.executable, str(helper), "config", "--directory", str(path)],
        check=False, capture_output=True, text=True,
    )
    if result.returncode:
        raise InvalidBackup("Active environment/release configuration verification failed")
    value = json.loads(result.stdout)
    return value


def coverage_roots(stage, storage):
    return [storage + "/public", storage + "/private",
            stage + "/database", stage + "/config", stage + "/manifest"]


def capture(stage, storage):
    stage, storage = absolute_path(os.path.abspath(stage)), absolute_path(os.path.abspath(storage))
    config_summary(stage + "/config")
    dumps = list(Path(stage, "database").glob("ayaan_production_*.dump"))
    globals_files = list(Path(stage, "database").glob("ayaan_globals_*.sql"))
    if len(dumps) != 1 or len(globals_files) != 1:
        raise InvalidBackup("Exactly one database dump and one globals file are required")
    generation = dumps[0].name.removeprefix("ayaan_production_").removesuffix(".dump")
    if not re.fullmatch(r"\d{8}_\d{6}", generation) or globals_files[0].name != f"ayaan_globals_{generation}.sql":
        raise InvalidBackup("Database and globals must be from the same generation")
    for path in dumps + globals_files:
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise InvalidBackup("Database dump/globals are empty or invalid")
    roots = coverage_roots(stage, storage)
    entries = []

    def add(path):
        item = {"path": str(path)}
        mode = path.lstat().st_mode
        if stat.S_ISLNK(mode):
            item.update(type="symlink", target=os.readlink(path))
            if any(inside(str(path), root) for root in roots[:2]):
                try:
                    target = path.resolve(strict=True)
                except (OSError, RuntimeError) as error:
                    raise InvalidBackup("Broken storage symlink") from error
                if not any(inside(str(target), root) for root in roots[:2]):
                    raise InvalidBackup("Storage symlink points outside the backed-up storage roots")
        elif stat.S_ISDIR(mode):
            item["type"] = "dir"
        elif stat.S_ISREG(mode):
            item.update(type="file", size=path.stat().st_size, sha256=sha256(path))
        else:
            raise InvalidBackup("Unsupported object type in backup sources")
        entries.append(item)

    for root in roots[:4]:
        path = Path(root)
        if path.is_symlink() or not path.is_dir():
            raise InvalidBackup("Required source directory missing or symlinked")
        add(path)
        for directory, names, files in os.walk(path, followlinks=False):
            for name in sorted(names + files):
                add(Path(directory, name))
    manifest_dir = Path(stage, "manifest")
    if manifest_dir.is_symlink() or not manifest_dir.is_dir():
        raise InvalidBackup("Required manifest staging directory missing")
    coverage = {"version": "2.1", "stage_dir": stage, "storage_app_dir": storage,
                "database_dump": str(dumps[0]), "database_globals": str(globals_files[0]),
                "entries": sorted(entries, key=lambda item: item["path"])}
    path = manifest_dir / "coverage.json"
    fd, temporary = tempfile.mkstemp(prefix=".coverage-", dir=manifest_dir)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(coverage, handle, sort_keys=True, indent=2)
            handle.write("\n")
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    return {"coverage_path": str(path), "files": sum(item["type"] == "file" for item in entries)}


def load_coverage(path):
    value = read_json(path)
    if not isinstance(value, dict) or value.get("version") != "2.1":
        raise InvalidBackup("Unsupported or missing coverage schema")
    stage = absolute_path(value.get("stage_dir"))
    storage = absolute_path(value.get("storage_app_dir"))
    roots = coverage_roots(stage, storage)
    if inside(stage, storage) or inside(storage, stage):
        raise InvalidBackup("Storage and staging roots must be separate")
    entries = value.get("entries")
    if not isinstance(entries, list) or not entries:
        raise InvalidBackup("Coverage entries missing")
    seen = {}
    for item in entries:
        if not isinstance(item, dict):
            raise InvalidBackup("Malformed coverage entry")
        path = absolute_path(item.get("path"))
        if not any(inside(path, root) for root in roots[:4]) or path in seen:
            raise InvalidBackup("Duplicate or out-of-root coverage entry")
        kind = item.get("type")
        if kind == "file":
            if type(item.get("size")) is not int or item["size"] < 0 or not re.fullmatch(r"[0-9a-f]{64}", str(item.get("sha256", ""))):
                raise InvalidBackup("Invalid file checksum/size")
        elif kind == "symlink":
            if not isinstance(item.get("target"), str) or "\0" in item["target"]:
                raise InvalidBackup("Invalid symbolic link target")
        elif kind != "dir":
            raise InvalidBackup("Unsupported coverage entry type")
        seen[path] = item
    for root in roots[:4]:
        if seen.get(root, {}).get("type") != "dir":
            raise InvalidBackup("Missing required source root")
    for key, prefix, suffix in [("database_dump", "ayaan_production_", ".dump"),
                                 ("database_globals", "ayaan_globals_", ".sql")]:
        path = absolute_path(value.get(key))
        item = seen.get(path, {})
        if (str(Path(path).parent) != stage + "/database" or not Path(path).name.startswith(prefix)
                or not Path(path).name.endswith(suffix) or item.get("type") != "file" or item.get("size", 0) <= 0):
            raise InvalidBackup("Missing required database artifact")
    dump_stamp = Path(value["database_dump"]).name.removeprefix("ayaan_production_").removesuffix(".dump")
    if (not re.fullmatch(r"\d{8}_\d{6}", dump_stamp)
            or Path(value["database_globals"]).name != f"ayaan_globals_{dump_stamp}.sql"):
        raise InvalidBackup("Mismatched database generation")
    for relative in ["env/backend.env", "env/storefront.env.production",
                     "release/RELEASE_METADATA.json", "release/source-coverage.json"]:
        item = seen.get(stage + "/config/" + relative, {})
        if item.get("type") != "file" or item.get("size", 0) <= 0:
            raise InvalidBackup("Required active configuration is absent from coverage")
    return value, seen


def read_listing(path, snapshot):
    snapshot = full_snapshot(snapshot)
    records = json_lines(path)
    headers, nodes = [], {}
    for record in records:
        kind = record.get("struct_type")
        if kind == "snapshot":
            headers.append(record)
        elif kind == "node":
            node_path = absolute_path(record.get("path"))
            if node_path in nodes:
                raise InvalidBackup("Duplicate snapshot path")
            nodes[node_path] = record
        else:
            raise InvalidBackup("Unexpected record in Restic snapshot listing")
    if len(headers) != 1 or headers[0].get("id") != snapshot:
        raise InvalidBackup("Snapshot listing does not match the requested exact snapshot")
    return headers[0], nodes


def inspect_listing(path, snapshot, storage):
    storage = absolute_path(storage)
    header, nodes = read_listing(path, snapshot)
    manifests = [path for path, item in nodes.items()
                 if path.endswith("/manifest/coverage.json") and item.get("type") == "file"]
    if len(manifests) != 1:
        raise InvalidBackup("Expected exactly one v2.1 coverage manifest in snapshot")
    coverage_path = manifests[0]
    stage = coverage_path.removesuffix("/manifest/coverage.json")
    roots = coverage_roots(stage, storage)
    for root in roots:
        if nodes.get(root, {}).get("type") != "dir":
            raise InvalidBackup("Required snapshot root missing")
    if not isinstance(header.get("paths"), list) or not set(roots).issubset(set(header["paths"])):
        raise InvalidBackup("Snapshot source paths do not cover the required roots")
    if nodes[coverage_path].get("size", 0) <= 0:
        raise InvalidBackup("Empty snapshot coverage manifest")
    return {"stage_dir": stage, "coverage_path": coverage_path}


def verify_snapshot(listing, snapshot, coverage_file):
    coverage, expected = load_coverage(coverage_file)
    info = inspect_listing(listing, snapshot, coverage["storage_app_dir"])
    if info["stage_dir"] != coverage["stage_dir"]:
        raise InvalidBackup("Coverage describes a different snapshot staging directory")
    _, actual = read_listing(listing, snapshot)
    for path, entry in expected.items():
        node = actual.get(path, {})
        if node.get("type") != entry["type"]:
            raise InvalidBackup("Snapshot missing a required object or its type is wrong")
        if entry["type"] == "file" and node.get("size") != entry["size"]:
            raise InvalidBackup("Snapshot file size differs from captured source")
    roots = coverage_roots(coverage["stage_dir"], coverage["storage_app_dir"])[:4]
    unexpected = [path for path in actual
                  if any(inside(path, root) for root in roots) and path not in expected]
    if unexpected:
        raise InvalidBackup("Source inventory changed during backup; create and verify a fresh snapshot")
    if actual[info["coverage_path"]].get("size") != Path(coverage_file).stat().st_size:
        raise InvalidBackup("Snapshot coverage file size mismatch")
    return {"snapshot_id": full_snapshot(snapshot), "coverage_verified": True,
            "files": sum(entry["type"] == "file" for entry in expected.values())}


def verify_restored(coverage_file, restore_root):
    coverage, entries = load_coverage(coverage_file)
    restore_root = Path(restore_root).resolve(strict=True)
    if str(restore_root) == "/" or not restore_root.is_dir():
        raise InvalidBackup("An isolated restore directory is required")
    for absolute, entry in entries.items():
        restored = restore_root / absolute.lstrip("/")
        try:
            mode = restored.lstat().st_mode
        except FileNotFoundError as error:
            raise InvalidBackup("Restored object missing") from error
        # Parent symlinks must never let verification read outside its scratch root.
        if not restored.parent.resolve(strict=True).is_relative_to(restore_root):
            raise InvalidBackup("Restored object escapes the scratch directory")
        if entry["type"] == "file":
            if not stat.S_ISREG(mode) or restored.stat().st_size != entry["size"] or sha256(restored) != entry["sha256"]:
                raise InvalidBackup("Restored file checksum or type mismatch")
        elif entry["type"] == "dir":
            if not stat.S_ISDIR(mode):
                raise InvalidBackup("Restored directory missing or replaced by a link")
        elif not stat.S_ISLNK(mode) or os.readlink(restored) != entry["target"]:
            raise InvalidBackup("Restored symbolic link mismatch")
    config_dir = restore_root / coverage["stage_dir"].lstrip("/") / "config"
    config = config_summary(config_dir)
    result = {key: str(restore_root / coverage[key].lstrip("/"))
              for key in ["database_dump", "database_globals", "storage_app_dir"]}
    result.update(config_dir=str(config_dir), release_id=config["release_id"], commit_sha=config["commit_sha"])
    for kind in ["public", "private"]:
        root = coverage["storage_app_dir"] + "/" + kind
        result[kind + "_files"] = sum(entry["type"] == "file" and inside(path, root)
                                      for path, entry in entries.items())
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    summary = commands.add_parser("summary")
    summary.add_argument("--file", required=True)
    capture_cmd = commands.add_parser("capture")
    capture_cmd.add_argument("--stage-dir", required=True)
    capture_cmd.add_argument("--storage-app-dir", required=True)
    inspect = commands.add_parser("inspect")
    inspect.add_argument("--listing", required=True)
    inspect.add_argument("--snapshot", required=True)
    inspect.add_argument("--storage-app-dir", required=True)
    snapshot = commands.add_parser("snapshot")
    snapshot.add_argument("--listing", required=True)
    snapshot.add_argument("--snapshot", required=True)
    snapshot.add_argument("--coverage", required=True)
    restored = commands.add_parser("restored")
    restored.add_argument("--coverage", required=True)
    restored.add_argument("--restore-root", required=True)
    args = parser.parse_args()
    try:
        if args.command == "summary":
            records = json_lines(args.file)
            summaries = [row for row in records if row.get("message_type") == "summary"]
            if (len(summaries) != 1 or records[-1] is not summaries[0]
                    or any(row.get("message_type") == "error" or row.get("error_count", 0) for row in records)):
                raise InvalidBackup("Restic output does not contain one successful final summary")
            print(full_snapshot(summaries[0].get("snapshot_id")))
            return
        if args.command == "capture":
            result = capture(args.stage_dir, args.storage_app_dir)
        elif args.command == "inspect":
            result = inspect_listing(args.listing, args.snapshot, args.storage_app_dir)
        elif args.command == "snapshot":
            result = verify_snapshot(args.listing, args.snapshot, args.coverage)
        else:
            result = verify_restored(args.coverage, args.restore_root)
        print(json.dumps(result, sort_keys=True))
    except (InvalidBackup, OSError, ValueError, KeyError, TypeError, RuntimeError) as error:
        print(f"Backup verification failed: {error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
