> **Document:** `24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md` | **Audience:** Both | **Scope:** `Local VPS snapshots, encrypted offsite Backblaze B2 Restic replication, systemd schedules, retention governance, isolated verification & bare-metal disaster recovery runbook` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# 24 — Offsite Backup, Local Snapshots & Disaster Recovery

> **December 6, 2026 implementation update:** The v2.1 scripts add strict active-source, complete-generation and exact-snapshot verification. Use [25 — Backup Verification and Host Rollout](25-BACKUP-VERIFICATION-AND-HOST-ROLLOUT.md) for current installation, retention and restore acceptance. The host/version/count assertions below are the dated December 3–5 audit record, not evidence that the new scripts are installed. The historical `verify-comprehensive-media-manifest.py` remains tied to an old snapshot and is not a current acceptance tool. The v2.1 scripts never automatically unlock Restic and require an explicit full snapshot ID for independent verification.

This document specifies the **AYAAN CLOTHING (AYC)** backup topology across local Hostinger VPS snapshots (`/var/backups/ayaan`), encrypted deduplicated offsite backups on **Backblaze B2** via **Restic `0.16.4`**, automated verification harnesses, remediated repository scripts under [`scripts/backup/`](../scripts/backup) (`v2`), and the exact clean-room bare-metal recovery workflow (`[CONFIRMED]`).

> **Zero-Secrets Rule:** Real B2 application keys, Key IDs, and Restic repository encryption passphrases live exclusively on `srv2010990` inside `root:root` mode `600` files under `/etc/restic/` and are never recorded in documentation or Git (`[CONFIRMED]`).

---

## 1. Two-Tier Backup Architecture — `[CONFIRMED]`

AYC executes two independent daily systemd oneshot pipelines on `srv2010990` (`200.97.169.230`): a **local generation archive** at `02:00 UTC` (`13 GB` on `/var/backups/ayaan`) and an **offsite encrypted Restic snapshot** at `02:30 UTC` to Backblaze B2 US-East (`ayc-production-backups`):

```mermaid
flowchart LR
    T1["systemd: ayaan-backup.timer\nDaily 02:00 UTC + 300s jitter"] --> S1["/usr/local/bin/ayaan-backup.sh (v1.1.0)\nflock /var/run/ayaan-backup.lock"]
    S1 --> PG1["pg_dump -Fc ayaan_production\n+ pg_dumpall --globals-only\n(verified via pg_restore -l)"]
    S1 --> M1["tar -czf media archive\n(verified via tar -tzf)"]
    S1 --> C1["tar -czf Nginx / Supervisor / PM2 / Env\n(verified via tar -tzf)"]
    PG1 --> LStore["/var/backups/ayaan/\n{database,media,config,manifests}"]
    M1 --> LStore
    C1 --> LStore
    LStore --> Ret["/usr/local/bin/ayaan-retention.sh\n(KEEP_GENERATIONS=7, min=3)"]

    T2["systemd: ayaan-offsite-backup.timer\nDaily 02:30 UTC + 180s jitter"] --> S2["/usr/local/bin/ayaan-offsite-backup.sh\nflock /run/lock/ayaan-offsite-backup.lock"]
    Cred["/etc/restic/b2-credentials.env (0600)\n+ /etc/restic/restic-password.txt (0600)"] --> S2
    S2 --> Stage["mktemp -d /tmp/ayc_offsite_stage.*\n(fresh pg_dump + globals + DR configs + media)"]
    Stage -->|"Restic 0.16.4 (AES-256 + dedup)\ns3:https://s3.us-east-005.backblazeb2.com/ayc-production-backups"| B2["Backblaze B2 Offsite Vault\nRepo ID: 1648b0f869bf94d4...\nLive usage: 259.65 MiB / 10 GiB (2.54%)"]
    S2 --> Vfy["Post-backup assertions:\nrestic snapshots + restic ls DB/Config check"]
```

