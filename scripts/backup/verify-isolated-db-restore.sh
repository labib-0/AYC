#!/usr/bin/env bash
# Restore one verified v2.1 generation into a new, owned scratch database.
# Globals are verified, never applied. Positional dumps require a valid companion manifest.
set -euo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HELPER="${SCRIPT_DIR}/verify-backup-generation.py"
BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/ayaan}"
BACKUP_MANIFEST="${BACKUP_MANIFEST:-}"
PGHOST="${PGHOST:-}"
PGPORT="${PGPORT:-}"
PGUSER="${PGUSER:-postgres}"
MIN_TABLES="${MIN_TABLES:-60}"
LOG_FILE="${LOG_FILE:-}"
WORK_DIR=""
DB_CREATED=0
OWNED_DB_OID=""
TEST_DB=""
SUCCESS_MESSAGE=""
log() {
    printf '%s\n' "$1"
    if [ -n "$LOG_FILE" ]; then
        python3 - "$LOG_FILE" "$1" <<'PY'
import os, stat, sys
fd = os.open(sys.argv[1], os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW, 0o600)
try:
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        raise SystemExit("Restore log must be a regular file")
    os.fchmod(fd, 0o600)
    os.write(fd, (sys.argv[2] + "\n").encode())
finally:
    os.close(fd)
PY
    fi
}
fail() { printf 'RESTORE ERROR: %s\n' "$1" >&2; exit 1; }
[[ "$MIN_TABLES" =~ ^[1-9][0-9]*$ ]] || fail 'MIN_TABLES must be a positive integer.'
[ "$#" -le 1 ] || fail 'Provide at most one manifest or canonical dump path.'
[ -f "$HELPER" ] && [ ! -L "$HELPER" ] || fail 'Required generation verifier is missing.'
[ -d "$BACKUP_ROOT" ] && [ ! -L "$BACKUP_ROOT" ] || fail 'Backup root must be a real directory.'
for command in python3 flock pg_restore psql createdb dropdb; do
    command -v "$command" >/dev/null 2>&1 || fail "Required command is unavailable: ${command}"
done
# The retention engine takes an exclusive lock on this same directory inode.
exec 9< "$BACKUP_ROOT"
flock --shared 9
PG_CONN_FLAGS=()
[ -n "$PGHOST" ] && PG_CONN_FLAGS+=(-h "$PGHOST")
[ -n "$PGPORT" ] && PG_CONN_FLAGS+=(-p "$PGPORT")
[ -n "$PGUSER" ] && PG_CONN_FLAGS+=(-U "$PGUSER")
unset PGDATABASE PGSERVICE PGSERVICEFILE
USE_POSTGRES_USER=0
if [ "$(id -u)" -eq 0 ] && [ -z "$PGHOST" ]; then
    [ "$PGUSER" = postgres ] || fail 'Local root restore must use the postgres system/database user.'
    id -u postgres >/dev/null 2>&1 || fail 'The postgres system user is unavailable.'
    command -v runuser >/dev/null 2>&1 || fail 'runuser is required for a local root restore.'
    USE_POSTGRES_USER=1
