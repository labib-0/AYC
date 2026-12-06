#!/usr/bin/env python3
"""Exercise actual restore/retention scripts with real verified archive fixtures.

PostgreSQL commands here are deliberate stubs. The separate PostgreSQL
integration script proves the actual pg_dump/pg_restore round trip in CI.
"""

import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


REPO = Path(__file__).resolve().parents[1]
BACKUP_SCRIPTS = REPO / "scripts/backup"
RETENTION = BACKUP_SCRIPTS / "ayaan-retention.sh"
RESTORE = BACKUP_SCRIPTS / "verify-isolated-db-restore.sh"
RESTORE_WRAPPER = BACKUP_SCRIPTS / "ayaan-restore-test.sh"
SPEC = importlib.util.spec_from_file_location("backup_generation_fixtures", REPO / "tests/backup-generation.test.py")
FIXTURES = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(FIXTURES)


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="ayaan-restore-retention-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.fixture = FIXTURES.BackupFixture(self.root)

    def generation(self, day):
        timestamp = f"2026-12-{day:02d}_12-00-00"
        manifest = self.fixture.make_generation(timestamp)
        paths = {"manifest": manifest, **self.fixture.artifacts}
        for path in paths.values():
            path.chmod(0o600)
        for path in [self.fixture.backup, *self.fixture.backup.iterdir()]:
            if path.is_dir():
                path.chmod(0o700)
        return {"timestamp": timestamp, "paths": paths}

    def assertPresent(self, generation):
        for path in generation["paths"].values():
            self.assertTrue(path.exists(), f"Generation component unexpectedly missing: {path.name}")

    def assertAbsent(self, generation):
        for path in generation["paths"].values():
            self.assertFalse(path.exists(), f"Pruned generation component remains: {path.name}")

    def assertNoSecrets(self, result):
        self.assertNotIn(FIXTURES.SECRET, result.stdout + result.stderr)

    def snapshot(self):
        result = {}
        for path in sorted(self.fixture.backup.rglob("*")):
            name = str(path.relative_to(self.fixture.backup))
            if path.is_symlink():
                result[name] = ("link", os.readlink(path))
            elif path.is_file():
                result[name] = ("file", path.stat().st_mode, path.read_bytes())
            else:
                result[name] = ("dir", path.stat().st_mode)
        return result


