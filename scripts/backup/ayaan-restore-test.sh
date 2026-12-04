#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing Production Disaster Recovery Restore Test (v2.0.0)
# Safe, non-destructive end-to-end validation of the latest verified local
# backup generation against an isolated temporary PostgreSQL database & folders.
# ==============================================================================
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/ayaan}"
LOG_FILE="${LOG_FILE:-/tmp/ayaan-restore-test.log}"
PGHOST="${PGHOST:-}"
PGPORT="${PGPORT:-}"
PGUSER="${PGUSER:-postgres}"
MIN_TABLES="${MIN_TABLES:-60}"
TIMESTAMP=$(date -u +"%Y%m%d_%H%M%S")
TEST_DB="ayaan_restore_test_${TIMESTAMP}_$$"

if [ "${TEST_DB}" = "ayaan_production" ]; then
    echo "CRITICAL ERROR: Target restore test database must never be ayaan_production!" >&2
    exit 1
fi

log() {
    local msg="[$(date -u +'%Y-%m-%d %H:%M:%S UTC')] $1"
    echo "$msg"
    echo "$msg" >> "$LOG_FILE"
}

log_error() {
    local msg="[$(date -u +'%Y-%m-%d %H:%M:%S UTC')] ERROR: $1"
    echo "$msg" >&2
    echo "$msg" >> "$LOG_FILE"
}

sha256_file() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | awk '{print $1}'
    else
        shasum -a 256 "$1" | awk '{print $1}'
    fi
}

run_pg() {
    local cmd="$1"
    if [ "$(id -u)" -eq 0 ] && id -u postgres >/dev/null 2>&1 && [ -z "$PGHOST" ]; then
        su - postgres -c "$cmd"
    else
        eval "$cmd"
    fi
}

PG_CONN_FLAGS=()
[ -n "$PGHOST" ] && PG_CONN_FLAGS+=(-h "$PGHOST")
[ -n "$PGPORT" ] && PG_CONN_FLAGS+=(-p "$PGPORT")
[ -n "$PGUSER" ] && PG_CONN_FLAGS+=(-U "$PGUSER")

TEST_MEDIA_DIR=""
TEST_CONFIG_DIR=""
DB_CREATED=0

cleanup() {
    local rc=$?
    set +e
    if [ "${DB_CREATED}" -eq 1 ] && [ "${TEST_DB}" != "ayaan_production" ]; then
        run_pg "dropdb ${PG_CONN_FLAGS[*]:-} --if-exists '${TEST_DB}'" >/dev/null 2>&1 || true
    fi
    [ -n "${TEST_MEDIA_DIR}" ] && [ -d "${TEST_MEDIA_DIR}" ] && rm -rf "${TEST_MEDIA_DIR}"
    [ -n "${TEST_CONFIG_DIR}" ] && [ -d "${TEST_CONFIG_DIR}" ] && rm -rf "${TEST_CONFIG_DIR}"
    exit "$rc"
}
trap cleanup EXIT INT TERM

START_EPOCH=$(date +%s)
log "=================================================="
log "Starting Ayaan Clothing DR Restore Test (v2.0.0)"
log "Backup root: ${BACKUP_ROOT}"
log "Scratch DB:  ${TEST_DB}"
log "=================================================="

# 1. Discover latest verified manifest & artifacts
LATEST_MANIFEST=$(ls -t "${BACKUP_ROOT}/manifests"/backup_*.manifest 2>/dev/null | head -n 1 || true)
LATEST_DUMP=$(ls -t "${BACKUP_ROOT}/database"/ayaan_production_*.dump 2>/dev/null | head -n 1 || true)
LATEST_MEDIA=$(ls -t "${BACKUP_ROOT}/media"/ayaan_media_*.tar.gz 2>/dev/null | head -n 1 || true)
LATEST_CONFIG=$(ls -t "${BACKUP_ROOT}/config"/ayaan_config_*.tar.gz 2>/dev/null | head -n 1 || true)

