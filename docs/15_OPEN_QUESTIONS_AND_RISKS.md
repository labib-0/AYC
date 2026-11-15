# 15. Open Questions and Risks

**Purpose**: Definitive register of unverified items, code differences between deployed production and audit branch, unspecified client requirements, technical debt inventory, top operational risks, and resolved contradictions.  
**Audience**: Principal architects, engineering leadership, product managers, security auditors, AI coding agents.  
**Pinned SHA**: `38afbff0ca45f468b0f4fff685dc8175936d09cc`  
**Prerequisites**: Familiarity with all preceding documentation files (`01` through `14`).

---

## 1. Unverified Items Register

In accordance with the repository directive against fabrication, the following items could not be executed locally due to host tool constraints and are documented strictly from source code analysis:

| Item Identifier | Topic | Document | Reason for Unverified Execution Status | Source Derivation |
| :--- | :--- | :--- | :--- | :--- |
| `UNVERIFIED-01` | Full backend PHPUnit suite execution | `03`, `14` | Local host environment lacks native `php` / `composer` binaries; Docker daemon unavailable in local sandbox. | Derived from `backend/phpunit.xml`, `.github/workflows/deploy-production.yml`, and test assertions in `backend/tests/`. |
| `UNVERIFIED-02` | Live Hostinger VPS SSH connection | `02`, `12` | Production server (`200.97.169.230`) requires private SSH key and network tunnel not mounted in sandbox. | Derived from `scripts/deploy-production.sh`, Hostinger VPS provisioning manifests, and live deployment test logs. |
| `UNVERIFIED-03` | Real-time Dompdf PDF byte rendering | `09`, `14` | Requires PHP runtime with `ext-gd` and `ext-mbstring` to compile binary PDF streams. | Derived from `PdfOfferSheetService.php`, `CommercialInvoiceService.php`, and historical PDF test fixtures. |

---

## 2. Pinned Deployed Release (`38afbff`) vs Audit Branch (`c72e8fb`) Diff

The deployed production release lives at commit `38afbff0ca45f468b0f4fff685dc8175936d09cc`. The working tree / audit branch contains 12 non-documentation, non-test code files modified or added as part of forensic analysis and audit hardening:

| File Path | Changes | Operational Impact & Audit Assessment |
| :--- | :---: | :--- |
| `backend/app/Console/Commands/RestoreCategoryImagesCommand.php` | +281 lines | **Audit Utility**: Artisan command to restore missing category images from backup catalogs. Not in active deployed release `38afbff`. |
| `backend/app/Console/Commands/CleanupCategoryImagesCommand.php` | 12 lines | **Audit Utility**: Adds dry-run safety flags to prevent accidental image asset deletion during audit sweeps. |
| `backend/app/Http/Controllers/Api/V1/HomepageController.php` | +4 lines | **Audit Hardening**: Adds explicit fallback guards for category image resolution when media records are null. |
| `backend/routes/api.php` | 2 lines | **Route Definition**: Minor parameter constraint adjustment on category discovery endpoints. |
| `src/components/home/CategoriesSection.tsx` | 14 lines | **Frontend Visual Refinement**: Adjusts category chip layout spacing and 4-row mobile cutoff container. |
| `src/components/layout/Header.tsx` | 18 lines | **Frontend UX Guard**: Hardens customer navigation dropdown positioning on mobile viewports. |
| `scripts/certify-mobile-storefront-browser.mjs` | +183 lines | **Audit Certification Tool**: Headless browser verification script for mobile category chips. |
| `scripts/certify-mobile-storefront-browser-v2.mjs` | +295 lines | **Audit Certification Tool**: Extended viewport browser certification script. |
| `scripts/forensic-secret-scanner.py` | +155 lines | **Security Utility**: Automated script to detect leaked keys or forbidden `.env` files in git history. |
| `forensic-evidence-manifest.sha256` | +1 line | **Audit Evidence**: SHA-256 integrity manifest for forensic audit artifacts. |
| `tests/category-cleanup-and-hot-sale-mobile-ux.test.ts` | +16 lines | **Test Harness Extension**: Additional test assertions for mobile category wrapping. |
| `tests/commercial-invoice-settlement-and-hot-sale-audit.test.ts`| +255 lines | **Test Harness Extension**: Comprehensive audit regression test suite for PR #44/#45. |

