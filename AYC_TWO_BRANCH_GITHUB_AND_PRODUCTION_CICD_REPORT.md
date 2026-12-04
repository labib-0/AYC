# AYC Two-Branch GitHub Architecture & Production CI/CD Verification Report

**Date:** 2026-11-30  
**Repository:** `ayaanclproject26-max/ayaan` (`origin`), `labib-0/AYC` (`labib` mirror)  
**Production Host:** Hostinger VPS `srv2010990` (`200.97.169.230`) — `/var/www/ayaan`  
**Live Production URL:** https://ayaanclothing.com  
**Verified Production & Development SHA:** `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`  
**Active VPS Release ID:** `release_20261130_141034_573ebb1`

---

## Section A — Repository & Threat-Recovery Summary

### A.1 Security Incident Timeline & Active Re-Injection Finding
During execution of the two-branch repository transition on 2026-11-30, repository history and GitHub Push Activity inspection uncovered **ongoing automated credential compromise on collaborator account `sumonprodhan-dev`**:

| Timestamp (UTC) | Actor | Target Refs | Event / Payload Observed | Outcome |
| :--- | :--- | :--- | :--- | :--- |
| `2026-11-29T17:09:33Z`–`17:10:50Z` | `sumonprodhan-dev` | `main`, `backend-development`, `docs/pr81-*`, `feat/fob-ui-*`, `fix/partial-restoration-*` | `force_push` injecting malicious payload (`f9228b3d`..`456f5aa1`) | Detected |
| `2026-11-30T08:51:02Z`–`08:51:58Z` | `sumonprodhan-dev` | Same 5 branches | `force_push` updating payload (`b176ec40`..`89bd886d`) | Rewritten in prior cleanup |
| `2026-11-30T11:44:01Z` | `labib-0` | Same 5 branches | Clean recovery via `--force-with-lease` (`ad4d4685` on `main`, `e7a3b6df` on `backend-development`) + VPS release `release_20261130_114627_ad4d468` | Restored clean state |
| **`2026-11-30T12:54:27Z`–`12:55:40Z`** | **`sumonprodhan-dev`** | Same 5 branches | **Active re-compromise (`force_push` every ~18s): re-injected `ebf4eb1ba4cb7bcdda3ed3cf4b528662021ed1f9` onto `main` & `ac631261` onto `backend-development`** | **Detected & evicted** |
| `2026-11-30T14:04:57Z`–`14:05:37Z` | `labib-0` | `main`, `development`, + `70` stale `origin` branches | Pushed verified clean `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` to `development` & `main` (`--force-with-lease=refs/heads/main:ebf4eb1b...`); deleted all `70` obsolete branches (including compromised heads) | **Current authoritative state** |

### A.2 Forensic Comparison of Re-Injected `ebf4eb1b` vs. Clean `ad4d4685`
Inspection of `git merge-base ad4d4685 ebf4eb1b` confirmed common clean ancestor `d2b5e7d29878e0f1517b6c5299a8beff823b64d5`, identical commit depth (`802`), and **zero legitimate application changes** in `ebf4eb1b`. Its diff against `ad4d4685` consisted exclusively of malicious/tampered modifications:
- **Dropper files added:** `init`, `backend/init`, `scripts/utils/__init__.py`, `scripts/utils/session.py` (Ethereum C2 dropper fetching RPC payload from `0x87eeaf7a915e82e91c206a8d27621ae8f63eb1da` via `api.ethplorer.io` + `ethereum.publicnode.com` and executing via `node`), `scripts/utils/transport.py`.
- **Tampered files:** `package.json`, `backend/package.json`, `.gitignore` (converted to CRLF and stripped `.env*` ignore line while adding `config.bat`), `eslint.config.mjs`, `postcss.config.mjs`, `scripts/forensic-secret-scanner.py`, and CRLF line-ending rewrites across 53 tracked files.

### A.3 Final Clean State & Safeguards Applied
- All `init`, `backend/init`, `scripts/utils/*`, and re-injected commits were completely excluded from local/remote `main` and `development`.
- **CRITICAL SECURITY WARNING:** Because `labib-0` has `write` (`admin: false`) permissions on `ayaanclproject26-max/ayaan`, **`sumonprodhan-dev` retains active push access until the repository owner (`ayaanclproject26-max`) revokes collaborator access and rotates compromised credentials** (detailed in Sections E and K).

