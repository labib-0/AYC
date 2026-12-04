#!/usr/bin/env bash
# ==============================================================================
# AYC - Isolated PostgreSQL Database Restore & Schema Integrity Audit (v2.0.0)
# Dynamically selects latest dump from BACKUP_ROOT (or explicit DUMP_FILE arg)
# and verifies schema + FK integrity in an isolated scratch DB.
# ==============================================================================
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/ayaan}"
DUMP_FILE="${1:-$(ls -t "${BACKUP_ROOT}/database"/ayaan_production_*.dump 2>/dev/null | head -n 1 || true)}"
PGHOST="${PGHOST:-}"
PGPORT="${PGPORT:-}"
PGUSER="${PGUSER:-postgres}"
MIN_TABLES="${MIN_TABLES:-60}"
TIMESTAMP=$(date -u +"%Y%m%d_%H%M%S")
TEST_DB="ayaan_db_restore_audit_${TIMESTAMP}_$$"

if [ "${TEST_DB}" = "ayaan_production" ]; then
    echo "CRITICAL SAFETY ERROR: Cannot target ayaan_production" >&2
    exit 1
fi

if [ -z "${DUMP_FILE}" ] || [ ! -s "${DUMP_FILE}" ]; then
    echo "ERROR: No valid database dump provided or discovered in ${BACKUP_ROOT}/database/" >&2
    exit 1
fi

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

DB_CREATED=0
cleanup() {
    set +e
    if [ "$DB_CREATED" -eq 1 ] && [ "${TEST_DB}" != "ayaan_production" ]; then
        run_pg "dropdb ${PG_CONN_FLAGS[*]:-} --if-exists '${TEST_DB}'" >/dev/null 2>&1 || true
    fi
}
trap cleanup EXIT INT TERM

echo "===================================================================="
echo "AYC Isolated Database Restore & Integrity Verification"
echo "Dump: ${DUMP_FILE}"
echo "Scratch DB: ${TEST_DB}"
echo "===================================================================="

pg_restore -l "${DUMP_FILE}" > /dev/null
run_pg "createdb ${PG_CONN_FLAGS[*]:-} '${TEST_DB}'"
DB_CREATED=1
run_pg "pg_restore ${PG_CONN_FLAGS[*]:-} --no-owner --no-privileges -d '${TEST_DB}' '${DUMP_FILE}'"

TABLES=$(run_pg "psql ${PG_CONN_FLAGS[*]:-} -d '${TEST_DB}' -t -A -c \"SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';\"")
echo "Restored base tables: ${TABLES} (min expected: ${MIN_TABLES})"
[ "${TABLES}" -ge "${MIN_TABLES}" ] || { echo "Table count check failed"; exit 1; }

ORPHANS=$(run_pg "psql ${PG_CONN_FLAGS[*]:-} -d '${TEST_DB}' -t -A -c \"
SELECT (
  (SELECT count(*) FROM products WHERE brand_id IS NOT NULL AND brand_id NOT IN (SELECT id FROM brands)) +
  (SELECT count(*) FROM order_items WHERE order_id NOT IN (SELECT id FROM orders))
);\"")
echo "FK orphan count: ${ORPHANS} (expected: 0)"
[ "${ORPHANS}" -eq 0 ] || { echo "FK orphan check failed"; exit 1; }

echo "===================================================================="
echo "ISOLATED DB RESTORE AUDIT PASSED CLEANLY (0 ERRORS)"
echo "===================================================================="
