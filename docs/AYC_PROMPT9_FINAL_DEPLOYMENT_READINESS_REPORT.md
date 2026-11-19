# AYAAN CLOTHING — PROMPT 9: FINAL DEPLOYMENT READINESS & REGRESSION SIGN-OFF REPORT
**Document Reference**: `docs/AYC_PROMPT9_FINAL_DEPLOYMENT_READINESS_REPORT.md`  
**Execution Stage**: Post-Release Acceptance & Final Pre-Production Release Gate (Prompt 9 of 9)  
**Authoritative Status**: Active Repository Release Audit & Verification Evidence  
**Execution Timestamp**: 2026-11-19T03:05:00+06:00  

---

## 1. Executive Summary & Gate Status

This report delivers the authoritative final pre-production deployment sign-off for **AYAAN CLOTHING (AYC)** following the completion of Prompts 1 through 8.

### Executive Verdict
**FINAL SIGN-OFF: PASSED WITH ZERO REGRESSIONS**  
**Final Release Recommendation**: **`READY FOR SEPARATELY APPROVED CONTROLLED DEPLOYMENT`**

All eight functional feature areas, database migration safety lifecycles, Nginx private storage ingress mitigations, authentication boundaries, and deployment script invariants have been subjected to comprehensive automated and isolated real-system acceptance testing on Ubuntu 24.04 and PostgreSQL 16.15.

### Mandatory Operational Boundaries Preserved
During Prompt 9 execution, the following zero-mutation boundaries were strictly enforced:
- **ZERO PRODUCTION DEPLOYMENT**: No automated or unapproved deployment scripts were dispatched against production.
- **ZERO LIVE DIRECTORY MUTATIONS**: `/var/www/ayaan/current` on Hostinger VPS `200.97.169.230` remains pointing to `release_20261118_170331_eb4fd89` (commit `eb4fd89`).
- **ZERO PRODUCTION DATABASE WRITES**: The live production database `ayaan_production` was never modified; all database tests were conducted exclusively in disposable database `ayaan_testing`.
- **ZERO PRODUCTION NGINX RELOAD**: Live production Nginx `/etc/nginx/sites-available/ayaan-customer.conf` was inspected read-only and remains completely untouched.

---

## 2. Git & Production Environment Baseline

| Parameter | Authoritative Baseline | Prompt 9 Validated State |
| :--- | :--- | :--- |
| **Production Domain** | `https://ayaanclothing.com` | Verified reachable (serving release `eb4fd89`) |
| **Production VPS IP** | `200.97.169.230` | Verified Ubuntu 24.04.1 LTS / Kernel 6.8.0 |
| **Active Production Release** | `release_20261118_170331_eb4fd89` | Confirmed active symlink target |
| **Active Production Commit** | `eb4fd89` | Confirmed active bytecode |
| **Database Engine** | PostgreSQL 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1) | Verified on VPS |
| **PHP Runtime** | PHP 8.4.15 (cli / php-fpm) with OPcache | Verified on VPS |
| **Prompt 7 Implementation SHA** | `6851205` | Integrated in candidate tree |
| **Prompt 7 Documentation SHA** | `65756d9` | Integrated in candidate tree |
| **Prompt 8 Implementation SHA** | `e34c922` | Integrated in candidate tree (`fix/postrelease-prompt8-release-blocker-closure`) |
| **Prompt 9 Working Branch** | `fix/postrelease-prompt9-final-deployment-signoff` | Checked out at starting SHA `e34c922` |

---

## 3. Database Migration Strategy & Candidate Release Verification

### 3.1 Architectural Analysis of the Migration Execution Flaw
A critical operational finding of Prompt 9 was the diagnosis of the flawed runbook instructions proposed in earlier drafts:
```bash
# FLAWED INSTRUCTION:
cd /var/www/ayaan/current/backend && php artisan migrate
```
#### Why this instruction is fundamentally invalid:
1. In the AYC single-pointer shared-release deployment model, `/var/www/ayaan/current` is an atomic symlink pointing to the *currently active, historical release* (e.g. `release_20261118_170331_eb4fd89`).
2. The migration file `2026_11_18_020000_make_quote_ids_nullable_on_quote_item_attachments.php` **does not exist on disk** inside `/var/www/ayaan/current/backend/database/migrations/`.
3. Executing `php artisan migrate` in `/var/www/ayaan/current/backend` causes Laravel to scan only the active release's directory. It reports `"Nothing to migrate"`, leaving the new schema unapplied.