---

## Section B — Two-Branch Architecture Definition (`main` + `development`)

The repository has been permanently simplified to **two and only two long-lived branches** (`refs/heads/main` and `refs/heads/development`):

```text
feature/* / fix/* (short-lived developer branches)
        │
        ▼ (PR / merge to development -> runs verify-ci.yml ONLY)
  [development] ── Continuous integration branch (NEVER deploys to VPS)
        │
        ▼ (Verified PR: development -> main, CI required)
     [main]     ── Sole authoritative production branch
        │
        ▼ (Triggers deploy-production.yml -> single-pointer release)
[Production VPS srv2010990: /var/www/ayaan/current]
```

| Rule | `development` Branch | `main` Branch |
| :--- | :--- | :--- |
| **Role** | Active contributor integration branch | Sole production-ready source of truth |
| **CI Workflow Triggered** | `.github/workflows/verify-ci.yml` (`Automated CI Verification & Quality Gate`) | `.github/workflows/verify-ci.yml` AND `.github/workflows/deploy-production.yml` |
| **Production VPS Deployment** | **Strictly prohibited** (excluded from `deploy-production.yml` triggers and job `if:` guard) | Triggered ONLY on push / authorized `workflow_dispatch` targeting `main` when `ENABLE_PRODUCTION_DEPLOYMENT=true` and all validation suites pass |
| **Permanent Peer Branches** | None (`backend-development`, `staging`, `production`, `release/*`, `dev` eliminated) | None |

---

## Section C — Branch Audit & Contributor Integration

1. **Pre-Cleanup Remote Inventory:** Captured verbatim to offline backup bundle and inventory log:
   - `origin` (`ayaanclproject26-max/ayaan`): **71 regular branches** (`1` `main` at `ebf4eb1b` + `70` non-`main` branches including `backend-development` at `ac631261` and open-PR head branches `#25` & `#46`).
   - `labib` (`labib-0/AYC` mirror): **3 regular branches** (`main` at `ad4d4685`, `backend-development` at `e7a3b6df`, `feature/live-transactional-email` at `d6eba0a3`).
2. **Audit of Non-`main` Branches & Open PRs:**
   - All legitimate contributor work through PR `#86` and cross-device image compatibility (`ad4d4685`) was already integrated onto clean `main`.
   - Open PR **#25** (`docs: reconstruct complete AYC technical and business documentation`, `docs/complete-project-documentation-reconstruction` `fbc20376`) and Open PR **#46** (`feat(rbac): complete RBAC reconstruction...`, `audit/pr44-pr45-final-verification-and-hardening` `91c6c57d`) were both superseded by later integrated commits on `main`; deleting their head branches automatically closed both (`#46` at `2026-11-30T14:05:35Z`, `#25` at `2026-11-30T14:05:37Z`). Zero open PRs remain.
   - `release/page-builder-candidate` (`86bf2d53`) remains explicitly excluded/unintegrated per `AGENTS.md` Section 2 Rule 4.
   - Local uncommitted UI work (`src/app/ayc/products/page.tsx`, `src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`) and existing untracked root `*.md` reports were preserved untouched in the working tree while validation & builds executed in an isolated detached worktree (`/tmp/ayc-two-branch-verify`).

---

## Section D — Branch Cleanup & Backup Log

### D.1 Verified Offline Backup & Archive Tags
- **Complete Pre-Cleanup Git Bundle:** `/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/scratch/ayc_pre_cleanup_20261130.bundle` (`158 MB`, `21,060` objects, `183` refs) — verified via `git bundle verify` (`The bundle records a complete history`).
- **Pre-Deletion Branch & PR Snapshot:** `/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/scratch/deleted_branches_inventory.txt`.
- **Clean Annotated Git Tags Created (`refs/tags/*`):**
  - `archive/clean-baseline-d2b5e7d2` -> `d2b5e7d29878e0f1517b6c5299a8beff823b64d5` (pre-incident clean baseline)
  - `archive/legacy-backend-development-e7a3b6df` -> `e7a3b6df0c9e23ac85827790bf241237aab2a2df` (final clean state of retired `backend-development`)
  - `release/v2026.11.30-two-branch` -> `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` (initial verified two-branch release)

