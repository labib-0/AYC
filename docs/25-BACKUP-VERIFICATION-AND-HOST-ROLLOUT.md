# 25 — Backup Verification and Host Rollout

**Scope:** the existing local PostgreSQL/tar and encrypted Restic backup stack, its v2.1 completeness checks, and installation on the VPS. **Status:** repository verified and host v2.1 installation/isolated restore acceptance completed (`2026-12-06` / `2026-12-07`); application deployments still do not overwrite `/usr/local/bin` backup scripts automatically.

The operator's December 6, 2026 rollout report found recurring host backups still reading legacy storage and environment paths. Fresh one-off deployment backups do not fix those recurring jobs. This work closes additional gaps in the repository v2 scripts before installing them: optional private storage, optional active environments, mixed-generation restores, incomplete retention candidates, and a Restic path-count expression that could report success after a failed comparison.

The earlier dated observations remain in [24 — Offsite Backup and Disaster Recovery](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md). Use this document for v2.1 installation and acceptance. Do not use old file counts or the historical hardcoded `verify-comprehensive-media-manifest.py` as current proof.

## 1. Required coverage

| Component | Required source and verification |
| --- | --- |
| Active application | `current` must resolve to one release directly under `releases/`. Its valid `RELEASE_METADATA.json` must identify that release and one full commit SHA. |
| Database | One fresh custom-format dump and its globals file. Local generation sizes and SHA-256 values must all match. A real scratch-database restore is a separate acceptance step. |
| Public storage | Active `shared/storage/app/public`, matching the active backend storage symlink. An existing empty directory is valid; a missing directory is an error. |
| Private storage | Active `shared/storage/app/private`, with the same completeness rule. This includes private uploads and cached commercial documents. |
| Backend environment | The active release symlink must use `shared/backend.env`, or the supported `shared/.env` fallback. It must be nonempty. |
| Frontend environment | The active release symlink must use nonempty `shared/.env.production`. |
| Optional frontend override | `shared/.env.local` is required in the backup when present/active. Its absence is allowed when the deployment does not use it. |
| Release and source record | Capture `release/RELEASE_METADATA.json` and `release/source-coverage.json` with the environment copies. Source coverage contains paths and identity, never environment values. |

Canonical configuration copies are `env/backend.env`, `env/storefront.env.production` and, when active, `env/storefront.env.local`. The helper validates this contract in both local archives and restored offsite configuration.

## 2. What each check establishes

| Check | Meaning |
| --- | --- |
| `verify-backup-generation.py sources ...` | Read-only inspection of current source paths, symlinks, environments and release identity. |
| `verify-backup-generation.py generation ...` | All components belong to one v2.1 local generation; hashes, sizes and archive coverage pass. It does not execute a database restore. |
| `verify-restic-snapshot.py snapshot ...` | The exact full snapshot ID has the expected source roots, inventory, object types and sizes. It does not prove the restored bytes yet. |
| `verify-restic-snapshot.py restored ...` | Every recorded regular file in restored storage, database and configuration matches its SHA-256; required configuration is valid. |
| `ayaan-restore-test.sh` | Validates one local generation, then restores its dump into a new disposable database and checks relational integrity. |
| `ayaan-independent-verify.sh` | Requires one explicit full snapshot ID, checks the repository, restores storage/database/configuration/coverage to private scratch, checks hashes, then performs an isolated database restore. |

No helper sources a backup manifest as shell code. Private artifacts remain `0600` inside `0700` directories. When running as root, restore scripts open the dump themselves and pass its bytes to `postgres` on standard input; they do not make backups readable by other users. Globals are verified and preserved for disaster recovery but are never applied to the production cluster during an isolated test.

### Local generations and retention

A successful local manifest uses `MANIFEST_VERSION=2.1` and is published atomically after validation. Its dump, globals, media archive and configuration archive must all exist, match their recorded sizes/digests, and belong to its timestamp. Restore chooses one valid generation or uses the explicit `BACKUP_MANIFEST`; it never combines independent “latest” files.

