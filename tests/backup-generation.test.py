#!/usr/bin/env python3
"""Adversarial coverage tests and actual Bash-producer tests using safe stubs."""

import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest


REPO = Path(__file__).resolve().parents[1]
HELPER = REPO / "scripts/backup/verify-backup-generation.py"
PRODUCER = REPO / "scripts/backup/ayaan-backup.sh"
SHA = "7" * 40
RELEASE = "release_20261206_120000_" + SHA[:7]
SECRET = "fixture-value-that-must-never-appear-in-output"


class BackupFixture:
    """Reusable real source/config/archive fixture for the other backup suites."""

    def __init__(self, root, local_env=True, backend_fallback=False):
        self.root = Path(root).resolve()
        self.app = self.root / "app"
        self.shared = self.app / "shared"
        self.storage = self.shared / "storage/app"
        self.release = self.app / "releases" / RELEASE
        self.backup = self.root / "backups"
        self.stage = self.root / "config-stage"
        (self.release / "backend").mkdir(parents=True)
        for name in ("public", "private"):
            (self.storage / name).mkdir(parents=True)
            (self.storage / name / "sample.txt").write_text(name + " fixture\n")
        backend_name = ".env" if backend_fallback else "backend.env"
        (self.shared / backend_name).write_text("APP_KEY=" + SECRET + "\n")
        (self.shared / ".env.production").write_text("INTERNAL_API_SECRET=" + SECRET + "\n")
        (self.release / "backend/storage").symlink_to(self.shared / "storage")
        (self.release / "backend/.env").symlink_to(self.shared / backend_name)
        (self.release / ".env.production").symlink_to(self.shared / ".env.production")
        if local_env:
            (self.shared / ".env.local").write_text("INTERNAL_API_SECRET=" + SECRET + "\n")
            (self.release / ".env.local").symlink_to(self.shared / ".env.local")
        self.metadata = {"release_id": RELEASE, "commit_sha": SHA,
                         "frontend_sha": SHA, "backend_sha": SHA}
        (self.release / "RELEASE_METADATA.json").write_text(json.dumps(self.metadata))
        (self.app / "current").symlink_to(self.release)
        for name in ("database", "media", "config", "manifests"):
            (self.backup / name).mkdir(parents=True)

    def source_args(self):
        return ["--app-root", str(self.app), "--shared-root", str(self.shared),
                "--current-root", str(self.app / "current"), "--storage-app-dir", str(self.storage)]

    def cli(self, command, *arguments):
        return subprocess.run([sys.executable, str(HELPER), command, *map(str, arguments)],
                              capture_output=True, text=True)

    def stage_config(self):
        result = self.cli("stage-config", *self.source_args(), "--destination", self.stage)
        if result.returncode:
            raise AssertionError(result.stderr)
        return json.loads(result.stdout)

    def make_generation(self, timestamp="2026-12-06_12-00-00"):
        if not self.stage.exists():
            self.stage_config()
        self.timestamp = timestamp
        self.manifest = self.backup / "manifests" / f"backup_{timestamp}.manifest"
        self.artifacts = {
            "DATABASE_DUMP": self.backup / "database" / f"ayaan_production_{timestamp}.dump",
            "DATABASE_GLOBALS": self.backup / "database" / f"ayaan_globals_{timestamp}.sql",
            "MEDIA_BACKUP": self.backup / "media" / f"ayaan_media_{timestamp}.tar.gz",
            "CONFIG_BACKUP": self.backup / "config" / f"ayaan_config_{timestamp}.tar.gz",
        }
        self.artifacts["DATABASE_DUMP"].write_bytes(b"PGDMP fixture\n")
        self.artifacts["DATABASE_GLOBALS"].write_text("-- fixture globals\n")
        with tarfile.open(self.artifacts["MEDIA_BACKUP"], "w:gz") as archive:
            for name in ("public", "private"):
                archive.add(self.storage / name, arcname=name)
        with tarfile.open(self.artifacts["CONFIG_BACKUP"], "w:gz") as archive:
            archive.add(self.stage, arcname=".")
        self.fields = {
            "MANIFEST_VERSION": "2.1", "BACKUP_TIMESTAMP": timestamp,
            "APPLICATION_RELEASE_ID": RELEASE, "APPLICATION_GIT_SHA": SHA,
            "PUBLIC_MEDIA_FILE_COUNT": str(sum(p.is_file() for p in (self.storage / "public").rglob("*"))),
            "PRIVATE_STORAGE_FILE_COUNT": str(sum(p.is_file() for p in (self.storage / "private").rglob("*"))),
            "BACKUP_STATUS": "SUCCESS",
        }
        self.fields["MEDIA_FILE_COUNT"] = str(int(self.fields["PUBLIC_MEDIA_FILE_COUNT"]) +
                                               int(self.fields["PRIVATE_STORAGE_FILE_COUNT"]))
        for key in self.artifacts:
            self.refresh_hash(key)
        self.write_manifest()
        return self.manifest

    def refresh_hash(self, key):
        path = self.artifacts[key]
        self.fields[key + "_PATH"] = str(path)
        self.fields[key + "_SIZE"] = str(path.stat().st_size)
        self.fields[key + "_SHA256"] = hashlib.sha256(path.read_bytes()).hexdigest()

    def write_manifest(self):
        self.manifest.write_text("".join(f"{key}={value}\n" for key, value in self.fields.items()))

    def verify(self):
        return self.cli("generation", "--backup-root", self.backup, "--manifest", self.manifest)


class FixtureTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="ayaan-backup-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.fixture = BackupFixture(self.root)

    def assertPass(self, result):
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn(SECRET, result.stdout + result.stderr)
        return json.loads(result.stdout)

    def assertFail(self, result):
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertNotIn(SECRET, result.stdout + result.stderr)
        self.assertEqual(result.stdout, "")


class SourceTests(FixtureTests):
    def test_sources_and_stage_are_canonical_private_and_secret_free(self):
        f = self.fixture
        plan = self.assertPass(f.cli("sources", *f.source_args()))
        self.assertEqual(plan["private_dir"], str(f.storage / "private"))
        self.assertEqual(f.stage_config(), plan)
        for name in ("env/backend.env", "env/storefront.env.production", "env/storefront.env.local",
                     "release/RELEASE_METADATA.json", "release/source-coverage.json"):
            self.assertEqual((f.stage / name).stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.assertPass(f.cli("config", "--directory", f.stage)), plan)

    def test_optional_local_environment_absent_and_backend_fallback(self):
        f = BackupFixture(self.root / "fallback", local_env=False, backend_fallback=True)
        plan = f.stage_config()
        self.assertIsNone(plan["local_env"])
        self.assertEqual(plan["backend_env"], str(f.shared / ".env"))
        self.assertFalse((f.stage / "env/storefront.env.local").exists())

    def test_missing_required_sources_fail(self):
        for name in ("private", "backend", "frontend", "metadata"):
            with self.subTest(name=name):
                f = BackupFixture(self.root / name)
                path = {"private": f.storage / "private", "backend": f.shared / "backend.env",
                        "frontend": f.shared / ".env.production", "metadata": f.release / "RELEASE_METADATA.json"}[name]
                shutil.rmtree(path) if path.is_dir() else path.unlink()
                self.assertFail(f.cli("sources", *f.source_args()))

    def test_empty_required_environment_fails(self):
        (self.fixture.shared / "backend.env").write_text("")
        self.assertFail(self.fixture.cli("sources", *self.fixture.source_args()))

    def test_stale_or_non_symlink_active_environment_fails(self):
        f = self.fixture
        (f.release / "backend/.env").unlink()
        (f.release / "backend/.env").write_text("STALE=1")
        self.assertFail(f.cli("sources", *f.source_args()))

    def test_storage_symlink_to_legacy_directory_fails(self):
        f = self.fixture
        legacy = f.app / "backend/storage"
        legacy.mkdir(parents=True)
        (f.release / "backend/storage").unlink()
        (f.release / "backend/storage").symlink_to(legacy)
        self.assertFail(f.cli("sources", *f.source_args()))

    def test_current_outside_releases_fails(self):
        f = self.fixture
        (f.app / "current").unlink()
        (f.app / "current").symlink_to(self.root)
        self.assertFail(f.cli("sources", *f.source_args()))

    def test_conflicting_release_component_sha_fails(self):
        f = self.fixture
        f.metadata["backend_sha"] = "8" * 40
        (f.release / "RELEASE_METADATA.json").write_text(json.dumps(f.metadata))
        self.assertFail(f.cli("sources", *f.source_args()))

    def test_optional_environment_link_must_be_present_when_shared_file_exists(self):
        f = self.fixture
        (f.release / ".env.local").unlink()
        self.assertFail(f.cli("sources", *f.source_args()))

    def test_staging_rejects_symlink_destination_without_touching_target(self):
        f = self.fixture
        f.stage.mkdir()
        outside = self.root / "outside"
        outside.mkdir()
        (f.stage / "env").symlink_to(outside)
        self.assertFail(f.cli("stage-config", *f.source_args(), "--destination", f.stage))
        self.assertEqual(list(outside.iterdir()), [])

    def test_restored_config_requires_active_optional_env_and_metadata_parity(self):
        f = self.fixture
        f.stage_config()
        (f.stage / "env/storefront.env.local").unlink()
        self.assertFail(f.cli("config", "--directory", f.stage))