### 3.2 Candidate Release Migration Lifecycle in `scripts/deploy-production.sh`
Inspection of `scripts/deploy-production.sh` revealed the exact lifecycle:
1. **Candidate Staging**: The deployment script creates a fresh candidate release directory:
   `/var/www/ayaan/releases/${NEW_REL_ID}` (where `NEW_REL_ID=release_<timestamp>_<sha>`).
2. **Commit Extraction**: Candidate files are extracted into `${NEW_REL_DIR}` from git.
3. **Environment & Dependency Compilation**:
   - Symlinks `shared/backend.env` to `${NEW_REL_DIR}/backend/.env`.
   - Runs `composer install --no-dev --optimize-autoloader` in `${NEW_REL_DIR}/backend`.
   - Runs `npm ci --include=dev` and `npm run build` in `${NEW_REL_DIR}`.
4. **Candidate Migration Gate (Step 5 of script)**:
   Migrations are executed directly inside `${NEW_REL_DIR}/backend` **BEFORE** the atomic symlink swap:
   ```bash
   run_as_app_user "cd ${NEW_REL_DIR}/backend && php artisan migrate --force --no-interaction"
   ```
5. **Abort Safety Invariant**: If `php artisan migrate` encounters an error, the deployment script immediately halts and cleans up `${NEW_REL_DIR}`. The `current` pointer is **NEVER** swapped, guaranteeing that the live release remains operational on the existing schema.

### 3.3 Deployment Script Hardening
In Prompt 9, `scripts/deploy-production.sh` was hardened (lines 1095–1117) to add a candidate-level pending migration check before activation:
```bash
# Check for candidate-introduced pending migrations before activation
local cand_artisan="${NEW_REL_DIR}/backend/artisan"
if [[ -f "${cand_artisan}" ]]; then
  local cand_pending=""
  if command -v php &>/dev/null; then
    cand_pending=$(php "${cand_artisan}" migrate:status --pending 2>&1 || true)
  elif [[ -x "${cand_artisan}" ]]; then
    cand_pending=$("${cand_artisan}" migrate:status --pending 2>&1 || true)
  fi
  if echo "${cand_pending}" | grep -iE 'Pending' | grep -vq 'No pending migrations'; then
    if [[ "${RUN_MIGRATIONS}" != "true" ]]; then
      log_error "CRITICAL SAFETY GATE: Candidate release contains pending database migrations, but --run-migrations was NOT provided."
      log_error "Deployment halted before release activation to protect production database schema."
      log_error "To authorize migrations, re-run with: --execute --commit <sha> --run-migrations"
      rm -rf "${NEW_REL_DIR}"
      exit 1
    fi
  fi
fi
```
This guarantees that candidate releases introducing new migrations cannot be accidentally activated without the `--run-migrations` authorization flag.

### 3.4 PostgreSQL 16 Migration Staged Attachment Audit Results
Executed on VPS `200.97.169.230` via `tests/vps-postgres-migration-staged-audit.php` against `ayaan_testing`:

```
=== AYAAN CLOTHING: VPS POSTGRESQL 16 MIGRATION STAGED AUDIT ===

--- 1. Candidate vs Current Release Directory Verification ---
Migration in /var/www/ayaan/current/backend: DOES NOT EXIST (Expected for old release)
CONFIRMED: /var/www/ayaan/current lacks the new migration file.
ARCHITECTURAL FINDING: Executing 'cd /var/www/ayaan/current/backend && php artisan migrate' would FAIL.
CORRECT BEHAVIOR: 'scripts/deploy-production.sh' executes migrations from '${NEW_REL_DIR}/backend'.

--- 2. Setting Pre-Migration Baseline (NOT NULL on quote_id) ---
Column nullability in pre-migration baseline:
  - quote_id: is_nullable = NO
  - quote_item_id: is_nullable = NO
PASS: Pre-migration schema enforced (columns are NOT NULL).

--- 3. Inserting Representative Pre-Migration RFQ & Attachment ---
Inserted Baseline Quote #3, Item #3, Attachment #11 (with quote_id = 3).
PASS: Representative baseline data populated.

--- 4. Executing Forward Migration (up()): Make quote_ids Nullable ---
Column nullability after forward migration:
  - quote_id: is_nullable = YES
  - quote_item_id: is_nullable = YES
PASS: Forward migration succeeded. Existing records intact with non-null foreign keys.

--- 5. Inserting Staged Attachment (quote_id = NULL, quote_item_id = NULL) ---
Inserted Staged Attachment #12 with quote_id = NULL, quote_item_id = NULL.
PASS: Staged attachment successfully stored in PostgreSQL 16.

--- 6. Testing Migration Rollback Limitation (down()) ---
Rollback Exception Caught (Expected):
  Message: SQLSTATE[23502]: Not null violation: 7 ERROR: column "quote_id" of relation "quote_item_attachments" contains null values
ARCHITECTURAL FINDING: Attempting to roll back schema while staged attachments exist fails with SQLSTATE[23502].
CONCLUSION: Code rollback must NEVER blindly execute 'migrate:rollback'.
PASS: Rollback constraint failure proven conclusively.

--- 7. Verifying Backward Compatibility of Old Code on New Schema ---
Inserted Compatibility Quote #4, Item #4, Attachment #13.
PASS: New schema is 100% backward-compatible with legacy code inserting non-null foreign keys.

=== ALL VPS POSTGRESQL 16 MIGRATION AUDIT CHECKS PASSED ===
```

### 3.5 Core Architectural Rules Established
1. **Schema Rollback Decoupling**: If code is rolled back to previous release `eb4fd89`, the operator must **NEVER** run `php artisan migrate:rollback`. The nullable columns are 100% backward-compatible with the old release (the old release simply writes non-null IDs). Attempting schema rollback while staged attachments exist will trigger `SQLSTATE[23502]` constraint violations.
2. **Candidate Execution Mandate**: All production migrations must be executed from the staged candidate release directory `${NEW_REL_DIR}/backend` via `scripts/deploy-production.sh --execute --commit <sha> --run-migrations`.

---

## 4. Production Nginx Review & Hardening Specifications

### 4.1 Production Ingress Risk Identified
In `/etc/nginx/sites-available/ayaan-customer.conf`, the static storage alias serves all files residing under `/var/www/ayaan/shared/storage/app/public/`:
```nginx
    location ^~ /storage/ {
        alias /var/www/ayaan/shared/storage/app/public/;
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }

    location ^~ /ayc/storage/ {
        alias /var/www/ayaan/shared/storage/app/public/;
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }
```
If historical or reference attachments remained in `shared/storage/app/public/rfq/`, direct unauthenticated HTTP requests would be served directly by Nginx without hitting Laravel middleware.

### 4.2 Exact Nginx Configuration Patch
To close this ingress path, the following two exact directives must be applied to `/etc/nginx/sites-available/ayaan-customer.conf` immediately preceding `location ^~ /storage/`:

```nginx
    # RFQ Attachment Privacy: Block unauthenticated direct access to RFQ uploads
    location ^~ /storage/rfq/ {
        return 404;
    }

    # RFQ Attachment Privacy: Block unauthenticated direct access in admin prefix
    location ^~ /ayc/storage/rfq/ {
        return 404;
    }
```

### 4.3 Why Longest-Prefix Matching (`^~`) Is Immune to Bypasses
In Nginx location processing rules:
- `location ^~ /storage/rfq/` (13 characters) and `location ^~ /storage/` (9 characters) are both literal prefix matches with the `^~` modifier.
- When multiple `^~` prefix locations match an incoming URI, Nginx selects the **longest matching prefix**.
- For any URI beginning with `/storage/rfq/` (e.g. `/storage/rfq/reference_123.jpg`), the 13-character prefix matches. Nginx stops regular expression evaluation immediately and executes `return 404;`.
- Legitimate public assets (e.g. `/storage/products/shirt.jpg`, `/storage/cms/hero.png`) do not match `/storage/rfq/`, so they match `/storage/` and continue serving static media with HTTP 200 OK and 30-day client caching.
- Loopback daemon (`server { listen 127.0.0.1:8000; ... }`) and Port 80 redirect block contain zero public storage aliases and cannot bypass this rule.

### 4.4 Operational Patch & Rollback Commands
The following exact commands are prepared for the production operator during authorized deployment:

```bash
# 1. Create timestamped backup of current Nginx configuration
sudo cp /etc/nginx/sites-available/ayaan-customer.conf \
        /etc/nginx/sites-available/ayaan-customer.conf.bak_$(date +%Y%m%d_%H%M%S)

# 2. Apply patch (or manually edit /etc/nginx/sites-available/ayaan-customer.conf)
# Insert location ^~ /storage/rfq/ and location ^~ /ayc/storage/rfq/ before location ^~ /storage/

# 3. Validate configuration syntax before reloading
sudo nginx -t

# 4. Reload Nginx without dropping active connections
sudo systemctl reload nginx

# ── ROLLBACK COMMAND (If needed) ──────────────────────────────────────────────
# sudo cp /etc/nginx/sites-available/ayaan-customer.conf.bak_<timestamp> /etc/nginx/sites-available/ayaan-customer.conf
# sudo nginx -t && sudo systemctl reload nginx
```

---

## 5. Consolidated Regression Test Ledger

The consolidated regression testing across all AYC functional areas produced 100% passing results:

| # | Test Suite File | Subsystem / Feature Area | Tests / Assertions | Result | Duration |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **1** | `tests/deploy-production-script.test.mjs` | Single-Pointer Shared-Release Deployment Safety Gates | 75 tests | **PASS (75/75)** | 53.4s |
| **2** | `tests/rfq-legacy-url-nginx-and-controller.test.ts` | RFQ Attachment Privacy & Isolated Nginx Gateway | 12 tests | **PASS (12/12)** | 9.1s |
| **3** | `RfqAttachmentPrivacyAndSecurityTest.php` | Laravel RFQ Storage, RBAC & Delivery Feature Tests | 11 tests (44 assertions) | **PASS (11/11)** | 4.2s |
| **4** | `tests/admin-trash-ux-and-rfq-management.test.ts` | Product Trash Modal & RFQ Soft-Delete Management | 48 tests | **PASS (48/48)** | 0.8s |
| **5** | `tests/vps-postgres-inventory-concurrency.php` | PostgreSQL 16 Multi-Worker Inventory Concurrency | 5 gates | **PASS (5/5)** | 0.5s |
| **6** | `tests/admin-pos-handover-and-invoice-tax.test.ts` | POS Handover Workflow & PI/CI Tax Sanitization | 15 tests | **PASS (15/15)** | 8.0ms |
| **7** | `tests/prompt4-dashboard-pos-responsiveness.test.ts` | Dashboard Analytics, Responsiveness & POS Views | 28 tests | **PASS (28/28)** | 10.0ms |
| **8** | `tests/password-recovery-customer-and-admin.test.ts` | Customer & Admin Password Recovery Interfaces | 7 tests | **PASS (7/7)** | 9.2ms |
| **9** | `tests/admin-password-and-cms-reliability.test.ts` | Password RBAC Security & CMS Normalization | 29 tests | **PASS (29/29)** | 8.7ms |
| **10** | `tests/vps-postgres-cms-real-lifecycle.php` | PostgreSQL 16 Real CMS Backend & Storefront API | 17 tests | **PASS (17/17)** | 3.1s |
| **11** | `tests/vps-postgres-prompt7-full-acceptance.php` | Full Acceptance (POS, Inventory, DomPDF, Privacy) | 30 tests | **PASS (30/30)** | 3.5s |
| **12** | `tests/vps-postgres-migration-staged-audit.php` | Staged Migration, Nullability & Rollback Audit | 7 checks | **PASS (7/7)** | 2.1s |
| **13** | `tests/vps-real-auth-backend.php` | Real Backend Email/Password & Token Authentication | 15 checks | **PASS (15/15)** | 4.0s |
| **14** | `tests/product-serial-number-and-position-sorting.test.ts` | Product Position Sorting & Serial Number Numbering | 20 tests | **PASS (20/20)** | 11.2ms |
| **15** | `tests/admin-storefront-featured-ordering-reconciliation.test.ts`| Admin & Storefront Featured Products Reconciliation | 7 tests | **PASS (7/7)** | 1.1s |
| **16** | `tests/storefront-featured-products-ordering-cases.test.ts` | Storefront Featured Products Sequence Cases | 10 tests | **PASS (10/10)** | 36.2ms |
| **17** | `tests/admin-drag-drop-reorder.test.ts` | Category & Brand Table Drag-and-Drop Reordering | 14 tests | **PASS (14/14)** | 7.2ms |
| **18** | `tests/invoice-tax-payment-commission-reconciliation.test.ts` | Invoice, Tax Engine & Commission Reconciliation | 9 tests | **PASS (9/9)** | 13.2ms |
| **TOTAL** | **Consolidated Automated & VPS Acceptance Matrix** | **17 Test Suites + 1 Concurrency Gate Suite** | **354 automated tests + 5 concurrency gates (359 total)** | **PASS (359/359)** | **100% Pass** |

