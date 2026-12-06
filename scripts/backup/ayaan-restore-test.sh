#!/usr/bin/env bash
# Full local DR verification uses the same complete generation and isolated DB
# audit as the standalone helper. Archives are inspected without unsafe extraction.
set -euo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RESTORE_HELPER="${SCRIPT_DIR}/verify-isolated-db-restore.sh"
[ -f "$RESTORE_HELPER" ] && [ ! -L "$RESTORE_HELPER" ] || {
    printf 'RESTORE ERROR: Isolated restore helper is missing.\n' >&2
    exit 1
}
export LOG_FILE="${LOG_FILE:-/tmp/ayaan-restore-test.log}"
exec bash "$RESTORE_HELPER" "$@"