Only fully verified v2.1 generations count toward retention. The minimum remains three; the default remains seven. Legacy, incomplete, corrupted or unverified generations are preserved and do not displace verified copies. Protected generations and manual backups remain protected. This conservative transition may temporarily increase disk usage; inspect available space and the dry-run preservation set.

### Offsite snapshots

`ayaan-offsite-backup.sh` checks Restic's actual JSON Lines output instead of matching text counts. The new `manifest/coverage.json` records all public/private, database and configuration files with SHA-256 values. The producer verifies the exact newly created snapshot's inventory and sizes. Missing or malformed output, wrong snapshot identity, missing private/configuration data, or a changed source inventory fails the run.

The independent verifier requires `TARGET_SNAPSHOT` to be the full 64-character ID from that successful run. It does not choose an arbitrary “latest” snapshot. Upload/index checks and isolated restore verification are separate evidence.

Production scripts do not initialize, unlock, forget or prune Restic repositories. Existing credentials, encryption password and bucket configuration remain in place. Lock conflicts cause failure for operator inspection.

These are backups of a live application. Staging captures configuration at that point in time; the final source comparison checks paths and release identity. It does not freeze application writes or make database, storage and configuration one atomic transaction. Do not describe these checks as proof of a fully quiesced application snapshot.

## 3. Repository validation

See the dated [local execution report](../tests/artifacts/remediation/BACKUP_COMPLETENESS_VERIFICATION_2026-12-06.md) for actual suite counts, PostgreSQL/Restic versions, cleanup evidence and limitations.

The separate [Backup and Recovery Safety workflow](../.github/workflows/backup-safety.yml) runs on relevant `main`/`development` changes and pull requests. It uses an isolated PostgreSQL 16 service and a disposable local encrypted Restic repository, with no production credentials or SSH access.

The full application verification workflow preserves an active `development` run and queues the latest pending run when collaborators push subsequent work. The separate backup workflow uses its own concurrency group, so it can validate this operations change immediately. Main and pull-request cancellation behavior and all validation/deployment gates remain in place.

Run the focused checks locally:

```bash
for script in scripts/backup/*.sh tests/backup-*.sh; do
  bash -n "$script"
done
for suite in tests/backup-*.test.py; do
  python3 "$suite" -v
done
bash scripts/backup/test-retention-policy.sh
```

`tests/backup-offsite.test.py` skips only its real Restic round trip if Restic is unavailable; CI installs Restic so that case must execute there. Stubbed tests exercise actual producer/verifier shell paths but do not establish compatibility with a live PostgreSQL server.

The real PostgreSQL integration is:

```bash
bash tests/backup-postgresql-integration.sh
```

Use only a disposable test PostgreSQL instance for this command. CI supplies one. It creates a uniquely named fixture database, runs a real dump/backup/isolated restore, and cleans up only databases and temporary directories it created.

The separate deployment recovery fix uses the script's captured absolute source path for its sibling release-gate fallback. It preserves normal verification, recovery verification and failure when no gate exists. New tests change the working directory and use paths containing spaces; the previous implementation fails their positive cases. Native macOS Bash 3.2 remains a host verification item when that shell is used.

## 4. Antigravity continuation instructions

This is an independent operations task. Complete any active PDF/live-browser deployment before changing host backup tooling. Do not edit the PDF implementation or relax its browser assertions as part of this task.

### A. Establish the reviewed source

1. Verify `gh api user --jq .login` is `labib-0` and `origin` is `https://github.com/ayaanclproject26-max/ayaan.git`.
2. Inspect local changes, untracked files, stashes and worktrees. Preserve them. Fetch `origin/main` and `origin/development`; use safe fast-forward updates or a clean detached worktree. Do not reset, clean or force-push.
3. Pin the full reviewed commit SHA containing this change. Verify the backup workflow and relevant application/deployment gates for that exact commit. Recheck the remote head before promotion or deployment; never silently replace the reviewed SHA.
4. Keep only `main` and `development` as permanent branches. If concurrent work advances a branch, preserve it and revalidate the combined result.
5. Use checked-out source from that exact validated `main` commit for host installation. Do not copy dirty working-tree files or mutate an immutable application release.

