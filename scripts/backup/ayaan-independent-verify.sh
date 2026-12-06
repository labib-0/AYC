#!/usr/bin/env bash
# Verify one explicitly selected off-site snapshot in private scratch storage.
# No repository initialization, unlocking, pruning, or production DB writes.
set -euo pipefail
set +x
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERIFY_HELPER="${SCRIPT_DIR}/verify-restic-snapshot.py"
RESTIC_DIR="${RESTIC_DIR:-/etc/restic}"
ENV_FILE="${ENV_FILE:-${RESTIC_DIR}/b2-credentials.env}"
PASS_FILE="${PASS_FILE:-${RESTIC_DIR}/restic-password.txt}"
LOG_FILE="${LOG_FILE:-/var/log/ayaan-independent-verify.log}"
STORAGE_APP_DIR="${STORAGE_APP_DIR:-/var/www/ayaan/shared/storage/app}"
TARGET_SNAPSHOT="${TARGET_SNAPSHOT:-}"
MIN_TABLES="${MIN_TABLES:-60}"
RUN_TMP=""
TEST_DB=""
TEST_DB_CREATED=0

if [[ -L "${LOG_FILE}" || ( -e "${LOG_FILE}" && ! -f "${LOG_FILE}" ) ]]; then
    echo "ERROR: Verification log must be a regular file, not a symlink." >&2
    exit 1
fi
touch "${LOG_FILE}"
chmod 600 "${LOG_FILE}"

log() {
    local msg="[$(date -u +'%Y-%m-%d %H:%M:%S UTC')] $1"
    echo "${msg}"
    echo "${msg}" >> "${LOG_FILE}"
}

fail() {
    log "ERROR: $1" >&2
    exit 1
}

drop_scratch_database() {
    su - postgres -c "dropdb --if-exists '${TEST_DB}'" > "${RUN_TMP}/dropdb.log" 2>&1
}