class RetentionTests(BackupTests):
    def run_retention(self, keep=3, dry="0", extra=None, script=RETENTION):
        arguments = ["bash", str(script), str(self.fixture.backup), str(keep), dry]
        if extra:
            arguments.extend(extra)
        result = subprocess.run(arguments, capture_output=True, text=True)
        self.assertNoSecrets(result)
        return result

    def test_prunes_only_oldest_verified_complete_generations(self):
        generations = [self.generation(day) for day in range(1, 7)]
        result = self.run_retention()
        self.assertEqual(result.returncode, 0, result.stderr)
        for generation in generations[:3]:
            self.assertAbsent(generation)
        for generation in generations[3:]:
            self.assertPresent(generation)

    def test_safety_floor_rejects_without_mutation(self):
        for day in range(1, 5):
            self.generation(day)
        before = self.snapshot()
        for keep in (0, 1, 2, "invalid", "3.0", "-1"):
            with self.subTest(keep=keep):
                self.assertNotEqual(self.run_retention(keep).returncode, 0)
                self.assertEqual(self.snapshot(), before)

    def test_tampered_newer_generation_is_preserved_and_never_counts_toward_floor(self):
        valid = [self.generation(day) for day in range(1, 4)]
        corrupt = self.generation(4)
        corrupt["paths"]["DATABASE_DUMP"].write_bytes(b"tampered dump\n")
        result = self.run_retention()
        self.assertEqual(result.returncode, 0, result.stderr)
        for generation in [*valid, corrupt]:
            self.assertPresent(generation)
        self.assertIn("3 verified complete generations", result.stdout)

    def test_missing_config_and_globals_do_not_count_or_get_pruned(self):
        valid = [self.generation(day) for day in range(1, 4)]
        broken = []
        for day, key in ((4, "CONFIG_BACKUP"), (5, "DATABASE_GLOBALS")):
            generation = self.generation(day)
            generation["paths"][key].unlink()
            broken.append(generation)
        before = self.snapshot()
        result = self.run_retention()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.snapshot(), before)
        for generation in valid:
            self.assertPresent(generation)
        for generation in broken:
            self.assertTrue(generation["paths"]["manifest"].exists())

    def test_interrupted_legacy_manual_and_orphan_files_are_preserved(self):
        valid = [self.generation(day) for day in range(1, 5)]
        backup = self.fixture.backup
        extra = [backup / "manifests/.backup_2026-12-05_12-00-00.manifest.abc123",
                 backup / "manifests/backup_2026-12-06_12-00-00.manifest",
                 backup / "database/ayaan_production_2026-12-07_12-00-00.dump",
                 backup / "database/manual-before-upgrade.dump",
                 backup / "config/operator-notes.txt"]
        for path in extra:
            path.write_text("BACKUP_STATUS=SUCCESS\n")
        before = {path: path.read_bytes() for path in extra}
        result = self.run_retention()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertAbsent(valid[0])
        for path, content in before.items():
            self.assertEqual(path.read_bytes(), content)

    def test_protection_markers_preserve_whole_generation(self):
        generations = [self.generation(day) for day in range(1, 7)]
        Path(str(generations[0]["paths"]["DATABASE_DUMP"]) + ".keep").touch()
        Path(str(generations[1]["paths"]["CONFIG_BACKUP"]) + ".protected").touch()
        (self.fixture.backup / ".protected_files").write_text(generations[2]["timestamp"] + "\n")
        before = self.snapshot()
        result = self.run_retention()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.snapshot(), before)

    def test_protection_list_accepts_exact_basename_relative_and_absolute_paths(self):
        generations = [self.generation(day) for day in range(1, 7)]
        (self.fixture.backup / ".protected_files").write_text("\n".join([
            "# Per-generation protection from any one component",
            generations[0]["paths"]["DATABASE_GLOBALS"].name,
            str(generations[1]["paths"]["MEDIA_BACKUP"].relative_to(self.fixture.backup)),
            str(generations[2]["paths"]["manifest"]),
        ]))
        result = self.run_retention()
        self.assertEqual(result.returncode, 0, result.stderr)
        for generation in generations:
            self.assertPresent(generation)

    def test_dry_run_flag_cannot_be_overridden_by_trailing_zero(self):
        for day in range(1, 5):
            self.generation(day)
        before = self.snapshot()
        for dry, extra in (("1", None), ("0", ["--dry-run"]), ("0", ["-n"])):
            with self.subTest(dry=dry, extra=extra):
                result = self.run_retention(dry=dry, extra=extra)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("[DRY RUN]", result.stdout)
                self.assertEqual(self.snapshot(), before)

    def test_missing_verifier_fails_closed(self):
        for day in range(1, 5):
            self.generation(day)
        copied = self.root / "scripts-without-helper/ayaan-retention.sh"
        copied.parent.mkdir()
        shutil.copy2(RETENTION, copied)
        before = self.snapshot()
        result = self.run_retention(script=copied)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("verifier is missing", result.stderr)
        self.assertEqual(self.snapshot(), before)

    def test_symlinked_artifact_is_never_counted_or_deleted(self):
        valid = [self.generation(day) for day in range(1, 4)]
        invalid = self.generation(4)
        artifact = invalid["paths"]["DATABASE_DUMP"]
        outside = self.root / "outside.dump"
        artifact.rename(outside)
        artifact.symlink_to(outside)
        before = self.snapshot()
        result = self.run_retention()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.snapshot(), before)
        for generation in valid:
            self.assertPresent(generation)
        self.assertTrue(outside.exists())

    def test_restore_shared_lock_blocks_retention_without_mutation(self):
        for day in range(1, 5):
            self.generation(day)
        before = self.snapshot()
        fd = os.open(self.fixture.backup, os.O_RDONLY | os.O_DIRECTORY)
        try:
            fcntl.flock(fd, fcntl.LOCK_SH)
            result = self.run_retention()
        finally:
            os.close(fd)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("backup lock", result.stderr)
        self.assertEqual(self.snapshot(), before)

    def test_invalid_dry_run_and_symlink_protection_list_fail_closed(self):
        for day in range(1, 5):
            self.generation(day)
        before = self.snapshot()
        self.assertNotEqual(self.run_retention(dry="false").returncode, 0)
        self.assertEqual(self.snapshot(), before)
        outside = self.root / "protection-list"
        outside.write_text("")
        (self.fixture.backup / ".protected_files").symlink_to(outside)
        before = self.snapshot()
        self.assertNotEqual(self.run_retention().returncode, 0)
        self.assertEqual(self.snapshot(), before)


