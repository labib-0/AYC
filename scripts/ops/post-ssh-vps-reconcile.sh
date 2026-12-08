#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing (AYC) — Post-SSH VPS Reconciliation & Legacy Backup Pruning
# DRY-RUN by default. Pass `--apply` for mutations; legacy backup pruning also
# requires explicit `--yes-prune-legacy` and at least one verified v2.1 local
# generation plus offsite snapshot confirmation.
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

APPLY=false
YES_PRUNE_LEGACY=false
SKIP_OFFSITE_CHECK=false
DO_OWNERSHIP=false
DO_SSHD=false
DO_PRUNE_LEGACY=false

APP_DIR="${DEPLOY_APP_DIR:-/var/www/ayaan}"
BACKUP_ROOT="/var/backups/ayaan"
VERIFY_HELPER=""
SSHD_SRC="${REPO_ROOT}/scripts/ops/sshd-99-ayc-hardening.conf"
SSHD_DEST="/etc/ssh/sshd_config.d/99-ayc-hardening.conf"
ROLLBACK_DIR="/root/ayc-ops-rollback-$(date -u '+%Y%m%d_%H%M%S')"

usage() {
  cat <<'EOF'
Usage: scripts/ops/post-ssh-vps-reconcile.sh [ACTIONS] [OPTIONS]

Actions (default when none specified: audit all three steps in --dry-run):
  --all                    Run ownership, SSHD, and legacy backup steps
  --reconcile-ownership    Align /var/www/ayaan control paths to ayaan:ayaan
  --install-sshd           Validate and install scripts/ops/sshd-99-ayc-hardening.conf
  --prune-legacy-backups   Identify (or prune with --apply --yes-prune-legacy) pre-v2.1 backups

Safety Modes:
  --dry-run                Preview all actions without changing disk state (default)
  --apply                  Execute selected mutations on host
  --yes-prune-legacy       Required second gate alongside --apply to unlink pre-v2.1 backups
  --skip-offsite-check     Skip live restic snapshot check (isolated tests only)

Options:
  --app-dir PATH           Override /var/www/ayaan
  --backup-root PATH       Override /var/backups/ayaan
  --verify-helper PATH     Override verify-backup-generation.py path
  --sshd-src PATH          Override scripts/ops/sshd-99-ayc-hardening.conf
  --sshd-dest PATH         Override /etc/ssh/sshd_config.d/99-ayc-hardening.conf
  --rollback-dir PATH      Override rollback directory
  -h, --help               Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --apply) APPLY=true; shift ;;
    --dry-run) APPLY=false; shift ;;
    --yes-prune-legacy) YES_PRUNE_LEGACY=true; shift ;;
    --skip-offsite-check) SKIP_OFFSITE_CHECK=true; shift ;;
    --all) DO_OWNERSHIP=true; DO_SSHD=true; DO_PRUNE_LEGACY=true; shift ;;
    --reconcile-ownership) DO_OWNERSHIP=true; shift ;;
    --install-sshd) DO_SSHD=true; shift ;;
    --prune-legacy-backups) DO_PRUNE_LEGACY=true; shift ;;
    --app-dir) APP_DIR="$2"; shift 2 ;;
    --backup-root) BACKUP_ROOT="$2"; shift 2 ;;
    --verify-helper) VERIFY_HELPER="$2"; shift 2 ;;
    --sshd-src) SSHD_SRC="$2"; shift 2 ;;
    --sshd-dest) SSHD_DEST="$2"; shift 2 ;;
    --rollback-dir) ROLLBACK_DIR="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 1 ;;
  esac
done

if [[ "$DO_OWNERSHIP" != "true" && "$DO_SSHD" != "true" && "$DO_PRUNE_LEGACY" != "true" ]]; then
  DO_OWNERSHIP=true
  DO_SSHD=true
  DO_PRUNE_LEGACY=true
fi

if [[ -z "$VERIFY_HELPER" ]]; then
  if [[ -f "/usr/local/lib/ayaan-backup/verify-backup-generation.py" ]]; then
    VERIFY_HELPER="/usr/local/lib/ayaan-backup/verify-backup-generation.py"
  else
    VERIFY_HELPER="${REPO_ROOT}/scripts/backup/verify-backup-generation.py"
  fi
fi

run_priv() {
  if [[ "$APPLY" == "true" ]]; then
    if [[ $(id -u) -eq 0 ]]; then
      "$@"
    else
      sudo "$@"
    fi
  else
    if [[ $(id -u) -eq 0 ]]; then
      echo "[DRY-RUN] $*"
    else
      echo "[DRY-RUN] sudo $*"
    fi
  fi
}