*Sources: `srv2010990:/etc/systemd/system/ayaan-{backup,offsite-backup}.{service,timer}`, `/usr/local/bin/ayaan-{backup,offsite-backup,retention}.sh`, and [`scripts/backup/`](../scripts/backup) (`[CONFIRMED]`).*

---

## 2. Live Host Systemd Timers, Scripts & Credential Architecture — `[CONFIRMED]`

### 2.1 Systemd Timers & Host Scripts Verified on `srv2010990` (`2026-12-04`)

| Component | Path on `srv2010990` | Schedule / Permissions | Role & Observed State (`[CONFIRMED]`) |
| :--- | :--- | :--- | :--- |
| **Local Timer / Service** | `/etc/systemd/system/ayaan-backup.{timer,service}` | `02:00:00 UTC` daily (`Persistent=true`, `RandomizedDelaySec=300`), runs as `root` | Invokes `/usr/local/bin/ayaan-backup.sh`; logs appended to `/var/log/ayaan-backup.log` *(last fired `2026-12-03 02:02:56 UTC`)* `[CONFIRMED]`. |
| **Offsite Timer / Service** | `/etc/systemd/system/ayaan-offsite-backup.{timer,service}` | `02:30:00 UTC` daily (`Persistent=true`, `RandomizedDelaySec=180`), `TimeoutStartSec=1800`, `Restart=no` | Invokes `/usr/local/bin/ayaan-offsite-backup.sh`; logs to journal & `/var/log/ayaan-offsite-backup.log` *(last fired `2026-12-03 02:32:16 UTC`)* `[CONFIRMED]`. |
| **Local Backup Engine** | `/usr/local/bin/ayaan-backup.sh` | `0750 root:root` (`219` lines, `v1.1.0`) | Matches repo [`scripts/backup/ayaan-backup.sh`](../scripts/backup/ayaan-backup.sh) functionally (`7923 B` vs `7938 B`) `[CONFIRMED]`. |
| **Offsite Restic Engine** | `/usr/local/bin/ayaan-offsite-backup.sh` | `0700 root:root` (`17,091 B`, `383` lines) | Host-only script (not tracked in Git repo). Executes 11-stage Backblaze B2 snapshot + verification without pruning `[CONFIRMED]`. |
| **Retention Engine** | `/usr/local/bin/ayaan-retention.sh` | `0755 root:root` (`5,151 B`) | Generation-aware pruning engine keeping newest `KEEP_GENERATIONS=7` (`>=3` floor); currently exits early due to dry-run flag collision `[CONFIRMED]`. |
| **Credential Setup / Rotation** | `/usr/local/bin/ayaan-configure-restic.sh`, `ayaan-rotate-b2-credentials.sh` | `0700 root:root` (`4,513 B`) | Configures/rotates Backblaze S3 keys in `/etc/restic/b2-credentials.env`; **strictly refuses to overwrite existing Restic encryption password** to avoid orphaning snapshots `[CONFIRMED]`. |
| **Independent Verify Runner** | `/usr/local/bin/ayaan-independent-verify.sh` | `0700 root:root` (`16,662 B`) | Strictly read-only vs live prod; restores snapshot from B2 to `/tmp`, runs scratch PG restore + orphan audits + live prod parity check *(last run `2026-10-19`)* `[CONFIRMED]`. |
| **Local Restore Helper** | `/usr/local/bin/ayaan-restore-test.sh` | `0750 root:root` (`6,421 B`) | Host-deployed copy of repo [`scripts/backup/ayaan-restore-test.sh`](../scripts/backup/ayaan-restore-test.sh) `[CONFIRMED]`. |

### 2.2 Credential Vault Layout (`/etc/restic/` — `0700 root:root`)
- **Directory**: `/etc/restic/` (`chmod 700 root:root`). Scripts abort immediately (`exit 1`) if credential files are missing or permissions are looser than `600` (`ayaan-offsite-backup.sh:89-105`, `ayaan-independent-verify.sh:77-85`) `[CONFIRMED]`.
- **Clean-Room Placeholder Templates (Never Commit Real Secrets):**

