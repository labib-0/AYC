# AYAAN release review — 2026-12-06

## Scope and source of truth

This review follows the owner's request to finish unresolved development work, promote the validated result to `main`, and monitor the existing VPS workflow. The authenticated GitHub account is `labib-0`, with read/write access to `ayaanclproject26-max/ayaan`.

The reviewed starting commits are `development@05cb65aceff3317ea1b93cd5ebc49521db89b3ec` and `main@0478e6e2a3b1f2fe07360fd2760b821ba61e3c89`. Only `main` and `development` existed at the initial inventory. GitHub returned no open issues or pull requests; unresolved work was recorded in the repository's remediation reports and code.

Development was seven commits ahead and three commits behind main. The three main-only commits are historical merge commits. Main's tree (`176151803a93152f203a7069a151a28ca956f9be`) exactly equals the merge-base tree, so preserving main's ancestry alongside the development changes requires no reversal of production content. Promotion must remain non-force and must recheck the current remote heads.

The uploaded documentation and older remediation signoffs are historical evidence. The review compares their claims against pinned source, real workflow logs, focused regression tests, and the live public health endpoint.

## Existing verification established

[GitHub Actions run 47419032293](https://github.com/ayaanclproject26-max/ayaan/actions/runs/47419032293) passed at the starting development SHA. Its frontend, backend, and real-daemon E2E jobs all succeeded. The full PostgreSQL 16 PHPUnit log reports **2,136 tests and 12,784 assertions**, with two PHPUnit notices. The browser log explicitly reports **all 42 scenarios verified successfully**. The run also passed fresh migration/schema parity, actual Artisan/OpenAPI route parity, and PI visual regression.

This evidence includes the earlier independent corrections to the historical warehouse migration, new forward-only retired-permission cleanup, PI comparison mode, and image-upload test source path. Their earlier "pending CI" report is superseded by the successful run for that commit.

At review time, the public production health endpoint returned `success: true`, database/cache/queue `ok`, and the older commit `0478e6e2a3b1f2fe07360fd2760b821ba61e3c89`, release `release_20261201_074015_0478e6e`. That observation proves baseline health, not deployment of this candidate.

## Confirmed corrections in this review

### Deployment and recovery

- Prevent a new main workflow run from cancelling an already-active production workflow. Superseded pull-request checks can still be cancelled.
- Abort on failed active/candidate migration-status reads instead of treating command failure as an empty pending list.
- Recover failures after the atomic pointer switch, including PM2 and queue-worker handover failures before the final release gate.
- Use one rollback path for activation and release-gate failures. Restore the release ledger immediately, attempt each daemon independently, require a rollback health gate, and report incomplete recovery as a failure.
- Preserve the original deployment failure status and activated candidate for diagnosis. A later cleanup error does not roll back a release whose gate already passed.
- Print the actually deployed commit in the success summary.

Seven new behavior regressions exercise these cases. The complete local Node run passed **97/97**, with zero failures or skips: 84 deployment tests, three release-gate client-IP tests, and ten storefront-runner tests. Bash syntax and targeted JavaScript lint checks passed.

### POS financial snapshots

POS calculated a tax rate but persisted only the tax amount. Persist the calculated rate with the order so PI/CI snapshots retain the original commercial tax basis. New tests cover a discounted $80 merchandise base, $4 tax, $15 shipping, a $99 total, a frozen 5% rate after a settings change, and unchanged zero-tax POS behavior by default.

### Storefront regression reporting

The regression runner now passes the exact preflight API target to child suites, prevents a live test from silently falling back to its own production default, distinguishes BLOCKED from PASS, and fails required-integration mode when live checks do not complete. A nonzero subprocess exit cannot be hidden by an earlier BLOCKED marker. Both workflows include these ten runner regressions.

The default `npm test` command now passes **53/53 current storefront suites** plus the API fixture type/lint contract checks. Eleven obsolete prototype/markup/single-warehouse suites remain preserved and are explicitly mapped to current replacement coverage; they are not counted as passing tests. Current tests cover real pricing/shipping calculations, API pagination and empty results, current PDP controls, inventory permissions, commercial documents, and existing optional checkout-verification behavior. Both workflows now execute this default command as an additional frontend check. Its three live suites are honestly reported as **BLOCKED** in an environment without Laravel/PostgreSQL/Redis; the separate required real-daemon E2E job remains mandatory.

Pin `tsx` to `4.23.15` and run child suites through the installed Node loader, avoiding a runtime package download. The lockfile adds the runner and its dependencies without changing any existing package version.

### Proforma invoice validity

Correct the frontend PI fallback from 30 days to the established seven-calendar-day validity. Explicit expiry supplied by the backend remains authoritative. Rendered document regression checks cover both the default and supplied-expiry cases, so the customer-visible document agrees with the commercial policy already recorded by the project.

### Test isolation, verification resend, and protected files

- Move database safety validation before Laravel's database test traits and parallel-test callbacks. Resolve URL/query precedence with Laravel's own parser without opening PDO, validate every merged read/write target, and reject production/external databases or malformed configuration before a migration can execute.
- Reserve the verification-email dispatch window atomically per account before creating the challenge. This closes overlapping requests from different IPs while preserving the existing IP cap and cooldown response.
- Apply the configured global Sanctum lifetime to RFQ attachment bearer/query-token fallback. Tokens with a null explicit expiry no longer bypass the seven-day global limit.
- Verify compatibility for existing public receipt image/PDF paths and legacy RFQ attachments, while retaining signed/authorized delivery and cross-customer denial.

The backend changes add ten tests, including the POS tests above. PHP/PostgreSQL execution is delegated to the candidate's GitHub Actions run; no local PHP execution is claimed.

## Residual constraints and live operations

The production dependency set passes the existing audit policy. The full npm audit still reports **nine high findings in development/browser tooling** under Puppeteer 24. This is not a zero-vulnerability installed tree: the deployment build currently installs development dependencies. The available complete remediation requires a tested Node 22.12+ / modern Puppeteer migration; forcing incompatible browsers/Zod overrides is not an acceptable patch. Puppeteer 25.19 and 26 require Node 22.12+, while the documented workflow/VPS runtime is Node 20. See the [extract-zip advisory](https://github.com/advisories/GHSA-jmr9-qjv8-65gv) and [Puppeteer requirements](https://pptr.dev/guides/system-requirements). No forced dependency update or suppressed audit is included.

An app release does not apply the separate host backup, cron, Nginx, PHP-FPM, Redis, Supervisor, SSH, or firewall templates. Previous reports describe runtime drift in those areas; this review does not claim those host changes have been applied. Current backup/restore evidence and reviewed forward migrations remain required for production operation. Missing payment-webhook credentials must remain fail-closed, with no invented or exposed secret values.

The workflow still requires `ENABLE_PRODUCTION_DEPLOYMENT=true`, successful validation, the main branch, configured production environment controls, and working SSH credentials/known hosts. A skipped production job must be reported as skipped. This review does not remove or override those controls.

Existing product policies remain unchanged: optional checkout email verification pending a business decision, USD accounting, current manual/per-product freight rules, current authentication transport, and no expansion of the frozen CMS/Page Builder scope.

## Recovery instructions

Use [ANTIGRAVITY_RELEASE_RECOVERY_PROMPT.md](ANTIGRAVITY_RELEASE_RECOVERY_PROMPT.md) if Actions cannot complete rollout. It preserves Mac work, discovers the latest validated main SHA, verifies backups and migration readiness, stages the deployment script from that exact commit, verifies its checksum, runs a dry-run, performs the authorized SSH deployment, and verifies live adoption/rollback.

## Completion record

This file is the pre-promotion review carried by the candidate commit. Use that commit's GitHub Actions records and branch history for the subsequent exact-SHA CI and main-promotion result, and live `/api/v1/health` for deployment adoption. At authoring time those candidate results have not yet run. The local evidence above is not a substitute for the candidate's full PostgreSQL and browser validation.
