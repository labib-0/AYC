#!/usr/bin/env python3
"""Exercise real backup parsers and the offsite shell flow in isolated fixtures."""
import importlib.util
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts/backup"
HELPER = SCRIPTS / "verify-restic-snapshot.py"
GENERATION = SCRIPTS / "verify-backup-generation.py"
SNAPSHOT = "c" * 64
spec = importlib.util.spec_from_file_location("restic_verifier", HELPER)
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)


def run(*arguments, env=None):
    return subprocess.run([str(arg) for arg in arguments], text=True, capture_output=True, env=env)


def executable(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content)
    path.chmod(0o755)


class Fixture:
    def __init__(self, root, local_env=False):
        self.root = root
        self.app = root / "app"
        self.shared = self.app / "shared"
        self.storage = self.shared / "storage/app"
        self.release = self.app / "releases/release_20261206_120000_aaaaaaaa"
        self.stage = root / "stage"
        for path in [self.storage / "public", self.storage / "private",
                     self.release / "backend", self.stage / "database",
                     self.stage / "config", self.stage / "manifest"]:
            path.mkdir(parents=True)
        (self.shared / "backend.env").write_text("FIXTURE_BACKEND=true\n")
        (self.shared / ".env.production").write_text("FIXTURE_FRONTEND=true\n")
        (self.release / "backend/.env").symlink_to(self.shared / "backend.env")
        (self.release / "backend/storage").symlink_to(self.shared / "storage")
        (self.release / ".env.production").symlink_to(self.shared / ".env.production")
        if local_env:
            (self.shared / ".env.local").write_text("FIXTURE_LOCAL=true\n")
            (self.release / ".env.local").symlink_to(self.shared / ".env.local")
        (self.app / "current").symlink_to(self.release)
        (self.release / "RELEASE_METADATA.json").write_text(json.dumps({
            "release_id": self.release.name, "commit_sha": "a" * 40,
            "frontend_sha": "a" * 40, "backend_sha": "a" * 40,
        }))
        self.dump = self.stage / "database/ayaan_production_20261206_120000.dump"
        self.globals = self.stage / "database/ayaan_globals_20261206_120000.sql"
        self.dump.write_bytes(b"PGDMP-fixture-only")
        self.globals.write_text("-- fixture globals\n")

    def stage_config(self):
        result = run(sys.executable, GENERATION, "stage-config",
                     "--app-root", self.app, "--shared-root", self.shared,
                     "--current-root", self.app / "current", "--storage-app-dir", self.storage,
                     "--destination", self.stage / "config")
        if result.returncode:
            raise AssertionError(result.stderr)

    def capture(self):
        self.stage_config()
        verifier.capture(str(self.stage), str(self.storage))
        return self.stage / "manifest/coverage.json"

    def listing(self):
        roots = verifier.coverage_roots(str(self.stage), str(self.storage))
        rows = [{"struct_type": "snapshot", "id": SNAPSHOT, "paths": roots}]
        for root in roots:
            paths = [Path(root), *Path(root).rglob("*")]
            for path in paths:
                rows.append({"struct_type": "node", "path": str(path),
                             "type": "dir" if path.is_dir() else "file",
                             "size": path.stat().st_size if path.is_file() else 0})
        return rows

    def write_listing(self, rows):
        target = self.root / "listing.jsonl"
        target.write_text("".join(json.dumps(row) + "\n" for row in rows))
        return target

    def restore(self):
        target = self.root / "restore"
        target.mkdir()
        for source in verifier.coverage_roots(str(self.stage), str(self.storage)):
            destination = target / source.lstrip("/")
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copytree(source, destination)
        return target


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="ayc-restic-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.fixture = Fixture(self.root)

    def test_summary_accepts_formatted_json_and_exact_id(self):
        path = self.root / "summary.jsonl"
        path.write_text(json.dumps({"message_type": "status", "error_count": 0}) + "\n" +
                        json.dumps({"message_type": "summary", "snapshot_id": SNAPSHOT}) + "\n")
        result = run(sys.executable, HELPER, "summary", "--file", path)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), SNAPSHOT)

    def test_summary_rejects_empty_malformed_duplicate_or_failed_outputs(self):
        for data in ["", "not-json\n", "[]\n",
                     '{"message_type":"summary","snapshot_id":"' + SNAPSHOT + '","snapshot_id":"' + SNAPSHOT + '"}\n',
                     json.dumps({"message_type": "summary", "snapshot_id": SNAPSHOT[:8]}),
                     "\n".join(json.dumps(row) for row in [
                         {"message_type": "summary", "snapshot_id": SNAPSHOT},
                         {"message_type": "summary", "snapshot_id": SNAPSHOT}]),
                     "\n".join(json.dumps(row) for row in [
                         {"message_type": "error", "error": "failed"},
                         {"message_type": "summary", "snapshot_id": SNAPSHOT}])]:
            with self.subTest(data=data[:70]):
                path = self.root / "summary.jsonl"
                path.write_text(data)
                result = run(sys.executable, HELPER, "summary", "--file", path)
                self.assertNotEqual(result.returncode, 0)

    def test_empty_public_and_private_are_valid_but_missing_private_is_not(self):
        coverage = self.fixture.capture()
        listing = self.fixture.write_listing(self.fixture.listing())
        self.assertTrue(verifier.verify_snapshot(listing, SNAPSHOT, coverage)["coverage_verified"])
        (self.fixture.storage / "private").rmdir()
        with self.assertRaises(verifier.InvalidBackup):
            verifier.capture(str(self.fixture.stage), str(self.fixture.storage))

    def test_snapshot_rejects_missing_roots_files_types_sizes_and_lookalikes(self):
        (self.fixture.storage / "private/proof.txt").write_text("private-proof")
        coverage = self.fixture.capture()
        original = self.fixture.listing()
        required = [
            str(self.fixture.storage / "private"), str(self.fixture.dump),
            str(self.fixture.globals), str(self.fixture.stage / "config/env/backend.env"),
            str(self.fixture.stage / "config/env/storefront.env.production"),
            str(self.fixture.stage / "config/release/RELEASE_METADATA.json"),
            str(self.fixture.stage / "config/release/source-coverage.json"),
        ]
        for path in required:
            with self.subTest(path=path):
                rows = [dict(row) for row in original if row.get("path") != path]
                rows.append({"struct_type": "node", "path": path + ".old", "type": "file", "size": 20})
                with self.assertRaises(verifier.InvalidBackup):
                    verifier.verify_snapshot(self.fixture.write_listing(rows), SNAPSHOT, coverage)
        for field, value in [("size", 999), ("type", "symlink")]:
            rows = [dict(row) for row in original]
            next(row for row in rows if row.get("path") == str(self.fixture.dump))[field] = value
            with self.assertRaises(verifier.InvalidBackup):
                verifier.verify_snapshot(self.fixture.write_listing(rows), SNAPSHOT, coverage)

    def test_listing_rejects_wrong_snapshot_empty_duplicate_and_malformed_records(self):
        coverage = self.fixture.capture()
        original = self.fixture.listing()
        cases = [[], original + [original[-1]], [{"struct_type": "snapshot", "id": "d" * 64}] + original[1:],
                 original + [{"message_type": "error"}]]
        for rows in cases:
            with self.subTest(case=len(rows)):
                with self.assertRaises(verifier.InvalidBackup):
                    verifier.verify_snapshot(self.fixture.write_listing(rows), SNAPSHOT, coverage)

    def test_unrecorded_upload_during_backup_fails_coverage(self):
        coverage = self.fixture.capture()
        (self.fixture.storage / "public/arrived-during-backup.txt").write_text("new")
        with self.assertRaises(verifier.InvalidBackup):
            verifier.verify_snapshot(self.fixture.write_listing(self.fixture.listing()), SNAPSHOT, coverage)

    def test_restore_hashes_private_bytes_and_all_configuration(self):
        (self.fixture.storage / "private/proof.txt").write_text("original")
        coverage = self.fixture.capture()
        target = self.fixture.restore()
        result = verifier.verify_restored(coverage, target)
        self.assertEqual(result["private_files"], 1)
        self.assertEqual(result["release_id"], self.fixture.release.name)
        restored_private = target / str(self.fixture.storage / "private/proof.txt").lstrip("/")
        restored_private.write_text("tampered")
        with self.assertRaises(verifier.InvalidBackup):
            verifier.verify_restored(coverage, target)

    def test_restore_rejects_missing_configuration_and_parent_symlink_escape(self):
        coverage = self.fixture.capture()
        target = self.fixture.restore()
        backend = target / str(self.fixture.stage / "config/env/backend.env").lstrip("/")
        backend.unlink()
        with self.assertRaises(verifier.InvalidBackup):
            verifier.verify_restored(coverage, target)
        backend.write_text("FIXTURE_BACKEND=true\n")
        globals_path = target / str(self.fixture.globals).lstrip("/")
        globals_path.parent.rename(globals_path.parent.with_name("saved-database"))
        globals_path.parent.symlink_to(self.fixture.stage / "database")
        with self.assertRaises(verifier.InvalidBackup):
            verifier.verify_restored(coverage, target)

    def test_coverage_path_traversal_and_duplicate_entries_fail(self):
        coverage = self.fixture.capture()
        original = json.loads(coverage.read_text())
        cases = [dict(original, entries=original["entries"] + [original["entries"][0]]),
                 dict(original, database_dump="/tmp/../outside.dump")]
        for data in cases:
            coverage.write_text(json.dumps(data))
            with self.assertRaises(verifier.InvalidBackup):
                verifier.load_coverage(coverage)

    def test_optional_active_local_environment_is_required_when_captured(self):
        optional = Fixture(self.root / "optional", local_env=True)
        coverage = optional.capture()
        rows = [row for row in optional.listing()
                if row.get("path") != str(optional.stage / "config/env/storefront.env.local")]
        with self.assertRaises(verifier.InvalidBackup):
            verifier.verify_snapshot(optional.write_listing(rows), SNAPSHOT, coverage)