if [ -n "${LATEST_MANIFEST}" ] && [ -f "${LATEST_MANIFEST}" ]; then
    log "Using manifest: ${LATEST_MANIFEST}"
    # shellcheck disable=SC1090
    source <(grep -E '^(DATABASE_DUMP_PATH|DATABASE_DUMP_SHA256|MEDIA_BACKUP_PATH|MEDIA_BACKUP_SHA256|CONFIG_BACKUP_PATH|CONFIG_BACKUP_SHA256|BACKUP_TIMESTAMP)=' "${LATEST_MANIFEST}")
    [ -f "${DATABASE_DUMP_PATH:-}" ] && LATEST_DUMP="${DATABASE_DUMP_PATH}"
    [ -f "${MEDIA_BACKUP_PATH:-}" ] && LATEST_MEDIA="${MEDIA_BACKUP_PATH}"
    [ -f "${CONFIG_BACKUP_PATH:-}" ] && LATEST_CONFIG="${CONFIG_BACKUP_PATH}"

    if [ -n "${DATABASE_DUMP_SHA256:-}" ]; then
        ACTUAL_DB_SHA=$(sha256_file "${LATEST_DUMP}")
        [ "${ACTUAL_DB_SHA}" = "${DATABASE_DUMP_SHA256}" ] || { log_error "DB dump SHA mismatch!"; exit 1; }
    fi
    if [ -n "${MEDIA_BACKUP_SHA256:-}" ]; then
        ACTUAL_MED_SHA=$(sha256_file "${LATEST_MEDIA}")
        [ "${ACTUAL_MED_SHA}" = "${MEDIA_BACKUP_SHA256}" ] || { log_error "Media tarball SHA mismatch!"; exit 1; }
    fi
    if [ -n "${CONFIG_BACKUP_SHA256:-}" ]; then
        ACTUAL_CFG_SHA=$(sha256_file "${LATEST_CONFIG}")
        [ "${ACTUAL_CFG_SHA}" = "${CONFIG_BACKUP_SHA256}" ] || { log_error "Config tarball SHA mismatch!"; exit 1; }
    fi
    log "Manifest SHA-256 verification passed across DB, media, and config."
fi

if [ -z "${LATEST_DUMP}" ] || [ ! -s "${LATEST_DUMP}" ]; then
    log_error "No valid database dump found in ${BACKUP_ROOT}/database/"
    exit 1
fi

# 2. Isolated Database Restore
log "Creating isolated test database '${TEST_DB}'..."
run_pg "createdb ${PG_CONN_FLAGS[*]:-} '${TEST_DB}'"
DB_CREATED=1

log "Restoring '${LATEST_DUMP}' into '${TEST_DB}'..."
run_pg "pg_restore ${PG_CONN_FLAGS[*]:-} --no-owner --no-privileges -d '${TEST_DB}' '${LATEST_DUMP}'"

TABLE_COUNT=$(run_pg "psql ${PG_CONN_FLAGS[*]:-} -d '${TEST_DB}' -t -A -c \"SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';\"")
log "Restored tables: ${TABLE_COUNT} (min expected: ${MIN_TABLES})"
if [ "${TABLE_COUNT}" -lt "${MIN_TABLES}" ]; then
    log_error "Restored table count (${TABLE_COUNT}) < ${MIN_TABLES}"
    exit 1
fi

ORPHAN_COUNT=$(run_pg "psql ${PG_CONN_FLAGS[*]:-} -d '${TEST_DB}' -t -A -c \"
SELECT (
  (SELECT count(*) FROM products WHERE brand_id IS NOT NULL AND brand_id NOT IN (SELECT id FROM brands)) +
  (SELECT count(*) FROM order_items WHERE order_id NOT IN (SELECT id FROM orders)) +
  (SELECT count(*) FROM inventories WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products))
);\"")
log "Relational orphan rows detected: ${ORPHAN_COUNT} (expected: 0)"
[ "${ORPHAN_COUNT}" -eq 0 ] || { log_error "Foreign key orphan corruption detected!"; exit 1; }

# 3. Media + Private Storage Extraction Verification
if [ -n "${LATEST_MEDIA}" ] && [ -f "${LATEST_MEDIA}" ]; then
    TEST_MEDIA_DIR=$(mktemp -d /tmp/ayaan_restore_media_test.XXXXXX)
    tar -xzf "${LATEST_MEDIA}" -C "${TEST_MEDIA_DIR}"
    [ -d "${TEST_MEDIA_DIR}/public" ] || { log_error "Missing public/ in media tarball"; exit 1; }
    PUBLIC_CNT=$(find "${TEST_MEDIA_DIR}/public" -type f | wc -l | tr -d '[:space:]')
    PRIVATE_CNT=0
    [ -d "${TEST_MEDIA_DIR}/private" ] && PRIVATE_CNT=$(find "${TEST_MEDIA_DIR}/private" -type f | wc -l | tr -d '[:space:]')
    log "Media restore verified: public_files=${PUBLIC_CNT}, private_files=${PRIVATE_CNT}"
fi

# 4. Config Extraction Verification
if [ -n "${LATEST_CONFIG}" ] && [ -f "${LATEST_CONFIG}" ]; then
    TEST_CONFIG_DIR=$(mktemp -d /tmp/ayaan_restore_config_test.XXXXXX)
    tar -xzf "${LATEST_CONFIG}" -C "${TEST_CONFIG_DIR}"
    if [ ! -f "${TEST_CONFIG_DIR}/env/backend.env.shared" ] && [ ! -f "${TEST_CONFIG_DIR}/env/backend.env.backend" ]; then
        log "WARNING: No backend.env snapshot found inside config archive."
    fi
    [ -d "${TEST_CONFIG_DIR}/nginx" ] || { log_error "Missing nginx directory in config archive"; exit 1; }
    log "Configuration restore verified cleanly."
fi

END_EPOCH=$(date +%s)
log "=================================================="
log "ALL DR RESTORE VERIFICATION CHECKS PASSED in $((END_EPOCH - START_EPOCH))s"
log "=================================================="
