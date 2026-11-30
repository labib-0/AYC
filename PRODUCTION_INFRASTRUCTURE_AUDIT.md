# AYAAN CLOTHING (AYC) — Production Infrastructure & GitHub Repository Audit Report

**Audit Date:** 2026-11-30  
**Repository:** `ayaanclproject26-max/ayaan` (`origin`), `labib-0/AYC` (`labib` mirror)  
**Production Hosting:** Hostinger VPS (`srv2010990`, `200.97.169.230`, `/var/www/ayaan/current`)  
**Production Deployment:** GitHub Actions (`.github/workflows/deploy-production.yml` via `scripts/deploy-production.sh`)  
**Production Branch:** `main` (currently aligned with live VPS release `release_20261130_141034_573ebb1` at `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`)  
**Development Branch:** `development` (cleanly receives cleanup changes prior to PR review into `main`)  
**Production Domain:** https://ayaanclothing.com

---

## 1. Previous Hosting Configuration Discovered

- Prior to full-stack consolidation onto Hostinger VPS (`200.97.169.230`), the frontend originally used decoupled **Vercel Preview & Production deployments** (`vercel[bot]`).
- Active repository docs (`AGENTS.md`, `README.md`, `docs/16-DEPLOYMENT-AND-CICD.md`) previously described a **"Tri-Tier Model"** that still listed Vercel as an active optional preview tier, and `.gitignore`, `src/config/site-urls.ts`, and `src/config/business-profile.ts` retained Vercel comments/ignore blocks.
- No `vercel.json`, `.vercelignore`, `.vercel/` directory, Vercel GitHub Actions workflows, or `@vercel/*` packages existed in the working repository (`package.json`, `package-lock.json`, and `next.config.ts` were already clean of `@vercel/*` runtime packages).
- However, GitHub commit `check_suites` inspection on `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` (`2026-11-30T14:04:59Z`) confirmed the **Vercel GitHub App (`app_slug: vercel`) is still connected to `ayaanclproject26-max/ayaan`** (`status: queued`), even though `vercel[bot]` deployment creation ceased after `2026-11-26T17:58:42Z`.

---

## 2. Vercel References Found (Phase One Complete Inventory)

All matches across tracked source files, tests, scripts, workflows, lockfiles, configuration, and documentation were classified before making any change:

| # | Location | Exact Reference | Category | Decision & Rationale |
| :-: | :--- | :--- | :---: | :--- |
| 1 | `.gitignore:47-48` | `# vercel` / `.vercel` | **A** (Active Vercel config) | Removed — Vercel discontinued; `.vercel/` absent |
| 2 | `AGENTS.md:42` | `*Vercel Deployment*: Optional frontend-only preview deployments...` | **A** (Outdated directive) | Updated to Hostinger VPS + GitHub Actions model with factual decommissioned historical note |
| 3 | `README.md:144` | `- **Vercel Decoupled Preview**: ...` | **A** (Outdated setup/CI doc) | Replaced with Hostinger VPS + GitHub Actions CI/CD documentation (`main`/`development`, `https://ayaanclothing.com`) |
| 4 | `docs/16-DEPLOYMENT-AND-CICD.md:23` | `2. Vercel Preview (Optional): Frontend-only previews...` | **A / B** (Outdated active tier) | Replaced Tier 2 with active Hostinger VPS + GitHub Actions specification and moved Vercel into a labeled Historical Hosting Note |
| 5 | `src/config/site-urls.ts:8` | `* - Vercel multi-project deployments` | **A** (Obsolete doc comment) | Updated comment to Hostinger VPS (`https://ayaanclothing.com`); runtime URL logic preserved |
| 6 | `src/config/business-profile.ts:174` | `Works across local development (localhost:3000), Vercel deployments,` | **A** (Obsolete doc comment) | Updated comment to Hostinger VPS (`https://ayaanclothing.com`); runtime URL logic preserved |
| 7 | `src/lib/seo/config.ts:10` | `if (env && !env.includes("localhost") && !env.includes("127.0.0.1") && !env.includes("vercel.app"))` | **C** (Generic Next.js canonical guard) | **Preserved** — defensive sanitizer preventing any stray `*.vercel.app` env string from overriding `CANONICAL_DOMAIN` (`https://ayaanclothing.com`) |

- Verified **zero matches** in `package.json`, `package-lock.json`, `next.config.ts`, `.env.example`, `.env.local.example`, `backend/.env.example`, `backend/`, `.github/workflows/`, `scripts/`, `tests/`, `archive/`, and `AYC-LOCAL-DEVELOPMENT/`.