class GenerationTests(FixtureTests):
    def setUp(self):
        super().setUp()
        self.fixture.make_generation()

    def rewrite_archive(self, key, entries):
        f = self.fixture
        with tarfile.open(f.artifacts[key], "w:gz") as archive:
            for name, value in entries:
                member = tarfile.TarInfo(name)
                if value is None:
                    member.type = tarfile.DIRTYPE
                    archive.addfile(member)
                else:
                    member.size = len(value)
                    archive.addfile(member, io.BytesIO(value))
        f.refresh_hash(key)
        f.write_manifest()

    def test_valid_generation_and_temporary_manifest(self):
        f = self.fixture
        result = self.assertPass(f.verify())
        self.assertEqual(result["commit_sha"], SHA)
        self.assertEqual(result["database_globals"], str(f.artifacts["DATABASE_GLOBALS"]))
        temporary = f.manifest.with_name("." + f.manifest.name + ".abcdef")
        f.manifest.rename(temporary)
        f.manifest = temporary
        self.assertPass(f.verify())

    def test_missing_components_fail(self):
        for key in ("DATABASE_GLOBALS", "MEDIA_BACKUP", "CONFIG_BACKUP"):
            with self.subTest(key=key):
                f = BackupFixture(self.root / key)
                f.make_generation()
                f.artifacts[key].unlink()
                self.assertFail(f.verify())

    def test_tampered_artifact_or_size_fails(self):
        f = self.fixture
        f.artifacts["DATABASE_DUMP"].write_bytes(b"tampered fixture")
        self.assertFail(f.verify())
        f.refresh_hash("DATABASE_DUMP")
        f.fields["DATABASE_DUMP_SIZE"] = "1"
        f.write_manifest()
        self.assertFail(f.verify())

    def test_legacy_or_unsuccessful_manifest_is_not_verified(self):
        f = self.fixture
        for key, value in (("MANIFEST_VERSION", "2.0"), ("BACKUP_STATUS", "FAILED")):
            original = f.fields[key]
            f.fields[key] = value
            f.write_manifest()
            self.assertFail(f.verify())
            f.fields[key] = original

    def test_duplicate_manifest_field_and_shell_payload_are_never_executed(self):
        f = self.fixture
        with f.manifest.open("a") as file:
            file.write("BACKUP_STATUS=SUCCESS\n")
        self.assertFail(f.verify())
        marker = self.root / "must-not-exist"
        f.fields["DATABASE_DUMP_PATH"] = f"$(touch {marker})"
        f.write_manifest()
        self.assertFail(f.verify())
        self.assertFalse(marker.exists())

    def test_symlink_artifact_and_intermediate_directory_fail(self):
        f = self.fixture
        path = f.artifacts["DATABASE_DUMP"]
        outside = self.root / "outside.dump"
        path.rename(outside)
        path.symlink_to(outside)
        self.assertFail(f.verify())
        path.unlink()
        outside.rename(path)
        (f.backup / "database").rename(f.backup / "database-real")
        (f.backup / "database").symlink_to(f.backup / "database-real")
        self.assertFail(f.verify())

    def test_manifest_symlink_wrong_name_or_cross_generation_path_fails(self):
        f = self.fixture
        real = f.manifest.with_name("saved")
        f.manifest.rename(real)
        f.manifest.symlink_to(real)
        self.assertFail(f.verify())
        f.manifest.unlink()
        real.rename(f.manifest)
        f.fields["DATABASE_DUMP_PATH"] = str(f.backup / "database/other.dump")
        f.write_manifest()
        self.assertFail(f.verify())

    def test_missing_private_root_and_media_count_mismatch_fail(self):
        self.fixture.fields["PRIVATE_STORAGE_FILE_COUNT"] = "999"
        self.fixture.write_manifest()
        self.assertFail(self.fixture.verify())
        self.rewrite_archive("MEDIA_BACKUP", [("public", None), ("public/sample.txt", b"data")])
        self.assertFail(self.fixture.verify())

    def test_hard_linked_artifact_is_rejected(self):
        f = self.fixture
        os.link(f.artifacts["DATABASE_GLOBALS"], self.root / "shared-globals.sql")
        self.assertFail(f.verify())

    def test_media_symlink_cannot_substitute_for_private_data(self):
        f = self.fixture
        (f.storage / "private/sample.txt").unlink()
        (f.storage / "private/sample.txt").symlink_to(self.root / "outside-secret")
        with tarfile.open(f.artifacts["MEDIA_BACKUP"], "w:gz") as archive:
            for name in ("public", "private"):
                archive.add(f.storage / name, arcname=name)
        f.refresh_hash("MEDIA_BACKUP")
        f.write_manifest()
        self.assertFail(f.verify())

    def test_empty_both_storage_roots_are_valid(self):
        f = BackupFixture(self.root / "empty")
        for name in ("public", "private"):
            (f.storage / name / "sample.txt").unlink()
        f.make_generation()
        self.assertPass(f.verify())

    def test_tar_traversal_and_duplicate_members_fail(self):
        for entries in ([('public', None), ('private', None), ('../outside', b'x')],
                        [('public', None), ('private', None), ('public/same', b'a'), ('public/same', b'b')]):
            self.rewrite_archive("MEDIA_BACKUP", entries)
            self.assertFail(self.fixture.verify())

    def test_configuration_cannot_omit_environment_or_claim_other_release(self):
        f = self.fixture
        (f.stage / "env/backend.env").unlink()
        with tarfile.open(f.artifacts["CONFIG_BACKUP"], "w:gz") as archive:
            archive.add(f.stage, arcname=".")
        f.refresh_hash("CONFIG_BACKUP")
        f.write_manifest()
        self.assertFail(f.verify())

    def test_metadata_identity_and_duplicate_coverage_fields_are_rejected(self):
        f = self.fixture
        metadata = dict(f.metadata, release_id="release_other")
        (f.stage / "release/RELEASE_METADATA.json").write_text(json.dumps(metadata))
        self.assertFail(f.cli("config", "--directory", f.stage))
        (f.stage / "release/RELEASE_METADATA.json").write_text(json.dumps(f.metadata))
        coverage = f.stage / "release/source-coverage.json"
        text = coverage.read_text().rstrip()
        coverage.write_text(text[:-1] + ',"commit_sha":"' + SHA + '"}')
        self.assertFail(f.cli("config", "--directory", f.stage))

    def test_operational_symlinks_are_preserved_but_cannot_redirect_members(self):
        f = self.fixture
        enabled = f.stage / "nginx/sites-enabled"
        enabled.mkdir(parents=True)
        (enabled / "ayaan.conf").symlink_to("/etc/nginx/sites-available/ayaan.conf")
        with tarfile.open(f.artifacts["CONFIG_BACKUP"], "w:gz") as archive:
            archive.add(f.stage, arcname=".")
        f.refresh_hash("CONFIG_BACKUP")
        f.write_manifest()
        self.assertPass(f.verify())
        self.rewrite_archive("CONFIG_BACKUP", [("nginx/alias", b"file"), ("nginx/alias/child", b"bad")])
        self.assertFail(f.verify())


