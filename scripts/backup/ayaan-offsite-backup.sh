#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing - Daily Production Off-Site Backup Script (v2.1.0)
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
SYSTEM_ROOT="${SYSTEM_ROOT:-/}"
SYSTEM_ROOT="${SYSTEM_ROOT%/}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GENERATION_HELPER="${SCRIPT_DIR}/verify-backup-generation.py"
SNAPSHOT_HELPER="${SCRIPT_DIR}/verify-restic-snapshot.py"

if [[ ! "$DB_NAME" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
    echo "Invalid database name" >&2
    exit 1
fi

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
log "Starting AYC Daily Production Off-Site Backup (v2.1.0)"
log "Timestamp: ${TS_NOW} (Host: $(hostname))"
log "============================================================"

STAGE_DIR=""
EXCLUDE_FILE=""
BACKUP_COMPLETE=false

cleanup() {
    local exit_code=$?
    trap - EXIT INT TERM
    set +e
    log "Executing central cleanup handler (exit code: ${exit_code})..."
    if [ -n "${STAGE_DIR}" ] && [ -d "${STAGE_DIR}" ]; then
        if ! rm -rf -- "${STAGE_DIR}"; then
            log_error "Could not remove private plaintext staging directory: ${STAGE_DIR}"
            [ "${exit_code}" -ne 0 ] || exit_code=1
        fi
    fi
    if [ -n "${EXCLUDE_FILE}" ] && [ -f "${EXCLUDE_FILE}" ]; then
        if ! rm -f -- "${EXCLUDE_FILE}"; then
            log_error "Could not remove temporary exclusion file: ${EXCLUDE_FILE}"
            [ "${exit_code}" -ne 0 ] || exit_code=1
        fi
    fi
    if [ "${exit_code}" -ne 0 ]; then
        log_error "Daily off-site backup FAILED with exit code ${exit_code}."
    else
        log "Cleanup completed cleanly."
        if [ "${BACKUP_COMPLETE}" = "true" ]; then
            local end_time
            end_time=$(date +%s)
            log "AYC Daily Production Off-Site Backup COMPLETED in $((end_time - START_TIME))s"
        fi
    fi
    exit "${exit_code}"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for command_name in python3 restic flock pg_dump pg_dumpall pg_restore su; do
    command -v "$command_name" >/dev/null || { log_error "Missing dependency: ${command_name}"; exit 1; }
done
[ -f "$GENERATION_HELPER" ] && [ -f "$SNAPSHOT_HELPER" ] || {
    log_error "Required backup verification helpers are missing. Aborting."
    exit 1
}

STAGE_DIR=$(mktemp -d /tmp/ayc_offsite_stage.XXXXXXXXXX)
chmod 700 "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/database" "${STAGE_DIR}/config" "${STAGE_DIR}/manifest"
python3 "$GENERATION_HELPER" sources \
    --app-root "$APP_ROOT" --shared-root "$SHARED_ROOT" \
    --current-root "$CURRENT_ROOT" --storage-app-dir "$STORAGE_APP_DIR" \
    > "${STAGE_DIR}/source-plan.json"

if [ ! -f "${ENV_FILE}" ] || [ ! -f "${PASS_FILE}" ] || [ -L "${ENV_FILE}" ] || [ -L "${PASS_FILE}" ]; then
    log_error "Missing Restic credential files (${ENV_FILE} / ${PASS_FILE}). Aborting."
    exit 1
fi

ENV_PERMS=$(stat -c '%a' "${ENV_FILE}")
PASS_PERMS=$(stat -c '%a' "${PASS_FILE}")
if [ "${ENV_PERMS}" != "600" ] || [ "${PASS_PERMS}" != "600" ]; then
    log_error "Restic credential files must already have mode 600. Aborting."
    exit 1
fi

set +x
set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a
export RESTIC_PASSWORD_FILE="${PASS_FILE}"

log "Checking connection to the configured Backblaze B2 repository..."
set +e
REPO_CHECK_OUTPUT=$(restic snapshots --latest 1 2>&1)
REPO_STATUS=$?
set -e

if [ "${REPO_STATUS}" -ne 0 ]; then
    log_error "Repository check failed (exit ${REPO_STATUS})."
    log_error "Strict Safety Rule: Never auto-reinitialize repository. Aborting."
    exit 1
fi

log "Staging active shared configurations and release metadata..."
CONF_STAGE="${STAGE_DIR}/config"
mkdir -p "${CONF_STAGE}/nginx" "${CONF_STAGE}/supervisor" "${CONF_STAGE}/systemd" "${CONF_STAGE}/php" "${CONF_STAGE}/env" "${CONF_STAGE}/pm2" "${CONF_STAGE}/release" "${CONF_STAGE}/system" "${CONF_STAGE}/scripts"

# Mandatory Active Configuration Checklist (Single-Pointer Shared-Release Topology)
MANDATORY_FILES=(
    "${SYSTEM_ROOT}/etc/nginx/sites-available/ayaan-customer.conf"
    "${SYSTEM_ROOT}/etc/nginx/conf.d/security-limits.conf"
    "${SYSTEM_ROOT}/etc/supervisor/conf.d/ayaan-worker.conf"
    "${SYSTEM_ROOT}/etc/systemd/system/ayaan-backup.service"
    "${SYSTEM_ROOT}/etc/systemd/system/ayaan-backup.timer"
    "${SYSTEM_ROOT}/etc/systemd/system/ayaan-offsite-backup.service"
    "${SYSTEM_ROOT}/etc/systemd/system/ayaan-offsite-backup.timer"
    "${SYSTEM_ROOT}/usr/local/bin/ayaan-backup.sh"
    "${SYSTEM_ROOT}/usr/local/bin/ayaan-offsite-backup.sh"
)

for mf in "${MANDATORY_FILES[@]}"; do
    if [ ! -f "$mf" ] || [ ! -s "$mf" ]; then
        log_error "Mandatory DR configuration missing or empty: $mf. Aborting."
        exit 1
    fi
done

python3 "$GENERATION_HELPER" stage-config \
    --app-root "$APP_ROOT" --shared-root "$SHARED_ROOT" \
    --current-root "$CURRENT_ROOT" --storage-app-dir "$STORAGE_APP_DIR" \
    --destination "$CONF_STAGE" > "${STAGE_DIR}/staged-source-plan.json"
if ! cmp -s "${STAGE_DIR}/source-plan.json" "${STAGE_DIR}/staged-source-plan.json"; then
    log_error "Active release sources changed during backup preflight. Retry after deployment completes."
    exit 1
fi

cp -f "${SYSTEM_ROOT}"/etc/nginx/sites-available/ayaan-*.conf "${CONF_STAGE}/nginx/"
cp -f "${SYSTEM_ROOT}"/etc/nginx/conf.d/*.conf "${CONF_STAGE}/nginx/"
cp -f "${SYSTEM_ROOT}"/etc/supervisor/conf.d/*.conf "${CONF_STAGE}/supervisor/"
cp -r "${SYSTEM_ROOT}/etc/php/8.4/fpm" "${CONF_STAGE}/php/" 2>/dev/null || true
cp -f "${SYSTEM_ROOT}"/etc/systemd/system/ayaan-*.service "${SYSTEM_ROOT}"/etc/systemd/system/ayaan-*.timer "${CONF_STAGE}/systemd/"
cp -f "${SYSTEM_ROOT}"/usr/local/bin/ayaan-*.sh "${CONF_STAGE}/scripts/"
cp -f "$GENERATION_HELPER" "$SNAPSHOT_HELPER" "${CONF_STAGE}/scripts/"

if [ -f "${SYSTEM_ROOT}/home/ayaan/.pm2/dump.pm2" ]; then
    cp "${SYSTEM_ROOT}/home/ayaan/.pm2/dump.pm2" "${CONF_STAGE}/pm2/dump.pm2"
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
python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["commit_sha"])' \
    "${CONF_STAGE}/release/RELEASE_METADATA.json" > "${CONF_STAGE}/system/git_commit_sha.txt"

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

STORAGE_PATHS=("${PUBLIC_MEDIA_ROOT}" "${PRIVATE_STORAGE_ROOT}")
log "Computing complete SHA-256 coverage for storage, database and configuration..."
python3 "$SNAPSHOT_HELPER" capture --stage-dir "$STAGE_DIR" --storage-app-dir "$STORAGE_APP_DIR" \
    > "${STAGE_DIR}/capture-result.json"
COVERAGE_FILE="${STAGE_DIR}/manifest/coverage.json"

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
    "${STAGE_DIR}/manifest" > "${SNAPSHOT_RAW_LOG}" 2> "${STAGE_DIR}/restic-backup.stderr"
RESTIC_EXIT=$?
set -e

rm -f "${EXCLUDE_FILE}"
EXCLUDE_FILE=""

if [ "${RESTIC_EXIT}" -ne 0 ]; then
    log_error "Restic backup failed (exit ${RESTIC_EXIT}); no success record will be emitted."
    exit 1
fi

SNAPSHOT_ID=$(python3 "$SNAPSHOT_HELPER" summary --file "${SNAPSHOT_RAW_LOG}")
if ! restic ls --json "${SNAPSHOT_ID}" > "${STAGE_DIR}/snapshot-index.jsonl" 2> "${STAGE_DIR}/restic-ls.stderr"; then
    log_error "Snapshot index retrieval failed for ${SNAPSHOT_ID}."
    exit 1
fi
python3 "$SNAPSHOT_HELPER" snapshot --listing "${STAGE_DIR}/snapshot-index.jsonl" \
    --snapshot "$SNAPSHOT_ID" --coverage "$COVERAGE_FILE"
log "Snapshot ${SNAPSHOT_ID} coverage verified (database, globals, public/private storage and active configuration)."
log "Restore acceptance requires TARGET_SNAPSHOT=${SNAPSHOT_ID} ayaan-independent-verify.sh."

set +e
REPO_RAW_STATS=$(restic stats --mode raw-data --json 2>/dev/null)
STATS_STATUS=$?
set -e
if [ "${STATS_STATUS}" -eq 0 ] && [ -n "${REPO_RAW_STATS}" ]; then
    REPO_RAW_BYTES=$(printf '%s' "$REPO_RAW_STATS" | python3 -c 'import json,sys; n=json.load(sys.stdin)["total_size"]; assert type(n) is int and n >= 0; print(n)' 2>/dev/null || echo "0")
    FREE_TIER_BYTES=10737418240
    WARN_THRESHOLD_BYTES=7516192768
    PERCENT_USED=$(awk "BEGIN {printf \"%.2f\", (${REPO_RAW_BYTES}/${FREE_TIER_BYTES})*100}")
    log "Repository Raw Size: ${REPO_RAW_BYTES} bytes (${PERCENT_USED}% of 10 GiB threshold)."
    if [ "${REPO_RAW_BYTES}" -ge "${WARN_THRESHOLD_BYTES}" ]; then
        log_error "HIGH-PRIORITY ALERT: Restic repository reached >=70% of 10 GiB quota."
    fi
fi

BACKUP_COMPLETE=true