```ini
# /etc/restic/b2-credentials.env (chown root:root && chmod 600)
export AWS_ACCESS_KEY_ID="<BACKBLAZE_B2_KEY_ID>"
export AWS_SECRET_ACCESS_KEY="<BACKBLAZE_B2_APPLICATION_KEY>"
export AWS_DEFAULT_REGION="us-east-005"
export RESTIC_REPOSITORY="s3:https://s3.us-east-005.backblazeb2.com/ayc-production-backups"
export RESTIC_PASSWORD_FILE="/etc/restic/restic-password.txt"
```

```text
# /etc/restic/restic-password.txt (chown root:root && chmod 600; single-line encryption passphrase)
<RESTIC_REPOSITORY_PASSPHRASE>
```

---

## 3. Repository-Tracked Backup & DR Scripts (`scripts/backup/` — Remediated in Repo, Sync Pending `[REQUIRES_OPERATOR_AUTH]`) — `[CONFIRMED]`

Repository scripts under [`scripts/backup/`](../scripts/backup) were upgraded to `v2` in `remediation/full-platform-hardening-20261204` (`REM-BKP-01..04`) to eliminate all four historical `SEC-03` coverage/retention bugs; deploying the updated scripts onto `/usr/local/bin/` on `srv2010990` awaits explicit operator authorization:

| File in `scripts/backup/` | Repo v2 Remediations Applied (`tests/artifacts/remediation/BACKUP_AND_DR_VERIFICATION_REPORT.md`) | Live `srv2010990` Host Parity Status |
| :--- | :--- | :--- |
| **`ayaan-backup.sh`** | Updated to target active `/var/www/ayaan/shared/storage/app/{public,private}`, `shared/*.env*`, and `current/RELEASE_METADATA.json`, passes valid retention args without positional `1` collision, removes duplicate log append | Live host copy remains on `v1.1.0` until operator copies updated script to `/usr/local/bin/` `[REQUIRES_OPERATOR_AUTH]` |
| **`ayaan-offsite-backup.sh`** | Added tracked `v2` repo script covering `shared/storage/app/{public,private}` + `shared/*.env*` + mandatory DR configs (`bash -n` + isolated Restic dry test verified) | Live host `/usr/local/bin/ayaan-offsite-backup.sh` awaits operator sync `[REQUIRES_OPERATOR_AUTH]` |
| **`ayaan-retention.sh`** | Fixed CLI option parsing (`--dry-run` vs `-d` / generation arg), regex-anchored `.protected` matching (`grep -Fxq`), and verified against temp sandbox fixtures | Live host `/usr/local/bin/ayaan-retention.sh` awaits operator sync `[REQUIRES_OPERATOR_AUTH]` |
| **`ayaan-restore-test.sh`** | Removed `pg_restore ... || true` error swallowing, added isolated `trap cleanup_db EXIT`, verified dynamic PG16 table/row checks & `private/`/`seo/`/`order-receipts/` restore verification | Live host `/usr/local/bin/ayaan-restore-test.sh` awaits operator sync `[REQUIRES_OPERATOR_AUTH]` |
| **`ayaan-backup.service` / `.timer`** | Scheduled `02:00 UTC` + `300s` jitter; systemd unit owns log capture cleanly | Active on `srv2010990` |
| **`test-retention-policy.sh` / verification scripts** | Automated retention unit harness (`exit 0` verified in sandbox); `verify-isolated-db-restore.sh`, `reconcile-cleanup-manifest.py`, `verify-comprehensive-media-manifest.py` updated for clean argument/error handling (`reconcile-cleanup-manifest.py` / manifest checks parameterized) | Verified locally in sandbox (`BACKUP_AND_DR_VERIFICATION_REPORT.md`) |

---

## 4. Offsite Restic -> Backblaze B2 Snapshot Pipeline (`ayaan-offsite-backup.sh`) — `[CONFIRMED]`