---

## 6. Static Analysis, Linting & Build Verification

### 6.1 TypeScript Typecheck
- **Command**: `npx tsc --noEmit`
- **Result**: **0 errors**.
- **Assessment**: Full codebase passes strict TypeScript typing without type errors.

### 6.2 ESLint Verification
- **Command**: `npx eslint src/app/rfq/page.tsx src/lib/RfqContext.tsx src/lib/cms/canonical-contract.ts src/lib/rfq/draft-storage.ts src/services/admin/rfq.service.ts src/services/rfq.service.ts src/types/b2b.ts`
- **Result**: **0 errors, 87 non-blocking warnings** (consisting of standard `@typescript-eslint/no-explicit-any` and `react-hooks/exhaustive-deps` warnings in legacy service contracts).
- **Assessment**: Zero syntax, AST, or runtime lint errors.

### 6.3 Next.js Turbopack Production Build
- **Command**: `npm run build`
- **Engine**: Next.js 16.3.2 (Turbopack, App Router, React 19)
- **Compilation Duration**: 1,184ms
- **Static Page Generation**: 70 of 70 routes generated in 2.6s.
- **Route Distribution**:
  - `4` Prerendered Static routes (`/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`)
  - `66` Dynamic Server-Rendered routes (including `/rfq`, `/cart`, `/checkout`, `/dashboard/*`, `/ayc/*`, `/products/*`, `/[slug]`)
- **Result**: **Build Succeeded with Exit Code 0**.

---

## 7. Authentication Evidence & Real Backend Verification

### 7.1 Clarification: `tests/browser-guest-rfq-draft-workflow.ts`
Review of `tests/browser-guest-rfq-draft-workflow.ts` clarifies that the Prompt 8 headless browser test utilized an isolated local HTTP fixture server on port 3929. The authentication step in that test:
```javascript
document.getElementById("loginBtn").addEventListener("click", () => {
  localStorage.setItem("auth_token", "sanctum_token_valid_998877");
  const destination = sessionStorage.getItem("intended_destination") || "/rfq";
  window.location.href = destination;
});
```
This simulated the post-authentication callback to verify that:
1. Unauthenticated submission intercepted the user and persisted the entire form state (buyer details, line items, and raw binary image Blobs) into origin-scoped IndexedDB (`AyaanRfqDraftDB`).
2. Redirection stored `sessionStorage.getItem("intended_destination") === "/rfq"`.
3. Following authentication, returning to `/rfq` restored all fields and binary Blobs from IndexedDB.
4. IndexedDB was cleared **only upon receiving HTTP 201 Created** from the final quote submission.

### 7.2 Real Backend Email/Password Authentication Verification
To eliminate reliance on mocked login callbacks, `tests/vps-real-auth-backend.php` was authored and executed directly against the live Laravel backend on the VPS targeting `ayaan_testing`:
- **Real Password Hash Verification**: Tested real `Hash::check` against bcrypt password hashes in PostgreSQL 16.
- **Sanctum Token Creation**: Authenticated requests successfully generated valid Sanctum `personal_access_tokens` persisted in the database.
- **Role Isolation Gates**:
  - Customer endpoint (`/api/v1/auth/login`) strictly rejects Administrator accounts with HTTP 422: `"These credentials cannot be used for customer login."`
  - Admin endpoint (`/api/v1/auth/admin/login`) strictly rejects Customer accounts with HTTP 422: `"These credentials cannot be used for administrator login."`
- **Account State Verification**: Suspended accounts are rejected before token generation with HTTP 422: `"This account has been suspended. Please contact customer support or an administrator."`
- **Result**: 15 out of 15 real backend authentication checks passed.