---

## 3. Vercel & Unused Resources Removed

### 3.1 Obsolete Vercel References Cleaned (`development`)
- `.gitignore`: Removed `# vercel` and `.vercel` ignore lines.
- `src/config/site-urls.ts`: Updated docblock comment away from Vercel multi-project deployments.
- `src/config/business-profile.ts`: Updated docblock comment away from Vercel deployments.
- `AGENTS.md`, `README.md`, `docs/16-DEPLOYMENT-AND-CICD.md`: Removed Vercel as an active deployment tier, aligned around `Hostinger VPS`, `GitHub Actions`, `main`, `development`, and `https://ayaanclothing.com`, and documented Vercel strictly as decommissioned history.

### 3.2 Verified Dead & Duplicate Repository Files Removed (`development`, 100% Zero References)
After verifying zero imports/references across `src/`, `backend/`, `tests/`, `scripts/`, and `docs/`, removed:
- **Exact duplicate root carrier SVGs (`SHA-256` byte-identical to `public/brands/`):**
  - `public/Aramex_logo.svg` (`SHA-256: 88ef4f1c...`, duplicate of actively used `public/brands/aramex.svg`)
  - `public/United_Parcel_Service_logo_2014.svg` (`SHA-256: 3b07d40f...`, duplicate of actively used `public/brands/ups.svg`)
- **Deprecated/orphaned pre-refactor UI components (superseded by `/dashboard/*`, `/ayc/rfq/*`, `BrandAudienceBadge`, and `LocationSelectorModal`):**
  - `src/components/account/AccountShortcuts.tsx`
  - `src/components/account/CustomerAccountHero.tsx`
  - `src/components/account/OrderOverviewStrip.tsx`
  - `src/components/account/RecentOrdersCard.tsx`
  - `src/components/admin/b2b/QuotationManagementView.tsx`
  - `src/components/admin/b2b/RfqManagementView.tsx` (`@deprecated` stub)
  - `src/components/admin/rfq/RfqMessageComposer.tsx`
  - `src/components/admin/rfq/RfqMessageThread.tsx`
  - `src/components/admin/rfq/RfqQuotationBuilder.tsx`
  - `src/components/admin/rfq/RfqStatusDialog.tsx`
  - `src/components/common/AudiencePill.tsx`
  - `src/components/layout/LocationPopover.tsx`

---

## 4. Vercel & Hosting-Related References Intentionally Preserved (and Why)