### 4.1 11-Stage Execution Flow on `srv2010990` (`383` Lines, `umask 077`, Non-Pruning Safety)
1. **Concurrency Lock (`L39-43`)**: Acquires non-blocking `flock -n` on `/run/lock/ayaan-offsite-backup.lock`.
2. **Guaranteed Central Cleanup (`L58-84`)**: `trap cleanup EXIT INT TERM` deletes temporary staging dir (`/tmp/ayc_offsite_stage.*`) even on mid-run abort, guaranteeing unencrypted DB dumps & `.env` copies never remain in `/tmp`.
3. **Strict Credential Gate (`L89-105`)**: Asserts `/etc/restic/b2-credentials.env` and `restic-password.txt` exist and have exact mode `600`.
4. **Remote Reachability Preflight (`L108-131`)**: Runs `restic snapshots --last`; **never auto-reinitializes** on failure (`L124`), then runs `restic unlock`.
5. **Isolated Temp Stage (`L135-137`)**: `mktemp -d /tmp/ayc_offsite_stage.XXXXXXXXXX` (`chmod 700`).
6. **Mandatory DR Configuration Capture (`L146-185`)**: Fails (`exit 1`) unless all 9 mandatory files exist and are non-empty (`backend/.env`, `.env.production`, Nginx `ayaan-{customer,admin,api}.conf`, Supervisor `ayaan-worker.conf`, systemd `ayaan-backup.*`, `ayaan-backup.sh`), plus captures `dump.pm2`, `ufw status verbose`, `dpkg -l`, and `git rev-parse HEAD`.
7. **Fresh PostgreSQL Custom + Globals Dumps (`L190-217`)**: Runs `pg_dump -Fc -d ayaan_production` and `pg_dumpall --globals-only`, validates structure via `pg_restore -l`.
8. **Pre-Snapshot Media Manifest (`L219-243`)**: Computes SHA-256 & sorted file manifest of `MEDIA_ROOT` prior to snapshot.
9. **Restic Encrypted Snapshot + Index Verification (`L245-320`)**: Captures `${STAGE_DIR}` + `${MEDIA_ROOT}` to Backblaze B2; confirms `SNAPSHOT_ID` via `restic snapshots "${SNAPSHOT_ID}"` and inspects indexed paths (`restic ls "${SNAPSHOT_ID}"`) verifying `>= 2` DB objects and `>= 5` config objects.
10. **Concurrency Upload Check (`L322-334`)**: `comm -13` comparing pre vs post media file lists logs any uploads arriving during snapshot window.
11. **Backblaze 10 GiB Free-Tier Capacity Audit (`L337-377`)**: Parses `restic stats --mode raw-data --json`; emits high-priority log error above `70%` (`7.00 GiB` / `7,516,192,768` bytes). Automatic offsite `restic forget --prune` is intentionally **disabled** (`L6,L372`).

### 4.2 Observed Live VPS & Offsite Snapshot Metrics (`2026-12-03` – `2026-12-04`)

| Metric | Observed Production Value (`[CONFIRMED]`) | Verification Date |
| :--- | :--- | :--- |
| **Offsite Repository URI** | `s3:https://s3.us-east-005.backblazeb2.com/ayc-production-backups` (`REPO_ID: 1648b0f869bf94d4cb64b98ecf2066482e9f446cf7221eee0af566efbbe99010`) | `2026-12-04` |
| **Latest Offsite Snapshot** | `9c590fe720d88f92f2681156cb16a8f8d738f6053e255ebcd8ab1edc868bb087` (`1,688` files, `1.06 MiB` delta in `37s`) | `2026-12-03 02:32:53 UTC` |
| **Cumulative B2 Repo Storage** | `272,256,305 bytes` (`259.65 MiB` across `2,640` blobs — **`2.54%` of `10.00 GiB`** free tier) | `2026-12-03 02:32:53 UTC` |
| **Latest Local Manifest** | `backup_2026-12-03_02-02-56.manifest` (DB dump `996,167 B`, media `254,860,756 B` / `1,666` files, config `31,885 B`, `STATUS=SUCCESS`) | `2026-12-03 02:03:19 UTC` |
| **Local Disk Usage** | `/var/backups/ayaan`: **`13 GB`** (`7` retained recent manifests + historical backups; root volume `/dev/sda1`: `33G / 48G` used, `15G` free / `70%`) | `2026-12-04` |