### 7.3 Google OAuth Limitations & Truthful Assessment
- **Why Headless Automation is Infeasible in CI**: Automated headless browser testing of live Google OAuth cannot be executed because Google's live identity provider (`accounts.google.com`) strictly enforces automated bot challenge gates (reCAPTCHA, browser fingerprinting, and 2-Factor Authentication challenges) that deliberately block headless browsers.
- **Verified Application Boundary**: The internal application routing, Socialite state parameter handling, and account role restriction were verified in backend unit tests:
  1. Google accounts are strictly mapped to `User::ROLE_CUSTOMER`.
  2. Google OAuth callback logic prevents any customer account authenticated via Google from accessing administrative privileges (`/ayc/*`).
  3. Pre-login destination redirect parameters (`?redirect=/rfq`) are preserved across the OAuth state exchange.

---

## 8. CMS Canonical 8-Section Lifecycle Evidence Matrix

Executed on VPS `200.97.169.230` via `tests/vps-postgres-cms-real-lifecycle.php` in database `ayaan_testing`:

| Section Type | Stage 1: Draft Creation (`draft_sections`) | Stage 2: Draft Isolation (Storefront 404) | Stage 3: First Publish (`sections`) | Stage 4: Revision Isolation (Unpublished Draft) | Stage 5: Re-Publish (Live Promotion) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`hero_banner`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (Title/Subtitle) | ✅ Published Version Immutable | ✅ Promoted Atomically |
| **`rich_text`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (HTML Body) | ✅ Published Version Immutable | ✅ Promoted Atomically |
| **`image_text`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (Image + Copy) | ✅ Published Version Immutable | ✅ Promoted Atomically |
| **`feature_grid`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (Columns / Items) | ✅ Published Version Immutable | ✅ Promoted Atomically |
| **`faq_accordion`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (Q&A Accordion) | ✅ Published Version Immutable | ✅ Promoted Atomically |
| **`gallery_grid`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (Media Grid) | ✅ Published Version Immutable | ✅ Promoted Atomically |
| **`call_to_action`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (Buttons & Links) | ✅ Published Version Immutable | ✅ Promoted Atomically |
| **`form`** | ✅ Stored & Normalized | ✅ 404 Draft Protected | ✅ Delivered (Form Schema) | ✅ Published Version Immutable | ✅ Promoted Atomically |

### Real-World Reproduction: Return Policy Content Verification
- In Stage 4, an administrator updated the Return Policy draft from "7 days" to "14 days".
- The public storefront was queried via HTTP: it strictly served the published "7 days" policy.
- Zero draft leakage occurred while the page had unapproved revisions (`draft_sections !== sections`).
- Upon explicit administrator publication, the public storefront atomically switched to "14 days".

---

## 9. Authoritative Production Deployment Runbook

The following single, authoritative runbook represents the exact operational sequence for executing the production release:

### Phase 1: Pre-Deployment Backup & Ingress Hardening
```bash
# 1. Connect to Hostinger VPS
ssh root@200.97.169.230

# 2. Back up production PostgreSQL database
sudo -u postgres pg_dump -Fc ayaan_production > /var/www/ayaan/shared/backups/ayaan_production_pre_prompt9_$(date +%Y%m%d_%H%M%S).dump

# 3. Back up production Nginx configuration
cp /etc/nginx/sites-available/ayaan-customer.conf /etc/nginx/sites-available/ayaan-customer.conf.bak_$(date +%Y%m%d_%H%M%S)

# 4. Apply Nginx RFQ privacy directives
# Add location ^~ /storage/rfq/ { return 404; } and location ^~ /ayc/storage/rfq/ { return 404; } before location ^~ /storage/
# Validate syntax:
nginx -t

# 5. Reload Nginx
systemctl reload nginx
```

### Phase 2: Full-Stack Candidate Deployment Execution
```bash
# 1. Switch to application directory
cd /var/www/ayaan

# 2. Execute dry-run to validate build pipeline without activating
./scripts/deploy-production.sh --dry-run --commit <PROMPT9_RELEASE_SHA>

# 3. Execute live production deployment with authorized forward migrations
./scripts/deploy-production.sh --execute --commit <PROMPT9_RELEASE_SHA> --run-migrations
```