PG_STUB = r'''
import hashlib, json, os
from pathlib import Path
import sys
command, args = Path(sys.argv[0]).name, sys.argv[1:]
state = Path(os.environ['STUB_STATE'])
def record(**extra):
    event = {'command': command, 'args': args, **extra}
    with (state / 'commands.jsonl').open('a') as output:
        output.write(json.dumps(event) + '\n')
if command == 'id':
    print('999' if args == ['-u', 'postgres'] else '0')
    raise SystemExit(0)
if command == 'runuser':
    record()
    if args[:3] != ['-u', 'postgres', '--']:
        raise SystemExit(90)
    os.environ['STUB_AS_POSTGRES'] = '1'
    os.execvp(args[3], args[3:])
if command == 'pg_restore':
    data = sys.stdin.buffer.read()
    dirs = list(Path(os.environ['TMPDIR']).glob('ayaan-restore.*'))
    record(stdin_size=len(data), stdin_sha256=hashlib.sha256(data).hexdigest(),
           stdin_mode=os.fstat(0).st_mode & 0o777,
           work_modes=[p.stat().st_mode & 0o777 for p in dirs],
           as_postgres=os.environ.get('STUB_AS_POSTGRES') == '1')
    if not data.startswith(b'PGDMP') or any(arg.endswith('.dump') for arg in args):
        raise SystemExit(91)
    if '--list' in args:
        raise SystemExit(int(os.environ.get('STUB_LIST_RC', '0')))
    required = ['--exit-on-error', '--single-transaction', '--no-owner', '--no-privileges']
    if any(flag not in args for flag in required):
        raise SystemExit(92)
    raise SystemExit(int(os.environ.get('STUB_RESTORE_RC', '0')))
if command == 'createdb':
    record()
    raise SystemExit(int(os.environ.get('STUB_CREATE_RC', '0')))
if command == 'dropdb':
    record()
    raise SystemExit(int(os.environ.get('STUB_DROP_RC', '0')))
if command == 'psql':
    record()
    if '-X' not in args or 'ON_ERROR_STOP=1' not in args:
        raise SystemExit(93)
    sql = args[args.index('-c') + 1]
    if 'SELECT oid FROM pg_database' in sql:
        count_file = state / 'identity-count'
        count = int(count_file.read_text()) + 1 if count_file.exists() else 1
        count_file.write_text(str(count))
        if os.environ.get('STUB_IDENTITY_FAIL') == '1':
            raise SystemExit(39)
        print('999' if count > 1 and os.environ.get('STUB_CHANGED_IDENTITY') == '1' else '123')
    elif 'information_schema.tables' in sql:
        if os.environ.get('STUB_SQL_FAIL') == '1':
            raise SystemExit(29)
        print(os.environ.get('STUB_TABLES', '64'))
    elif 'FROM products' in sql:
        print(os.environ.get('STUB_ORPHANS', '0'))
    else:
        raise SystemExit(94)
    raise SystemExit(0)
record()
raise SystemExit(95)
'''