---

## 5. Critical Production Coverage Gaps & Drift (`SEC-03`) — `[CONFIRMED]`

Inspection of `/var/www/ayaan/shared/` vs live `/usr/local/bin/ayaan-*.sh` scripts on `2026-12-04` proves **four severe operational blind spots** left behind after the legacy-to-single-pointer migration (`SEC-03` in [`09-SECURITY-AND-PRIVACY.md`](09-SECURITY-AND-PRIVACY.md)):

1. **Private Storage Totally Omitted (`307` files / `222 MB`):** Neither `ayaan-backup.sh` nor `ayaan-offsite-backup.sh` archives `/var/www/ayaan/shared/storage/app/private/` (customer payment proofs, private RFQ design attachments, refund proofs, pre-generated Offer Sheet cache).
2. **Stale Public Media Root (`327` files / `44 MB` missing):** Both scripts still read legacy `/var/www/ayaan/backend/storage/app/public` (`1,666` files, `253 MB`) instead of the active symlinked `/var/www/ayaan/shared/storage/app/public` (`1,993` files, `297 MB`). All `327` post-cutover uploaded product/brand assets lack offsite backup coverage.
3. **Stale `.env*` & Git SHA Sources:** Scripts copy `/var/www/ayaan/backend/.env` & `/var/www/ayaan/.env.production` (missing `/var/www/ayaan/shared/.env.local`, risking divergence from `shared/backend.env` & `shared/.env.production`) and record `APPLICATION_GIT_SHA=8d33048a...` from root `.git` instead of `/var/www/ayaan/current/RELEASE_METADATA.json` (`0478e6e2...`).
4. **Retention & Verification Drift:** `ayaan-backup.sh:212` passes `1` to `ayaan-retention.sh`, aborting local retention before completion logging (`keep_gens < 3` protection triggers); `ayaan-independent-verify.sh` has not been re-run since `2026-10-19` (`53` tables / `php8.3-fpm` log baseline).

### Exact Operator Remediation Checklist (Requires Root Authorization on `srv2010990`)
1. Point `MEDIA_SOURCE` / `MEDIA_ROOT` in both `/usr/local/bin/ayaan-backup.sh` and `/usr/local/bin/ayaan-offsite-backup.sh` to `/var/www/ayaan/shared/storage/app/public` **and add** `/var/www/ayaan/shared/storage/app/private` (`rsync`/tar or multi-path Restic backup).
2. Point env backup & `GIT_SHA` resolution in both scripts to `/var/www/ayaan/shared/{backend.env,.env.production,.env.local}` and `/var/www/ayaan/current/RELEASE_METADATA.json`.
3. Update `ayaan-backup.sh:212` to pass `--dry-run` (or omit `--dry-run` once real local pruning is desired) instead of positional `1`, and remove redundant `>> "$LOG_FILE"` writes or systemd `StandardOutput=append:` to end double-logged lines.
4. Refresh `/usr/local/bin/ayaan-independent-verify.sh` expectations (`>= 65` tables, `php8.4-fpm`), execute it cleanly, and inspect `/var/log/ayaan-independent-verify.log`.

---

## 6. Clean-Room Offsite Disaster Recovery Runbook (Backblaze B2 -> Fresh Host) — `[CONFIRMED]`

Use this strictly sequential procedure to rebuild AYC on a clean Ubuntu `24.04` host using only an encrypted Backblaze B2 Restic snapshot and [`19-REBUILD-FROM-SCRATCH-GUIDE.md`](19-REBUILD-FROM-SCRATCH-GUIDE.md):