### D.2 Branches Deleted & Final Clean State
- **Deleted from `origin`:** `70` non-`main`/non-`development` branches (including legacy `backend-development`, superseded feature/fix/audit/docs branches, and all compromised topic branches).
- **Deleted from `labib`:** `2` branches (`backend-development`, `feature/live-transactional-email`).
- **Deleted locally:** `103` stale local branches; local `main` and `development` track `origin/main` and `origin/development`.
- **Verified Remaining Remote Branches (`git ls-remote --heads`):**

```text
=== origin (ayaanclproject26-max/ayaan) ===
573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7	refs/heads/development
573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7	refs/heads/main

=== labib (labib-0/AYC) ===
573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7	refs/heads/development
573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7	refs/heads/main
```

---

## Section E — Branch Protection & Access Control

### E.1 Collaborator Access Audit (`ayaanclproject26-max/ayaan`, private)
| GitHub Login | Role Name | `admin` | `maintain` | `push` | Security Status |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `ayaanclproject26-max` | `admin` | `true` | `true` | `true` | Repository owner |
| `labib-0` | `write` | `false` | `false` | `true` | Active recovery & release operator |
| `aycdevhub` | `write` | `false` | `false` | `true` | Collaborator |
| **`sumonprodhan-dev`** | **`write`** | `false` | `false` | **`true`** | **COMPROMISED — pushed malware `ebf4eb1b` at `2026-11-30T12:54:27Z` UTC** |

### E.2 GitHub Branch Protection API Check
Querying GitHub Branch Protection / Rulesets from authenticated user `labib-0` (`admin: false`) returned:
- `GET /repos/ayaanclproject26-max/ayaan/branches/main/protection` -> HTTP `404`
- `GET /repos/ayaanclproject26-max/ayaan/rules/branches/main` -> HTTP `403` (requires repository `admin` permissions and GitHub Pro / Team plan on private repositories)

**Result:** Branch protection and rulesets could **not** be applied programmatically by this session because neither `ayaanclproject26-max` admin credentials nor GitHub Pro private-repo ruleset entitlement were active. Both `main` and `development` currently remain technically vulnerable to force-pushes from `sumonprodhan-dev` until the owner applies Section K actions immediately.

---

## Section F — GitHub Actions Workflows (`verify-ci.yml` & `deploy-production.yml`)

### F.1 Architecture, Security Hardening & Workflow Changes (Commit `573ebb1a`)
1. **`.github/workflows/verify-ci.yml`** (`SHA-256: 7207b2c5442619bf756ace0c30717c45784a13f09ce9b9e3499bc1f7077236f7`):
   - Scoped `on.push.branches` and `on.pull_request.branches` strictly to **`main`** and **`development`** (removed legacy `backend-development`, `audit/**`, `feature/**`).
   - Retains zero deployment secrets/steps.
2. **`.github/workflows/deploy-production.yml`** (`SHA-256: 1869bdbdd681d8cf1bff63e066e0da65015aad98a8c2de7b7377ab10e7ce9c6b`):
   - Removed `backend-development` completely; scoped triggers strictly to **`main`** (`push`, `pull_request` validation gate only, and `workflow_dispatch`).
   - Enforces `concurrency: group: production-vps-deployment-lock, cancel-in-progress: false` and `if:` guard requiring `!failure() && !cancelled()`, `vars.ENABLE_PRODUCTION_DEPLOYMENT == 'true'`, and `refs/heads/main` (`workflow_dispatch` also requires `enable_deployment == true`).
   - Added **`Verify Target Commit Matches Live Remote main HEAD (Out-of-Order Guard)`** (`git ls-remote origin refs/heads/main`) inside `deploy-production` so stale/out-of-order push runs abort before deploying superseded SHAs.
