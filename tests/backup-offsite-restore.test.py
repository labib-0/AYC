#!/usr/bin/env python3
"""Run the real independent verifier/helpers with isolated Restic and PG stubs."""

import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest


REPO = Path(__file__).resolve().parents[1]
SCRIPT = REPO / "scripts/backup/ayaan-independent-verify.sh"
HELPER = REPO / "scripts/backup/verify-restic-snapshot.py"
SNAPSHOT = "a" * 64
SECRET = "private-restic-fixture-value-never-print"
fixture_spec = importlib.util.spec_from_file_location("backup_fixture", REPO / "tests/backup-generation.test.py")
fixture_module = importlib.util.module_from_spec(fixture_spec)
fixture_spec.loader.exec_module(fixture_module)


STUB = r'''#!/usr/bin/env python3
import hashlib
import json
import os
from pathlib import Path
import shlex
import shutil
import stat
import sys

name = Path(sys.argv[0]).name
args = sys.argv[1:]
if name == "id":
    print("0")
    sys.exit(0)
record = {"name": name, "args": args}
if name == "su":
    assert args[:3] == ["-", "postgres", "-c"] and len(args) == 4
    record["command"] = shlex.split(args[3])
    command = record["command"][0]
    assert command in ("createdb", "dropdb", "pg_restore", "psql")
    database = record["command"][-1] if command in ("createdb", "dropdb") else record["command"][record["command"].index("-d") + 1]
    assert database.startswith("ayc_indep_verify_") and database != "ayaan_production"
    record["database"] = database
    if command == "pg_restore":
        record["stdin_sha256"] = hashlib.sha256(sys.stdin.buffer.read()).hexdigest()
        record["stdin_mode"] = stat.S_IMODE(os.fstat(0).st_mode)
elif name == "pg_restore":
    record["stdin_sha256"] = hashlib.sha256(sys.stdin.buffer.read()).hexdigest()
elif name == "restic":
    assert args and args[0] in ("ls", "check", "restore"), "Unexpected repository mutation"
    record["stdout_mode"] = stat.S_IMODE(os.fstat(1).st_mode)
    record["password_file"] = os.environ.get("RESTIC_PASSWORD_FILE")
    if args[0] == "restore":
        target = Path(args[args.index("--target") + 1])
        assert target.resolve().is_relative_to(Path(os.environ["STUB_RUNS"]).resolve())
        record["restore_root"] = str(target)
        record["root_mode"] = stat.S_IMODE(target.stat().st_mode)
        record["parent_mode"] = stat.S_IMODE(target.parent.stat().st_mode)
with open(os.environ["STUB_CALLS"], "a", encoding="utf-8") as handle:
    handle.write(json.dumps(record) + "\n")

if name == "restic":
    print(os.environ["STUB_SECRET"], file=sys.stderr)
    if args[0] == "ls":
        assert args == ["ls", "--json", os.environ["STUB_SNAPSHOT"]]
        print(Path(os.environ["STUB_LISTING"]).read_text(), end="")
        sys.exit(int(os.environ.get("STUB_LIST_FAILURE", "0")))
    if args[0] == "check":
        assert args == ["check", "--read-data"]
        sys.exit(int(os.environ.get("STUB_CHECK_FAILURE", "0")))
    assert args[1] == os.environ["STUB_SNAPSHOT"]
    if os.environ.get("STUB_RESTORE_FAILURE"):
        sys.exit(72)
    includes = [args[i + 1] for i, value in enumerate(args) if value == "--include"]
    assert len(includes) == 5 and set(includes) == set(json.loads(os.environ["STUB_ROOTS"]))
    for original in includes:
        source = Path(original)
        destination = target / original.lstrip("/")
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(source, destination, symlinks=True)
    omit = os.environ.get("STUB_OMIT_RESTORED")
    if omit:
        missing = target / omit.lstrip("/")
        shutil.rmtree(missing) if missing.is_dir() else missing.unlink()
    tamper = os.environ.get("STUB_TAMPER_RESTORED")
    if tamper:
        changed = target / tamper.lstrip("/")
        payload = changed.read_bytes()
        changed.write_bytes(bytes([payload[0] ^ 1]) + payload[1:])
    sys.exit(0)
if name == "pg_restore":
    assert args == ["--list"]
    sys.exit(int(os.environ.get("STUB_ARCHIVE_FAILURE", "0")))
if name == "su":
    if command == "createdb":
        sys.exit(int(os.environ.get("STUB_CREATE_FAILURE", "0")))
    if command == "pg_restore":
        assert "--exit-on-error" in record["command"]
        assert "--no-owner" in record["command"] and "--no-privileges" in record["command"]
        sys.exit(int(os.environ.get("STUB_PG_RESTORE_FAILURE", "0")))
    if command == "dropdb":
        assert record["command"][1] == "--if-exists"
        sys.exit(int(os.environ.get("STUB_DROP_FAILURE", "0")))
    assert "-X" in record["command"] and "ON_ERROR_STOP=1" in record["command"]
    if os.environ.get("STUB_QUERY_FAILURE"):
        sys.exit(74)
    print(os.environ.get("STUB_TABLES", "60"))
'''


class IndependentRestoreTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="ayc-offsite-restore-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.fixture = fixture_module.BackupFixture(self.root / "source with spaces")
        self.fixture.stage_config()
        self.stage = self.root / "offsite stage"
        (self.stage / "database").mkdir(parents=True)
        (self.stage / "manifest").mkdir()
        shutil.copytree(self.fixture.stage, self.stage / "config")
        self.dump = self.stage / "database/ayaan_production_20261206_120000.dump"
        self.dump.write_bytes(b"PGDMP isolated verification fixture\n")
        self.dump.chmod(0o600)
        self.globals = self.stage / "database/ayaan_globals_20261206_120000.sql"
        self.globals.write_text("-- fixture globals, must never be executed\n")
        self.globals.chmod(0o600)
        capture = subprocess.run([sys.executable, str(HELPER), "capture", "--stage-dir", str(self.stage),
                                  "--storage-app-dir", str(self.fixture.storage)], capture_output=True, text=True)
        self.assertEqual(capture.returncode, 0, capture.stderr)
        self.coverage = self.stage / "manifest/coverage.json"
        self.roots = [str(self.fixture.storage / name) for name in ("public", "private")]
        self.roots += [str(self.stage / name) for name in ("database", "config", "manifest")]
        self.listing = self.root / "listing.jsonl"
        self.write_listing()
        self.calls_file = self.root / "calls.jsonl"
        self.log_file = self.root / "verification.log"
        self.runs = self.root / "runs"
        self.runs.mkdir(mode=0o700)
        self.credentials = self.root / "credentials.env"
        self.credentials.write_text("RESTIC_REPOSITORY='fixture:" + SECRET + "'\nAWS_SECRET_ACCESS_KEY='" + SECRET + "'\n")
        self.credentials.chmod(0o600)
        self.password = self.root / "password.txt"
        self.password.write_text(SECRET + "\n")
        self.password.chmod(0o600)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        stub = self.bin / "stub.py"
        stub.write_text(STUB)
        stub.chmod(0o755)
        for name in ("restic", "su", "pg_restore", "id"):
            (self.bin / name).symlink_to(stub)

    def write_listing(self, snapshot=SNAPSHOT, omit=None):
        records = [{"struct_type": "snapshot", "id": snapshot, "paths": self.roots}]
        for root in map(Path, self.roots):
            for path in [root, *sorted(root.rglob("*"))]:
                if omit is not None and (path == omit or omit in path.parents):
                    continue
                record = {"struct_type": "node", "path": str(path), "type": "dir" if path.is_dir() else "file"}
                if path.is_file():
                    record["size"] = path.stat().st_size
                records.append(record)
        self.listing.write_text("".join(json.dumps(record) + "\n" for record in records))

    def run_verifier(self, **overrides):
        self.calls_file.write_text("")
        env = {**os.environ, "PATH": str(self.bin) + os.pathsep + os.environ["PATH"],
               "TARGET_SNAPSHOT": SNAPSHOT, "ENV_FILE": str(self.credentials), "PASS_FILE": str(self.password),
               "LOG_FILE": str(self.log_file), "STORAGE_APP_DIR": str(self.fixture.storage),
               "TMPDIR": str(self.runs), "STUB_RUNS": str(self.runs), "STUB_CALLS": str(self.calls_file),
               "STUB_LISTING": str(self.listing), "STUB_ROOTS": json.dumps(self.roots),
               "STUB_SNAPSHOT": SNAPSHOT, "STUB_SECRET": SECRET, "MIN_TABLES": "60"}
        for key, value in overrides.items():
            if value is None:
                env.pop(key, None)
            else:
                env[key] = str(value)
        result = subprocess.run(["bash", str(SCRIPT)], env=env, input="", capture_output=True, text=True, timeout=30)
        output = result.stdout + result.stderr + self.log_file.read_text()
        self.assertNotIn(SECRET, output)
        self.assertNotIn(fixture_module.SECRET, output)
        self.assertEqual(list(self.runs.iterdir()), [], "Only script-created scratch directories must be removed")
        self.assertEqual(stat.S_IMODE(self.log_file.stat().st_mode), 0o600)
        self.calls = [json.loads(line) for line in self.calls_file.read_text().splitlines()]
        return result

    def pg_calls(self, command=None):
        return [row for row in self.calls if row["name"] == "su"
                and (command is None or row["command"][0] == command)]

    def assertRejected(self, result, no_database=True):
        self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertNotIn("INDEPENDENT OFF-SITE VERIFICATION PASSED", result.stdout + result.stderr)
        if no_database:
            self.assertEqual(self.pg_calls(), [])

    def test_exact_snapshot_restores_all_five_roots_and_streams_private_dump(self):
        result = self.run_verifier()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("public_files=1, private_files=1", result.stdout)
        self.assertIn("commit=" + fixture_module.SHA, result.stdout)
        self.assertIn("PASSED for exact snapshot " + SNAPSHOT, result.stdout)
        restic = [row for row in self.calls if row["name"] == "restic"]
        self.assertEqual([row["args"][0] for row in restic], ["ls", "check", "restore"])
        self.assertTrue(all(row["stdout_mode"] == 0o600 for row in restic))
        self.assertTrue(all(row["password_file"] == str(self.password) for row in restic))
        self.assertEqual(restic[-1]["root_mode"], 0o700)
        self.assertEqual(restic[-1]["parent_mode"], 0o700)
        pg = self.pg_calls()
        self.assertEqual([row["command"][0] for row in pg], ["createdb", "pg_restore", "psql", "dropdb"])
        self.assertEqual(len({row["database"] for row in pg}), 1)
        restore = self.pg_calls("pg_restore")[0]
        self.assertEqual(restore["stdin_sha256"], hashlib.sha256(self.dump.read_bytes()).hexdigest())
        self.assertEqual(restore["stdin_mode"], 0o600)
        self.assertFalse(any(".dump" in argument or ".sql" in argument for argument in restore["command"]))
        self.assertEqual(stat.S_IMODE(self.credentials.stat().st_mode), 0o600)

    def test_missing_short_latest_and_invalid_snapshot_ids_never_contact_restic(self):
        for value in (None, "", "latest", SNAPSHOT[:8], "g" * 64):
            with self.subTest(value=value):
                self.assertRejected(self.run_verifier(TARGET_SNAPSHOT=value))
                self.assertEqual(self.calls, [])

    def test_wrong_snapshot_listing_is_rejected_before_restore(self):
        self.write_listing(snapshot="b" * 64)
        self.assertRejected(self.run_verifier())
        self.assertEqual([row["args"][0] for row in self.calls], ["ls"])

    def test_failed_listing_cannot_be_accepted_even_with_valid_json(self):
        self.assertRejected(self.run_verifier(STUB_LIST_FAILURE=71))
        self.assertEqual([row["args"][0] for row in self.calls], ["ls"])

    def test_missing_snapshot_private_config_or_coverage_is_rejected(self):
        for missing in (self.fixture.storage / "private", self.stage / "config", self.coverage):
            with self.subTest(missing=missing):
                self.write_listing(omit=missing)
                self.assertRejected(self.run_verifier())
                self.assertEqual([row["args"][0] for row in self.calls], ["ls"])

    def test_snapshot_inventory_must_include_every_covered_file(self):
        self.write_listing(omit=self.fixture.storage / "private/sample.txt")
        self.assertRejected(self.run_verifier())

    def test_restored_coverage_private_and_required_config_cannot_be_missing(self):
        for missing in (self.coverage, self.fixture.storage / "private/sample.txt",
                        self.stage / "config/env/backend.env", self.globals):
            with self.subTest(missing=missing):
                self.assertRejected(self.run_verifier(STUB_OMIT_RESTORED=missing))

    def test_same_size_private_file_tampering_fails_sha256_verification(self):
        self.assertRejected(self.run_verifier(STUB_TAMPER_RESTORED=self.fixture.storage / "private/sample.txt"))

    def test_configuration_is_validated_even_when_new_hashes_match(self):
        metadata = self.stage / "config/release/RELEASE_METADATA.json"
        value = json.loads(metadata.read_text())
        value["backend_sha"] = "8" * 40
        metadata.write_text(json.dumps(value))
        coverage = json.loads(self.coverage.read_text())
        for entry in coverage["entries"]:
            if entry["path"] == str(metadata):
                entry.update(size=metadata.stat().st_size, sha256=hashlib.sha256(metadata.read_bytes()).hexdigest())
        self.coverage.write_text(json.dumps(coverage))
        self.write_listing()
        self.assertRejected(self.run_verifier())

    def test_insecure_or_symlinked_credentials_are_not_silently_repaired(self):
        self.credentials.chmod(0o644)
        self.assertRejected(self.run_verifier())
        self.assertEqual(self.calls, [])
        self.assertEqual(stat.S_IMODE(self.credentials.stat().st_mode), 0o644)
        self.credentials.chmod(0o600)
        real = self.credentials.with_suffix(".real")
        self.credentials.rename(real)
        self.credentials.symlink_to(real)
        self.assertRejected(self.run_verifier())
        self.assertEqual(self.calls, [])

    def test_restic_check_and_restore_failures_never_create_a_database(self):
        for flag in ("STUB_CHECK_FAILURE", "STUB_RESTORE_FAILURE"):
            with self.subTest(flag=flag):
                self.assertRejected(self.run_verifier(**{flag: 1}))

    def test_unreadable_postgresql_archive_never_creates_a_database(self):
        self.assertRejected(self.run_verifier(STUB_ARCHIVE_FAILURE=1))

    def test_failed_createdb_never_drops_an_existing_database(self):
        self.assertRejected(self.run_verifier(STUB_CREATE_FAILURE=1), no_database=False)
        self.assertEqual([row["command"][0] for row in self.pg_calls()], ["createdb"])

    def test_failed_pg_restore_cleans_up_only_its_created_database(self):
        self.assertRejected(self.run_verifier(STUB_PG_RESTORE_FAILURE=1), no_database=False)
        pg = self.pg_calls()
        self.assertEqual([row["command"][0] for row in pg], ["createdb", "pg_restore", "dropdb"])
        self.assertEqual(len({row["database"] for row in pg}), 1)

    def test_failed_table_query_or_low_floor_cleans_up_the_created_database(self):
        for settings in ({"STUB_QUERY_FAILURE": 1}, {"STUB_TABLES": "59"}, {"STUB_TABLES": "not-a-count"}):
            with self.subTest(settings=settings):
                self.assertRejected(self.run_verifier(**settings), no_database=False)
                self.assertEqual(len(self.pg_calls("dropdb")), 1)
                self.assertEqual(len({row["database"] for row in self.pg_calls()}), 1)

    def test_cleanup_failure_cannot_report_success(self):
        self.assertRejected(self.run_verifier(STUB_DROP_FAILURE=1), no_database=False)
        self.assertGreaterEqual(len(self.pg_calls("dropdb")), 1)
        self.assertEqual(len({row["database"] for row in self.pg_calls()}), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
