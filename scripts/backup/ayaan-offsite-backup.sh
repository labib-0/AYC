#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing - Daily Production Off-Site Backup Script (v2.0.0)
# Architecture: Backblaze B2 (S3 API) + Restic Native Deduplication & AES-256 Encryption
# Schedule: Triggered daily at 02:30 UTC via ayaan-offsite-backup.timer
# Safety: Strictly non-destructive. Never prunes, deletes, or reinitializes repository.
# ==============================================================================
set -euo pipefail
umask 077

LOCK_FILE="${LOCK_FILE:-/run/lock/ayaan-offsite-backup.lock}"
LOG_FILE="${LOG_FILE:-/var/log/ayaan-offsite-backup.log}"
RESTIC_DIR="${RESTIC_DIR:-/etc/restic}"
ENV_FILE="${ENV_FILE:-${RESTIC_DIR}/b2-credentials.env}"
PASS_FILE="${PASS_FILE:-${RESTIC_DIR}/restic-password.txt}"
APP_ROOT="${APP_ROOT:-/var/www/ayaan}"
SHARED_ROOT="${SHARED_ROOT:-${APP_ROOT}/shared}"
CURRENT_ROOT="${CURRENT_ROOT:-${APP_ROOT}/current}"
STORAGE_APP_DIR="${STORAGE_APP_DIR:-${SHARED_ROOT}/storage/app}"
PUBLIC_MEDIA_ROOT="${STORAGE_APP_DIR}/public"
PRIVATE_STORAGE_ROOT="${STORAGE_APP_DIR}/private"
DB_NAME="${DB_NAME:-ayaan_production}"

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

exec 200>"${LOCK_FILE}"
if ! flock -n 200; then
    log_error "Another off-site backup process is currently holding ${LOCK_FILE}. Aborting."
    exit 1
fi

START_TIME=$(date +%s)
TS_NOW=$(date -u +"%Y%m%d_%H%M%S")
log "============================================================"
log "Starting AYC Daily Production Off-Site Backup (v2.0.0)"
log "Timestamp: ${TS_NOW} (Host: $(hostname))"
log "============================================================"

STAGE_DIR=""
EXCLUDE_FILE=""

cleanup() {
    local exit_code=$?
    set +e
    log "Executing central cleanup handler (exit code: ${exit_code})..."
    if [ -n "${STAGE_DIR}" ] && [ -d "${STAGE_DIR}" ]; then
        rm -rf "${STAGE_DIR}"
    fi
    if [ -n "${EXCLUDE_FILE}" ] && [ -f "${EXCLUDE_FILE}" ]; then
        rm -f "${EXCLUDE_FILE}"
    fi
    if [ "${exit_code}" -ne 0 ]; then
        log_error "Daily off-site backup FAILED with exit code ${exit_code}."
    else
        log "Cleanup completed cleanly."
    fi
}
trap cleanup EXIT INT TERM

if [ ! -f "${ENV_FILE}" ] || [ ! -f "${PASS_FILE}" ]; then
    log_error "Missing Restic credential files (${ENV_FILE} / ${PASS_FILE}). Aborting."
    exit 1
fi

ENV_PERMS=$(stat -c '%a' "${ENV_FILE}")
PASS_PERMS=$(stat -c '%a' "${PASS_FILE}")
if [ "${ENV_PERMS}" != "600" ] || [ "${PASS_PERMS}" != "600" ]; then
    chmod 600 "${ENV_FILE}" "${PASS_FILE}"
fi

set +x
set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

log "Checking connection to Backblaze B2 repository at ${RESTIC_REPOSITORY}..."
set +e
REPO_CHECK_OUTPUT=$(restic snapshots --latest 1 2>&1)
REPO_STATUS=$?
set -e

if [ "${REPO_STATUS}" -ne 0 ]; then
    log_error "Repository check failed (exit ${REPO_STATUS}): ${REPO_CHECK_OUTPUT}"
    log_error "Strict Safety Rule: Never auto-reinitialize repository. Aborting."
    exit 1
fi
restic unlock 2>/dev/null || true

STAGE_DIR=$(mktemp -d /tmp/ayc_offsite_stage.XXXXXXXXXX)
chmod 700 "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/database" "${STAGE_DIR}/config" "${STAGE_DIR}/manifest"

log "Staging active shared configurations and release metadata..."
CONF_STAGE="${STAGE_DIR}/config"
mkdir -p "${CONF_STAGE}/nginx" "${CONF_STAGE}/supervisor" "${CONF_STAGE}/systemd" "${CONF_STAGE}/php" "${CONF_STAGE}/env" "${CONF_STAGE}/pm2" "${CONF_STAGE}/release" "${CONF_STAGE}/system" "${CONF_STAGE}/scripts"

