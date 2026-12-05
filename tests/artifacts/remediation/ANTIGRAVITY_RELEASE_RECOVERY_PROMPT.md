# Antigravity: synchronize AYAAN and recover a production deployment

## Task and authorization

Finish the AYAAN CLOTHING release using GitHub account **labib-0** and the canonical private repository **ayaanclproject26-max/ayaan**. The owner authorizes making the repository ready, promoting tested `development` changes to `main`, and deploying the validated `main` commit to the existing VPS. If GitHub Actions cannot complete deployment, use the existing VPS SSH access to deploy that same validated commit manually.

Work through the task; do not stop at a plan. Preserve local changes and production data. Report actual command/test evidence and any access or commercial-decision blocker. Do not claim a task completed because it appeared completed in an older report.

Only `main` and `development` are permanent branches. Do not force-push either branch. Do not create extra remote branches merely for this recovery. Do not remove or weaken CI, migration authorization, production environment protection, SSH host verification, or release gates.

## 1. Establish the actual state and synchronize the Mac

Read `AGENTS.md`, `docs/20-AI-AGENT-CONTEXT.md`, `docs/16-DEPLOYMENT-AND-CICD.md`, and the actual deployment workflow/script at the current commit. Read the newest remediation and release reports. Existing documents contain historical snapshots; code, exact-SHA CI, and current VPS observations take precedence.

Verify the active GitHub CLI identity with `gh api user --jq .login`. It must be `labib-0`. Use existing authenticated Git/SSH credentials; do not paste access tokens into URLs or logs.

Locate the existing local AYAAN repository. Check its remote identity without exposing embedded credentials, `git status --short`, current branch, local-only commits, and remote branch inventory. Use the canonical upstream `ayaanclproject26-max/ayaan`; a mirror must not become the release authority.

Fetch `main` and `development` from the canonical remote. The command examples below assume `origin` has been verified as the canonical repository. If it currently points to a mirror, preserve that remote and its configuration, add a separately named canonical remote, and substitute that verified remote name and its tracking refs throughout the examples. Do not silently deploy a mirror's `main`.

When a local branch is clean and can fast-forward, update it with `git merge --ff-only origin/<branch>` (substituting the verified canonical remote if needed). Never overwrite dirty changes or discard local commits. If the current worktree has uncommitted changes or branches diverge, preserve it and create a separate local detached worktree at the chosen remote commit for verification/deployment. A local detached worktree does not create another remote branch.

Do not apply `git reset --hard`, `git clean -fd`, forced pushes, or an unreviewed overwrite of production files to synchronize.

At the time this prompt was prepared, `development@05cb65aceff3317ea1b93cd5ebc49521db89b3ec` had a successful CI run `47419032293`. Subsequent fixes and promotion may supersede it. Discover and verify the latest commit instead of deploying this historical SHA automatically.

## 2. Check Actions and finish any remaining release gates

Inspect the latest runs for the exact candidate SHA, including logs for failed steps and whether the production job ran, failed, or was skipped.