class RestoreTests(BackupTests):
    def setUp(self):
        super().setUp()
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.state = self.root / "state"
        self.state.mkdir()
        self.scratch = self.root / "scratch"
        self.scratch.mkdir(mode=0o700)
        common = self.bin / "postgres-stub.py"
        common.write_text(f"#!{sys.executable}\n" + PG_STUB)
        common.chmod(0o700)
        for command in ("id", "runuser", "pg_restore", "createdb", "psql", "dropdb", "tar"):
            (self.bin / command).symlink_to(common)

    def events(self, command=None):
        path = self.state / "commands.jsonl"
        events = [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
        return events if command is None else [event for event in events if event["command"] == command]

    def run_restore(self, manifest=None, positional=None, extra_env=None, script=RESTORE):
        env = os.environ.copy()
        for key in list(env):
            if key.startswith("PG") or key.startswith("STUB_") or key in ("BACKUP_MANIFEST", "BACKUP_ROOT", "MIN_TABLES"):
                env.pop(key)
        env.update({"PATH": str(self.bin) + os.pathsep + os.environ["PATH"],
                    "STUB_STATE": str(self.state), "TMPDIR": str(self.scratch),
                    "BACKUP_ROOT": str(self.fixture.backup),
                    "LOG_FILE": str(self.root / "restore.log")})
        if manifest is not None:
            env["BACKUP_MANIFEST"] = str(manifest)
        if extra_env:
            env.update(extra_env)
        arguments = ["bash", str(script)]
        if positional is not None:
            arguments.append(str(positional))
        result = subprocess.run(arguments, env=env, capture_output=True, text=True, timeout=20)
        self.assertNoSecrets(result)
        self.assertEqual(list(self.scratch.iterdir()), [], "Restore scratch directory was not cleaned")
        return result

    def test_root_private_dump_is_piped_to_postgres_and_own_database_is_removed(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("RESTORE VERIFICATION PASSED", result.stdout)
        restores = self.events("pg_restore")
        self.assertEqual(len(restores), 2)
        expected_hash = hashlib.sha256(generation["paths"]["DATABASE_DUMP"].read_bytes()).hexdigest()
        for event in restores:
            self.assertEqual(event["stdin_sha256"], expected_hash)
            self.assertEqual(event["stdin_mode"], 0o600)
            self.assertEqual(event["work_modes"], [0o700])
        self.assertTrue(restores[1]["as_postgres"])
        self.assertEqual(len(self.events("createdb")), 1)
        self.assertEqual(len(self.events("dropdb")), 1)
        database = self.events("createdb")[0]["args"][-1]
        self.assertRegex(database, r"^ayaan_restore_test_\d{8}_\d{6}_\d+_[0-9a-f]{8}$")
        self.assertEqual(self.events("dropdb")[0]["args"][-1], database)
        self.assertEqual(generation["paths"]["DATABASE_DUMP"].stat().st_mode & 0o777, 0o600)
        self.assertEqual((self.root / "restore.log").stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.events("tar"), [], "Restore must inspect, never unpack, backup archives")
        self.assertPresent(generation)

    def test_latest_selects_one_valid_generation_without_mixing_newer_broken_files(self):
        valid = self.generation(1)
        valid["paths"]["DATABASE_DUMP"].write_bytes(b"PGDMP uniquely identified older valid generation\n")
        self.fixture.refresh_hash("DATABASE_DUMP")
        self.fixture.write_manifest()
        broken = self.generation(2)
        broken["paths"]["CONFIG_BACKUP"].unlink()
        self.fixture.make_generation("2026-12-03_12-00-00").rename(
            self.fixture.backup / "manifests/.backup_2026-12-03_12-00-00.manifest.partial")
        result = self.run_restore()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Verified generation " + valid["timestamp"], result.stdout)
        self.assertNotIn("Verified generation " + broken["timestamp"], result.stdout)
        self.assertEqual(self.events("pg_restore")[1]["stdin_sha256"],
                         hashlib.sha256(valid["paths"]["DATABASE_DUMP"].read_bytes()).hexdigest())

    def test_explicit_missing_config_or_globals_fails_before_any_database_creation(self):
        self.generation(1)
        for day, key in ((2, "CONFIG_BACKUP"), (3, "DATABASE_GLOBALS")):
            with self.subTest(component=key):
                generation = self.generation(day)
                generation["paths"][key].unlink()
                result = self.run_restore(generation["paths"]["manifest"])
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(self.events(), [])

    def test_tampered_dump_is_rejected_before_any_postgres_commands(self):
        generation = self.generation(1)
        generation["paths"]["DATABASE_DUMP"].write_bytes(b"PGDMP changed\n")
        result = self.run_restore(generation["paths"]["manifest"])
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.events(), [])

    def test_legacy_manifest_and_shell_substitution_are_never_executed(self):
        generation = self.generation(1)
        marker = self.root / "must-not-exist"
        generation["paths"]["manifest"].write_text(
            f"MANIFEST_VERSION=2.0\nBACKUP_STATUS=$(touch {marker})\n")
        result = self.run_restore(generation["paths"]["manifest"])
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(marker.exists())
        self.assertEqual(self.events(), [])

    def test_legacy_positional_dump_requires_verified_matching_manifest(self):
        generation = self.generation(1)
        result = self.run_restore(positional=generation["paths"]["DATABASE_DUMP"])
        self.assertEqual(result.returncode, 0, result.stderr)
        generation["paths"]["manifest"].unlink()
        count = len(self.events("createdb"))
        result = self.run_restore(positional=generation["paths"]["DATABASE_DUMP"])
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(len(self.events("createdb")), count)

    def test_backup_manifest_variable_rejects_dump_paths_instead_of_remapping_them(self):
        generation = self.generation(1)
        outside_dump = self.root / generation["paths"]["DATABASE_DUMP"].name
        outside_dump.write_bytes(b"PGDMP unrelated file\n")
        for provided in (outside_dump, generation["paths"]["DATABASE_DUMP"]):
            with self.subTest(provided=provided.name):
                result = self.run_restore(manifest=provided)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("BACKUP_MANIFEST must identify a published manifest", result.stderr)
                self.assertEqual(self.events(), [])

    def test_conflicting_explicit_generation_and_positional_dump_fail(self):
        one, two = self.generation(1), self.generation(2)
        result = self.run_restore(one["paths"]["manifest"], two["paths"]["DATABASE_DUMP"])
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.events(), [])

    def test_failed_restore_preserves_status_and_cleans_only_owned_database(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={"STUB_RESTORE_RC": "42"})
        self.assertEqual(result.returncode, 42, result.stderr)
        self.assertEqual(len(self.events("dropdb")), 1)
        self.assertNotIn("RESTORE VERIFICATION PASSED", result.stdout)

    def test_cleanup_failure_never_masks_original_restore_error(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={
            "STUB_RESTORE_RC": "42", "STUB_DROP_RC": "31",
        })
        self.assertEqual(result.returncode, 42, result.stderr)
        self.assertEqual(len(self.events("dropdb")), 1)
        self.assertNotIn("RESTORE VERIFICATION PASSED", result.stdout)

    def test_invalid_custom_dump_structure_fails_before_database_creation(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={"STUB_LIST_RC": "41"})
        self.assertEqual(result.returncode, 41, result.stderr)
        self.assertEqual(self.events("createdb"), [])
        self.assertEqual(self.events("dropdb"), [])

    def test_failed_database_creation_never_attempts_a_drop(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={"STUB_CREATE_RC": "38"})
        self.assertEqual(result.returncode, 38, result.stderr)
        self.assertEqual(self.events("dropdb"), [])

    def test_replaced_database_identity_prevents_cleanup_and_success_report(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={"STUB_CHANGED_IDENTITY": "1"})
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.events("dropdb"), [])
        self.assertIn("identity or ownership changed", result.stderr)
        self.assertNotIn("RESTORE VERIFICATION PASSED", result.stdout)

    def test_failed_ownership_query_never_drops_an_unidentified_database(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={"STUB_IDENTITY_FAIL": "1"})
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.events("dropdb"), [])
        self.assertIn("ownership could not be verified", result.stderr)

    def test_cleanup_failure_turns_success_into_failure(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={"STUB_DROP_RC": "31"})
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("RESTORE VERIFICATION PASSED", result.stdout)

    def test_sql_error_is_fatal_and_owned_database_is_cleaned(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={"STUB_SQL_FAIL": "1"})
        self.assertEqual(result.returncode, 29, result.stderr)
        self.assertEqual(len(self.events("dropdb")), 1)

    def test_orphans_or_insufficient_tables_fail_verification(self):
        generation = self.generation(1)
        for extra in ({"STUB_TABLES": "59"}, {"STUB_ORPHANS": "2"}):
            with self.subTest(extra=extra):
                result = self.run_restore(generation["paths"]["manifest"], extra_env=extra)
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn("RESTORE VERIFICATION PASSED", result.stdout)
        self.assertEqual(len(self.events("dropdb")), 2)

    def test_full_restore_entry_point_uses_same_generation_contract(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], script=RESTORE_WRAPPER)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("RESTORE VERIFICATION PASSED", result.stdout)
        self.assertEqual(len(self.events("createdb")), 1)

    def test_missing_verifier_fails_closed_before_database_creation(self):
        self.generation(1)
        copied = self.root / "scripts-without-helper/verify-isolated-db-restore.sh"
        copied.parent.mkdir()
        shutil.copy2(RESTORE, copied)
        result = self.run_restore(script=copied)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.events(), [])

    def test_explicit_remote_connection_preserves_safe_argument_boundaries(self):
        generation = self.generation(1)
        result = self.run_restore(generation["paths"]["manifest"], extra_env={
            "PGHOST": "127.0.0.1", "PGPORT": "5432", "PGUSER": "ci_user", "PGDATABASE": "do_not_use",
        })
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.events("runuser"), [])
        self.assertIn("ci_user", self.events("createdb")[0]["args"])
        self.assertNotIn("do_not_use", str(self.events()))


if __name__ == "__main__":
    unittest.main()