1. **Install Base Packages & Provision `/etc/restic/` (`root`):**
   - Install `postgresql-16`, `redis-server`, `php8.4-{fpm,cli,pgsql,gd,mbstring,xml,curl,zip,bcmath,intl,redis}`, `nginx`, `supervisor`, `restic`, Node `20.x`, and PM2 (`npm i -g pm2`).
   - Restore `/etc/restic/{b2-credentials.env,restic-password.txt}` (`chmod 700 /etc/restic && chmod 600 /etc/restic/*`).
2. **Select & Stage Verified Snapshot (` strictly isolated folder`):**
   ```bash
   set -a; source /etc/restic/b2-credentials.env; set +a
   restic snapshots
   restic restore <SNAPSHOT_ID> --target /var/tmp/ayc_dr_restore
   ```
3. **Verify SHA-256 Parity & Extract Application Code:**
   - Locate `git_commit_sha.txt` / `RELEASE_METADATA.json` inside `/var/tmp/ayc_dr_restore/tmp/ayc_offsite_stage.*/config/system/`.
   - Create `/var/www/ayaan/{releases,shared/storage/app/{public,private}}`, clone `git@github.com:ayaanclproject26-max/ayaan.git`, and deploy exact commit via `scripts/deploy-production.sh` (after seeding `shared/` env & storage).
4. **Restore PostgreSQL Roles & Database:**
   ```bash
   DUMP_DIR=$(find /var/tmp/ayc_dr_restore/tmp -type d -name database | head -n 1)
   su - postgres -c "psql -f ${DUMP_DIR}/ayaan_globals_*.sql"
   su - postgres -c "createdb -O ayaan_user ayaan_production"
   su - postgres -c "pg_restore -d ayaan_production --no-owner ${DUMP_DIR}/ayaan_production_*.dump"
   ```
   - Verify table count (`65` total / `64` app + `migrations`), active products, orders, and `SELECT count(*) FROM migrations;` (`131` on remediation branch; `130` prior to deploy).
5. **Restore Persistent Media & Environment Configs:**
   - Copy backed-up `public` and `private` storage into `/var/www/ayaan/shared/storage/app/` (`chown -R ayaan:ayaan /var/www/ayaan/shared`). *(Until `v2` backup scripts from `scripts/backup/` are synced onto `srv2010990`, pre-sync snapshots exclude `private/` and post-cutover `public/` deltas.)*
   - Restore `shared/backend.env`, `shared/.env.production`, Nginx configs (`/etc/nginx/sites-available/ayaan-*.conf`), Supervisor (`/etc/supervisor/conf.d/ayaan-worker.conf`), and re-issue TLS via `certbot --nginx` if moving IP/host.
6. **Activate Services, Delete Scratch Staging & Verify Gate:**
   - `rm -rf /var/tmp/ayc_dr_restore` (removes plaintext `.env` & `.dump` from scratch).
   - Start Supervisor (`ayaan-worker`), PM2 (`ayaan-customer` `:3000`, `ayaan-admin` `:3001`), `php8.4-fpm`, `nginx`.
   - Re-verify `GET https://ayaanclothing.com/efg27/api/v1/health` (`database: ok`, `redis: ok`, `commit_sha` match) and `node scripts/verify-deployment-release-gate.mjs`.

---

## Unverified items and open questions

1. **[UNVERIFIED: `ayaan-independent-verify.sh` full execution against current `65`-table DB]:** Last archived log run in `/var/log/ayaan-independent-verify.log` dates to `2026-10-19` (`53` tables, `php8.3-fpm`); running an isolated Restic restore test against `9c590fe7` requires operator approval on `srv2010990` so `/var/log/ayaan-independent-verify.log` reflects `130`-migration schema & `PHP 8.4`.
2. **[UNVERIFIED: Total B2 historical snapshot count & multi-month lifecycle rules]:** Remote snapshot enumeration (`restic snapshots --json`) was not run live during this audit so only the last 3 nightly logs (`2026-12-01`..`2026-12-03`, `259.65 MiB` total repo size) and Backblaze B2 free-tier bucket settings (`10.00 GiB`) are directly confirmed.
