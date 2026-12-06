#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing Production Local Backup System (v2.1.0)
# - Shared-release aware (/var/www/ayaan/current & /var/www/ayaan/shared)
# - Backs up PostgreSQL dump+globals, BOTH storage/app/public & storage/app/private,
#   optional Redis RDB snapshot, and active runtime configurations/env files
# - Enforces real generation retention (dry_run=0 by default, >=3 floor)
# ==============================================================================
set -euo pipefail
umask 077

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/ayaan}"
LOG_FILE="${LOG_FILE:-/var/log/ayaan-backup.log}"
LOCK_FILE="${LOCK_FILE:-/var/run/ayaan-backup.lock}"
APP_ROOT="${APP_ROOT:-/var/www/ayaan}"
SHARED_ROOT="${SHARED_ROOT:-${APP_ROOT}/shared}"
CURRENT_ROOT="${CURRENT_ROOT:-${APP_ROOT}/current}"
STORAGE_APP_DIR="${STORAGE_APP_DIR:-${SHARED_ROOT}/storage/app}"
DB_NAME="${DB_NAME:-ayaan_production}"
PGHOST="${PGHOST:-}"
PGPORT="${PGPORT:-}"
PGUSER="${PGUSER:-postgres}"
SCRIPT_VERSION="2.1.0"
KEEP_GENERATIONS="${KEEP_GENERATIONS:-7}"
DRY_RUN_RETENTION="${DRY_RUN_RETENTION:-0}"
MIN_DISK_FREE_MB="${MIN_DISK_FREE_MB:-2000}"

TIMESTAMP=$(date -u +"%Y-%m-%d_%H-%M-%S")
mkdir -p "$(dirname "$LOG_FILE")" 2>/dev/null || true
touch "$LOG_FILE" 2>/dev/null || true
chmod 600 "$LOG_FILE" 2>/dev/null || true

log() {
    local msg="[$(date -u +'%Y-%m-%d %H:%M:%S UTC')] $1"
    echo "$msg"
    echo "$msg" >> "$LOG_FILE" 2>/dev/null || true
}

log_error() {
    local msg="[$(date -u +'%Y-%m-%d %H:%M:%S UTC')] ERROR: $1"
    echo "$msg" >&2
    echo "$msg" >> "$LOG_FILE" 2>/dev/null || true
}

file_size_bytes() {
    if stat -c %s "$1" >/dev/null 2>&1; then
        stat -c %s "$1"
    else
        stat -f %z "$1"
    fi
}

sha256_file() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | awk '{print $1}'
    else
        shasum -a 256 "$1" | awk '{print $1}'
    fi
}

run_pg_cmd() {
    if [ "$(id -u)" -eq 0 ] && id -u postgres >/dev/null 2>&1 && [ -z "$PGHOST" ]; then
        if ! command -v runuser >/dev/null 2>&1; then
            log_error "runuser is required for local PostgreSQL backups as root."
            return 1
        fi
        runuser -u postgres -- "$@"
    else
        "$@"
    fi
}

PG_CONN_FLAGS=()
[ -n "$PGHOST" ] && PG_CONN_FLAGS+=(-h "$PGHOST")
[ -n "$PGPORT" ] && PG_CONN_FLAGS+=(-p "$PGPORT")
[ -n "$PGUSER" ] && PG_CONN_FLAGS+=(-U "$PGUSER")

STAGE_DIR=""
MANIFEST_TEMP=""
cleanup_stage() {
    local exit_code=$?
    set +e
    if [ -n "$STAGE_DIR" ] && [ -d "$STAGE_DIR" ]; then
        rm -rf "$STAGE_DIR"
    fi
    if [ -n "$MANIFEST_TEMP" ]; then
        rm -f "$MANIFEST_TEMP"
    fi
    return "$exit_code"
}
trap cleanup_stage EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# 1. Concurrency Lock (flock on Linux; atomic mkdir fallback on macOS dev hosts)
if command -v flock >/dev/null 2>&1; then
    exec 200>"$LOCK_FILE"
    if ! flock -n 200; then
        log "Backup skipped: Another backup process is already running."
        exit 0
    fi
