#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing - Independent Off-Site Restic Backup & Restore Verification (v2.0.0)
# Dynamically inspects the latest Restic snapshot, validates repository health,
# restores shared public+private storage & DB dumps into scratch directories,
# and verifies PostgreSQL integrity on an isolated disposable database.
# ==============================================================================
set -euo pipefail

RESTIC_DIR="${RESTIC_DIR:-/etc/restic}"
ENV_FILE="${ENV_FILE:-${RESTIC_DIR}/b2-credentials.env}"
PASS_FILE="${PASS_FILE:-${RESTIC_DIR}/restic-password.txt}"
LOG_FILE="${LOG_FILE:-/var/log/ayaan-independent-verify.log}"
STORAGE_APP_DIR="${STORAGE_APP_DIR:-/var/www/ayaan/shared/storage/app}"
MIN_TABLES="${MIN_TABLES:-60}"

touch "${LOG_FILE}"
chmod 600 "${LOG_FILE}"
chown root:root "${LOG_FILE}" 2>/dev/null || true

log() {
    local msg="[$(date -u +'%Y-%m-%d %H:%M:%S UTC')] $1"
    echo "$msg"
    echo "$msg" >> "${LOG_FILE}"
}

log_error() {
    local msg="[$(date -u +'%Y-%m-%d %H:%M:%S UTC')] ERROR: $1"
    echo "$msg" >&2
    echo "$msg" >> "${LOG_FILE}"
}

TEST_RESTORE_MEDIA_DIR=""
TEST_RESTORE_DB_DIR=""
TEST_DB=""
TEST_DB_CREATED=0

cleanup() {
    local exit_code=$?
    set +e
    if [ "${TEST_DB_CREATED}" -eq 1 ] && [ -n "${TEST_DB}" ] && [ "${TEST_DB}" != "ayaan_production" ]; then
        su - postgres -c "dropdb --if-exists '${TEST_DB}'" 2>/dev/null || true
    fi
    [ -n "${TEST_RESTORE_DB_DIR}" ] && [ -d "${TEST_RESTORE_DB_DIR}" ] && rm -rf "${TEST_RESTORE_DB_DIR}"
    [ -n "${TEST_RESTORE_MEDIA_DIR}" ] && [ -d "${TEST_RESTORE_MEDIA_DIR}" ] && rm -rf "${TEST_RESTORE_MEDIA_DIR}"
    exit "${exit_code}"
}
trap cleanup EXIT INT TERM

log "============================================================"
log "Starting Independent AYC Off-Site Verification (v2.0.0)"
log "============================================================"

[ -f "${ENV_FILE}" ] && [ -f "${PASS_FILE}" ] || { log_error "Missing credential files"; exit 1; }
chmod 600 "${ENV_FILE}" "${PASS_FILE}"

set +x
set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

TARGET_SNAPSHOT=$(restic snapshots --latest 1 --json | python3 -c 'import sys,json; s=json.load(sys.stdin); print(s[-1]["short_id"] if s else "")')
if [ -z "${TARGET_SNAPSHOT}" ]; then
    log_error "No snapshots found in Restic repository."
    exit 1
fi
log "Selected latest remote snapshot: ${TARGET_SNAPSHOT}"

restic check --read-data
log "restic check --read-data PASSED."

SNAPSHOT_STAGE_DIR=$(restic ls "${TARGET_SNAPSHOT}" | grep -E '^/tmp/ayc_offsite_stage\.[^/]+$' | head -n 1)
if [ -z "${SNAPSHOT_STAGE_DIR}" ]; then
    log_error "Could not locate staging dir in snapshot ${TARGET_SNAPSHOT}"
    exit 1
fi

# 1. Restore storage & verify checksum manifest dynamically
TEST_RESTORE_MEDIA_DIR=$(mktemp -d /tmp/ayc_verify_restore_media.XXXXXXXXXX)
chmod 700 "${TEST_RESTORE_MEDIA_DIR}"

restic restore "${TARGET_SNAPSHOT}" \
    --target "${TEST_RESTORE_MEDIA_DIR}" \
    --include "${STORAGE_APP_DIR}" \
    --include "${SNAPSHOT_STAGE_DIR}/manifest"

RESTORED_APP_STORAGE="${TEST_RESTORE_MEDIA_DIR}${STORAGE_APP_DIR}"
CHECKSUMS_FILE=$(find "${TEST_RESTORE_MEDIA_DIR}" -type f -name 'source_checksums_*.txt' | head -n 1)
[ -f "${CHECKSUMS_FILE}" ] || { log_error "Missing source_checksums manifest"; exit 1; }

(cd "${RESTORED_APP_STORAGE}" && sha256sum --quiet -c "${CHECKSUMS_FILE}")
RESTORED_FILES=$(find "${RESTORED_APP_STORAGE}" -type f | wc -l)
log "SHA-256 verification passed across all ${RESTORED_FILES} restored public+private files."

rm -rf "${TEST_RESTORE_MEDIA_DIR}"
TEST_RESTORE_MEDIA_DIR=""

# 2. Restore PostgreSQL dump & test relational integrity in scratch DB
TEST_RESTORE_DB_DIR=$(mktemp -d /tmp/ayc_verify_restore_db.XXXXXXXXXX)
chmod 700 "${TEST_RESTORE_DB_DIR}"

restic restore "${TARGET_SNAPSHOT}" \
    --target "${TEST_RESTORE_DB_DIR}" \
    --include "${SNAPSHOT_STAGE_DIR}/database"

DUMP_PATH=$(find "${TEST_RESTORE_DB_DIR}" -type f -name 'ayaan_production_*.dump' | head -n 1)
[ -s "${DUMP_PATH}" ] || { log_error "Restored DB dump empty or missing"; exit 1; }

TEST_DB="ayc_indep_verify_$(openssl rand -hex 4)"
[ "${TEST_DB}" != "ayaan_production" ] || exit 1
su - postgres -c "createdb '${TEST_DB}'"
TEST_DB_CREATED=1

su - postgres -c "pg_restore -d '${TEST_DB}' --no-owner --no-privileges" < "${DUMP_PATH}"

RESTORED_TABLES=$(su - postgres -c "psql -d '${TEST_DB}' -t -A -c \"SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';\"")
log "Restored table count: ${RESTORED_TABLES} (minimum required: ${MIN_TABLES})"
[ "${RESTORED_TABLES}" -ge "${MIN_TABLES}" ] || { log_error "Table count below floor"; exit 1; }

for svc in nginx postgresql php8.4-fpm supervisor; do
    st=$(systemctl is-active "$svc" || true)
    log "Service '${svc}': ${st}"
done

log "INDEPENDENT OFF-SITE VERIFICATION PASSED SUCCESSFULLY."
