# Antigravity prompt: sync and deploy the product lifecycle release

Use this prompt after the previous deployment has finished and the product lifecycle changes have reached `main`. It is the fallback when GitHub Actions deployment is skipped or fails. A successful CI verification job alone does not prove that the VPS was updated.

---

You are finishing an authorized AYAAN deployment. Synchronize the latest verified GitHub `main` to localhost, then deploy that exact commit to the VPS through its existing SSH configuration. Use GitHub account **labib-0** and repository **ayaanclproject26-max/ayaan**. Finish the deployment and verify the live release; do not stop at a plan.

## 1. Select a single verified release

Wait for any prior deployment to finish. Inspect the local repository and preserve uncommitted work. Use a clean isolated worktree if the normal checkout is dirty; never reset or overwrite the owner's work. Confirm `gh api user --jq .login` is `labib-0`, fetch `origin main development`, and record the full `origin/main` SHA as `AYC_TARGET_SHA`.

The target must contain:

- `backend/database/migrations/2026_12_06_000001_product_publication_and_deletion_lifecycle.php`
- `backend/app/Console/Commands/ExpireProductsCommand.php`
- `backend/app/Console/Commands/PurgeProductTrashCommand.php`
- `scripts/ops/reconcile-scheduler.mjs`
- The single-page layout in `ProductOfferSheetService` and the focused lifecycle/PDF tests.

If these are only on `development`, do not deploy the older main again or promote branches yourself. Report that release coordination is still pending. Otherwise, inspect GitHub workflow results for the exact target SHA. Require successful frontend validation/build, backend PostgreSQL/schema/OpenAPI/full PHPUnit checks, and real browser verification. Investigate an actual failing check before deployment; do not bypass it. The preceding rollout confirmed `ENABLE_PRODUCTION_DEPLOYMENT=false`, `ENABLE_PRODUCTION_MIGRATIONS=true`, and `labib-0` without repository admin permission. Recheck current values; a deployment job skipped by `ENABLE_PRODUCTION_DEPLOYMENT` is a reason to use the manual path after validation passes.

Synchronize a clean local `main` by fast-forward only, or use the isolated target worktree. Run the relevant local checks supported by the machine. Keep the exact SHA fixed throughout the deployment; if main changes before execution, reselect and revalidate it.

## 2. Inspect VPS prerequisites without exposing secrets

Use the existing `ayaan-vps` SSH alias with host-key verification. Inspect the active release pointer and health, available disk space, current services, and recent backup evidence. The active layout must be `/var/www/ayaan/current` with immutable `releases/` and persistent `shared/` environment/media/storage. Do not build inside `current/`, edit an existing release, copy localhost environment files, or use a destructive filesystem sync.

Review the pending forward migration. It deliberately allows duplicate draft IDs, grants existing Trash a fresh 60-day grace period, and retains stock-adjustment history through a nullable inventory reference and product snapshots. The owner has authorized these product changes and their necessary migration. Retain a verified pre-migration backup; do not use `migrate:fresh`, `db:wipe`, or migration rollback on production.

The previous rollout found that nightly/offsite media backups still read the legacy `/var/www/ayaan/backend/storage/app/public`, and configuration archives used legacy `env/.env.*` paths. Before this release, create and verify a fresh backup of the production database plus the active `/var/www/ayaan/shared/storage/app/public`, `/var/www/ayaan/shared/storage/app/private`, and `/var/www/ayaan/shared/{backend.env,.env.production,.env.local}` files that exist. Store backups privately with restricted permissions and verify their contents without printing secrets; test database restore only in an isolated disposable database. Record archive checksums and path coverage. Report whether the recurring backup jobs have also been corrected: a one-time release backup does not prove future coverage. Preserve the older backups.

The deployment now reconciles only the application scheduler. It requires `/usr/bin/php8.4`, an active cron daemon, and the `ayaan` application user. It preserves unrelated cron entries, stores a private backup, and replaces only recognized AYAAN scheduler entries with the stable `/var/www/ayaan/current/backend` path. If it reports an ambiguous scheduler, duplicate system cron/systemd configuration, unreadable crontab, or inactive cron daemon, inspect and resolve that specific prerequisite without overwriting unrelated host configuration. Never execute `products:purge-trash` as a smoke test.

## 3. Stage the reviewed deployment script and run it

Run from the clean local target worktree. Use existing credentials; never print `.env`, tokens, keys, or complete crontab contents into the report.