A skipped deployment is not a successful deployment. The workflow requires repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true`, a main push or authorized main dispatch, successful validation jobs, and any configured production environment approval. Do not edit the YAML to circumvent these controls. If the variable cannot be read/changed by `labib-0`, state that limitation. Manual SSH deployment below is separately authorized by the owner.

A GitHub billing/runner/SSH transport problem can be handled by the manual route only after validation passes. A real failing build, test, audit, schema comparison, or browser scenario must be corrected first, committed coherently to `development`, and revalidated.

Run the commands actually defined in the current workflows. Verify the exact candidate with:

- Frontend dependency installation, TypeScript, ESLint, production audit, configured TSX tests, and production build.
- `node --test tests/deploy-production-script.test.mjs tests/release-gate-client-ip.test.mjs tests/storefront-regression-runner.test.mjs`.
- Composer strict validation/audit and full PHPUnit using PostgreSQL 16, followed by its concurrency suite. Never run two PHPUnit suites against the same test database simultaneously.
- Forward migration from the deployed baseline, fresh migrations, and schema parity against `contracts/schema.sql`.
- Real Artisan route inventory and OpenAPI parity; do not certify parity from the regex fallback alone.
- The configured real-daemon E2E suite with PostgreSQL 16, Redis 7, Laravel, Next.js, and admin proxy. Honor required-integration mode and do not count a BLOCKED/skipped integration suite as PASS.

Reuse successful exact-SHA CI evidence where applicable. If the CI service cannot run, reproduce its actual commands locally with equivalent runtimes and services and record every result. Do not invent passing results for unavailable checks.

If promotion is still needed, compare `development` and `main`, preserve both histories, resolve conflicts in `development`, and merge the validated change set to `main` through the existing repository workflow. Do not merge untested local work. Wait for the resulting main-SHA checks. If an applicable branch/environment protection requires someone else's approval, preserve the ready-to-review result and report the actual requirement.

Set the deployment target to the full 40-character SHA of the latest validated `origin/main`. Never deploy unmerged `development` to production.

## 3. Inspect the existing VPS before changes

Use the existing trusted SSH alias `ayaan-vps` when configured. Its expected host is `200.97.169.230`, application account `ayaan`, application root `/var/www/ayaan`. Confirm the existing SSH configuration; do not guess credentials or use `StrictHostKeyChecking=no`. If known-host verification fails, stop and report the fingerprint-verification requirement.

Read-only preflight must establish:

1. `current` is a valid symlink into `releases/`, and persistent env/media live in `shared/`.
2. Current release metadata, exact deployed commit, previous known-good release, and live `/api/v1/health` identity.
3. At least the workflow's required free disk space; PHP 8.4, Node 20, PostgreSQL 16, Redis, PM2, Supervisor, and Nginx status.
4. PM2 `ayaan-customer` and `ayaan-admin` are online and adopt the shared-release pointer; Supervisor `ayaan-worker` is healthy.
5. `nginx -t` succeeds and the existing public/API/admin routes are reachable.
6. There is no deployment already in progress. Respect the script's `.deploy.lock`; never delete a live lock to force a deployment.
7. Shared environment files exist and can be read by the application. Verify secret presence/parity without printing values.
8. A recoverable PostgreSQL backup and current public/private media plus shared environment backup are available. Historical host scripts used stale pre-release paths; inspect the installed scripts rather than trusting a SUCCESS log. If a new backup is needed, use the reviewed existing backup process, and verify restore into an isolated database/directory. Never restore over production as a test.

Compare pending target migrations with the live ledger and deployed source. Review forward/backward compatibility, locks, runtime, and data effects before permitting them. Do not edit historical production migrations. Never run `migrate:fresh`, `db:wipe`, `migrate:reset`, or automatic database rollback against production.

The repository's backup and host-hardening templates are separate from application deployment. Do not silently assume an app release installs `/usr/local/bin/` backup scripts or Nginx/UFW/SSHD/Redis/Supervisor/cron configuration. Inspect and report these separately. Preserve unrelated host settings and existing SSH access.

## 4. Deploy the exact validated main commit over SSH

The deployment script must come from the exact target commit. The root VPS checkout can be older than production; do not invoke its old `scripts/deploy-production.sh` blindly. Do not build or edit directly inside `current/` or an existing release.

Run the following preparation from the clean local release worktree after the preceding gates pass. The shell block stages and checks the script and runs a dry-run; it does not authorize migrations automatically.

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

AYC_LIVE_MAIN_SHA="$(git ls-remote origin refs/heads/main | awk '{print $1}')"
test "$AYC_LIVE_MAIN_SHA" = "$AYC_TARGET_SHA"

AYC_LOCAL_SCRIPT="$(mktemp /tmp/ayc-reviewed-deploy.XXXXXX)"
git show "$AYC_TARGET_SHA:scripts/deploy-production.sh" > "$AYC_LOCAL_SCRIPT"
AYC_SCRIPT_HASH="$(shasum -a 256 "$AYC_LOCAL_SCRIPT" | awk '{print $1}')"
[[ "$AYC_SCRIPT_HASH" =~ ^[0-9a-f]{64}$ ]]

AYC_REMOTE_SCRIPT="$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS"   "umask 077; mktemp /tmp/ayc-deploy-$AYC_TARGET_SHA.XXXXXX")"
[[ "$AYC_REMOTE_SCRIPT" =~ ^/tmp/ayc-deploy-[0-9a-f]{40}\.[A-Za-z0-9]+$ ]]

ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS"   "cat > '$AYC_REMOTE_SCRIPT' && chmod 700 '$AYC_REMOTE_SCRIPT'"   < "$AYC_LOCAL_SCRIPT"

AYC_REMOTE_HASH="$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS"   "sha256sum '$AYC_REMOTE_SCRIPT' | awk '{print \$1}'")"
test "$AYC_REMOTE_HASH" = "$AYC_SCRIPT_HASH"

AYC_VPS_MAIN_SHA="$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS"   "cd '$AYC_APP_DIR' && git fetch origin main --quiet && git rev-parse refs/remotes/origin/main")"
test "$AYC_VPS_MAIN_SHA" = "$AYC_TARGET_SHA"

ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS"   "bash '$AYC_REMOTE_SCRIPT' --dry-run --repo-dir '$AYC_APP_DIR' --branch main     --commit '$AYC_TARGET_SHA' --expected-checksum '$AYC_SCRIPT_HASH'"
```