fi
run_pg() {
    if [ "$USE_POSTGRES_USER" -eq 1 ]; then runuser -u postgres -- "$@" 9<&-; else "$@" 9<&-; fi
}
database_identity() {
    run_pg psql "${PG_CONN_FLAGS[@]}" --no-password -X -v ON_ERROR_STOP=1 -qAt -d postgres \
        -c "SELECT oid FROM pg_database WHERE datname = '${TEST_DB}' AND pg_get_userbyid(datdba) = current_user;"
}
cleanup() {
    local rc=$? cleanup_failed=0 current_oid=""
    trap - EXIT INT TERM
    set +e
    if [ "$DB_CREATED" -eq 1 ]; then
        if [[ "$TEST_DB" =~ ^ayaan_restore_test_[0-9]{8}_[0-9]{6}_[0-9]+_[0-9a-f]{8}$ ]] && [[ "$OWNED_DB_OID" =~ ^[0-9]+$ ]]; then
            current_oid=$(database_identity 2>/dev/null)
            if [ "$current_oid" = "$OWNED_DB_OID" ]; then
                run_pg dropdb "${PG_CONN_FLAGS[@]}" --no-password --if-exists -- "$TEST_DB" || cleanup_failed=1
            else
                printf 'RESTORE ERROR: Refusing cleanup: scratch database identity or ownership changed.\n' >&2
                cleanup_failed=1
            fi
        else
            printf 'RESTORE ERROR: Scratch database ownership could not be verified; no database was dropped.\n' >&2
            cleanup_failed=1
        fi
    fi
    [ -z "$WORK_DIR" ] || rm -rf -- "$WORK_DIR" || cleanup_failed=1
    if [ "$rc" -eq 0 ] && [ "$cleanup_failed" -ne 0 ]; then rc=1; fi
    if [ "$rc" -eq 0 ] && [ -n "$SUCCESS_MESSAGE" ]; then log "$SUCCESS_MESSAGE" || rc=$?; fi
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
WORK_DIR=$(mktemp -d "${TMPDIR:-/tmp}/ayaan-restore.XXXXXXXX")
chmod 700 "$WORK_DIR"
python3 - "$HELPER" "$BACKUP_ROOT" "$BACKUP_MANIFEST" "${1:-}" > "$WORK_DIR/generation.json" <<'PY'
import json, os, re, subprocess, sys
from pathlib import Path
helper, root, explicit, positional = sys.argv[1:]
root = Path(root).resolve(strict=True)
pattern = re.compile(r"backup_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})\.manifest")
dump_pattern = re.compile(r"ayaan_production_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})\.dump")
selected_dump = None

def explicit_path(value):
    path = Path(os.path.abspath(value))
    if pattern.fullmatch(path.name):
        return path, None
    match = dump_pattern.fullmatch(path.name)
    if match:
        return root / "manifests" / f"backup_{match[1]}.manifest", path
    raise SystemExit("RESTORE ERROR: Explicit input must identify a published manifest or canonical dump.")

if explicit:
    selected = Path(os.path.abspath(explicit))
    if not pattern.fullmatch(selected.name):
        raise SystemExit("RESTORE ERROR: BACKUP_MANIFEST must identify a published manifest, not a dump.")
    if positional:
        other, selected_dump = explicit_path(positional)
        if other != selected:
            raise SystemExit("RESTORE ERROR: Positional input disagrees with BACKUP_MANIFEST.")
    candidates = [selected]
elif positional:
    selected, selected_dump = explicit_path(positional)
    candidates = [selected]
else:
    directory = root / "manifests"
    if directory.is_symlink() or not directory.is_dir():
        raise SystemExit("RESTORE ERROR: Published manifest directory is unavailable.")
    candidates = sorted((p for p in directory.iterdir() if pattern.fullmatch(p.name)
                         and p.is_file() and not p.is_symlink()), reverse=True)
for manifest in candidates:
    result = subprocess.run([sys.executable, helper, "generation", "--backup-root", str(root),
                             "--manifest", str(manifest)], capture_output=True, text=True)
    if result.returncode:
        if explicit or positional:
            raise SystemExit("RESTORE ERROR: Selected generation is incomplete, unverified, or corrupted.")
        continue
    try:
        data = json.loads(result.stdout)
        if data["manifest"] != str(manifest) or (selected_dump and data["database_dump"] != str(selected_dump)):
            raise ValueError("Selected generation mismatch")
        if not all(isinstance(data[key], str) and data[key] for key in
                   ("timestamp", "database_dump", "database_globals", "media_backup", "config_backup",
                    "manifest", "release_id", "commit_sha")):
            raise ValueError("Invalid verification output")
    except (ValueError, KeyError, TypeError):
        raise SystemExit("RESTORE ERROR: Generation verifier returned an invalid selection.")
    print(json.dumps(data))
    break
else:
    raise SystemExit("RESTORE ERROR: No verified complete v2.1 backup generation is available.")
PY
chmod 600 "$WORK_DIR/generation.json"
DUMP_FILE=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["database_dump"])' "$WORK_DIR/generation.json")
GENERATION=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["timestamp"])' "$WORK_DIR/generation.json")
TEST_DB="ayaan_restore_test_$(date -u +'%Y%m%d_%H%M%S')_$$_$(python3 -c 'import secrets; print(secrets.token_hex(4))')"
[[ "$TEST_DB" =~ ^ayaan_restore_test_[0-9]{8}_[0-9]{6}_[0-9]+_[0-9a-f]{8}$ ]] || fail 'Unsafe scratch database name.'
log "Verified generation ${GENERATION}: database, globals, public/private media, active environments and release metadata."
log "Restoring into isolated database ${TEST_DB}; production and global roles are not modified."
# The invoking user opens the private dump. postgres receives stdin, never a
# root-only path or a readable copy with relaxed permissions.
pg_restore --list < "$DUMP_FILE" >/dev/null
run_pg createdb "${PG_CONN_FLAGS[@]}" --no-password --maintenance-db=postgres -- "$TEST_DB"
DB_CREATED=1
OWNED_DB_OID=$(database_identity)
[[ "$OWNED_DB_OID" =~ ^[0-9]+$ ]] || fail 'Could not verify ownership of the newly created scratch database.'
run_pg pg_restore "${PG_CONN_FLAGS[@]}" --no-password --exit-on-error --single-transaction \
    --no-owner --no-privileges --dbname "$TEST_DB" < "$DUMP_FILE"
TABLES=$(run_pg psql "${PG_CONN_FLAGS[@]}" --no-password -X -v ON_ERROR_STOP=1 -qAt -d "$TEST_DB" \
    -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';")
[[ "$TABLES" =~ ^[0-9]+$ ]] && [ "$TABLES" -ge "$MIN_TABLES" ] || fail 'Restored table count is below the required minimum or invalid.'
ORPHANS=$(run_pg psql "${PG_CONN_FLAGS[@]}" --no-password -X -v ON_ERROR_STOP=1 -qAt -d "$TEST_DB" -c "
SELECT (
  (SELECT count(*) FROM products WHERE brand_id IS NOT NULL AND brand_id NOT IN (SELECT id FROM brands)) +
  (SELECT count(*) FROM order_items WHERE order_id NOT IN (SELECT id FROM orders)) +
  (SELECT count(*) FROM inventories WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products))
);")
[[ "$ORPHANS" =~ ^[0-9]+$ ]] && [ "$ORPHANS" -eq 0 ] || fail 'Restored database has invalid orphan counts or relational corruption.'
SUCCESS_MESSAGE="RESTORE VERIFICATION PASSED: ${TABLES} base tables, zero audited orphan rows; all four generation artifacts verified and the owned scratch database removed."