class ProducerTests(FixtureTests):
    def setUp(self):
        super().setUp()
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.script_dir = self.root / "scripts"
        self.script_dir.mkdir()
        shutil.copy(PRODUCER, self.script_dir / PRODUCER.name)
        shutil.copy(HELPER, self.script_dir / HELPER.name)
        self.calls = self.root / "calls.log"
        self.stub("pg_dump", 'printf "pg_dump\\n" >> "$TEST_CALLS"\nprintf "PGDMP fixture\\n"\n')
        self.stub("pg_dumpall", 'printf "globals\\n" >> "$TEST_CALLS"\nprintf "%s\\n" "-- fixture globals"\n')
        self.stub("pg_restore", 'printf "pg_restore\\n" >> "$TEST_CALLS"\nexit "${TEST_PG_RESTORE_EXIT:-0}"\n')
        self.stub("psql", 'printf "16.16\\n"\n')
        self.stub("redis-cli", "exit 1\n")
        for name in ("ufw", "crontab", "dpkg"):
            self.stub(name, "exit 0\n")
        retention = self.script_dir / "ayaan-retention.sh"
        retention.write_text('#!/usr/bin/env bash\nprintf "retention\\n" >> "$TEST_CALLS"\n')
        retention.chmod(0o755)
        f = self.fixture
        self.env = dict(os.environ, PATH=str(self.bin) + os.pathsep + os.environ["PATH"],
                        APP_ROOT=str(f.app), SHARED_ROOT=str(f.shared), CURRENT_ROOT=str(f.app / "current"),
                        STORAGE_APP_DIR=str(f.storage), BACKUP_ROOT=str(f.backup),
                        LOG_FILE=str(self.root / "backup.log"), LOCK_FILE=str(self.root / "backup.lock"),
                        PGHOST="fixture.invalid", PGPORT="1", PGUSER="fixture", DB_NAME="ayaan_fixture",
                        MIN_DISK_FREE_MB="0", TEST_CALLS=str(self.calls), DRY_RUN_RETENTION="1")
        self.env.pop("PGPASSWORD", None)

    def stub(self, name, body):
        path = self.bin / name
        path.write_text("#!/usr/bin/env bash\nset -eu\n" + body)
        path.chmod(0o755)

    def run_producer(self):
        result = subprocess.run(["bash", str(self.script_dir / PRODUCER.name)], env=self.env,
                                capture_output=True, text=True, timeout=20)
        self.assertNotIn(SECRET, result.stdout + result.stderr)
        return result

    def test_actual_producer_publishes_one_fully_verified_generation(self):
        result = self.run_producer()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        manifests = list((self.fixture.backup / "manifests").glob("backup_*.manifest"))
        self.assertEqual(len(manifests), 1)
        self.assertPass(self.fixture.cli("generation", "--backup-root", self.fixture.backup,
                                        "--manifest", manifests[0]))
        self.assertIn("retention", self.calls.read_text())
        self.assertEqual(manifests[0].stat().st_mode & 0o777, 0o600)
        self.assertEqual(list((self.fixture.backup / "manifests").glob(".*.manifest.*")), [])

    def test_missing_private_stops_before_dump_and_retention(self):
        shutil.rmtree(self.fixture.storage / "private")
        self.assertNotEqual(self.run_producer().returncode, 0)
        self.assertFalse(self.calls.exists())
        self.assertEqual(list((self.fixture.backup / "database").iterdir()), [])

    def test_root_local_socket_branch_uses_argument_safe_runuser(self):
        self.env.update(PGHOST="", PGPORT="", PGUSER="postgres")
        self.stub("id", 'if [[ "${2:-}" == "postgres" ]]; then printf "113\\n"; else printf "0\\n"; fi\n')
        self.stub("runuser", '[[ "$1" == "-u" && "$2" == "postgres" && "$3" == "--" ]]\n'
                  'printf "runuser\\n" >> "$TEST_CALLS"\nshift 3\nexec "$@"\n')
        result = self.run_producer()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.calls.read_text().splitlines().count("runuser"), 3)

    def test_invalid_database_identifier_stops_before_dump(self):
        marker = self.root / "must-not-exist"
        self.env["DB_NAME"] = f"fixture; touch {marker}"
        self.assertNotEqual(self.run_producer().returncode, 0)
        self.assertFalse(marker.exists())
        self.assertFalse(self.calls.exists())

    def test_connection_argument_is_not_evaluated_as_shell_code(self):
        marker = self.root / "must-not-exist"
        self.env["PGHOST"] = f"fixture.invalid; touch {marker} #"
        result = self.run_producer()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertFalse(marker.exists())

    def test_structural_dump_failure_does_not_publish_success(self):
        self.env["TEST_PG_RESTORE_EXIT"] = "42"
        self.assertNotEqual(self.run_producer().returncode, 0)
        self.assertEqual(list((self.fixture.backup / "manifests").iterdir()), [])
        self.assertNotIn("retention", self.calls.read_text())

    def test_archive_omitting_private_cannot_publish_success(self):
        real_tar = shutil.which("tar")
        self.stub("tar", 'if [[ "$1" == "-czf" && "${@: -1}" == "private" ]]; then\n'
                  f'  exec "{real_tar}" "${{@:1:$#-1}}"\nfi\nexec "{real_tar}" "$@"\n')
        self.assertNotEqual(self.run_producer().returncode, 0)
        self.assertEqual(list((self.fixture.backup / "manifests").iterdir()), [])
        self.assertNotIn("retention", self.calls.read_text())

    def test_backup_directory_symlink_is_rejected_before_any_dump(self):
        database = self.fixture.backup / "database"
        database.rmdir()
        outside = self.root / "outside"
        outside.mkdir()
        database.symlink_to(outside)
        self.assertNotEqual(self.run_producer().returncode, 0)
        self.assertFalse(self.calls.exists())
        self.assertEqual(list(outside.iterdir()), [])

    def test_release_switch_during_dump_cannot_publish_mixed_generation(self):
        f = self.fixture
        replacement = f.release.with_name("release_20261206_130000_8888888")
        shutil.copytree(f.release, replacement, symlinks=True)
        metadata = {"release_id": replacement.name, "commit_sha": "8" * 40}
        (replacement / "RELEASE_METADATA.json").write_text(json.dumps(metadata))
        self.env["TEST_NEW_RELEASE"] = str(replacement)
        self.stub("pg_dump", 'rm "$CURRENT_ROOT"\nln -s "$TEST_NEW_RELEASE" "$CURRENT_ROOT"\n'
                  'printf "pg_dump\\n" >> "$TEST_CALLS"\nprintf "PGDMP fixture\\n"\n')
        self.assertNotEqual(self.run_producer().returncode, 0)
        self.assertEqual(list((f.backup / "manifests").iterdir()), [])
        self.assertNotIn("retention", self.calls.read_text())


if __name__ == "__main__":
    unittest.main()