# Mandatory Active Configuration Checklist (Single-Pointer Shared-Release Topology)
MANDATORY_FILES=(
    "${SHARED_ROOT}/backend.env"
    "/etc/nginx/sites-available/ayaan-customer.conf"
    "/etc/nginx/conf.d/security-limits.conf"
    "/etc/supervisor/conf.d/ayaan-worker.conf"
    "/etc/systemd/system/ayaan-backup.service"
    "/etc/systemd/system/ayaan-backup.timer"
    "/etc/systemd/system/ayaan-offsite-backup.service"
    "/etc/systemd/system/ayaan-offsite-backup.timer"
    "/usr/local/bin/ayaan-backup.sh"
    "/usr/local/bin/ayaan-offsite-backup.sh"
)

for mf in "${MANDATORY_FILES[@]}"; do
    if [ ! -f "$mf" ] || [ ! -s "$mf" ]; then
        log_error "Mandatory DR configuration missing or empty: $mf. Aborting."
        exit 1
    fi
done

cp "${SHARED_ROOT}/backend.env" "${CONF_STAGE}/env/backend.env"
cp -f "${SHARED_ROOT}/.env.production" "${CONF_STAGE}/env/storefront.env.production" 2>/dev/null || true
cp -f "${SHARED_ROOT}/.env.local" "${CONF_STAGE}/env/storefront.env.local" 2>/dev/null || true
cp -f "${APP_ROOT}/.env.production" "${CONF_STAGE}/env/root.env.production" 2>/dev/null || true
cp -f "${APP_ROOT}/.env.local" "${CONF_STAGE}/env/root.env.local" 2>/dev/null || true
cp -f "${CURRENT_ROOT}/RELEASE_METADATA.json" "${CONF_STAGE}/release/RELEASE_METADATA.json" 2>/dev/null || true