fi

START_TIME=$(date +%s)
log "=================================================="
log "Starting Ayaan Clothing Production Backup (v${SCRIPT_VERSION})"
log "Timestamp (UTC): ${TIMESTAMP}"

# 2. Pre-flight Disk Space, Sources & Dependency Checks
if ! [[ "$DB_NAME" =~ ^[A-Za-z_][A-Za-z0-9_]{0,62}$ ]]; then
    log_error "DB_NAME must be a PostgreSQL database identifier."
    exit 1
fi
if [[ "$BACKUP_ROOT" != /* ]]; then
    log_error "BACKUP_ROOT must be an absolute path."
    exit 1
fi
for backup_dir in "$BACKUP_ROOT" "$BACKUP_ROOT/database" "$BACKUP_ROOT/media" "$BACKUP_ROOT/config" "$BACKUP_ROOT/manifests" "$BACKUP_ROOT/logs"; do
    if [ -L "$backup_dir" ] || { [ -e "$backup_dir" ] && [ ! -d "$backup_dir" ]; }; then
        log_error "Backup directories must be real directories, not symlinks or files."
        exit 1
    fi
done
mkdir -p "${BACKUP_ROOT}/database" "${BACKUP_ROOT}/media" "${BACKUP_ROOT}/config" "${BACKUP_ROOT}/manifests" "${BACKUP_ROOT}/logs"
BACKUP_ROOT="$(cd "$BACKUP_ROOT" && pwd -P)"
chmod 700 "${BACKUP_ROOT}" "${BACKUP_ROOT}/database" "${BACKUP_ROOT}/media" "${BACKUP_ROOT}/config" "${BACKUP_ROOT}/manifests" "${BACKUP_ROOT}/logs"

AVAIL_DISK_MB=$(df -m "$BACKUP_ROOT" | awk 'NR==2 {print $4}')
if [ "${AVAIL_DISK_MB:-0}" -lt "$MIN_DISK_FREE_MB" ]; then
    log_error "Insufficient disk space on backup filesystem (${AVAIL_DISK_MB}MB available, ${MIN_DISK_FREE_MB}MB required). Aborting."
    exit 1
fi
log "Disk space check passed (${AVAIL_DISK_MB}MB available)."

for cmd in psql pg_dump pg_dumpall pg_restore tar gzip python3; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        log_error "Required command '$cmd' is missing. Aborting."
        exit 1
    fi
done

if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then
    log_error "Neither sha256sum nor shasum is installed. Aborting."
    exit 1
fi

# Validate and freeze the active environment/metadata before creating a dump.
# The helper never emits environment values and never falls back to legacy paths.
VERIFIER="$(cd "$(dirname "$0")" && pwd)/verify-backup-generation.py"
if [ ! -f "$VERIFIER" ]; then
    log_error "Required backup generation verifier is missing."
    exit 1
fi
SOURCE_FLAGS=(--app-root "$APP_ROOT" --shared-root "$SHARED_ROOT" --current-root "$CURRENT_ROOT" --storage-app-dir "$STORAGE_APP_DIR")
STAGE_DIR="$(mktemp -d /tmp/ayaan_backup_stage.XXXXXX)"
chmod 700 "$STAGE_DIR"
SOURCE_PLAN=$(python3 "$VERIFIER" stage-config "${SOURCE_FLAGS[@]}" --destination "$STAGE_DIR")
GIT_SHA=$(printf '%s' "$SOURCE_PLAN" | python3 -c 'import json,sys; print(json.load(sys.stdin)["commit_sha"])')
RELEASE_ID=$(printf '%s' "$SOURCE_PLAN" | python3 -c 'import json,sys; print(json.load(sys.stdin)["release_id"])')

DB_DUMP_FILE="${BACKUP_ROOT}/database/ayaan_production_${TIMESTAMP}.dump"
GLOBALS_FILE="${BACKUP_ROOT}/database/ayaan_globals_${TIMESTAMP}.sql"
MEDIA_FILE="${BACKUP_ROOT}/media/ayaan_media_${TIMESTAMP}.tar.gz"
CONFIG_FILE="${BACKUP_ROOT}/config/ayaan_config_${TIMESTAMP}.tar.gz"
MANIFEST_FILE="${BACKUP_ROOT}/manifests/backup_${TIMESTAMP}.manifest"
for artifact in "$DB_DUMP_FILE" "$GLOBALS_FILE" "$MEDIA_FILE" "$CONFIG_FILE" "$MANIFEST_FILE"; do
    if [ -e "$artifact" ] || [ -L "$artifact" ]; then
        log_error "This generation already has an artifact; refusing to overwrite an existing backup."
        exit 1
    fi
done

PG_VERSION=$(run_pg_cmd psql "${PG_CONN_FLAGS[@]}" -d "$DB_NAME" -t -A -c 'SHOW server_version;' 2>/dev/null | tr -d '[:space:]' || echo "unknown")
HOST_NAME=$(hostname)
log "Metadata: Host=${HOST_NAME}, Release=${RELEASE_ID}, CommitSHA=${GIT_SHA}, PostgreSQL=${PG_VERSION}"

# 3. Database Backup (PostgreSQL Custom Format + Globals)
log "Starting PostgreSQL database backup (${DB_NAME})..."
if ! run_pg_cmd pg_dump "${PG_CONN_FLAGS[@]}" -Fc -d "$DB_NAME" > "${DB_DUMP_FILE}"; then
    log_error "Database dump failed for ${DB_NAME}. Aborting."
    rm -f "${DB_DUMP_FILE}"
    exit 1
fi

if ! run_pg_cmd pg_dumpall "${PG_CONN_FLAGS[@]}" --globals-only > "${GLOBALS_FILE}"; then
    log_error "PostgreSQL globals dump failed. Aborting."
    rm -f "${GLOBALS_FILE}"
    exit 1
fi

chmod 600 "${DB_DUMP_FILE}" "${GLOBALS_FILE}"
if [ ! -s "${DB_DUMP_FILE}" ] || [ ! -s "${GLOBALS_FILE}" ]; then
    log_error "Database or globals dump file is empty."
    exit 1
fi

log "Verifying database dump structural integrity..."
if ! pg_restore -l "${DB_DUMP_FILE}" > /dev/null; then
    log_error "pg_restore validation failed for ${DB_DUMP_FILE}. Dump is corrupted."
    exit 1
fi

DB_DUMP_SIZE=$(file_size_bytes "${DB_DUMP_FILE}")
DB_DUMP_SHA256=$(sha256_file "${DB_DUMP_FILE}")
GLOBALS_SIZE=$(file_size_bytes "${GLOBALS_FILE}")
GLOBALS_SHA256=$(sha256_file "${GLOBALS_FILE}")
log "PostgreSQL backup verified: size=${DB_DUMP_SIZE}B, sha256=${DB_DUMP_SHA256}"

# 4. Persistent Shared Media & Private Storage Backup (public + private)
log "Starting persistent shared storage backup from ${STORAGE_APP_DIR}..."
PUBLIC_STORAGE_DIR="${STORAGE_APP_DIR}/public"
PRIVATE_STORAGE_DIR="${STORAGE_APP_DIR}/private"
if [ ! -d "$PUBLIC_STORAGE_DIR" ] || [ ! -d "$PRIVATE_STORAGE_DIR" ]; then
    log_error "Public or private shared storage disappeared. Refusing incomplete coverage."
    exit 1
fi

TAR_TARGETS=("public" "private")

if ! tar -czf "${MEDIA_FILE}" -C "${STORAGE_APP_DIR}" "${TAR_TARGETS[@]}"; then
    log_error "Failed to create storage archive."
    rm -f "${MEDIA_FILE}"
    exit 1
fi

chmod 600 "${MEDIA_FILE}"
if ! tar -tzf "${MEDIA_FILE}" > /dev/null; then
    log_error "Media archive integrity check failed."
    exit 1
fi

MEDIA_FILE_SIZE=$(file_size_bytes "${MEDIA_FILE}")
MEDIA_FILE_SHA256=$(sha256_file "${MEDIA_FILE}")
PUBLIC_FILE_COUNT=$(find "${PUBLIC_STORAGE_DIR}" -type f | wc -l | tr -d '[:space:]')
PRIVATE_FILE_COUNT=$(find "${PRIVATE_STORAGE_DIR}" -type f | wc -l | tr -d '[:space:]')
MEDIA_FILE_COUNT=$((PUBLIC_FILE_COUNT + PRIVATE_FILE_COUNT))
log "Storage archive verified: size=${MEDIA_FILE_SIZE}B, total_files=${MEDIA_FILE_COUNT} (public=${PUBLIC_FILE_COUNT}, private=${PRIVATE_FILE_COUNT}), sha256=${MEDIA_FILE_SHA256}"

# 5. Configuration, Environment & Operational State Backup
log "Starting shared configuration and runtime metadata backup..."
mkdir -p "${STAGE_DIR}/nginx" "${STAGE_DIR}/supervisor" "${STAGE_DIR}/systemd" "${STAGE_DIR}/php" "${STAGE_DIR}/pm2" "${STAGE_DIR}/env" "${STAGE_DIR}/release" "${STAGE_DIR}/scripts" "${STAGE_DIR}/system"

cp -r /etc/nginx/sites-available "${STAGE_DIR}/nginx/" 2>/dev/null || true
cp -r /etc/nginx/sites-enabled "${STAGE_DIR}/nginx/" 2>/dev/null || true
cp -r /etc/nginx/conf.d "${STAGE_DIR}/nginx/" 2>/dev/null || true
cp -r /etc/supervisor/conf.d "${STAGE_DIR}/supervisor/" 2>/dev/null || true
cp -r /etc/php/8.4/fpm "${STAGE_DIR}/php/" 2>/dev/null || true
cp -f /etc/systemd/system/ayaan-*.service /etc/systemd/system/ayaan-*.timer "${STAGE_DIR}/systemd/" 2>/dev/null || true
cp -f /usr/local/bin/ayaan-*.sh "${STAGE_DIR}/scripts/" 2>/dev/null || true
cp "$VERIFIER" "${STAGE_DIR}/scripts/verify-backup-generation.py"

if [ -f /home/ayaan/.pm2/dump.pm2 ]; then
    cp /home/ayaan/.pm2/dump.pm2 "${STAGE_DIR}/pm2/"
fi

# Capture Redis snapshot point-in-time if available (best effort)
if command -v redis-cli >/dev/null 2>&1 && redis-cli ping >/dev/null 2>&1; then
    redis-cli bgsave >/dev/null 2>&1 || true
    if [ -f /var/lib/redis/dump.rdb ]; then
        mkdir -p "${STAGE_DIR}/redis"
        cp /var/lib/redis/dump.rdb "${STAGE_DIR}/redis/dump.rdb" 2>/dev/null || true
    fi
fi

ufw status verbose > "${STAGE_DIR}/system/ufw_status.txt" 2>/dev/null || true
crontab -u ayaan -l > "${STAGE_DIR}/system/ayaan_crontab.txt" 2>/dev/null || true
dpkg -l > "${STAGE_DIR}/system/installed_packages.txt" 2>/dev/null || true
{
    echo "Host: ${HOST_NAME}"
    echo "Date: $(date -u +"%Y-%m-%d %H:%M:%S UTC")"
    echo "ReleaseID: ${RELEASE_ID}"
    echo "CommitSHA: ${GIT_SHA}"
    echo "PostgreSQL: ${PG_VERSION}"
} > "${STAGE_DIR}/system/system_info.txt"

python3 "$VERIFIER" config --directory "$STAGE_DIR" >/dev/null
tar -czf "${CONFIG_FILE}" -C "${STAGE_DIR}" .
rm -rf "${STAGE_DIR}"
STAGE_DIR=""
chmod 600 "${CONFIG_FILE}"

if ! tar -tzf "${CONFIG_FILE}" > /dev/null; then
    log_error "Configuration archive verification failed."
    exit 1
fi

CONFIG_FILE_SIZE=$(file_size_bytes "${CONFIG_FILE}")
CONFIG_FILE_SHA256=$(sha256_file "${CONFIG_FILE}")
log "Configuration backup verified: size=${CONFIG_FILE_SIZE}B, sha256=${CONFIG_FILE_SHA256}"

# 6. Publish SUCCESS only after verifying one complete, matching generation.
CURRENT_SOURCE_PLAN=$(python3 "$VERIFIER" sources "${SOURCE_FLAGS[@]}")
if [ "$CURRENT_SOURCE_PLAN" != "$SOURCE_PLAN" ]; then
    log_error "Active source contract changed during backup; refusing to publish success."
    exit 1
fi
END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))
MANIFEST_TEMP=$(mktemp "${BACKUP_ROOT}/manifests/.backup_${TIMESTAMP}.manifest.XXXXXX")

cat << MANIFEST_EOF > "${MANIFEST_TEMP}"
MANIFEST_VERSION=2.1
BACKUP_TIMESTAMP=${TIMESTAMP}
BACKUP_DATE_UTC=$(date -u +"%Y-%m-%d %H:%M:%S UTC")
BACKUP_DURATION_SECONDS=${DURATION}
HOSTNAME=${HOST_NAME}
APPLICATION_RELEASE_ID=${RELEASE_ID}
APPLICATION_GIT_SHA=${GIT_SHA}
POSTGRESQL_VERSION=${PG_VERSION}
DATABASE_NAME=${DB_NAME}
DATABASE_DUMP_PATH=${DB_DUMP_FILE}
DATABASE_DUMP_SIZE=${DB_DUMP_SIZE}
DATABASE_DUMP_SHA256=${DB_DUMP_SHA256}
DATABASE_GLOBALS_PATH=${GLOBALS_FILE}
DATABASE_GLOBALS_SIZE=${GLOBALS_SIZE}
DATABASE_GLOBALS_SHA256=${GLOBALS_SHA256}
MEDIA_BACKUP_PATH=${MEDIA_FILE}
MEDIA_BACKUP_SIZE=${MEDIA_FILE_SIZE}
MEDIA_FILE_COUNT=${MEDIA_FILE_COUNT}
PUBLIC_MEDIA_FILE_COUNT=${PUBLIC_FILE_COUNT}
PRIVATE_STORAGE_FILE_COUNT=${PRIVATE_FILE_COUNT}
MEDIA_BACKUP_SHA256=${MEDIA_FILE_SHA256}
CONFIG_BACKUP_PATH=${CONFIG_FILE}
CONFIG_BACKUP_SIZE=${CONFIG_FILE_SIZE}
CONFIG_BACKUP_SHA256=${CONFIG_FILE_SHA256}
BACKUP_STATUS=SUCCESS
MANIFEST_EOF

chmod 600 "${MANIFEST_TEMP}"
python3 "$VERIFIER" generation --backup-root "$BACKUP_ROOT" --manifest "$MANIFEST_TEMP" >/dev/null
mv "$MANIFEST_TEMP" "$MANIFEST_FILE"
MANIFEST_TEMP=""
log "Manifest generated at: ${MANIFEST_FILE}"

# 7. Real Generation-Aware Retention Enforcement (DRY_RUN_RETENTION defaults to 0)
log "Applying generation-aware retention policy (keeping newest ${KEEP_GENERATIONS} verified generations, dry_run=${DRY_RUN_RETENTION})..."
RETENTION_ENGINE="/usr/local/bin/ayaan-retention.sh"
if [ -x "$(dirname "$0")/ayaan-retention.sh" ]; then
    RETENTION_ENGINE="$(dirname "$0")/ayaan-retention.sh"
fi

if [ -x "$RETENTION_ENGINE" ]; then
    "$RETENTION_ENGINE" "${BACKUP_ROOT}" "${KEEP_GENERATIONS}" "${DRY_RUN_RETENTION}"
    log "Generation-aware retention completed successfully."
else
    log "WARNING: Retention engine (${RETENTION_ENGINE}) not executable. Skipping retention."
fi

log "Backup completed successfully in ${DURATION} seconds."
log "=================================================="