If dry-run refuses because migrations are pending, review them and the backup evidence. A dry-run against the active release cannot prove the candidate has no new migrations; the candidate gate must still run. After review, a second `--dry-run --run-migrations` can acknowledge the planned migration without executing it, because the script remains in dry-run mode.

Immediately before execution, recheck GitHub's latest main SHA. If it changed, stop and select/revalidate the new target; do not deploy a stale commit merely because staging succeeded.

Run the staged script with explicit execution and the same repo path, branch, full SHA, and expected checksum:

```bash
AYC_LIVE_MAIN_SHA="$(git ls-remote origin refs/heads/main | awk '{print $1}')"
test "$AYC_LIVE_MAIN_SHA" = "$AYC_TARGET_SHA"

ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS"   "bash '$AYC_REMOTE_SCRIPT' --execute --repo-dir '$AYC_APP_DIR' --branch main     --commit '$AYC_TARGET_SHA' --expected-checksum '$AYC_SCRIPT_HASH'"
```

If reviewed pending migrations must run, add `--run-migrations` to that exact command. Do not add `--skip-git`, disable release gates, or suppress command failures. The script must build an isolated candidate from Git, preserve shared files, migrate before pointer cutover when authorized, switch the pointer, restart/adopt daemons, and pass the release gate.

## 5. Verify adoption and recover an unsuccessful rollout

After execution, inspect the command exit status, current pointer and `RELEASE_METADATA.json`, live HTTPS `/api/v1/health`, frontend/backend/release commit parity, PM2 cwd, Supervisor worker handover, customer/admin pages, and referenced CSS/JS assets. Confirm the live commit equals the exact target SHA. An SSH command returning or an Actions run ending is insufficient by itself.

On failure, inspect whether automatic rollback already restored the previous release. Do not blindly invoke rollback repeatedly: check the live pointer first. If the failed candidate is still active, use the checksum-verified staged script's supported rollback mode:

```bash
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$AYC_SSH_ALIAS"   "bash '$AYC_REMOTE_SCRIPT' --execute --rollback --repo-dir '$AYC_APP_DIR'"
```

Reverify the restored release and runtime services. Preserve failed release logs for diagnosis. Database migrations are forward-only; restoring the code pointer does not undo them. Diagnose and correct the failure through `development`, rerun the gates, and deploy a newly validated main commit.

After success or confirmed recovery, remove only the exact temporary staged scripts created above. Keep logs with secrets redacted. Do not prune production releases or backup generations beyond the repository's reviewed retention behavior.

## 6. Final report

Provide:

- Local synchronization result, preserved local work if any, and GitHub identity.
- Final `development` and `main` SHAs, merge/commit links, branch inventory, and exact-SHA CI evidence.
- Any Actions failure/skipped-deployment reason and whether deployment used Actions or manual SSH.
- Previous VPS release, target SHA, adopted live SHA, migration names/results, backup evidence, and release-gate results.
- Remaining concrete issues with evidence, including any host backup/cron/config drift, unavailable secrets, or unresolved commercial decisions. Missing `STRIPE_WEBHOOK_SECRET` must remain fail-closed; do not fabricate it. Do not alter checkout email-verification policy, currency/freight policy, or frozen CMS functionality without an actual owner decision.
- If blocked by access or a real approval requirement, identify the precise missing capability and leave the completed repository work ready for review.

Do not claim production readiness or deployment success until the corresponding current-SHA and live-runtime evidence exists.