### B. Read-only VPS preflight

Use the existing `ayaan-vps` SSH configuration with `BatchMode=yes` and `StrictHostKeyChecking=yes`.

Record the active release pointer, immutable release identity, HTTPS health and daemon state before starting. Inspect source symlink targets and run the helper's read-only `sources` command using a staged, checksum-verified helper from the reviewed commit:

```bash
python3 /path/to/reviewed/verify-backup-generation.py sources \
  --app-root /var/www/ayaan \
  --shared-root /var/www/ayaan/shared \
  --current-root /var/www/ayaan/current \
  --storage-app-dir /var/www/ayaan/shared/storage/app
```

Inspect available space on backup and temporary filesystems; source public/private counts and sizes; installed script checksums, ownership and permissions; all four backup systemd units and their drop-ins; environment overrides; enabled timer states and next triggers; active backup jobs and locks.

Inspect credential file existence, ownership and permissions without printing contents. Preserve the existing `/etc/restic/b2-credentials.env`, password file and repository. Do not initialize, rotate passwords, unlock or prune.

Scripts normally use `/var/backups/ayaan`, `/var/www/ayaan/{current,shared}` and `/usr/local/bin`. The offsite `SYSTEM_ROOT` override exists for isolated fixtures; production must use its default `/`. Understand unexpected source or environment overrides before continuing.

### C. Install the reviewed bundle

Preserve installed scripts, units and drop-ins in a private timestamped rollback directory, with checksums and original ownership/modes. Record timer enablement.

Pause only the two backup timers during installation. Let any active backup finish and confirm both backup locks are free. Hold their locks while replacing the bundle so no scheduled process can execute a partially updated set. Do not stop application services or change `current`.

Install all eight runtime files together from reviewed source:

```text
scripts/backup/ayaan-backup.sh
scripts/backup/ayaan-offsite-backup.sh
scripts/backup/ayaan-retention.sh
scripts/backup/ayaan-restore-test.sh
scripts/backup/verify-isolated-db-restore.sh
scripts/backup/ayaan-independent-verify.sh
scripts/backup/verify-backup-generation.py
scripts/backup/verify-restic-snapshot.py
```

Use root ownership and no group/world write permission (`0750` shell scripts, `0644` Python helpers). Keep helpers beside the shell scripts. Stage replacements privately and verify SHA-256 against the reviewed local source before activation.

Inspect and reconcile the four tracked service/timer files and existing drop-ins. Preserve intentional host settings. The local service now writes stdout/stderr to the journal because the script already writes its private log, avoiding duplicate entries.

Preserve established schedules:

| Timer | UTC | Bangladesh time |
| --- | --- | --- |
| Local | 02:00 daily, up to 300 seconds jitter | 08:00 daily |
| Offsite | 02:30 daily, up to 180 seconds jitter | 08:30 daily |

Set `DRY_RUN_RETENTION=1` for the first local acceptance run. If using a temporary service drop-in, record and later remove only that owned override after reviewing retention. Do not remove unrelated overrides. Run `systemctl daemon-reload`, release installation locks, and verify installed checksum parity.

### D. Produce and restore new backups

Run one fresh local backup from the installed script with retention in dry-run mode. Record its exact published manifest and validate it:

```bash
python3 /usr/local/bin/verify-backup-generation.py generation \
  --backup-root /var/backups/ayaan \
  --manifest /var/backups/ayaan/manifests/backup_TIMESTAMP.manifest
```

Replace the example manifest with the actual successful generation. Do not infer its filename or mix generations. Run the installed restore test with `BACKUP_ROOT=/var/backups/ayaan` and `BACKUP_MANIFEST` set to that exact manifest. Keep production untouched. Record restored table counts and relational checks, plus public/private and environment/release coverage.

Run one fresh offsite backup. Record the full snapshot ID emitted after its checked coverage pass. Run:

```bash
TARGET_SNAPSHOT=FULL_64_CHARACTER_ID \
  /usr/local/bin/ayaan-independent-verify.sh
```

Replace the placeholder with that exact snapshot ID. Confirm storage, database/globals and configuration restore checks and the disposable PostgreSQL restore all complete. A backup upload alone does not satisfy this gate.

Review local retention in dry-run mode. Confirm protected/manual and unverified legacy backups remain preserved. Apply normal local retention once the protected and preserved set is understood; the engine still enforces its verified-generation floor. Do not perform remote deletion.

### E. Restore scheduling and record acceptance

Restore intended timer enablement, verify each next trigger, and inspect service `Result` and `ExecMainStatus`. A successfully completed oneshot service can be inactive. Ensure timers are restored even if manual validation fails, using the previous scripts if rollback is necessary.

Recheck HTTPS health and release SHA. Installing backup tooling must not change the active release or environment contents. Record installed checksums, the new manifest, full snapshot ID, restore results, retained generations, timer states and remaining blockers.

If a gate fails, preserve its private logs and newly produced backup/snapshot for diagnosis. Do not label the repair deployed or verified. Restore the previous script/unit bundle and timer state when required to preserve an operational schedule; identify the original coverage gap as still open.

## 5. Completion evidence

The host task is complete only when all of these refer to the installed v2.1 bundle:

- Installed script/helper checksums match the reviewed commit.
- Active public/private and environment sources pass inspection.
- A new local generation passes hashes and coverage checks.
- That exact generation restores into a disposable PostgreSQL database.
- A new exact offsite snapshot passes inventory and restored-byte checks.
- That exact offsite database restores successfully.
- Timers and successful service results are recorded.
- Protected/manual/legacy backups remain preserved and live health is unchanged.

Until those records exist, report **repository ready; VPS installation/restore acceptance pending**.

## 6. Recorded host acceptance (2026-12-06 / 2026-12-07)

Host installation and isolated restore acceptance on `srv2010990` completed against release `release_20261206_192056_25de1ae` (`25de1aef8037795b96ba81aae5daabe8db92f94a`, ancestor backup commit `75070f8266aa775451b9ea3e266afcf4b3252509`):

- **Installed bundle parity:** All `8` runtime files in `/usr/local/bin/` and `4` units in `/etc/systemd/system/` match committed SHA-256 checksums (`root:root`, `0750` shell scripts / `0644` Python helpers and units), with pre-change copies preserved in `/root/ayc-backup-rollback-20261206_193956`.
- **Manual acceptance (`2026-12-06 UTC`):** Local generation `/var/backups/ayaan/manifests/backup_2026-12-06_19-40-28.manifest` (`2124` public + `333` private files) and Backblaze B2 snapshot `e53e9692a1e274452e1b1d81ffa8d7b4dd0cefd1168e7a6d2e3832128ee61c70` both passed `verify-backup-generation.py`, `ayaan-restore-test.sh` (`65` base tables, `0` orphans), and `ayaan-independent-verify.sh` (`restic check --read-data`, `65` base tables, full SHA-256 parity).
- **First unattended scheduled timers (`2026-12-07 UTC`):** `ayaan-backup.timer` (`2026-12-07_02-00-24.manifest`, `2124` public + `266` private files, `ayaan-restore-test.sh` passed `65` base tables / `0` orphans) and `ayaan-offsite-backup.timer` (snapshot `5889e37025a5f865af367305358176fe8d31daf1755ddc56176f562d51451a9f`, `599262999` B raw size) both finished with `Result=success`, `ExecMainStatus=0`.
- See [Host Rollout, Backup v2.1 & Scheduled Acceptance Report](../tests/artifacts/remediation/HOST_BACKUP_AND_RELEASE_ACCEPTANCE_2026-12-07.md) for full SHA-256 digests, timer schedules, unchanged live health, and disk-headroom follow-up (`11G` free / `77%` used while `83` unverified pre-`v2.1` manifests remain preserved).