```bash
set -euo pipefail
AYC_REPO='ayaanclproject26-max/ayaan'
AYC_SSH_ALIAS='ayaan-vps'
AYC_APP_DIR='/var/www/ayaan'

test "$(gh api user --jq .login)" = 'labib-0'
git fetch origin main development
AYC_TARGET_SHA="$(git rev-parse refs/remotes/origin/main)"
[[ "$AYC_TARGET_SHA" =~ ^[0-9a-f]{40}$ ]]
test "$(git rev-parse HEAD)" = "$AYC_TARGET_SHA"
test -z "$(git status --porcelain)"
test -f scripts/ops/reconcile-scheduler.mjs
test -f backend/database/migrations/2026_12_06_000001_product_publication_and_deletion_lifecycle.php

AYC_LOCAL_SCRIPT="$(mktemp /tmp/ayc-product-deploy.XXXXXX)"
git show "$AYC_TARGET_SHA:scripts/deploy-production.sh" > "$AYC_LOCAL_SCRIPT"
AYC_SCRIPT_HASH="$(shasum -a 256 "$AYC_LOCAL_SCRIPT" | awk '{print $1}')"
[[ "$AYC_SCRIPT_HASH" =~ ^[0-9a-f]{64}$ ]]
AYC_REMOTE_SCRIPT="$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS" "umask 077; mktemp /tmp/ayc-deploy-$AYC_TARGET_SHA.XXXXXX")"
[[ "$AYC_REMOTE_SCRIPT" =~ ^/tmp/ayc-deploy-[0-9a-f]{40}\.[A-Za-z0-9]+$ ]]
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS" "cat > '$AYC_REMOTE_SCRIPT' && chmod 700 '$AYC_REMOTE_SCRIPT'" < "$AYC_LOCAL_SCRIPT"
AYC_REMOTE_HASH="$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS" "sha256sum '$AYC_REMOTE_SCRIPT' | awk '{print \$1}'")"
test "$AYC_REMOTE_HASH" = "$AYC_SCRIPT_HASH"

AYC_VPS_MAIN_SHA="$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS" "cd '$AYC_APP_DIR' && git fetch origin main --quiet && git rev-parse refs/remotes/origin/main")"
test "$AYC_VPS_MAIN_SHA" = "$AYC_TARGET_SHA"
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS" "bash '$AYC_REMOTE_SCRIPT' --dry-run --run-migrations --repo-dir '$AYC_APP_DIR' --branch main --commit '$AYC_TARGET_SHA' --expected-checksum '$AYC_SCRIPT_HASH'"
```

After the exact-SHA checks, migration review, backup verification, and dry-run succeed, execute the authorized release:

```bash
AYC_LIVE_MAIN_SHA="$(git ls-remote origin refs/heads/main | awk '{print $1}')"
test "$AYC_LIVE_MAIN_SHA" = "$AYC_TARGET_SHA"
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS" "bash '$AYC_REMOTE_SCRIPT' --execute --run-migrations --repo-dir '$AYC_APP_DIR' --branch main --commit '$AYC_TARGET_SHA' --expected-checksum '$AYC_SCRIPT_HASH'"
```

Do not add `--skip-git`, disable release gates, or suppress failures. The deployment script must build its isolated candidate, preserve shared files, apply the forward migration, verify and reconcile scheduling before activation, switch the release pointer, and validate daemon adoption. If it fails, diagnose the specific stage and use the established application rollback procedure; keep the database forward migration intact.

## 4. Verify the running feature and report evidence

Confirm the live HTTPS `/api/v1/health` commit is the exact target, frontend/backend release metadata agrees, PM2 runs from the active pointer, and Supervisor workers adopted the release. Check the public storefront, admin route, and referenced assets.

Run read-only `schedule:list --json` from `/var/www/ayaan/current/backend` as `ayaan`. Verify `products:expire` every minute and `products:purge-trash` at `02:10` with timezone `Asia/Dhaka`; both must have their scheduler locks. Verify one active application cron entry follows the current pointer. Observe normal scheduler logs/execution without invoking permanent cleanup manually.

Inspect the product form's optional date-only timer and 60-day Trash information. The chosen date is inclusive in Bangladesh: 10 December expires at 00:00 on 11 December. Disabling sends null. Draft IDs may repeat; publication checks only current published holders. Use CI's isolated behavioral evidence for destructive boundary tests rather than deleting production inventory for testing.

Download a canonical offer sheet for an appropriate existing product and verify exactly one A4 page, at most its first eight gallery images, and complete specifications/pricing. Check a multi-product document has one page per product. Do not send customer emails or place orders as deployment tests.

Report the local and live full commit SHA, GitHub validation/deployment outcomes, migration and private backup references without contents, scheduler verification, release health/worker checks, PDF page-count result, and any unresolved blocker. Distinguish successful validation, application deployment, and live verification. If deployment cannot finish, provide the exact failed command/stage, its sanitized error, and the concrete prerequisite needed next.