reconcile_ownership() {
  echo "=== [1] Reconciling Non-Root Deploy Ownership (${APP_DIR}) ==="
  if [[ ! -d "$APP_DIR" ]]; then
    echo "ERROR: Application directory does not exist: $APP_DIR" >&2
    return 1
  fi
  run_priv chown ayaan:ayaan "$APP_DIR"
  [[ -e "${APP_DIR}/.deploy.lock" ]] && run_priv chown ayaan:ayaan "${APP_DIR}/.deploy.lock"
  [[ -L "${APP_DIR}/current" ]] && run_priv chown -h ayaan:ayaan "${APP_DIR}/current"
  local rel_paths=()
  local candidate
  for candidate in releases shared .git scripts; do
    if [[ -e "${APP_DIR}/${candidate}" ]]; then
      rel_paths+=("${APP_DIR}/${candidate}")
    fi
  done
  if [[ ${#rel_paths[@]} -gt 0 ]]; then
    run_priv chown -R ayaan:ayaan "${rel_paths[@]}"
  fi
  echo "✔ Ownership reconciliation step complete (APPLY=${APPLY})."
}

install_sshd_hardening() {
  echo "=== [2] Installing Hardened SSHD Drop-In (${SSHD_DEST}) ==="
  if [[ ! -f "$SSHD_SRC" ]]; then
    echo "ERROR: Missing SSHD template: $SSHD_SRC" >&2
    return 1
  fi
  if ! grep -q '^PermitRootLogin no$' "$SSHD_SRC" || ! grep -q '^PasswordAuthentication no$' "$SSHD_SRC" || ! grep -q '^AllowUsers ayaan$' "$SSHD_SRC"; then
    echo "ERROR: SSHD config template missing required PermitRootLogin/PasswordAuthentication/AllowUsers directives." >&2
    return 1
  fi
  if [[ "$APPLY" == "true" ]]; then
    if [[ ! -s /home/ayaan/.ssh/authorized_keys ]]; then
      echo "ERROR: Refusing SSHD lockout; /home/ayaan/.ssh/authorized_keys is missing or empty." >&2
      return 1
    fi
    run_priv mkdir -p "$ROLLBACK_DIR" "$(dirname "$SSHD_DEST")"
    if [[ -e "$SSHD_DEST" ]]; then
      run_priv cp -a "$SSHD_DEST" "${ROLLBACK_DIR}/$(basename "$SSHD_DEST")"
    fi
    run_priv cp "$SSHD_SRC" "$SSHD_DEST"
    run_priv chown root:root "$SSHD_DEST"
    run_priv chmod 0644 "$SSHD_DEST"
    if ! run_priv sshd -t; then
      echo "ERROR: sshd -t failed; restoring rollback copy if present." >&2
      if [[ -f "${ROLLBACK_DIR}/$(basename "$SSHD_DEST")" ]]; then
        run_priv cp -a "${ROLLBACK_DIR}/$(basename "$SSHD_DEST")" "$SSHD_DEST"
      else
        run_priv rm -f "$SSHD_DEST"
      fi
      return 1
    fi
    run_priv systemctl reload ssh
    echo "✔ Hardened SSHD active. Verify a NEW 'ssh ayaan-vps' session before closing your current shell."
  else
    run_priv mkdir -p "$ROLLBACK_DIR" "$(dirname "$SSHD_DEST")"
    [[ -e "$SSHD_DEST" ]] && run_priv cp -a "$SSHD_DEST" "${ROLLBACK_DIR}/$(basename "$SSHD_DEST")"
    run_priv cp "$SSHD_SRC" "$SSHD_DEST"
    run_priv chmod 0644 "$SSHD_DEST"
    run_priv sshd -t
    run_priv systemctl reload ssh
  fi
}

verify_offsite_before_prune() {
  if [[ "$SKIP_OFFSITE_CHECK" == "true" ]]; then
    return 0
  fi
  if [[ ! -s /etc/ayaan-backup/restic.env ]]; then
    echo "ERROR: Offsite /etc/ayaan-backup/restic.env is missing; refusing legacy local pruning." >&2
    return 1
  fi
  local snap_count
  snap_count=$(
    if [[ $(id -u) -eq 0 ]]; then
      bash -c 'set -a && source /etc/ayaan-backup/restic.env && set +a && restic snapshots --latest 1 --json'
    else
      sudo bash -c 'set -a && source /etc/ayaan-backup/restic.env && set +a && restic snapshots --latest 1 --json'
    fi | python3 -c 'import json, sys; data = json.load(sys.stdin); print(len(data))'
  )
  if [[ "${snap_count:-0}" -lt 1 ]]; then
    echo "ERROR: Offsite Restic repository reported 0 snapshots; refusing legacy local pruning." >&2
    return 1
  fi
  echo "✔ Verified offsite Restic repository has active snapshot coverage."
}

audit_or_prune_legacy_backups() {
  echo "=== [3] Pre-v2.1 Legacy Backup Inventory & Safe Pruning (${BACKUP_ROOT}) ==="
  if [[ ! -f "$VERIFY_HELPER" ]]; then
    echo "ERROR: Verification helper missing: $VERIFY_HELPER" >&2
    return 1
  fi
  if [[ ! -d "${BACKUP_ROOT}/manifests" ]]; then
    echo "ERROR: Manifest directory missing: ${BACKUP_ROOT}/manifests" >&2
    return 1
  fi

  local can_prune=false
  if [[ "$APPLY" == "true" && "$YES_PRUNE_LEGACY" == "true" ]]; then
    verify_offsite_before_prune
    can_prune=true
  fi

  python3 - "$BACKUP_ROOT" "$VERIFY_HELPER" "$can_prune" <<'PYEOF'
import json
import os
import re
import subprocess
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
helper = Path(sys.argv[2]).resolve()
can_prune = sys.argv[3] == 'true'

manifest_dir = root / 'manifests'
manifest_re = re.compile(r'^backup_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})\.manifest$')
ts_full_re = re.compile(r'(\d{4}-\d{2}-\d{2})[_-](\d{2}-\d{2}-\d{2})')
ts_compact_re = re.compile(r'(?<!\d)(\d{8})[_-](\d{6})(?!\d)')
ts_date_re = re.compile(r'(?<!\d)(\d{4}-\d{2}-\d{2})(?!\d)')
ts_compact_date_re = re.compile(r'(?<!\d)(20\d{6})(?!\d)')

def paths_for(timestamp: str):
    return {
        (root / 'manifests' / f'backup_{timestamp}.manifest').resolve(),
        (root / 'database' / f'ayaan_production_{timestamp}.dump').resolve(),
        (root / 'database' / f'ayaan_globals_{timestamp}.sql').resolve(),
        (root / 'media' / f'ayaan_media_{timestamp}.tar.gz').resolve(),
        (root / 'config' / f'ayaan_config_{timestamp}.tar.gz').resolve(),
    }

verified_timestamps = []
protected_paths = set()

for entry in sorted(manifest_dir.iterdir()):
    m = manifest_re.fullmatch(entry.name)
    if not m or entry.is_symlink() or not entry.is_file():
        continue
    res = subprocess.run(
        [sys.executable, str(helper), 'generation', '--backup-root', str(root), '--manifest', str(entry)],
        capture_output=True,
        text=True,
    )
    if res.returncode == 0:
        ts = m.group(1)
        verified_timestamps.append(ts)
        protected_paths.update(paths_for(ts))

if not verified_timestamps:
    print('ERROR: Zero verified v2.1 generations found; refusing to classify or prune any legacy files.', file=sys.stderr)
    sys.exit(1)

min_ts = min(verified_timestamps)
min_ts_digits = re.sub(r'\D', '', min_ts)
min_date_digits = min_ts_digits[:8]

def normalize_legacy_ts(filename: str):
    m = ts_full_re.search(filename)
    if m:
        digits = re.sub(r'\D', '', m.group(1) + m.group(2))
        return digits, digits < min_ts_digits
    m = ts_compact_re.search(filename)
    if m:
        digits = m.group(1) + m.group(2)
        return digits, digits < min_ts_digits
    m = ts_date_re.search(filename)
    if m:
        digits = m.group(1).replace('-', '')
        return digits, digits < min_date_digits
    m = ts_compact_date_re.search(filename)
    if m:
        digits = m.group(1)
        return digits, digits < min_date_digits
    return None, False

candidates = []
preserved_unknown = []

for subdir_name in ('manifests', 'database', 'media', 'config'):
    subdir = root / subdir_name
    if not subdir.is_dir() or subdir.is_symlink():
        continue
    for item in sorted(subdir.iterdir()):
        resolved = item.resolve()
        if resolved in protected_paths:
            continue
        if item.is_symlink() or not item.is_file():
            preserved_unknown.append(str(item))
            continue
        _, is_pre_v21 = normalize_legacy_ts(item.name)
        if is_pre_v21:
            candidates.append(item)
        else:
            preserved_unknown.append(str(item))

total_bytes = sum(p.stat().st_size for p in candidates)
print(f'Verified v2.1 generations: {len(verified_timestamps)} (earliest: {min_ts})')
print(f'Protected v2.1 files: {len(protected_paths)}')
print(f'Pre-v2.1 legacy candidates (< {min_ts}): {len(candidates)} files ({total_bytes / (1024 ** 3):.3f} GiB / {total_bytes} bytes)')
print(f'Preserved unreferenced non-legacy files: {len(preserved_unknown)}')

for path in candidates[:20]:
    print(f'  [{"PRUNE" if can_prune else "DRY-RUN"}] {path} ({path.stat().st_size} B)')
if len(candidates) > 20:
    print(f'  ... ({len(candidates) - 20} additional legacy candidate(s) omitted)')

if can_prune:
    removed = 0
    for path in candidates:
        path.unlink()
        removed += 1
    print(f'✔ Removed {removed} pre-v2.1 legacy files, reclaiming {total_bytes} bytes ({total_bytes / (1024 ** 3):.3f} GiB).')
else:
    print('ℹ Dry-run only: no backup files were modified. Pass --apply --yes-prune-legacy to remove candidates.')
PYEOF
}

if [[ "$DO_OWNERSHIP" == "true" ]]; then
  reconcile_ownership
fi

if [[ "$DO_SSHD" == "true" ]]; then
  install_sshd_hardening
fi

if [[ "$DO_PRUNE_LEGACY" == "true" ]]; then
  audit_or_prune_legacy_backups
fi