cleanup() {
    local exit_code=$?
    trap - EXIT INT TERM
    set +e
    if [[ "${TEST_DB_CREATED}" -eq 1 && "${TEST_DB}" == ayc_indep_verify_* ]]; then
        if ! drop_scratch_database; then
            log "ERROR: Could not remove isolated database ${TEST_DB}; operator cleanup is required." >&2
            [[ "${exit_code}" -ne 0 ]] || exit_code=1
        fi
    fi
    if [[ -n "${RUN_TMP}" && -d "${RUN_TMP}" ]]; then
        rm -rf -- "${RUN_TMP}" || exit_code=1
    fi
    exit "${exit_code}"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

[[ "${TARGET_SNAPSHOT}" =~ ^[0-9a-f]{64}$ ]] || fail "Set TARGET_SNAPSHOT to an explicit full 64-character snapshot ID; latest/short IDs are not accepted."
[[ "${MIN_TABLES}" =~ ^[1-9][0-9]*$ ]] || fail "MIN_TABLES must be a positive integer."
[[ "$(id -u)" -eq 0 ]] || fail "Run the independent verifier as root; PostgreSQL runs separately as postgres."
[[ -f "${VERIFY_HELPER}" ]] || fail "The snapshot verification helper is missing."
readonly TARGET_SNAPSHOT

# Credentials are trusted shell configuration, but must already be private.
# Do not silently repair permissions or print their contents on failure.
if ! python3 - "${ENV_FILE}" "${PASS_FILE}" <<'PY'
import os
from pathlib import Path
import stat
import sys

try:
    for value in sys.argv[1:]:
        info = Path(value).lstat()
        if (not stat.S_ISREG(info.st_mode) or info.st_size == 0
                or stat.S_IMODE(info.st_mode) & 0o077 or info.st_uid != os.geteuid()):
            raise ValueError("Invalid private credential file")
except (OSError, ValueError):
    sys.exit(1)
PY
then
    fail "Credential files must be nonempty private regular files owned by the invoking user."
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a
set +x
export RESTIC_PASSWORD_FILE="${PASS_FILE}"
[[ -n "${RESTIC_REPOSITORY:-}" ]] || fail "RESTIC_REPOSITORY is not configured."

RUN_TMP=$(mktemp -d "${TMPDIR:-/tmp}/ayc_indep_verify.XXXXXXXXXX")
chmod 700 "${RUN_TMP}"
RESTORE_ROOT="${RUN_TMP}/restored"
mkdir -m 700 "${RESTORE_ROOT}"
LISTING_FILE="${RUN_TMP}/snapshot-listing.jsonl"

json_field() {
    python3 -c 'import json,sys; value=json.load(open(sys.argv[1], encoding="utf-8"))[sys.argv[2]]; print(value)' "$1" "$2"
}

log "Verifying exact off-site snapshot ${TARGET_SNAPSHOT}."
if ! restic ls --json "${TARGET_SNAPSHOT}" > "${LISTING_FILE}" 2> "${RUN_TMP}/restic-listing.log"; then
    fail "Restic could not list the requested snapshot."
fi
if ! python3 "${VERIFY_HELPER}" inspect --listing "${LISTING_FILE}" --snapshot "${TARGET_SNAPSHOT}" \
    --storage-app-dir "${STORAGE_APP_DIR}" > "${RUN_TMP}/inspection.json" 2> "${RUN_TMP}/inspection.log"; then
    fail "Snapshot identity or required public/private/database/config/manifest coverage is invalid."
fi
SNAPSHOT_STAGE_DIR=$(json_field "${RUN_TMP}/inspection.json" stage_dir)
COVERAGE_PATH=$(json_field "${RUN_TMP}/inspection.json" coverage_path)

if ! restic check --read-data > "${RUN_TMP}/restic-check.log" 2>&1; then
    fail "Restic repository integrity verification failed."
fi
log "Restic repository integrity verification passed."

# All five roots belong to the same exact snapshot and are restored together.
if ! restic restore "${TARGET_SNAPSHOT}" --target "${RESTORE_ROOT}" \
    --include "${STORAGE_APP_DIR}/public" \
    --include "${STORAGE_APP_DIR}/private" \
    --include "${SNAPSHOT_STAGE_DIR}/database" \
    --include "${SNAPSHOT_STAGE_DIR}/config" \
    --include "${SNAPSHOT_STAGE_DIR}/manifest" > "${RUN_TMP}/restic-restore.log" 2>&1; then
    fail "Restic could not restore all required snapshot roots."
fi
RESTORED_COVERAGE="${RESTORE_ROOT}${COVERAGE_PATH}"
if ! python3 "${VERIFY_HELPER}" snapshot --listing "${LISTING_FILE}" --snapshot "${TARGET_SNAPSHOT}" \
    --coverage "${RESTORED_COVERAGE}" > "${RUN_TMP}/snapshot-summary.json" 2> "${RUN_TMP}/snapshot-validation.log"; then
    fail "The exact snapshot does not match its required source coverage."
fi
if ! python3 "${VERIFY_HELPER}" restored --coverage "${RESTORED_COVERAGE}" --restore-root "${RESTORE_ROOT}" \
    > "${RUN_TMP}/restore-summary.json" 2> "${RUN_TMP}/restore-validation.log"; then
    fail "Restored SHA-256 checksums or active release configuration failed verification."
fi

DUMP_PATH=$(json_field "${RUN_TMP}/restore-summary.json" database_dump)
GLOBALS_PATH=$(json_field "${RUN_TMP}/restore-summary.json" database_globals)
PUBLIC_FILES=$(json_field "${RUN_TMP}/restore-summary.json" public_files)
PRIVATE_FILES=$(json_field "${RUN_TMP}/restore-summary.json" private_files)
RELEASE_ID=$(json_field "${RUN_TMP}/restore-summary.json" release_id)
COMMIT_SHA=$(json_field "${RUN_TMP}/restore-summary.json" commit_sha)
[[ -s "${DUMP_PATH}" && -s "${GLOBALS_PATH}" ]] || fail "Verified database artifacts are missing."
log "Verified public_files=${PUBLIC_FILES}, private_files=${PRIVATE_FILES}, release=${RELEASE_ID}, commit=${COMMIT_SHA}."

# Root opens the private dump; postgres only receives stdin. Globals are hashed
# and retained in the snapshot, never executed against the production cluster.
if ! pg_restore --list < "${DUMP_PATH}" > "${RUN_TMP}/dump-structure.log" 2>&1; then
    fail "The verified database dump is not a readable PostgreSQL archive."
fi
TEST_DB="ayc_indep_verify_$(date -u +'%Y%m%d_%H%M%S')_$$"
if ! su - postgres -c "createdb '${TEST_DB}'" > "${RUN_TMP}/createdb.log" 2>&1; then
    fail "Could not create the isolated database; no existing database will be dropped."
fi
TEST_DB_CREATED=1
if ! su - postgres -c "pg_restore --exit-on-error --no-owner --no-privileges -d '${TEST_DB}'" \
    < "${DUMP_PATH}" > "${RUN_TMP}/database-restore.log" 2>&1; then
    fail "PostgreSQL restore failed in the isolated database."
fi
if ! RESTORED_TABLES=$(su - postgres -c "psql -X -v ON_ERROR_STOP=1 -d '${TEST_DB}' -t -A -c \"SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';\"" 2> "${RUN_TMP}/table-count.log"); then
    fail "Could not verify the isolated database schema."
fi
RESTORED_TABLES="${RESTORED_TABLES//[[:space:]]/}"
[[ "${RESTORED_TABLES}" =~ ^[0-9]+$ ]] || fail "The isolated database table count is invalid."
[[ "${RESTORED_TABLES}" -ge "${MIN_TABLES}" ]] || fail "The isolated database table count is below the required floor."
log "Isolated PostgreSQL restore passed: ${RESTORED_TABLES} base tables."

if ! drop_scratch_database; then
    fail "Could not remove the isolated database after verification."
fi
TEST_DB_CREATED=0
rm -rf -- "${RUN_TMP}"
RUN_TMP=""
log "INDEPENDENT OFF-SITE VERIFICATION PASSED for exact snapshot ${TARGET_SNAPSHOT}."