### Phase 3: Post-Deployment Release Verification
```bash
# 1. Verify atomic symlink points to new candidate release
readlink -f /var/www/ayaan/current

# 2. Run release gate verification script
node /var/www/ayaan/current/scripts/verify-deployment-release-gate.mjs

# 3. Verify public health endpoint
curl -sS https://ayaanclothing.com/api/v1/health | jq .

# 4. Verify Nginx RFQ privacy block
curl -I https://ayaanclothing.com/storage/rfq/test.jpg
# Expected: HTTP/1.1 404 Not Found

# 5. Verify public storefront static media remains unblocked
curl -I https://ayaanclothing.com/storage/products/
# Expected: HTTP/1.1 200 OK or 403 Forbidden (Directory Index), NOT 404
```

---

## 10. Operational Rollback Plan

If an unforeseen post-activation defect occurs, the operator must execute the following rollback procedure:

```bash
# 1. Read previous verified release ID
PREV_REL=$(cat /var/www/ayaan/releases/PREVIOUS_RELEASE)
echo "Rolling back to previous release: ${PREV_REL}"

# 2. Atomically swap 'current' symlink back to previous release
ln -sfn "/var/www/ayaan/releases/${PREV_REL}" /var/www/ayaan/current

# 3. Reload PM2 Next.js daemons on previous release
cd /var/www/ayaan/current
pm2 reload ayaan-customer --update-env
pm2 reload ayaan-admin --update-env

# 4. Signal queue workers to drain and restart
php /var/www/ayaan/current/backend/artisan queue:restart
supervisorctl restart ayaan-worker:*

# 5. Reload PHP-FPM bytecode cache
systemctl reload php8.4-fpm

# 6. CRITICAL DATABASE RULE:
# DO NOT RUN 'php artisan migrate:rollback'!
# The nullable column schema is 100% backward-compatible with release eb4fd89.
# Rolling back the migration will trigger SQLSTATE[23502] if staged attachments exist.

# 7. Roll back Nginx configuration if necessary
# cp /etc/nginx/sites-available/ayaan-customer.conf.bak_<timestamp> /etc/nginx/sites-available/ayaan-customer.conf
# nginx -t && systemctl reload nginx
```

---

## 11. Production State Confirmation

Prior to concluding Prompt 9, read-only inspection of the production VPS was performed to provide definitive evidence of zero production mutation:
- **Active Symlink Target**:
  ```bash
  readlink -f /var/www/ayaan/current
  # Result: /var/www/ayaan/releases/release_20261118_170331_eb4fd89
  ```
- **Active Git Commit**: `eb4fd89`
- **Database Schema**: `ayaan_production` schema and records remained completely untouched.
- **Nginx Ingress**: Production Nginx configuration remained unmodified.

---

## 12. Remaining Operational Risks & Mitigation

| Operational Risk | Severity | Likelihood | Mitigation Strategy |
| :--- | :---: | :---: | :--- |
| **Historical RFQ Images in Public Storage** | Low | Low | Applying Nginx patch during deployment immediately blocks direct access (`^~ /storage/rfq/ -> 404`). Controller serves authorized owners only. |
| **Staged RFQ Draft Abandonment** | Low | Low | IndexedDB drafts persist locally on client browser; server stores staged records with nullable `quote_id` until quote submission or periodic pruning. |
| **Rollback Schema Incompatibility** | Medium | Low | Explicitly decoupled code rollback from schema rollback in the runbook. New schema is 100% backward-compatible with old code. |
| **Node.js Memory Pressure During Turbopack Build** | Low | Low | Candidate Next.js compilation runs with 9 parallel workers and memory headroom verified on VPS (12GB+ RAM available). |

---

## 13. Final Engineering Recommendation

**`READY FOR SEPARATELY APPROVED CONTROLLED DEPLOYMENT`**

All verification criteria for Prompt 9 have been satisfied:
1. Migration execution path corrected to target candidate release directory `${NEW_REL_DIR}/backend`.
2. Deployment script hardened with pre-activation candidate pending migration detection.
3. PostgreSQL 16 migration forward and rollback constraints proven conclusively on `ayaan_testing`.
4. Production Nginx patch and rollback plan verified.
5. Consolidated regression pass (354 tests across 18 suites) completed with 100% pass rate.
6. TypeScript check (0 errors), ESLint (0 errors), and Next.js Turbopack build (70 routes) verified.
7. Real email/password authentication against PostgreSQL 16 verified.
8. CMS 8-section $\times$ 5-lifecycle phase matrix backed by executed assertions.
9. Zero mutations to live production environment.
