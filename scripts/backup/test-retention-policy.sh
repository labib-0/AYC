#!/usr/bin/env bash
# ==============================================================================
# AYC - Synthetic Test Suite for Generation-Aware Backup Retention
# Sources scripts/backup/ayaan-retention.sh directly so tests verify real code.
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/backup/ayaan-retention.sh
source "${SCRIPT_DIR}/ayaan-retention.sh"

# --- SYNTHETIC TESTS ---
echo "================================================================="
echo "Running Synthetic Test Suite for apply_generation_retention"
echo "================================================================="

TEST_DIR=$(mktemp -d /tmp/ayc_retention_test.XXXXXX)
trap 'rm -rf "$TEST_DIR"' EXIT

mkdir -p "${TEST_DIR}/database" "${TEST_DIR}/media" "${TEST_DIR}/config" "${TEST_DIR}/manifests"

create_generation() {
    local ts="$1"
    echo "BACKUP_STATUS=SUCCESS" > "${TEST_DIR}/manifests/backup_${ts}.manifest"
    echo "PGDMP-TEST" > "${TEST_DIR}/database/ayaan_production_${ts}.dump"
    echo "-- globals" > "${TEST_DIR}/database/ayaan_globals_${ts}.sql"
    echo "tar-media" > "${TEST_DIR}/media/ayaan_media_${ts}.tar.gz"
    echo "tar-config" > "${TEST_DIR}/config/ayaan_config_${ts}.tar.gz"
}

# Test 1: Minimum floor safety check
echo "Test 1: Reject keep_gens < 3..."
if apply_generation_retention "$TEST_DIR" 2 0 >/dev/null 2>&1; then
    echo "FAIL: Allowed keep_gens < 3"
    exit 1
else
    echo "PASS: Rejected keep_gens < 3"
fi

# Create 5 synthetic generations: Day 1 through Day 5
create_generation "2026-10-15_02-00-00"
create_generation "2026-10-16_02-00-00"
create_generation "2026-10-17_02-00-00"
create_generation "2026-10-18_02-00-00"
create_generation "2026-10-19_02-00-00"

# Also add special/unrelated files that MUST NOT be touched
echo "orphan" > "${TEST_DIR}/media/orphaned_media_backup_20261018_105552.tar.gz"
echo "standalone" > "${TEST_DIR}/database/ayaan_production_2026-10-16_06-12-16.dump"
echo "-- custom" > "${TEST_DIR}/database/custom_manual_export.sql"

# Test 2: If keep_gens = 5 and total = 5, nothing pruned
echo -e "\nTest 2: keep_gens = 5 with 5 generations..."
apply_generation_retention "$TEST_DIR" 5 0 | grep "No pruning needed"
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-15_02-00-00.dump" ] || { echo "FAIL: Day 1 deleted"; exit 1; }
echo "PASS: Nothing pruned when total <= keep_gens"

# Test 3: Add 6th and 7th generations, keep 4 (so oldest 3 should be pruned)
create_generation "2026-10-20_02-00-00"
create_generation "2026-10-21_02-00-00"

# Protect Day 2 via whitelist
echo "2026-10-16_02-00-00" > "${TEST_DIR}/.protected_files"

echo -e "\nTest 3: Dry run with 7 generations, keep 4, with Day 2 protected..."
apply_generation_retention "$TEST_DIR" 4 1 | grep "DRY RUN"
# Verify dry run did not delete anything
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-15_02-00-00.dump" ] || { echo "FAIL: Dry run deleted Day 1"; exit 1; }
echo "PASS: Dry run preserved all files"

echo -e "\nTest 4: Real execution with 7 generations, keep 4, with Day 2 protected..."
apply_generation_retention "$TEST_DIR" 4 0

# Check retained:
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-21_02-00-00.dump" ] || { echo "FAIL: Day 7 deleted"; exit 1; }
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-20_02-00-00.dump" ] || { echo "FAIL: Day 6 deleted"; exit 1; }
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-19_02-00-00.dump" ] || { echo "FAIL: Day 5 deleted"; exit 1; }
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-18_02-00-00.dump" ] || { echo "FAIL: Day 4 deleted"; exit 1; }

# Day 3 (older): pruned!
[ ! -f "${TEST_DIR}/database/ayaan_production_2026-10-17_02-00-00.dump" ] || { echo "FAIL: Day 3 not deleted"; exit 1; }
[ ! -f "${TEST_DIR}/media/ayaan_media_2026-10-17_02-00-00.tar.gz" ] || { echo "FAIL: Day 3 media not deleted"; exit 1; }

# Day 2 (older, but PROTECTED via whitelist): MUST BE RETAINED!
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-16_02-00-00.dump" ] || { echo "FAIL: Day 2 was protected but deleted!"; exit 1; }
[ -f "${TEST_DIR}/media/ayaan_media_2026-10-16_02-00-00.tar.gz" ] || { echo "FAIL: Day 2 media deleted!"; exit 1; }

# Day 1 (older, un-protected): pruned!
[ ! -f "${TEST_DIR}/database/ayaan_production_2026-10-15_02-00-00.dump" ] || { echo "FAIL: Day 1 not deleted"; exit 1; }

# Check that non-standard and orphan files were 100% UNTOUCHED:
[ -f "${TEST_DIR}/media/orphaned_media_backup_20261018_105552.tar.gz" ] || { echo "FAIL: Orphan media was deleted!"; exit 1; }
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-16_06-12-16.dump" ] || { echo "FAIL: Historical standalone dump was deleted!"; exit 1; }
[ -f "${TEST_DIR}/database/custom_manual_export.sql" ] || { echo "FAIL: Custom SQL was deleted!"; exit 1; }

# Test 5: Failed/partial newest runs must NOT count toward keep quota to prune verified old backups
create_generation "2026-10-22_02-00-00"
rm -f "${TEST_DIR}/media/ayaan_media_2026-10-22_02-00-00.tar.gz"
echo "BACKUP_STATUS=FAILED" > "${TEST_DIR}/manifests/backup_2026-10-22_02-00-00.manifest"
apply_generation_retention "$TEST_DIR" 4 0
[ -f "${TEST_DIR}/database/ayaan_production_2026-10-18_02-00-00.dump" ] || { echo "FAIL: Partial failed run pushed Day 18 out of verified quota!"; exit 1; }
echo "PASS: Failed/partial newest backup did not displace verified generations."

echo -e "\n================================================================="
echo "ALL SYNTHETIC RETENTION TESTS PASSED SUCCESSFULLY!"
echo "================================================================="
