#!/usr/bin/env python3
"""Validate shared-release backup coverage without executing manifest contents.

Only stage-config writes files. All other commands inspect existing sources or
artifacts; they never extract archives, run SQL, prune backups, or contact B2.
"""

import argparse
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import tarfile


class InvalidBackup(ValueError):
    pass


MAX_JSON = 1024 * 1024
SOURCE_KEYS = {
    "release_id", "commit_sha", "release_path", "public_dir", "private_dir",
    "backend_env", "frontend_env", "local_env",
}


def require(condition, message):
    if not condition:
        raise InvalidBackup(message)


def absolute(value):
    require(isinstance(value, str) and value.startswith("/"), "Expected an absolute path")
    require(not any(ord(c) < 32 or ord(c) == 127 for c in value), "Control character in path")
    require(".." not in PurePosixPath(value).parts, "Parent traversal in path")
    return Path(value)


def directory(value):
    path = absolute(str(value))
    require(not path.is_symlink(), "Directory must not be a symlink")
    require(path.is_dir(), "Required directory is missing")
    return path.resolve(strict=True)


def child(root, relative, kind="file", nonempty=True):
    """Check every component below a trusted root before reading it."""
    path = root
    for part in PurePosixPath(relative).parts:
        require(part not in ("..", "/"), "Unsafe relative path")
        path = path / part
        require(not path.is_symlink(), "Required path must not be a symlink")
    info = path.stat()
    if kind == "directory":
        require(stat.S_ISDIR(info.st_mode), "Required directory is missing")
    else:
        require(stat.S_ISREG(info.st_mode), "Required artifact must be a regular file")
        require(info.st_nlink == 1, "Required file must not be a hard link")
        require(not nonempty or info.st_size > 0, "Required file is empty")
    require(path.resolve(strict=True).is_relative_to(root), "Path escapes its root")
    return path


def no_duplicate_keys(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "Duplicate JSON field")
        result[key] = value
    return result


def json_document(data):
    require(len(data) <= MAX_JSON, "JSON document exceeds size limit")
    result = json.loads(data, object_pairs_hook=no_duplicate_keys)
    require(isinstance(result, dict), "Expected a JSON object")
    return result


def identity(data):
    release_id = data.get("release_id")
    commit_sha = data.get("commit_sha")
    require(isinstance(release_id, str) and re.fullmatch(r"release_[A-Za-z0-9_.-]{1,180}", release_id),
            "Invalid release identity")
    require(isinstance(commit_sha, str) and re.fullmatch(r"[0-9a-f]{40}", commit_sha),
            "Invalid commit SHA")
    for key in ("frontend_sha", "backend_sha"):
        require(key not in data or data[key] == commit_sha, "Release component SHA mismatch")
    return release_id, commit_sha


def source_contract(data):
    require(set(data) == SOURCE_KEYS, "Invalid source coverage fields")
    release_id, _ = identity(data)
    paths = {key: absolute(data[key]) for key in SOURCE_KEYS - {"release_id", "commit_sha", "local_env"}}
    require(paths["release_path"].name == release_id and paths["release_path"].parent.name == "releases",
            "Release path does not match release identity")
    shared = paths["backend_env"].parent
    require(paths["backend_env"].name in ("backend.env", ".env"), "Invalid backend environment source")
    require(paths["frontend_env"] == shared / ".env.production", "Invalid frontend environment source")
    require(paths["public_dir"] == shared / "storage/app/public" and
            paths["private_dir"] == shared / "storage/app/private", "Invalid shared storage sources")
    require(data["local_env"] is None or absolute(data["local_env"]) == shared / ".env.local",
            "Invalid optional environment source")
    return data


def link_matches(link, target):
    require(link.is_symlink(), "Active release must link to shared storage and environments")
    require(link.resolve(strict=True) == target, "Active release symlink points to an unexpected source")


def sources(args):
    app = directory(args.app_root)
    shared = directory(args.shared_root)
    releases = child(app, "releases", "directory")
    current = absolute(args.current_root)
    require(current.is_symlink(), "Current release must be a symlink")
    release = current.resolve(strict=True)
    require(release.is_dir() and release.parent == releases, "Current release escapes the release directory")
    child(release, "backend", "directory")
    storage = child(shared, "storage", "directory")
    storage_app = child(shared, "storage/app", "directory")
    require(directory(args.storage_app_dir) == storage_app, "Storage source is not authoritative shared storage")
    public = child(shared, "storage/app/public", "directory")
    private = child(shared, "storage/app/private", "directory")
    link_matches(release / "backend/storage", storage)

    backend_name = "backend.env" if os.path.lexists(shared / "backend.env") else ".env"
    backend = child(shared, backend_name)
    frontend = child(shared, ".env.production")
    link_matches(release / "backend/.env", backend)
    link_matches(release / ".env.production", frontend)
    local = None
    if os.path.lexists(shared / ".env.local") or os.path.lexists(release / ".env.local"):
        local = child(shared, ".env.local")
        link_matches(release / ".env.local", local)

    metadata = json_document(child(release, "RELEASE_METADATA.json").read_bytes())
    release_id, commit_sha = identity(metadata)
    require(release_id == release.name, "Release metadata does not match the active release")
    return source_contract({
        "release_id": release_id, "commit_sha": commit_sha, "release_path": str(release),
        "public_dir": str(public), "private_dir": str(private),
        "backend_env": str(backend), "frontend_env": str(frontend),
        "local_env": str(local) if local else None,
    })