3. **All Third-Party Actions Pinned to Immutable 40-Char Commit SHAs (Both Workflows):**
   - `actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4`
   - `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4`
   - `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4`
   - `shivammathur/setup-php@eb7c497e18156a6bbabfef1d3a82760b9eda3962 # v2`
4. **Updated Script & Canonical Documentation:** Updated `scripts/deploy-production.sh` (L9 & L83 `backend-development` -> `main`), `AGENTS.md`, `README.md`, `docs/16-DEPLOYMENT-AND-CICD.md`, `docs/18-DECISIONS-LIMITATIONS-AND-DRIFT.md`, and added Test 77 to `tests/deploy-production-script.test.mjs`.

### F.2 Live Workflow Trigger Test & GitHub Actions Status
| Trigger Push | Event Time (UTC) | Workflows Dispatched | Observed Job Outcome |
| :--- | :--- | :--- | :--- |
| Push `573ebb1a` -> `development` | `2026-11-30T14:04:57Z` | **`46435013466`** (`Automated CI Verification & Quality Gate` ONLY) | Confirmed `deploy-production.yml` was **NOT** triggered; `validate-frontend` & `validate-backend` failed instantly (`steps: []`) due to Actions billing/spending limit; `e2e-browser-suite` skipped |
| Push `573ebb1a` -> `main` | `2026-11-30T14:05:00Z` | **`46435019517`** (`verify-ci.yml`) & **`46435019573`** (`deploy-production.yml`) | Both triggered on `main`; runners failed immediately with `steps: []` due to billing limit (`e2e-browser-suite` and `deploy-production` skipped). Repo variable `ENABLE_PRODUCTION_DEPLOYMENT` also remains `false` (since `2026-11-10T13:29:32Z`) |

---

## Section G — Direct VPS Deployment Fallback (`srv2010990`)

Because GitHub Actions runners are halted on account billing and `ENABLE_PRODUCTION_DEPLOYMENT=false`, verified commit `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` was deployed via the authorized direct single-pointer fallback procedure using `scripts/deploy-production.sh`:

1. **Checksum-Verified Transfer:** Staged local `scripts/deploy-production.sh` (`SHA-256: d0429fd7f122ceab539ea14cdc9e8670c0d13730e471313c3011437fae4ffe4e`) to `/tmp/ayc-deploy-573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7.sh`, verified byte-for-byte hash parity on `srv2010990`, and deleted `/tmp/ayc-deploy-*` after completion.
2. **Dry-Run & Preflight Issue Resolved:** Initial run flagged a `root:ayaan` (`0700`) PHPUnit artifact (`shared/storage/framework/testing/disks/public/products/ivX0tJF582zHzev80DgqcY5P.webp` from 11:55 UTC) blocking user `ayaan`'s Turbopack CSS scanner during `npm run build` (`os error 13`). Fixed ownership (`chown -R ayaan:ayaan /var/www/ayaan/shared/storage/framework/testing && chmod -R ug+rwX ...`). Zero impact occurred on the running `release_20261130_114627_ad4d468` during the aborted build.
3. **Clean Execution & Atomic Promotion:** `--execute --commit 573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7 --branch main --expected-checksum d0429fd7f122ceab539ea14cdc9e8670c0d13730e471313c3011437fae4ffe4e` (no pending DB migrations; `--run-migrations` not needed) built `release_20261130_141034_573ebb1`, merged continuity static chunks (`16521` unique scripts), atomically swapped `/var/www/ayaan/current`, reloaded PM2 (`ayaan-customer`, `ayaan-admin`) as `ayaan`, gracefully drained old queue worker PID `2906712` in `2s`, started new Supervisor worker PID `2908446`, reloaded PHP-FPM 8.4 and Nginx, and passed all mandatory Release Gates (`0/5`–`5/5`, including `7/7` HTML routes and `42/42` static chunks `200 OK`).

---

## Section H — Contributor Development Workflow Guide (`labib-0`, `sumonprodhan-dev`, `ayaanclproject26-max`, `aycdevhub`)

*(For `sumonprodhan-dev`: only after completing Section K security remediation and re-authorization.)*