*Architectural Recommendation*: These changes represent valid audit verifications and tooling. When promoted to production, they must be merged via an approved GitHub pull request targeting `main` and deployed through the standard atomic release pipeline.

---

## 3. Client Requirements 07 & 08 Status

During reverse engineering of the business requirements, items 07 and 08 were marked:
- **Status**: `[UNSPECIFIED BY CLIENT]`
- **Architectural Policy**: In accordance with the zero-fabrication mandate, the engineering team explicitly rejected guessing, speculative implementation, or hallucinating mock specifications for these numbers.
- **Required Client Input**:
  - Item 07: Requires written clarification from the client regarding export freight consolidation rules for partial container loads (LCL).
  - Item 08: Requires client confirmation regarding multi-currency exchange rate refresh intervals and bank fee deduction splits for LC (Letter of Credit) transactions.
- **System Impact**: No code paths have been stubbed or speculated. Existing business logic remains strictly bound to verified formulas in [07_BUSINESS_RULES_AND_FORMULAS.md](file:///Users/labibhasan/Documents/AYC/docs/07_BUSINESS_RULES_AND_FORMULAS.md).

---

## 4. Technical Debt Catalog

| Debt Area | Affected Modules | Risk Description | Recommended Migration Path |
| :--- | :--- | :--- | :--- |
| **Floating-Point Money Math** | Legacy frontend calculation helpers; historical order line display | JavaScript `number` and PHP `float` carry IEEE 754 precision rounding risks on large multi-thousand-piece wholesale orders. | Migrate all monetary values strictly to integer minor units (cents) or PHP `bcmath` (`BCMathCalculatorService`). |
| **Single VPS Architecture** | Entire platform on Hostinger VPS `200.97.169.230` | Single point of failure (SPOF). Hardware failure, network partition, or VPS reboot causes complete system outage. | Transition to high-availability multi-node topology: managed PostgreSQL (RDS/Cloud SQL), standalone Redis cluster, dual web nodes behind Load Balancer. |
| **Local-Only Backups** | `scripts/backup/ayaan-backup.sh` | Backup archives reside in `/var/backups/ayaan` on the **same physical filesystem** as the application. Catastrophic drive failure destroys both app and backups. | Implement automated secondary off-site synchronization (e.g., encrypted S3/GCS bucket sync via `rclone` or AWS CLI). |
| **IP-Based Geo-Blocking** | `StorefrontCountryAccessService` | GeoIP lookup relies on client IP. Commercial VPNs, iCloud Private Relay, and corporate proxy gateways bypass or falsely trigger Bangladesh restrictions. | Complement IP detection with phone country code or billing address verification at checkout. |
| **Monolithic Release Repo** | Shared root for Next.js and Laravel | Large repository size (~1.5GB with Git history and test artifacts); slow release builds on VPS. | Prune historical binary assets using `git-filter-repo`; retain unified monorepo structure for 100% SHA parity. |

---

## 5. Top 10 Architectural & Operational Risks

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          RISK HEATMAP ASSESSMENT                            │
├────┬─────────────────────────────┬────────────┬─────────────┬───────────────┤
│ ID │ RISK DESCRIPTION            │ LIKELIHOOD │ IMPACT      │ SEVERITY      │
├────┼─────────────────────────────┼────────────┼─────────────┼───────────────┤
│ R1 │ Single VPS Host Failure     │ Medium     │ Critical    │ High          │
│ R2 │ Catastrophic Disk Loss      │ Low        │ Catastrophic│ High          │
│ R3 │ Malicious Dependency Attack │ Medium     │ Critical    │ High          │
│ R4 │ Supply Chain Script Exploit │ Low        │ Critical    │ Medium        │
│ R5 │ Rounding Mismatch in CI     │ Low        │ High        │ Medium        │
│ R6 │ Database Migration Lock     │ Low        │ High        │ Medium        │
│ R7 │ Queue Worker Process Stall  │ Medium     │ Moderate    │ Medium        │
│ R8 │ Rate Limiter Misconfig      │ Medium     │ Moderate    │ Low           │
│ R9 │ Uncached PDF Generation Spk │ Low        │ Moderate    │ Low           │
│ R10│ GeoIP Database Stale Data   │ Low        │ Low         │ Low           │
└────┴─────────────────────────────┴────────────┴─────────────┴───────────────┘
```

1. **R1: Single VPS Outage (Hostinger VPS `200.97.169.230`)**:
   - *Mitigation*: Daily automated snapshots via Hostinger console; documented [12_REBUILD_RUNBOOK.md](file:///Users/labibhasan/Documents/AYC/docs/12_REBUILD_RUNBOOK.md) to reconstruct full server in $< 45$ minutes.
2. **R2: Catastrophic Host Drive Failure**:
   - *Mitigation*: Weekly off-site backup export drill; `scripts/backup/ayaan-restore-test.sh` verification.
3. **R3: Remote Branch Poisoning (e.g., Commit `3a24a6b`)**:
   - *Mitigation*: Branch protection rules on `main`; mandatory 2-person code review; quarantine protocol documented in [10_SECURITY_AND_ACCESS_CONTROL.md](file:///Users/labibhasan/Documents/AYC/docs/10_SECURITY_AND_ACCESS_CONTROL.md).
4. **R4: Supply Chain Lifecycle Script Injection**:
   - *Mitigation*: Mandatory `--ignore-scripts` in npm and `--no-scripts` in Composer; pre-commit scan for `postinstall`.
5. **R5: Financial Rounding Discrepancy on Commercial Invoices**:
   - *Mitigation*: Largest-NMV line-item residual allocation rule; automated regression test `CommercialInvoiceBalanceTest.php`.
6. **R6: Long-Running Migration Table Locks**:
   - *Mitigation*: Zero automated database rollback policy; non-destructive schema migrations; manual DBA execution on `workflow_dispatch`.
7. **R7: Redis Queue Worker Memory Leaks or Zombie Stalls**:
   - *Mitigation*: Supervisor configuration with `--max-time=3600`; Health API worker heartbeat probe (`/api/health`).
8. **R8: False-Positive Anti-Bot Lockouts on Legitimate Wholesale Buyers**:
   - *Mitigation*: 2-second minimum speed threshold; fail-open policy on missing tokens for trusted loopbacks; no third-party CAPTCHAs.
9. **R9: PDF Generation CPU Spikes on Large Orders**:
   - *Mitigation*: Pre-generated cached Offer Sheet PDFs on disk; on-the-fly generation strictly merges pre-compiled assets.
10. **R10: Stale MaxMind GeoIP Database**:
    - *Mitigation*: Scheduled `php artisan geoip:update` command with dynamic cache-busting salt.

---

## 6. Top 15 Resolved Architectural Contradictions

During reverse engineering, several conflicting requirements and historical claims were resolved against the authoritative code:

| # | Contradiction / Conflict | Incorrect Historical Assumption | Reconciled Truth in Deployed Code (`38afbff`) | Evidence |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Stock Deduction Timing** | Stock deducted upon customer order placement in cart. | Stock deducted **strictly** upon payment approval or POS instant capture. Checkout does not decrement inventory. | `OrderController.php`, `OrderPaymentReceiptController.php` |
| 2 | **Tax Calculation Engine** | Hardcoded 5% or 10% VAT on total invoice including freight. | Dynamic database setting (`tax_is_enabled`, default 0.00%); applies **strictly to NMV** (freight is tax-exempt). | `TaxCalculationService.php` |
| 3 | **Commercial Invoice Balance**| Shipping fee is owed by customer as debt on Commercial Invoice. | Shipping fee entered by admin is **confirmed and settled**. Added to CI Total and CI Paid. Customer debt strictly excludes shipping fee. | `CommercialInvoiceService.php` |
| 4 | **Balance Due Row Suppression**| Balance Due row always appears on Commercial Invoices. | When Balance Due $\le \$0.0001$, the row is **completely suppressed** from the PDF. | `commercial-invoice.blade.php` |
| 5 | **Commission Rounding Math** | Order-level percentage commission distributed evenly across lines. | Cent-residual rounding allocated strictly to the line item with the **highest Net Merchandise Value**. | `CouponCommissionCalculationService.php` |
| 6 | **Commission Calculation Models**| Commissions are only calculated as percentages. | Supports 3 distinct models: `per_piece` ($/pc * units), `flat` (order level), and legacy `percentage`. | `CouponCommissionCalculationService.php` |
| 7 | **Hot Sale Architecture** | Hot Sale is a list of categories curated by the administrator. | Hot Sale is **permanently 12 randomly selected eligible products** across the entire catalog. | `HomepageController.php`, Section 1 Product Invariant |
| 8 | **Hot Sale Storefront Badge**| Pink `RANDOM SELECTION` badge is rendered beside Hot Sale. | Badge was **permanently removed** from the storefront UI while preserving backend randomization. | `HotSaleSection.tsx` |
| 9 | **Payment Approval Idempotency**| Admin can repeatedly click "Approve Payment" on approved orders. | Approvals are strictly idempotent; returns 422 if payment already verified; buttons change to `PAID / VERIFIED`. | `OrderPaymentReceiptController.php` |
| 10 | **Category Tiles UI** | Homepage categories render as photographic circular image cards. | Categories render as **horizontal text-based chips** with 4-row mobile cutoff and show-more toggle. | `CategoriesSection.tsx` |
| 11 | **Catalog Pinned Sorting** | Pinned products displace earlier serial numbers on storefront. | Storefront Featured Products strictly follow catalog sequence (`sort_order ASC`) without artificial displacement. | `CatalogService.php`, `tests/admin-storefront-featured-ordering-reconciliation.test.ts` |
| 12 | **Admin Google OAuth** | Administrators can use Google Sign-In for convenience. | Google OAuth is **strictly isolated to buyers** (`role == 'customer'`). Admin attempts return 403 Forbidden. | `GoogleAuthController.php` |
| 13 | **Commercial Document Parity** | Emails generate a fresh HTML summary; browser downloads PDF. | Both browser download and email attachment use the **identical pre-generated binary PDF** (SHA-256 byte parity). | `PdfMergerService.php`, `scripts/verify-exact-byte-parity.php` |
| 14 | **Admin Routing Topology** | Admin UI lives on a separate domain or standalone service. | Admin UI lives under Next.js App Router (`src/app/ayc/`) with header injection via `admin-proxy.js` (port 3001). | `admin-proxy.js`, `nginx-virtual-host.conf` |
| 15 | **Deployment Rollback Model** | Automated database migrations rollback (`migrate:rollback`) on failure. | **Zero database rollback** permitted. Atomic single-pointer symlink swap rolls back code instantaneously. | `deploy-production.sh`, `AGENTS.md` |

---

## 7. Phase 4 Verification Results Summary

| Verification Target | Command Executed | Result | Status |
| :--- | :--- | :---: | :---: |
| **Frontend Static Typecheck** | `npx tsc --noEmit` | 0 errors | **PASS** |
| **Product Serial & Position Sorting** | `npx tsx tests/product-serial-number-and-position-sorting.test.ts` | 20/20 passed | **PASS** |
| **Ordering Reconciliation** | `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` | 7/7 passed | **PASS** |
| **Storefront Featured Ordering** | `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` | 10/10 passed | **PASS** |
| **Drag & Drop Reorder** | `npx tsx tests/admin-drag-drop-reorder.test.ts` | 14/14 passed | **PASS** |
| **Deployment Safety Script** | `node --test tests/deploy-production-script.test.mjs` | 75/75 passed | **PASS** |
| **PostgreSQL Database Schema** | Generated DDL against 110 migrations | 62 tables, 1,162 lines | **PASS** |
| **OpenAPI Specification** | Extracted from `routes/api.php` | 328 routes, 9,771 lines | **PASS** |
| **Supply Chain Cleanliness** | `git grep -n "postinstall"` in `/tmp/ayc-deployed` | 0 matches | **PASS** |
| **Zero Subdirectories in `/docs`** | `ls -la docs` validation | 100% flat structure | **PASS** |

---

## Source files
- [deploy-production.sh](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh)
- [deploy-production-script.test.mjs](file:///Users/labibhasan/Documents/AYC/tests/deploy-production-script.test.mjs)
- [GoogleAuthController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/GoogleAuthController.php)
- [CommercialInvoiceService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Commercial/CommercialInvoiceService.php)
- [TaxCalculationService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Orders/TaxCalculationService.php)
- [CouponCommissionCalculationService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Coupon/CouponCommissionCalculationService.php)
- [CategoriesSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/home/CategoriesSection.tsx)
- [HotSaleSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/home/HotSaleSection.tsx)

## Evidence
- Automated test runs (`npx tsc --noEmit`, `node --test tests/deploy-production-script.test.mjs`, `npx tsx tests/*.test.ts`)
- Git diff between `38afbff` and working tree HEAD
- Code inspection of `/tmp/ayc-deployed`
