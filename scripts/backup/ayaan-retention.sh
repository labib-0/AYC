#!/usr/bin/env bash
# Prune only verified v2.1 generations. Unverified/legacy/partial/manual files
# are never counted toward the quota and are never removed.
set -euo pipefail
apply_generation_retention() {
    local backup_root="${1:-/var/backups/ayaan}" keep_gens="${2:-7}" dry_run="${3:-0}"
    local helper
    helper="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/verify-backup-generation.py"
    python3 - "$backup_root" "$keep_gens" "$dry_run" "$helper" <<'PY'
import fcntl, json, os, re, stat, subprocess, sys
from pathlib import Path

root_arg, keep_arg, dry_arg, helper_arg = sys.argv[1:]

def fail(message):
    raise SystemExit('[RETENTION ERROR] ' + message)

if not re.fullmatch(r'[0-9]+', keep_arg) or int(keep_arg) < 3:
    fail('KEEP_GENERATIONS must be an integer at or above the safety floor of 3.')
if dry_arg not in ('0', '1'):
    fail('Dry-run mode must be exactly 0 or 1.')
keep, dry_run = int(keep_arg), dry_arg == '1'
helper = Path(helper_arg)
if helper.is_symlink() or not helper.is_file():
    fail('Required generation verifier is missing; no files were removed.')
root = Path(os.path.abspath(root_arg))
if root.is_symlink() or not root.is_dir():
    fail('Backup root must be a real directory.')
root = root.resolve(strict=True)
# Match the shared lock held throughout restore; do not create a lock file.
lock_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
try:
    fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    fail('Another retention or restore operation holds the backup lock; no files were removed.')
manifest_dir = root / 'manifests'
if manifest_dir.is_symlink() or not manifest_dir.is_dir():
    fail('Published manifest directory is unavailable; no files were removed.')
pattern = re.compile(r'backup_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})\.manifest')

def paths_for(timestamp):
    return {
        'manifest': root / 'manifests' / f'backup_{timestamp}.manifest',
        'database_dump': root / 'database' / f'ayaan_production_{timestamp}.dump',
        'database_globals': root / 'database' / f'ayaan_globals_{timestamp}.sql',
        'media_backup': root / 'media' / f'ayaan_media_{timestamp}.tar.gz',
        'config_backup': root / 'config' / f'ayaan_config_{timestamp}.tar.gz',
    }

def verify(manifest):
    result = subprocess.run([sys.executable, str(helper), 'generation', '--backup-root', str(root),
                             '--manifest', str(manifest)], capture_output=True, text=True)
    if result.returncode:
        return None
    try:
        value = json.loads(result.stdout)
        timestamp = pattern.fullmatch(manifest.name)[1]
        paths = paths_for(timestamp)
        if value['timestamp'] != timestamp or any(value[key] != str(path) for key, path in paths.items()):
            raise ValueError('Unexpected artifact path')
    except (ValueError, KeyError, TypeError):
        fail('Generation verifier returned invalid output; no further files were removed.')
    return {'timestamp': timestamp, 'paths': paths}

def snapshot(generation):
    result = []
    for path in generation['paths'].values():
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            fail('A verified artifact changed type; no further files were removed.')
        result.append((info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns))
    return tuple(result)

def protected_rules():
    path = root / '.protected_files'
    if not os.path.lexists(path):
        return set()
    if path.is_symlink() or not path.is_file():
        fail('Protection list is not a regular file; no further files were removed.')
    try:
        return {line.strip() for line in path.read_text().splitlines()
                if line.strip() and not line.lstrip().startswith('#')}
    except (OSError, UnicodeError):
        fail('Protection list cannot be read; no further files were removed.')

def protected(generation):
    rules = protected_rules()
    if generation['timestamp'] in rules:
        return True
    for path in generation['paths'].values():
        if path.name in rules or str(path) in rules or str(path.relative_to(root)) in rules:
            return True
        if any(os.path.lexists(str(path) + suffix) for suffix in ('.keep', '.protected')):
            return True
    return False

protected_rules()  # Fail closed even when nothing is old enough to prune.
verified = []
for manifest in sorted(manifest_dir.iterdir(), reverse=True):
    if not pattern.fullmatch(manifest.name) or manifest.is_symlink() or not manifest.is_file():
        continue
    generation = verify(manifest)
    if generation is None:
        print(f'[RETENTION PRESERVE] {manifest.name}: legacy, incomplete, or unverified.')
        continue
    generation['snapshot'] = snapshot(generation)
    verified.append(generation)
print(f'[RETENTION INFO] {len(verified)} verified complete generations; keeping newest {keep}.')
if len(verified) <= keep:
    print('[RETENTION INFO] No pruning needed.')
    raise SystemExit(0)
retained, candidates = verified[:keep], verified[keep:]
# Revalidate the retained safety floor after discovery before planning any deletion.
for generation in retained:
    if verify(generation['paths']['manifest']) is None or snapshot(generation) != generation['snapshot']:
        fail('A retained generation changed during verification; no files were removed.')
for generation in candidates:
    timestamp = generation['timestamp']
    if protected(generation):
        print(f'[RETENTION KEEP] {timestamp}: protected generation.')
        continue
    if verify(generation['paths']['manifest']) is None or snapshot(generation) != generation['snapshot']:
        fail('A prune candidate changed; no further files were removed.')
    for survivor in retained:
        if snapshot(survivor) != survivor['snapshot']:
            fail('A retained generation changed; no further files were removed.')
    if protected(generation):
        print(f'[RETENTION KEEP] {timestamp}: protection added during verification.')
        continue
    if dry_run:
        print(f'[DRY RUN] Would prune verified generation {timestamp} (five standard files).')
        continue
    # Unpublish first. If interrupted, leftover artifacts are not a valid generation
    # and are preserved on subsequent runs; all retained generations remain intact.
    for path in generation['paths'].values():
        path.unlink()
    print(f'[RETENTION PRUNED] {timestamp}: five verified standard files removed.')
PY
}
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
    DRY_RUN=0
    POS_ARGS=()
    for arg in "$@"; do
        case "$arg" in
            --dry-run|-n) DRY_RUN=1 ;;
            --*) printf 'RETENTION ERROR: Unknown option.\n' >&2; exit 1 ;;
            *) POS_ARGS+=("$arg") ;;
        esac
    done
    [ "${#POS_ARGS[@]}" -le 3 ] || { printf 'RETENTION ERROR: Too many arguments.\n' >&2; exit 1; }
    POSITIONAL_DRY="${POS_ARGS[2]:-0}"
    [[ "$POSITIONAL_DRY" = 0 || "$POSITIONAL_DRY" = 1 ]] || { printf 'RETENTION ERROR: Invalid dry-run mode.\n' >&2; exit 1; }
    [ "$POSITIONAL_DRY" = 0 ] || DRY_RUN=1
    apply_generation_retention "${POS_ARGS[0]:-/var/backups/ayaan}" "${POS_ARGS[1]:-7}" "$DRY_RUN"
fi