```bash
# 1. Start work from the latest clean development branch
git fetch origin --prune
git checkout development
git pull --ff-only origin development

# 2. Create a short-lived local task branch
git checkout -b feat/short-descriptive-task

# 3. Develop, run tsc + build + tests locally, then push and open a PR into development
git push -u origin feat/short-descriptive-task
```

- **Targeting & Merging:** Open feature/fix PRs into `development` (`verify-ci.yml` validates builds, TypeScript, tests, and OpenAPI/Postgres checks with zero VPS mutation).
- **Releasing to Production:** Once changes on `development` are verified, open a Release PR from `development` -> `main` (regular merge/squash without force-pushing). Merging into `main` triggers full CI + E2E and deploys to production (via GitHub Actions once billing and `ENABLE_PRODUCTION_DEPLOYMENT=true` are active, or via verified `scripts/deploy-production.sh` fallback).
- **Strict Rules:** Never force-push `main` or `development`; never recreate `backend-development`, `staging`, or `release/*` branches; never touch or add `node .../init` / `session.py` / hidden scripts; never design/implement Admin Page Builder / CMS (`AGENTS.md` exclusion).

---

## Section I — Final SHA & Deployment Verification

Every git ref and production runtime service was independently inspected post-deployment and confirmed aligned on **`573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`**:

| Component / Surface | Observed Value | Status |
| :--- | :--- | :---: |
| `origin/main` | `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` | **Matched** |
| `origin/development` | `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` | **Matched** |
| `labib/main` & `labib/development` | `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` | **Matched** |
| Local `main` & `development` | `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` | **Matched** |
| VPS `/var/www/ayaan/current` | `/var/www/ayaan/releases/release_20261130_141034_573ebb1` | **Active** |
| VPS `PREVIOUS_RELEASE` | `release_20261130_114627_ad4d468` | **Rollback ready** |
| `RELEASE_METADATA.json` | `commit_sha`, `frontend_sha`, `backend_sha`: `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`, `branch`: `main`, `build_id`: `-DWtOUplP7gmt50sSS267` | **Matched** |
| Next.js `.next/BUILD_ID` | `-DWtOUplP7gmt50sSS267` | **Matched** |
| PM2 (`ayaan` user) | `ayaan-customer` `online`, `ayaan-admin` `online` (`pm_cwd: /var/www/ayaan/current`) | **Online** |
| Laravel `/api/v1/health` (public HTTPS & loopback) | `status: ok`, `database: ok`, `redis: ok`, `commit_sha: 573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`, `release_id: release_20261130_141034_573ebb1` | **Healthy** |
| Supervisor `ayaan-worker` | `RUNNING`, PID `2908446`, `commit_sha: 573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`, `build_id: -DWtOUplP7gmt50sSS267`, `active: true` | **Healthy** |

---

## Section J — Complete QA Summary

All validation suites below executed cleanly on exact clean commit `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` (isolated detached worktree `/tmp/ayc-two-branch-verify` and live VPS `srv2010990` / `https://ayaanclothing.com`), leaving unrelated local dirty files untouched:

| Check / Suite | Scope & Result Observed | Status |
| :--- | :--- | :---: |
| Workflow YAML & Bash Syntax | `ruby -ryaml` on `verify-ci.yml` + `deploy-production.yml` (`YAML_OK`); `bash -n scripts/deploy-production.sh` (`0`) | **PASS** |
| Frontend TypeScript | `npx tsc --noEmit` (`TSC_PASS`, exit `0`) | **PASS** |
| ESLint (`npm run lint`) | Exited `1`: `7` pre-existing errors & `2867` warnings (zero errors in modified files; matches `docs/18` baseline) | **Baseline (`7` pre-existing errors)** |
| Product Sorting & Ordering (`AGENTS.md`) | `product-serial-number-and-position-sorting` (`20/20`), `admin-storefront-featured-ordering-reconciliation` (`7/7`), `storefront-featured-products-ordering-cases` (`10/10`), `admin-drag-drop-reorder` (`14/14`) | **PASS (`51/51`)** |
| Deployment Safety & IP Gate | `tests/deploy-production-script.test.mjs` (**`77/77`**, incl. new Test `77` on two-branch gating + 40-char SHA pinning) + `release-gate-client-ip.test.mjs` (`3/3`) | **PASS (`80/80`)** |
| Next.js 16.3.2 Production Build | `npm run build` compiled `71/71` routes cleanly (in both clean worktree & VPS release) | **PASS** |
| Cross-Device Media Compatibility E2E | `npx tsx tests/cross-device-image-compatibility-e2e.test.ts` (Media unit checks + Headless Chrome 7 viewports + macOS `WKWebView` Apple WebKit 3 scenarios, `overflowPx: 0`) | **PASS** |
| Backend PHP Syntax & PHPUnit | `php -l` all PHP files (`PHP_LINT_PASS`); `ProductImageStorageAndPipelineTest.php` + `RfqAttachmentPrivacyAndSecurityTest.php` (`54` tests: **`53` passed, `1` skipped**, `166` assertions); `--testsuite=Unit` (**`26/26` passed**, `49` assertions) *(Full `2,034`-test PHPUnit suite not run; documented baseline failures in `docs/18`)* | **PASS (targeted)** |
| Live Production Chrome Verification | `live_chrome_verify.sh` over ephemeral SSH SOCKS5 tunnel after `573ebb1a` deployment: storefront `/` (`10/10` eager images), 4 PDPs (`29/29`, `26/26`, `15/15`, `8/8` media items, `4:5` `540×675` portrait ratio, transparent bg, video thumbnail, Aramex/UPS/DHL carrier logos, lightbox open, `0` failed requests across 7 viewports) | **PASS** |

*Physical iPhone/Safari hardware was not directly tested; Safari/WebKit verification was conducted on macOS `WKWebView` Apple WebKit.*

---

## Section K — Required Owner Manual Follow-Up Actions

1. **[URGENT — IMMEDIATE] Isolate Compromised Account `sumonprodhan-dev`:**
   - **Repository Owner (`ayaanclproject26-max`):** Immediately go to **Repository Settings -> Collaborators**, remove or downgrade `sumonprodhan-dev` from `Write` until full device remediation is confirmed, and audit any GitHub Apps, OAuth tokens, webhooks, or SSH keys created after 2026-11-28.
   - **Developer (`sumonprodhan-dev`):** The workstation/credentials pushing as `sumonprodhan-dev` injected `ebf4eb1b` as recently as **2026-11-30T12:54:27Z UTC** (`18:54:27 +06:00`). Clean/reinstall the compromised machine, revoke ALL GitHub Personal Access Tokens, revoke all GitHub SSH keys and active sessions, change password & re-enroll hardware/app 2FA, and run `git ls-remote origin` on fresh clones only.
2. **Protect `main` and `development` Branches (Requires `ayaanclproject26-max` + GitHub Pro / Org Plan):**
   - Configure **Branch protection rules / Rulesets** on **`main`**:
     - Require pull request before merging (`development` -> `main`), dismiss stale approvals on new commits.
     - Require status checks to pass (`Frontend Validation & Test Suite`, `Backend Validation & Test Suite (PHP 8.4 & PostgreSQL 16)`, `Full-Stack E2E Browser Verification (Real Daemons)`).
     - Restrict who can push; **block force-pushes** and **block branch deletions**.
   - Configure protection on **`development`**:
     - **Block force-pushes** and **block branch deletions**.
3. **Restore GitHub Actions Billing / Spending Limit:** Resolve billing in `ayaanclproject26-max` GitHub Billing settings so CI runs (`verify-ci.yml` on `development` and `deploy-production.yml` on `main`) execute actual runner jobs instead of failing immediately with `steps: []`.
4. **Enable Automated Production Deployment Variable When Ready:** Once Actions billing is restored, branch protection is active, and `sumonprodhan-dev` compromise is closed, set repository variable `ENABLE_PRODUCTION_DEPLOYMENT` from `false` to `true` in GitHub Settings -> Secrets and variables -> Actions -> Variables (and consider adding required reviewers on GitHub Environment `production`).
5. **Rotate Local Expired `ayaanclproject26-max` CLI Token & Keep Offline Bundle Safe:** Refresh any expired `gh` credentials for `ayaanclproject26-max`, and retain `/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/scratch/ayc_pre_cleanup_20261130.bundle` until post-incident retention completes.