def validate_config(read_json, nonempty_file, exists):
    plan = source_contract(read_json("release/source-coverage.json"))
    metadata = read_json("release/RELEASE_METADATA.json")
    require(identity(metadata) == identity(plan), "Configuration release metadata mismatch")
    nonempty_file("env/backend.env")
    nonempty_file("env/storefront.env.production")
    if plan["local_env"] is not None:
        nonempty_file("env/storefront.env.local")
    else:
        require(not exists("env/storefront.env.local"), "Unexpected optional environment in configuration")
    return plan


def config_directory(value):
    root = directory(value)
    return validate_config(
        lambda name: json_document(child(root, name).read_bytes()),
        lambda name: child(root, name),
        lambda name: os.path.lexists(root / name),
    )


def write_private(path, data):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "wb") as output:
        output.write(data)


def stage_config(args):
    plan = sources(args)
    destination = absolute(args.destination)
    destination.mkdir(mode=0o700, parents=True, exist_ok=True)
    destination = directory(destination)
    for name in ("env", "release"):
        (destination / name).mkdir(mode=0o700, exist_ok=True)
        child(destination, name, "directory")
    files = {
        "env/backend.env": Path(plan["backend_env"]),
        "env/storefront.env.production": Path(plan["frontend_env"]),
        "release/RELEASE_METADATA.json": Path(plan["release_path"]) / "RELEASE_METADATA.json",
    }
    if plan["local_env"] is not None:
        files["env/storefront.env.local"] = Path(plan["local_env"])
    before = {name: path.stat() for name, path in files.items()}
    for name, path in files.items():
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(descriptor, "rb") as source:
            info = os.fstat(source.fileno())
            require(stat.S_ISREG(info.st_mode) and info.st_size > 0, "Invalid configuration source")
            target = os.open(destination / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(target, "wb") as output:
                shutil.copyfileobj(source, output)
    for name, path in files.items():
        first, last = before[name], path.stat()
        require((first.st_dev, first.st_ino, first.st_size, first.st_mtime_ns) ==
                (last.st_dev, last.st_ino, last.st_size, last.st_mtime_ns),
                "Configuration source changed while staging")
    require(sources(args) == plan, "Active release changed while staging")
    write_private(destination / "release/source-coverage.json",
                  (json.dumps(plan, sort_keys=True, indent=2) + "\n").encode())
    return config_directory(str(destination))


def archive_members(archive, media=False):
    members = {}
    for member in archive:
        raw = member.name
        require(not raw.startswith("/") and ".." not in PurePosixPath(raw).parts,
                "Unsafe archive member path")
        require(not any(ord(c) < 32 or ord(c) == 127 for c in raw), "Control character in archive path")
        name = str(PurePosixPath(raw))
        if name == ".":
            require(member.isdir(), "Invalid archive root")
            continue
        require(name not in members, "Duplicate archive member")
        require(member.isdir() or member.isfile() or member.issym(), "Unsupported archive member type")
        if media:
            require(PurePosixPath(name).parts[0] in ("public", "private"), "Unexpected media archive root")
            require(not member.issym(), "Media archive must contain data, not symlinks")
        elif member.issym():
            # Preserve Nginx sites-enabled / PHP conf.d links as operational
            # records, but never allow them to redirect an extracted descendant.
            require(PurePosixPath(name).parts[0] in ("nginx", "php", "supervisor", "systemd"),
                    "Symlink outside operational configuration")
            require(member.linkname and not any(ord(c) < 32 for c in member.linkname),
                    "Invalid operational symlink")
        members[name] = member
        require(len(members) <= 1000000, "Archive member limit exceeded")
    for name in members:
        for parent in PurePosixPath(name).parents:
            entry = members.get(str(parent))
            require(entry is None or entry.isdir(), "Archive member descends through a file or symlink")
    return members


def media_archive(path):
    with tarfile.open(path, "r:gz") as archive:
        members = archive_members(archive, media=True)
        for root in ("public", "private"):
            require(root in members and members[root].isdir(), "Media archive lacks public or private root")
        return {root: sum(item.isfile() for name, item in members.items()
                          if PurePosixPath(name).parts[0] == root)
                for root in ("public", "private")}


def config_archive(path):
    with tarfile.open(path, "r:gz") as archive:
        members = archive_members(archive)

        def regular(name):
            member = members.get(name)
            require(member is not None and member.isfile() and member.size > 0,
                    "Required canonical configuration file is missing or invalid")
            return member

        def read_json(name):
            member = regular(name)
            require(member.size <= MAX_JSON, "JSON document exceeds size limit")
            return json_document(archive.extractfile(member).read())

        return validate_config(read_json, regular, lambda name: name in members)


def manifest_data(path):
    require(path.stat().st_size <= 65536, "Manifest exceeds size limit")
    result = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        require("=" in line, "Malformed manifest line")
        key, value = line.split("=", 1)
        require(re.fullmatch(r"[A-Z][A-Z0-9_]*", key) and key not in result, "Invalid or duplicate manifest field")
        require(not any(ord(c) < 32 or ord(c) == 127 for c in value), "Control character in manifest")
        result[key] = value
    require(result.get("MANIFEST_VERSION") == "2.1", "Generation is not a verified v2.1 backup")
    require(result.get("BACKUP_STATUS") == "SUCCESS", "Generation is not successful")
    return result


def generation(args):
    root = directory(args.backup_root)
    manifest = absolute(args.manifest)
    require(manifest.parent == root / "manifests", "Manifest is outside the backup manifest directory")
    manifest = child(root, "manifests/" + manifest.name)
    data = manifest_data(manifest)
    timestamp = data.get("BACKUP_TIMESTAMP", "")
    require(re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}", timestamp),
            "Invalid backup timestamp")
    datetime.strptime(timestamp, "%Y-%m-%d_%H-%M-%S")
    published = f"backup_{timestamp}.manifest"
    require(manifest.name == published or re.fullmatch(r"\." + re.escape(published) + r"\.[A-Za-z0-9_-]{6,}", manifest.name),
            "Manifest name does not match its generation")
    release_id, commit_sha = identity({"release_id": data.get("APPLICATION_RELEASE_ID"),
                                       "commit_sha": data.get("APPLICATION_GIT_SHA")})
    components = {
        "database_dump": ("DATABASE_DUMP", f"database/ayaan_production_{timestamp}.dump"),
        "database_globals": ("DATABASE_GLOBALS", f"database/ayaan_globals_{timestamp}.sql"),
        "media_backup": ("MEDIA_BACKUP", f"media/ayaan_media_{timestamp}.tar.gz"),
        "config_backup": ("CONFIG_BACKUP", f"config/ayaan_config_{timestamp}.tar.gz"),
    }
    result = {"timestamp": timestamp, "manifest": str(manifest),
              "release_id": release_id, "commit_sha": commit_sha}
    for name, (prefix, relative) in components.items():
        path = child(root, relative)
        require(data.get(prefix + "_PATH") == str(path), "Artifact path does not match its generation")
        size = data.get(prefix + "_SIZE", "")
        require(re.fullmatch(r"[1-9][0-9]*", size) and int(size) == path.stat().st_size, "Artifact size mismatch")
        expected_hash = data.get(prefix + "_SHA256", "")
        require(re.fullmatch(r"[0-9a-f]{64}", expected_hash), "Invalid artifact checksum")
        digest = hashlib.sha256()
        with path.open("rb") as artifact:
            for block in iter(lambda: artifact.read(1024 * 1024), b""):
                digest.update(block)
        require(digest.hexdigest() == expected_hash, "Artifact checksum mismatch")
        result[name] = str(path)
    counts = media_archive(result["media_backup"])
    for key, expected in (("PUBLIC_MEDIA_FILE_COUNT", counts["public"]),
                          ("PRIVATE_STORAGE_FILE_COUNT", counts["private"]),
                          ("MEDIA_FILE_COUNT", sum(counts.values()))):
        require(data.get(key) == str(expected), "Media coverage count mismatch")
    plan = config_archive(result["config_backup"])
    require(identity(plan) == (release_id, commit_sha), "Manifest and archived release identity differ")
    return result


def parser():
    result = argparse.ArgumentParser(description=__doc__)
    commands = result.add_subparsers(dest="command", required=True)
    for command in ("sources", "stage-config"):
        item = commands.add_parser(command)
        for name in ("app-root", "shared-root", "current-root", "storage-app-dir"):
            item.add_argument("--" + name, required=True)
        if command == "stage-config":
            item.add_argument("--destination", required=True)
    item = commands.add_parser("config")
    item.add_argument("--directory", required=True)
    item = commands.add_parser("generation")
    item.add_argument("--backup-root", required=True)
    item.add_argument("--manifest", required=True)
    return result


def main():
    args = parser().parse_args()
    try:
        if args.command == "sources":
            value = sources(args)
        elif args.command == "stage-config":
            value = stage_config(args)
        elif args.command == "config":
            value = config_directory(args.directory)
        else:
            value = generation(args)
        print(json.dumps(value, sort_keys=True))
        return 0
    except (InvalidBackup, OSError, ValueError, tarfile.TarError) as error:
        print(f"Backup validation failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