cp -f /etc/nginx/sites-available/ayaan-*.conf "${CONF_STAGE}/nginx/" 2>/dev/null || true
cp -f /etc/nginx/conf.d/*.conf "${CONF_STAGE}/nginx/" 2>/dev/null || true
cp -f /etc/supervisor/conf.d/*.conf "${CONF_STAGE}/supervisor/" 2>/dev/null || true
cp -r /etc/php/8.4/fpm "${CONF_STAGE}/php/" 2>/dev/null || true
cp -f /etc/systemd/system/ayaan-*.service /etc/systemd/system/ayaan-*.timer "${CONF_STAGE}/systemd/" 2>/dev/null || true
cp -f /usr/local/bin/ayaan-*.sh "${CONF_STAGE}/scripts/" 2>/dev/null || true

if [ -f /home/ayaan/.pm2/dump.pm2 ]; then
    cp /home/ayaan/.pm2/dump.pm2 "${CONF_STAGE}/pm2/dump.pm2"
fi

if command -v redis-cli >/dev/null 2>&1 && redis-cli ping >/dev/null 2>&1; then
    redis-cli bgsave >/dev/null 2>&1 || true
    if [ -f /var/lib/redis/dump.rdb ]; then
        mkdir -p "${CONF_STAGE}/redis"
        cp /var/lib/redis/dump.rdb "${CONF_STAGE}/redis/dump.rdb" 2>/dev/null || true
    fi
fi

ufw status verbose > "${CONF_STAGE}/system/ufw_status.txt" 2>/dev/null || true
crontab -u ayaan -l > "${CONF_STAGE}/system/ayaan_crontab.txt" 2>/dev/null || true
dpkg -l > "${CONF_STAGE}/system/installed_packages.txt" 2>/dev/null || true
python3 -c '
import json, os, sys
meta = sys.argv[1]
if os.path.isfile(meta):
    d = json.load(open(meta))
    print(d.get("commit_sha", "unknown"))
else:
    print("unknown")
' "${CURRENT_ROOT}/RELEASE_METADATA.json" > "${CONF_STAGE}/system/git_commit_sha.txt"

log "Generating fresh PostgreSQL custom-format dump of '${DB_NAME}'..."
DB_DUMP_FILE="${STAGE_DIR}/database/ayaan_production_${TS_NOW}.dump"
GLOBALS_FILE="${STAGE_DIR}/database/ayaan_globals_${TS_NOW}.sql"

su - postgres -c "pg_dump -Fc -d ${DB_NAME}" > "${DB_DUMP_FILE}"
su - postgres -c "pg_dumpall --globals-only" > "${GLOBALS_FILE}"
chmod 600 "${DB_DUMP_FILE}" "${GLOBALS_FILE}"

if [ ! -s "${DB_DUMP_FILE}" ] || [ ! -s "${GLOBALS_FILE}" ] || ! pg_restore -l "${DB_DUMP_FILE}" >/dev/null; then
    log_error "PostgreSQL dump or structural validation failed. Aborting."
    exit 1
fi

if [ ! -d "${PUBLIC_MEDIA_ROOT}" ]; then
    log_error "Shared public media root missing: ${PUBLIC_MEDIA_ROOT}. Aborting."
    exit 1
fi

STORAGE_PATHS=("${PUBLIC_MEDIA_ROOT}")
[ -d "${PRIVATE_STORAGE_ROOT}" ] && STORAGE_PATHS+=("${PRIVATE_STORAGE_ROOT}")

MANIFEST_PRE="${STAGE_DIR}/manifest/source_manifest_${TS_NOW}.txt"
MANIFEST_CHECKSUMS="${STAGE_DIR}/manifest/source_checksums_${TS_NOW}.txt"
log "Computing SHA-256 manifests for shared public & private storage..."
(cd "${STORAGE_APP_DIR}" && find public $( [ -d private ] && echo private ) -type f | sort) > "${MANIFEST_PRE}"
(cd "${STORAGE_APP_DIR}" && find public $( [ -d private ] && echo private ) -type f -exec sha256sum {} + | sort -k 2) > "${MANIFEST_CHECKSUMS}"
MEDIA_COUNT_PRE=$(wc -l < "${MANIFEST_PRE}")
log "Recorded ${MEDIA_COUNT_PRE} storage objects in pre-backup manifest."

EXCLUDE_FILE=$(mktemp /tmp/ayc_restic_excludes.XXXXXXXXXX)
chmod 600 "${EXCLUDE_FILE}"
cat << EXCL_EOF > "${EXCLUDE_FILE}"
/etc/restic
/etc/restic/*
/root/.ssh
/home/*/.ssh
${APP_ROOT}/releases/*/node_modules
${APP_ROOT}/releases/*/backend/vendor
${APP_ROOT}/releases/*/.next/cache
${SHARED_ROOT}/storage/framework/cache
${SHARED_ROOT}/storage/framework/sessions
${SHARED_ROOT}/storage/framework/views
/var/backups
EXCL_EOF

SNAPSHOT_RAW_LOG="${STAGE_DIR}/snapshot_summary.json"
log "Executing Restic off-site snapshot..."
set +e
restic backup \
    --tag "daily" \
    --tag "automated" \
    --tag "shared-release" \
    --exclude-file="${EXCLUDE_FILE}" \
    --json \
    "${STORAGE_PATHS[@]}" \
    "${STAGE_DIR}/database" \
    "${STAGE_DIR}/config" \
    "${STAGE_DIR}/manifest" > "${SNAPSHOT_RAW_LOG}" 2>&1
RESTIC_EXIT=$?
set -e

rm -f "${EXCLUDE_FILE}"
EXCLUDE_FILE=""

if [ "${RESTIC_EXIT}" -ne 0 ]; then
    log_error "Restic backup failed (exit ${RESTIC_EXIT}): $(cat "${SNAPSHOT_RAW_LOG}")"
    exit 1
fi

SNAPSHOT_ID=$(grep '"message_type":"summary"' "${SNAPSHOT_RAW_LOG}" | grep -o '"snapshot_id":"[^"]*"' | cut -d'"' -f4 || true)
if [ -z "${SNAPSHOT_ID}" ]; then
    log_error "Failed to extract snapshot ID from Restic output."
    exit 1
fi

restic snapshots "${SNAPSHOT_ID}" >/dev/null 2>&1
FOUND_DB=$(restic ls "${SNAPSHOT_ID}" | grep -c "${STAGE_DIR}/database" || echo "0")
FOUND_CONF=$(restic ls "${SNAPSHOT_ID}" | grep -c "${STAGE_DIR}/config" || echo "0")
if [ "${FOUND_DB}" -lt 2 ] || [ "${FOUND_CONF}" -lt 5 ]; then
    log_error "Snapshot verification failed (db=${FOUND_DB}, conf=${FOUND_CONF})."
    exit 1
fi

log "Snapshot ${SNAPSHOT_ID} verified cleanly in Backblaze B2 (db=${FOUND_DB}, conf=${FOUND_CONF}, media=${MEDIA_COUNT_PRE})."

set +e
REPO_RAW_STATS=$(restic stats --mode raw-data --json 2>/dev/null)
STATS_STATUS=$?
set -e
if [ "${STATS_STATUS}" -eq 0 ] && [ -n "${REPO_RAW_STATS}" ]; then
    REPO_RAW_BYTES=$(echo "${REPO_RAW_STATS}" | grep -o '"total_size":[0-9]*' | cut -d':' -f2 || echo "0")
    FREE_TIER_BYTES=10737418240
    WARN_THRESHOLD_BYTES=7516192768
    PERCENT_USED=$(awk "BEGIN {printf \"%.2f\", (${REPO_RAW_BYTES}/${FREE_TIER_BYTES})*100}")
    log "Repository Raw Size: ${REPO_RAW_BYTES} bytes (${PERCENT_USED}% of 10 GiB threshold)."
    if [ "${REPO_RAW_BYTES}" -ge "${WARN_THRESHOLD_BYTES}" ]; then
        log_error "HIGH-PRIORITY ALERT: Restic repository reached >=70% of 10 GiB quota."
    fi
fi

END_TIME=$(date +%s)
log "AYC Daily Production Off-Site Backup COMPLETED in $((END_TIME - START_TIME))s"
