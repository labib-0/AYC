#!/usr/bin/env bash
# Actual PostgreSQL integration, intended for a disposable CI PostgreSQL service.
# No PostgreSQL commands are stubbed. No existing database is overwritten.
set -euo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
: "${PGHOST:?Set PGHOST to the disposable PostgreSQL integration service}"
: "${PGUSER:?Set PGUSER to the integration service database role}"
PGPORT="${PGPORT:-5432}"
export PGHOST PGPORT PGUSER
export PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-10}"
unset PGDATABASE PGSERVICE PGSERVICEFILE
for command in python3 psql createdb dropdb pg_dump pg_dumpall pg_restore tar gzip flock; do
    command -v "$command" >/dev/null 2>&1 || { printf 'Required integration command is missing: %s\n' "$command" >&2; exit 1; }
done
PG_FLAGS=(-h "$PGHOST" -p "$PGPORT" -U "$PGUSER" --no-password)
FIXTURE_DB="ayaan_backup_integration_$(date -u +'%Y%m%d_%H%M%S')_$$_$(python3 -c 'import secrets; print(secrets.token_hex(4))')"
[[ "$FIXTURE_DB" =~ ^ayaan_backup_integration_[0-9]{8}_[0-9]{6}_[0-9]+_[0-9a-f]{8}$ ]] || exit 1
WORK_DIR=""
DB_CREATED=0
OWNED_DB_OID=""
INTEGRATION_PASSED=0
database_identity() {
    psql "${PG_FLAGS[@]}" -X -v ON_ERROR_STOP=1 -qAt -d postgres \
        -c "SELECT oid FROM pg_database WHERE datname = '${FIXTURE_DB}' AND pg_get_userbyid(datdba) = current_user;"
}
cleanup() {
    local rc=$? cleanup_failed=0 current_oid=""
    trap - EXIT INT TERM
    set +e
    if [ "$DB_CREATED" -eq 1 ]; then
        if [[ "$OWNED_DB_OID" =~ ^[0-9]+$ ]]; then
            current_oid=$(database_identity 2>/dev/null)
            if [ "$current_oid" = "$OWNED_DB_OID" ]; then
                dropdb "${PG_FLAGS[@]}" --if-exists -- "$FIXTURE_DB" || cleanup_failed=1
            else
                printf 'Integration cleanup refused: fixture database identity or ownership changed.\n' >&2
                cleanup_failed=1
            fi
        else
            printf 'Integration cleanup refused: fixture database ownership could not be verified.\n' >&2
            cleanup_failed=1
        fi
    fi
    [ -z "$WORK_DIR" ] || rm -rf -- "$WORK_DIR" || cleanup_failed=1
    if [ "$rc" -eq 0 ] && [ "$cleanup_failed" -ne 0 ]; then rc=1; fi
    if [ "$rc" -eq 0 ] && [ "$INTEGRATION_PASSED" -eq 1 ]; then
        printf 'REAL POSTGRESQL BACKUP/RESTORE INTEGRATION PASSED: complete generation, 60 restored tables, isolated databases cleaned.\n'
    fi
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
WORK_DIR=$(mktemp -d "${TMPDIR:-/tmp}/ayaan-backup-postgresql.XXXXXXXX")
chmod 700 "$WORK_DIR"
createdb "${PG_FLAGS[@]}" --maintenance-db=postgres -- "$FIXTURE_DB"
DB_CREATED=1
OWNED_DB_OID=$(database_identity)
[[ "$OWNED_DB_OID" =~ ^[0-9]+$ ]] || { printf 'Could not verify ownership of new integration database.\n' >&2; exit 1; }
psql "${PG_FLAGS[@]}" -X -v ON_ERROR_STOP=1 -d "$FIXTURE_DB" <<'SQL'
CREATE TABLE brands (id bigint PRIMARY KEY, name text NOT NULL);
CREATE TABLE users (id bigint PRIMARY KEY, email text NOT NULL);
CREATE TABLE products (id bigint PRIMARY KEY, brand_id bigint REFERENCES brands(id), name text NOT NULL);
CREATE TABLE orders (id bigint PRIMARY KEY, user_id bigint REFERENCES users(id));
CREATE TABLE order_items (id bigint PRIMARY KEY, order_id bigint NOT NULL REFERENCES orders(id), product_id bigint REFERENCES products(id));
CREATE TABLE inventories (id bigint PRIMARY KEY, product_id bigint REFERENCES products(id), quantity integer NOT NULL);
INSERT INTO brands VALUES (1, 'Backup integration fixture');
INSERT INTO users VALUES (1, 'backup-fixture@example.invalid');
INSERT INTO products VALUES (1, 1, 'Round-trip sentinel');
INSERT INTO orders VALUES (1, 1);
INSERT INTO order_items VALUES (1, 1, 1);
INSERT INTO inventories VALUES (1, 1, 7);
DO $integration$
BEGIN
    FOR number IN 1..54 LOOP
        EXECUTE format('CREATE TABLE integration_padding_%s (id bigint PRIMARY KEY)', number);
    END LOOP;
END;
$integration$;
SQL
python3 - "$REPO_ROOT" "$WORK_DIR/fixture" <<'PY'
import importlib.util
from pathlib import Path
import sys
repo, destination = map(Path, sys.argv[1:])
spec = importlib.util.spec_from_file_location('backup_integration_fixture', repo / 'tests/backup-generation.test.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
module.BackupFixture(destination)
PY
APP_ROOT="$WORK_DIR/fixture/app" \
SHARED_ROOT="$WORK_DIR/fixture/app/shared" \
CURRENT_ROOT="$WORK_DIR/fixture/app/current" \
STORAGE_APP_DIR="$WORK_DIR/fixture/app/shared/storage/app" \
BACKUP_ROOT="$WORK_DIR/fixture/backups" \
DB_NAME="$FIXTURE_DB" \
LOG_FILE="$WORK_DIR/backup.log" \
LOCK_FILE="$WORK_DIR/backup.lock" \
MIN_DISK_FREE_MB=0 KEEP_GENERATIONS=3 DRY_RUN_RETENTION=0 \
    bash "$REPO_ROOT/scripts/backup/ayaan-backup.sh"
BACKUP_ROOT="$WORK_DIR/fixture/backups"
MANIFEST=$(python3 - "$BACKUP_ROOT" <<'PY'
from pathlib import Path
import re, sys
root = Path(sys.argv[1])
pattern = re.compile(r'backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.manifest')
manifests = [p for p in (root / 'manifests').iterdir() if pattern.fullmatch(p.name) and p.is_file() and not p.is_symlink()]
if len(manifests) != 1:
    raise SystemExit('Integration producer did not publish exactly one complete generation')
print(manifests[0])
PY
)
python3 "$REPO_ROOT/scripts/backup/verify-backup-generation.py" generation \
    --backup-root "$BACKUP_ROOT" --manifest "$MANIFEST" > "$WORK_DIR/generation.json"
python3 - "$WORK_DIR/generation.json" <<'PY'
import json
from pathlib import Path
import sys
generation = json.loads(Path(sys.argv[1]).read_text())
for key in ('database_dump', 'database_globals', 'media_backup', 'config_backup', 'manifest'):
    path = Path(generation[key])
    if path.stat().st_mode & 0o777 != 0o600:
        raise SystemExit('Integration artifact is not private: ' + key)
PY
BACKUP_ROOT="$BACKUP_ROOT" BACKUP_MANIFEST="$MANIFEST" MIN_TABLES=60 \
LOG_FILE="$WORK_DIR/restore.log" \
    bash "$REPO_ROOT/scripts/backup/ayaan-restore-test.sh" | tee "$WORK_DIR/restore-output.txt"
RESTORED_DB=$(python3 - "$WORK_DIR/restore-output.txt" <<'PY'
from pathlib import Path
import re, sys
output = Path(sys.argv[1]).read_text()
match = re.search(r'Restoring into isolated database (ayaan_restore_test_\d{8}_\d{6}_\d+_[0-9a-f]{8});', output)
if not match or 'RESTORE VERIFICATION PASSED' not in output:
    raise SystemExit('Actual restore did not report verified success')
print(match[1])
PY
)
REMAINING=$(psql "${PG_FLAGS[@]}" -X -v ON_ERROR_STOP=1 -qAt -d postgres \
    -c "SELECT count(*) FROM pg_database WHERE datname = '${RESTORED_DB}';")
[ "$REMAINING" = 0 ] || { printf 'Actual restore left its scratch database behind.\n' >&2; exit 1; }
SENTINEL=$(psql "${PG_FLAGS[@]}" -X -v ON_ERROR_STOP=1 -qAt -d "$FIXTURE_DB" \
    -c "SELECT quantity FROM inventories WHERE id=1 AND product_id=1;")
[ "$SENTINEL" = 7 ] || { printf 'Backup/restore modified the source fixture database.\n' >&2; exit 1; }
INTEGRATION_PASSED=1
