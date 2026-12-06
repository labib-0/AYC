#!/usr/bin/env bash
# Real retention script + strict tar/hash/config fixtures; no PostgreSQL required.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
exec python3 "${REPO_ROOT}/tests/backup-restore-retention.test.py" RetentionTests -v