1. **`src/lib/seo/config.ts:10` (`!env.includes("vercel.app")`):** Defensive canonical URL filter guaranteeing `NEXT_PUBLIC_SITE_URL` never emits a `.vercel.app` URL into `<link rel="canonical">` or JSON-LD metadata.
2. **Dated historical mentions in `AGENTS.md`, `README.md`, and `docs/16-DEPLOYMENT-AND-CICD.md`:** Explicitly labeled as decommissioned historical hosting context to preserve factual history without altering past records.
3. **Hostinger Runtime URLs (`src/config/site-urls.ts`, `src/config/business-profile.ts`, `next.config.ts`):** Canonical URL helpers defaulting cleanly to `https://ayaanclothing.com` and `/ayc`, plus Next.js image `remotePatterns`, redirects, and `/api/*` rewrites required on Hostinger VPS.
4. **`backend/package.json` & `backend/vite.config.js`:** Verified standard Laravel 13 Vite scaffold (`vite`, `laravel-vite-plugin`, `@tailwindcss/vite`), not malware; retained because `backend/routes/web.php` renders `welcome.blade.php` (`@vite(...)`) verified by `backend/tests/Feature/ExampleTest.php`.
5. **`backend/scripts_pos_audit.php` & `backend/scripts_pos_seed.php`:** Retained because `scripts/qa-pos-terminal-browser.mjs` invokes both directly.
6. **`.env.example`, `.env.local.example`, `AYC-LOCAL-DEVELOPMENT/`, `public/DHL_Logo.svg`, `public/brands/{aramex,ups}.svg`, `public/categories/default.jpg`, `public/placeholder.jpg`, `public/audience-icons/*.{png,svg}`:** All actively referenced by `scripts/setup-local.sh`, `README.md`, `ProductShippingEstimator.tsx`, `AudienceIcons.tsx`, or test suites.
7. **`package.json` Dependencies:** All root dependencies (`next`, `react`, `react-dom`, `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `@tiptap/react`, `@tiptap/starter-kit`, `dompurify`, `jspdf`, `jspdf-autotable`, `lucide-react`, `recharts`, `typescript`, `@types/*`, `eslint`, `eslint-config-next`, `puppeteer-core`) are in active use; zero `@vercel/*` packages present.

---

## 5. GitHub Settings Reviewed

- **Repository Metadata:** `ayaanclproject26-max/ayaan` (`private: true`, `default_branch: main`).
- **Collaborators:** `ayaanclproject26-max` (`admin`), `labib-0` (`write`, `admin: false`), `aycdevhub` (`write`), `sumonprodhan-dev` (`write` — **compromised**, see Section 10).
- **GitHub Pages:** Not enabled (`404 Not Found`).
- **Branch Protection / Rulesets:** `GET /branches/main/protection` returned `404` and `GET /rules/branches/main` returned `403` (requires repository `admin` permissions and GitHub Pro / org plan for private repo rulesets). Neither `main` nor `development` currently enforces GitHub-side force-push protection.
- **GitHub Apps (`check_suites` on `573ebb1a`):** Both `github-actions` and **`vercel`** (`id: 125596902456`, `status: queued`) remain installed on the repository.
- **Webhooks & Deploy Keys:** Returned `404` / requires `admin:repo_hook` or `admin` token (`labib-0` lacks admin scope to enumerate/modify).

---

## 6. Obsolete Secrets Identified (Values Never Exposed)

- **Repository Secrets (`5` total, all active for Hostinger VPS deployment):**
  - `PRODUCTION_HOST`
  - `PRODUCTION_KNOWN_HOSTS`
  - `PRODUCTION_SSH_KEY`
  - `PRODUCTION_SSH_PRIVATE_KEY`
  - `PRODUCTION_USER`
- **Repository Variables (`2` total):**
  - `ENABLE_PRODUCTION_DEPLOYMENT` (`false`, updated `2026-11-10T13:29:32Z`)
  - `ENABLE_PRODUCTION_MIGRATIONS` (`true`, updated `2026-10-31T21:04:47Z`)
- **Environment Secrets (`Production` & `Preview`):** `total_count: 0` on both.
- **Result:** Zero obsolete `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, or other Vercel secrets exist in GitHub repository/environment configuration. Zero secrets were deleted.

---

## 7. Old Deployment Environments & GitHub Deployment History Reviewed

- **GitHub Environments (`2` total):**
  1. **`Production`** (`id: 21407406470`, created `2026-09-07T12:35:57Z`): **PRESERVED.** Used by `.github/workflows/deploy-production.yml` (`environment: production`, case-insensitive match) for Hostinger VPS deployment tracking (`36` records: `33` by `labib-0`, `3` by `ayaanclproject26-max`).
  2. **`Preview`** (`id: 22797265255`, created `2026-09-26T06:15:51Z`): `0` secrets, `0` protection rules, unreferenced by any GitHub Actions workflow (`447` historical `vercel[bot]` deployments). Left intact as non-interfering historical environment metadata (owner may archive/delete manually if desired after confirming historical logs aren't needed).
- **Historical Deployment Records (`835` total):**
  - `447` `vercel[bot]` (`Preview`)
  - `352` `vercel[bot]` (`Production`)
  - `33` `labib-0` (`production`)
  - `3` `ayaanclproject26-max` (`production`)
  - Per audit policy, none of the `835` historical records were bulk-deleted; `vercel[bot]` created no deployments after `2026-11-26T17:58:42Z`.

---

## 8. Production Deployment Workflow Status

- **`.github/workflows/verify-ci.yml`:** Triggers CI validation (`validate-frontend`, `validate-backend`, `e2e-browser-suite`) strictly on `main` and `development` pushes/PRs and `workflow_dispatch`; zero deployment logic; all actions pinned to 40-char commit SHAs.
- **`.github/workflows/deploy-production.yml`:** Triggers on `main` only (`push`, `pull_request` validation only, `workflow_dispatch`); completely excludes `development` from `deploy-production`; uses `environment: production`, `concurrency: production-vps-deployment-lock`, `ENABLE_PRODUCTION_DEPLOYMENT == 'true'` gate, `git ls-remote origin refs/heads/main` stale-SHA guard, SHA-256 verified `scripts/deploy-production.sh` streaming, health adoption polling, and zero Vercel steps.
- **Current GitHub Runner Execution Blocker:** GitHub Actions runs currently fail immediately with `steps: []` due to account billing / spending limit, and `ENABLE_PRODUCTION_DEPLOYMENT=false` remains disabled on GitHub.
- **Direct Hostinger VPS Fallback (`srv2010990`):** Intact and verified live on `release_20261130_141034_573ebb1` (`commit_sha: 573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`), with `backend/storage -> /var/www/ayaan/shared/storage` and selective `public/storage/{banners,branding,brands,categories,products}` symlinks confirmed healthy.
- **No Unreviewed VPS Deployment Executed Here:** Per cleanup task rules, `development` changes were **not** merged into `main` or deployed to `srv2010990`; `main` remains bit-for-bit aligned with live production (`573ebb1a`).

---

## 9. Branch Architecture Status

- **Remote `origin` (`ayaanclproject26-max/ayaan`) & Mirror `labib` (`labib-0/AYC`):** Exactly **two long-lived branches** exist: `main` and `development` (verified via `git ls-remote --heads`).
- **Pre-cleanup snapshot tag:** `backup/pre-infra-cleanup-573ebb1a` -> `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` (alongside offline `183`-ref verified bundle `ayc_pre_cleanup_20261130.bundle`).
- **`main`:** Locked on verified live production release `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`.
- **`development`:** Contains the audited cleanup commit(s), isolated cleanly for PR review (`development -> main`).

---

## 10. Security Findings

1. **Static Pre-Execution Audit Passed on Local Working Tree & Clean Checkout:**
   - Verified `init`, `backend/init`, `scripts/utils/session.py`, and `scripts/utils/transport.py` are **completely absent** from the repository.
   - Statically inspected `package.json`, `backend/package.json` (standard Laravel Vite scaffold, zero lifecycle install hooks), `postcss.config.mjs`, `.gitignore`, `next.config.ts`, and `package.json`-invoked scripts (`start-dev.js`, `start-fullstack.js`, `check-local.js`, `setup-local.sh`, `run-storefront-regression.mjs`, `run-release-gate.mjs`, `admin-proxy.js`, `deploy-production.sh`, `verify-deployment-release-gate.mjs`): **zero** obfuscated payloads, lifecycle install scripts (`preinstall`/`postinstall`), unauthorized network downloaders, or blockchain C2 droppers found.
   - Preserved `.gitignore` `.env*` ignore rules intact.
2. **Urgent Ongoing External Threat (`sumonprodhan-dev`):**
   - GitHub Push Activity logs proved `sumonprodhan-dev` (`write` access) force-pushed re-injected malware `ebf4eb1ba4cb7bcdda3ed3cf4b528662021ed1f9` onto `origin/main` at `2026-11-30T12:54:27Z` UTC (recovered cleanly earlier today onto `573ebb1a`).
   - Because `labib-0` is non-admin (`admin: false`), **`sumonprodhan-dev` still retains `write` permission on `ayaanclproject26-max/ayaan` until owner action removes/suspends collaborator access and enables branch protection**.

---

## 11. Files Changed and Deleted

- **Cleanup Commit on `development` (`1f553b1efbd9a772d2f9a772776cbc7c7009d6e6`, `20` files):**
  - Modified (`6`): `.gitignore`, `AGENTS.md`, `README.md`, `docs/16-DEPLOYMENT-AND-CICD.md`, `src/config/site-urls.ts`, `src/config/business-profile.ts`.
  - Deleted (`14`): `public/Aramex_logo.svg`, `public/United_Parcel_Service_logo_2014.svg`, `src/components/account/{AccountShortcuts,CustomerAccountHero,OrderOverviewStrip,RecentOrdersCard}.tsx`, `src/components/admin/b2b/{QuotationManagementView,RfqManagementView}.tsx`, `src/components/admin/rfq/{RfqMessageComposer,RfqMessageThread,RfqQuotationBuilder,RfqStatusDialog}.tsx`, `src/components/common/AudiencePill.tsx`, `src/components/layout/LocationPopover.tsx`.
- **Documentation Report Added (`development`):** `PRODUCTION_INFRASTRUCTURE_AUDIT.md`.
- **Preserved Uncommitted Local Files (Untouched):** `src/app/ayc/products/page.tsx`, `src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`, plus pre-existing root `*.md` reports.

---

## 12. Tests Performed & Results (Isolated Worktree `/tmp/ayc-infra-audit-verify` on `1f553b1e`)

| Check / Suite | Exact Observed Output | Status |
| :--- | :--- | :---: |
| Workflow YAML & Bash Syntax | `ruby -ryaml` (`YAML_OK`); `bash -n scripts/deploy-production.sh` (`BASH_OK`) | **PASS** |
| TypeScript Validation | `npx tsc --noEmit` (`TSC_PASS`, exit `0`) | **PASS** |
| ESLint (`npm run lint`) | Exited `1`: `2874 problems (7 errors, 2867 warnings)` — pre-existing baseline matches `docs/18`; zero errors in changed files | **Baseline (`7` pre-existing errors)** |
| Carrier Logo, SEO & Canonical Suites | `pdp-courier-carrier-logos` (`3/3`), `google-search-console-and-technical-seo` (`10/10`), `public-seo-metadata-rendering` (`8/8`), `stf-010-seo-structured-data` (`5/5`) | **PASS (`26/26`)** |
| Product Sorting Suites | `product-serial-number-and-position-sorting` (`20/20`), `admin-storefront-featured-ordering-reconciliation` (`7/7`), `storefront-featured-products-ordering-cases` (`10/10`), `admin-drag-drop-reorder` (`14/14`) | **PASS (`51/51`)** |
| Deployment Safety & IP Gate | `tests/deploy-production-script.test.mjs` (`77/77`) + `release-gate-client-ip.test.mjs` (`3/3`) | **PASS (`80/80`)** |
| Storefront Regression Runner (`npm run test:storefront`) | Exited `1`: Storefront Contract **PASS**; Storefront Unit **`38/59` passed** (`21` pre-existing Oct/Nov copy-drift snapshot failures unrelated to cleanup); Storefront Integration **BLOCKED** (`127.0.0.1:8000` not started in worktree) | **Partial (pre-existing drift)** |
| Cross-Device Media & WebKit E2E | `npx tsx tests/cross-device-image-compatibility-e2e.test.ts` (Media unit checks, Headless Chrome 7 viewports, macOS `WKWebView` Apple WebKit 3 scenarios, `overflowPx: 0`) | **PASS** |
| Next.js Production Build | `npm run build` compiled all `71/71` routes cleanly without errors or missing imports | **PASS** |
| Backend PHP Lint, Composer, Config & Routes | `php -l` all backend files (`PHP_LINT_PASS`), `composer validate --strict` (`./composer.json is valid`), `php artisan config:clear`, `route:list --json` (`169,342` bytes), `migrate:status` (`all Ran`, `0` pending), local & VPS `public/storage` symlinks verified | **PASS** |
| Backend PHPUnit (Targeted) | `./vendor/bin/phpunit tests/Unit tests/Feature/ExampleTest.php tests/Feature/Catalog/ProductImageStorageAndPipelineTest.php tests/Feature/Rfq/RfqAttachmentPrivacyAndSecurityTest.php` -> **`81 tests, 80 passed, 1 skipped, 216 assertions`** *(Full `2,034`-test suite not run)* | **PASS (targeted)** |

---

## 13. Remaining Manual Owner Actions (`ayaanclproject26-max` Admin Required)

1. **[URGENT — SECURITY] Suspend Compromised Account `sumonprodhan-dev`:** Remove or downgrade `sumonprodhan-dev` from `Write` in **GitHub Repository Settings -> Collaborators** immediately until his machine, GitHub PATs, SSH keys, and 2FA are wiped/rotated.
2. **Disconnect the Vercel GitHub App:** In **GitHub Settings -> Integrations -> Applications -> Installed GitHub Apps -> Vercel** (and/or inside the Vercel dashboard), disconnect/remove access to `ayaanclproject26-max/ayaan` so pushes stop creating `queued` Vercel `check_suites`.
3. **Enable Branch Protection / Rulesets (Requires GitHub Pro / Admin):** Protect `main` (require PR from `development`, require passing CI status checks, block force-pushes & deletions) and `development` (block force-pushes & deletions).
4. **Restore GitHub Actions Billing:** Clear billing/spending limits on `ayaanclproject26-max` so CI jobs execute instead of failing in 2s with `steps: []`.
5. **Authorize Automatic Deploys When Ready:** After Actions billing, `sumonprodhan-dev` remediation, Vercel App removal, and branch rulesets are complete, flip repository variable `ENABLE_PRODUCTION_DEPLOYMENT` to `true` (and optionally add required reviewers on GitHub Environment `Production`).
6. **Optional Metadata Housekeeping:** Leave `Production` environment untouched (used by Hostinger workflow). Optionally remove the unreferenced `Preview` environment if you decide historical `vercel[bot]` preview grouping is no longer needed.
7. **Review & Merge `development -> main`:** Once satisfied with the `development -> main` Pull Request diff, merge normally to release the cleanup commit to Hostinger VPS (`573ebb1a` remains safely active on production until then).