@unittest.skipUnless(shutil.which("restic"), "Restic binary required; CI installs it")
class RealResticIntegrationTests(unittest.TestCase):
    def test_real_encrypted_snapshot_index_and_restore(self):
        with tempfile.TemporaryDirectory(prefix="ayc-real-restic-") as temporary:
            root = Path(temporary)
            fixture = Fixture(root)
            (fixture.storage / "public/catalog.txt").write_text("catalog fixture\n")
            (fixture.storage / "private/payment-proof.txt").write_text("private fixture\n")
            coverage = fixture.capture()
            # This repository exists only below the owned disposable fixture.
            # Production scripts never initialize repositories.
            environment = {key: value for key, value in os.environ.items()
                           if not key.startswith(("RESTIC_", "AWS_"))}
            environment.update(RESTIC_REPOSITORY=str(root / "restic-repository"),
                               RESTIC_PASSWORD="disposable-fixture-password")
            initialized = run("restic", "init", env=environment)
            self.assertEqual(initialized.returncode, 0, initialized.stderr)
            roots = verifier.coverage_roots(str(fixture.stage), str(fixture.storage))
            backed_up = run("restic", "backup", "--json", *roots, env=environment)
            self.assertEqual(backed_up.returncode, 0, backed_up.stderr)
            summary = root / "backup.jsonl"
            summary.write_text(backed_up.stdout)
            parsed = run(sys.executable, HELPER, "summary", "--file", summary)
            self.assertEqual(parsed.returncode, 0, parsed.stderr)
            snapshot_id = parsed.stdout.strip()
            index = run("restic", "ls", "--json", snapshot_id, env=environment)
            self.assertEqual(index.returncode, 0, index.stderr)
            listing = root / "real-index.jsonl"
            listing.write_text(index.stdout)
            self.assertTrue(verifier.verify_snapshot(listing, snapshot_id, coverage)["coverage_verified"])
            target = root / "real-restore"
            restored = run("restic", "restore", snapshot_id, "--target", target, env=environment)
            self.assertEqual(restored.returncode, 0, restored.stderr)
            restored_coverage = target / str(coverage).lstrip("/")
            result = verifier.verify_restored(restored_coverage, target)
            self.assertEqual(result["public_files"], 1)
            self.assertEqual(result["private_files"], 1)
            self.assertEqual(Path(result["database_dump"]).read_bytes(), fixture.dump.read_bytes())


class OffsiteProducerTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="ayc-offsite-producer-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.fixture = Fixture(self.root)
        self.bin = self.root / "bin"
        self.system = self.root / "system"
        paths = [
            "etc/nginx/sites-available/ayaan-customer.conf", "etc/nginx/conf.d/security-limits.conf",
            "etc/supervisor/conf.d/ayaan-worker.conf", "etc/systemd/system/ayaan-backup.service",
            "etc/systemd/system/ayaan-backup.timer", "etc/systemd/system/ayaan-offsite-backup.service",
            "etc/systemd/system/ayaan-offsite-backup.timer", "usr/local/bin/ayaan-backup.sh",
            "usr/local/bin/ayaan-offsite-backup.sh",
        ]
        for relative in paths:
            path = self.system / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("fixture configuration\n")
        env_file = self.root / "credentials.env"
        env_file.write_text("RESTIC_REPOSITORY=fixture-unused-repository\n")
        env_file.chmod(0o600)
        password = self.root / "password.txt"
        password.write_text("fixture-password-never-used\n")
        password.chmod(0o600)
        for name in ["pg_dump", "pg_dumpall"]:
            executable(self.bin / name, "#!/bin/sh\nprintf 'fixture-db-bytes\\n'\n")
        executable(self.bin / "pg_restore", "#!/bin/sh\nexit 0\n")
        executable(self.bin / "su", "#!/bin/sh\nshift 3\nexec bash -c \"$1\"\n")
        for name in ["redis-cli", "ufw", "crontab", "dpkg"]:
            executable(self.bin / name, "#!/bin/sh\nexit 1\n")
        executable(self.bin / "restic", """#!/usr/bin/env python3
import json,os,pathlib,sys
args=sys.argv[1:]; mode=os.environ.get("FAKE_MODE","success")
if os.environ.get("FAKE_PASSWORD_OBSERVED"):
    pathlib.Path(os.environ["FAKE_PASSWORD_OBSERVED"]).write_text(os.environ.get("RESTIC_PASSWORD_FILE",""))
log=pathlib.Path(os.environ["FAKE_CALLS"])
with log.open("a") as f: f.write(json.dumps(args)+"\\n")
state=pathlib.Path(os.environ["FAKE_STATE"])
snapshot="c"*64
if args[0]=="snapshots": print("[]")
elif args[0]=="backup":
    if mode=="backup-failed": sys.exit(3)
    roots=args[-5:];state.write_text(json.dumps(roots))
    print(json.dumps({"message_type":"summary","snapshot_id":snapshot}))
elif args[0]=="ls":
    if mode=="ls-failed": sys.exit(2)
    if mode=="malformed": print("not json");sys.exit(0)
    roots=json.loads(state.read_text())
    print(json.dumps({"struct_type":"snapshot","id":"d"*64 if mode=="wrong-id" else snapshot,"paths":roots}))
    if mode=="zero-nodes": sys.exit(0)
    for root in roots:
        for p in [pathlib.Path(root),*pathlib.Path(root).rglob("*")]:
            if mode=="missing-private" and str(p)==roots[1]: continue
            if mode=="missing-config" and str(p).endswith("/env/backend.env"): continue
            if mode=="missing-globals" and p.name.startswith("ayaan_globals_"): continue
            print(json.dumps({"struct_type":"node","path":str(p),"type":"dir" if p.is_dir() else "file","size":p.stat().st_size if p.is_file() else 0}))
elif args[0]=="stats": print(json.dumps({"total_size":1024}))
else: sys.exit("Unexpected Restic command")
""")
        self.environment = dict(os.environ, PATH=str(self.bin) + os.pathsep + os.environ["PATH"],
            APP_ROOT=str(self.fixture.app), SYSTEM_ROOT=str(self.system), ENV_FILE=str(env_file),
            PASS_FILE=str(password), LOG_FILE=str(self.root / "backup.log"),
            LOCK_FILE=str(self.root / "backup.lock"), FAKE_CALLS=str(self.root / "calls.jsonl"),
            FAKE_STATE=str(self.root / "state.json"), RESTIC_PASSWORD_FILE=str(password))
        for key in ["SHARED_ROOT", "CURRENT_ROOT", "STORAGE_APP_DIR"]:
            self.environment.pop(key, None)

    def execute(self, mode="success"):
        return run("bash", SCRIPTS / "ayaan-offsite-backup.sh", env=dict(self.environment, FAKE_MODE=mode))

    def test_real_producer_only_reports_success_after_exact_coverage(self):
        result = self.execute()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("coverage verified", result.stdout)
        self.assertIn("Restore acceptance requires TARGET_SNAPSHOT=" + SNAPSHOT, result.stdout)
        calls = [json.loads(line) for line in (self.root / "calls.jsonl").read_text().splitlines()]
        self.assertTrue(any(call == ["ls", "--json", SNAPSHOT] for call in calls))
        self.assertFalse(any(call[0] in ["unlock", "init", "forget", "prune"] for call in calls))
        roots = json.loads((self.root / "state.json").read_text())
        self.assertFalse(Path(roots[-1]).parent.exists(), "Plaintext stage must be removed")

    def test_real_producer_rejects_zero_nodes_and_each_false_success_path(self):
        for mode in ["backup-failed", "ls-failed", "malformed", "wrong-id",
                     "zero-nodes", "missing-private", "missing-config", "missing-globals"]:
            with self.subTest(mode=mode):
                result = self.execute(mode)
                self.assertNotEqual(result.returncode, 0, result.stdout)
                self.assertNotIn("coverage verified", result.stdout)
                self.assertNotIn("Backup COMPLETED", result.stdout)

    def test_missing_private_fails_before_any_restic_call(self):
        (self.fixture.storage / "private").rmdir()
        result = self.execute()
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.root / "calls.jsonl").exists())

    def test_loose_credentials_fail_without_changing_permissions(self):
        path = self.root / "credentials.env"
        path.chmod(0o644)
        result = self.execute()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(path.stat().st_mode & 0o777, 0o644)
        self.assertFalse((self.root / "calls.jsonl").exists())

    def test_only_the_validated_password_file_is_used(self):
        unchecked = self.root / "unchecked-password.txt"
        unchecked.write_text("fixture-password-must-not-be-selected\n")
        unchecked.chmod(0o644)
        observed = self.root / "password-file-used.txt"
        self.environment["FAKE_PASSWORD_OBSERVED"] = str(observed)
        self.environment["RESTIC_PASSWORD_FILE"] = str(unchecked)
        for origin in ("inherited", "credentials"):
            with self.subTest(origin=origin):
                if origin == "credentials":
                    with (self.root / "credentials.env").open("a") as handle:
                        handle.write("RESTIC_PASSWORD_FILE=" + shlex.quote(str(unchecked)) + "\n")
                result = self.execute()
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(observed.read_text(), self.environment["PASS_FILE"])
                self.assertEqual(unchecked.stat().st_mode & 0o777, 0o644)

    def fail_removal(self, kind):
        calls = self.root / "rm-calls.jsonl"
        self.environment.update(FAKE_RM_CALLS=str(calls), FAKE_RM_FAILURE=kind)
        executable(self.bin / "rm", """#!/usr/bin/env python3
import json,os,sys
with open(os.environ["FAKE_RM_CALLS"],"a") as handle:
    handle.write(json.dumps(sys.argv[1:])+"\\n")
prefix="/tmp/ayc_offsite_stage." if os.environ["FAKE_RM_FAILURE"]=="stage" else "/tmp/ayc_restic_excludes."
if any(value.startswith(prefix) for value in sys.argv[1:]): sys.exit(47)
os.execv("/bin/rm", ["rm", *sys.argv[1:]])
""")

        def remove_owned_leftovers():
            if not calls.exists():
                return
            for arguments in map(json.loads, calls.read_text().splitlines()):
                for value in arguments:
                    path = Path(value)
                    if path.parent != Path("/tmp") or not path.exists():
                        continue
                    if path.name.startswith("ayc_offsite_stage."):
                        plan = json.loads((path / "source-plan.json").read_text())
                        self.assertEqual(plan["backend_env"], str(self.fixture.shared / "backend.env"))
                        shutil.rmtree(path)
                    elif path.name.startswith("ayc_restic_excludes."):
                        self.assertIn(str(self.fixture.app), path.read_text())
                        path.unlink()
        self.addCleanup(remove_owned_leftovers)
        return calls

    def test_stage_cleanup_failure_cannot_report_completion(self):
        calls = self.fail_removal("stage")
        result = self.execute()
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("coverage verified", result.stdout)
        self.assertIn("Could not remove private plaintext staging directory", result.stderr)
        self.assertNotIn("Backup COMPLETED", result.stdout)
        self.assertNotIn("Cleanup completed cleanly", result.stdout)
        stage_paths = [Path(value) for row in calls.read_text().splitlines() for value in json.loads(row)
                       if value.startswith("/tmp/ayc_offsite_stage.")]
        self.assertTrue(any(path.is_dir() for path in stage_paths))

    def test_exclude_cleanup_failure_cannot_report_completion(self):
        calls = self.fail_removal("exclude")
        result = self.execute()
        self.assertEqual(result.returncode, 47, result.stdout + result.stderr)
        self.assertIn("Could not remove temporary exclusion file", result.stderr)
        self.assertNotIn("Backup COMPLETED", result.stdout)
        self.assertNotIn("Cleanup completed cleanly", result.stdout)
        excludes = [Path(value) for row in calls.read_text().splitlines() for value in json.loads(row)
                    if value.startswith("/tmp/ayc_restic_excludes.")]
        self.assertTrue(any(path.is_file() for path in excludes))

    def test_original_failure_survives_a_second_cleanup_failure(self):
        self.fail_removal("stage")
        executable(self.bin / "pg_dump", "#!/bin/sh\nexit 23\n")
        result = self.execute()
        self.assertEqual(result.returncode, 23, result.stdout + result.stderr)
        self.assertIn("Could not remove private plaintext staging directory", result.stderr)
        self.assertIn("FAILED with exit code 23", result.stderr)
        self.assertNotIn("Backup COMPLETED", result.stdout)


if __name__ == "__main__":
    unittest.main()
