# AYAAN CLOTHING (AYC) — Complete Device + GitHub + VPS Synchronization Report

**Report Identifier**: `SYNC-AUDIT-20261110-FINAL`  
**Application Platform**: AYAAN CLOTHING (AYC) Wholesale Commerce  
**Production Host**: Hostinger VPS (`200.97.169.230`), Ubuntu 24.04 LTS  
**Application Root**: `/var/www/ayaan`  
**Execution Timestamp**: 2026-11-10 19:40 UTC+6 (13:40 UTC)  
**Authoritative Verdict**: **100% SYNCHRONIZED ACROSS DEVICE, GITHUB AND VPS**

---

## 1. Executive Summary

A comprehensive multi-tier inspection, reconciliation, and authorized atomic promotion was executed across the local development device, the authoritative GitHub repository (`ayaanclproject26-max/ayaan`), and the live production Hostinger VPS (`200.97.169.230`).

All 8 operational phases mandated in the directives were completed without data loss, forced overrides, or untested release activations:
1. **Device Inspection**: Validated local git working tree, verified branches, and confirmed zero uncommitted documentation differences.
2. **Preservation of Device Material**: Retained local verification tooling scripts in `scripts/` without polluting tracked tree; fast-forwarded local `main` cleanly to authoritative remote `main`.
3. **Documentation Verification**: Audited the entire 21-document canonical documentation suite, confirmed master links in `README.md` and `docs/README.md`, verified correct PM2 names, and ensured all business rules (per-piece commissions, PI 7-day validity, order totals reconciliation, ISO consignee country resolution, PDF canonical naming, SHA-256 byte parity, and backup tooling) are accurately recorded with zero legacy `e2001b9` references.
4. **Pre-Deployment Backup & Safety Audit**: Performed on-demand pre-flight backup on the VPS (`/var/backups/ayaan/manifests/backup_2026-11-10_13-12-20.manifest`), verified the database dump (`862,122 bytes`) using `pg_restore -l`, and checked media (`254.8 MB`) and config archives with `tar -tzf`.
5. **Authorized Documentation Release**: Enabled the production deployment gate variable, triggered workflow dispatch Run `#42823252428` on branch `main` targeting commit `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` with `run_migrations: false`, passed all 4 CI/CD jobs, and immediately restored `ENABLE_PRODUCTION_DEPLOYMENT=false`.
6. **Atomic Promotion on VPS**: Promoted `/var/www/ayaan/current` to new immutable release `release_20261110_132358_b42119b`, gracefully reloaded PM2 daemons (`ayaan-customer` and `ayaan-admin`), reloaded PHP 8.4-FPM opcode cache, and verified Supervisor worker `ayaan-worker`.
7. **Live Verification**: Queried live health endpoint (`GET https://ayaanclothing.com/api/v1/health`) returning HTTP 200 OK with commit `b42119b03c95e24d4e5fc92e7cfd2eb751be747e`, and re-certified all 7 commercial business rules against the live production application.
8. **Final Parity**: Complete SHA-256 parity achieved across Local Device, GitHub `main`, GitHub `backend-development`, and live VPS runtime.

---

## 2. Commit & Repository Alignment Matrix

| Environment / Tier | Branch / Reference | Commit SHA | Alignment Status |
|---|---|:---:|:---:|
| **Local Device (Before)** | `refs/heads/main` | `5a36e4559a1f162039433dc4d55872250605b818` | Prior Verified Feature Release |
| **Local Device (After)** | `refs/heads/main` | `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` | **In 100% Parity** |
| **GitHub Authoritative Remote** | `refs/heads/main` | `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` | **In 100% Parity** |
| **GitHub Development Remote** | `refs/heads/backend-development` | `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` | **In 100% Parity** |
| **VPS Active Release Symlink** | `/var/www/ayaan/current` | `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` | **In 100% Parity** |
| **VPS Live API Health Runtime** | `https://ayaanclothing.com/api/v1/health` | `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` | **In 100% Parity** |

---

## 3. Pull Request History & Reconciliation

| PR ID | Title | Source Branch | Target Branch | Merged Commit SHA | Scope |
|---|---|---|---|:---:|---|
| **PR #28** | `docs: synchronize AYC documentation with verified production release` | `docs/sync-production-release-2026-11-10` | `main` | `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` | Documentation synchronization: aligned root `README.md`, PM2 names, backup runbooks, deployment safety test count (75 + 3), and production baseline metadata. |
| **PR #27** | `fix(orders): reconcile order totals, consignee country, pi validity and clean pdf filename` | `fix/order-totals-pi-address-validity` | `main` | `5a36e4559a1f162039433dc4d55872250605b818` | Order total reconciliation ($4,887.75 reference case), ISO consignee country resolution, 7-day PI validity, clean canonical PDF naming. |
| **PR #26** | `fix(coupons): fix per-piece manager commission calculation and fractional rate precision` | `fix/per-piece-manager-commission-calculation` | `main` | `5fc48825afce44b0fab6ed0e59692de657118186` | Manager commission calculation ($0.001 rate $\times$ 2,600 pcs = $2.60) and PostgreSQL `DECIMAL(14,4)` precision upgrade. |

---

## 4. Documentation Verification & Audit Checklist

All 10 required documentation compliance items were systematically audited and certified:

1. **Root README Points to `docs/README.md`**:
   - `README.md` (Line 19 & Line 130) explicitly references `docs/README.md` as the authoritative master technical documentation index.
2. **All 21 Numbered Documentation Files Present**:
   - Verified present under `docs/`: `01_PROJECT_OVERVIEW.md` through `21_GLOSSARY_AND_ARCHITECTURAL_DECISIONS.md`, plus `docs/README.md` (22 files total).
3. **Zero Obsolete `e2001b9` Release Snapshots**:
   - Audited with `git grep -i "e2001b9" docs/ README.md`: returned 0 matches. All active release citations point to verified release IDs.
4. **PM2 Process Identities Correct**:
   - Storefront documented as `ayaan-customer` (Port 3000).
   - Admin Gateway documented as `ayaan-admin` (Port 3001).
   - Reload commands documented as `pm2 reload ayaan-customer` and `pm2 reload ayaan-admin`.
5. **Per-Piece Commission Rule Documented**:
   - Recorded in `docs/01_PROJECT_OVERVIEW.md`, `docs/07_PRICING_DISCOUNTS_AND_COUPONS.md`, `docs/16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md` (Rule COMM-002), and `docs/21_GLOSSARY_AND_ARCHITECTURAL_DECISIONS.md` (ADR-006).
   - Mathematical formula: $\min(\text{rate} \times \sum \text{pieces}_i, \text{net\_merch})$.
   - Fractional rate storage: `DECIMAL(14,4)` with 4 decimal places.
6. **Proforma Invoice 7-Day Validity Documented**:
   - Recorded in `docs/08_ORDERS_CHECKOUT_AND_ORDER_LIFECYCLE.md`, `docs/10_CUSTOMERS_ACCOUNTS_AND_DOCUMENTS.md`, and `docs/16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md` (Rule ORDER-003).
   - Formula: `pi_expiry_at = pi_issue_at + 7 days`.
7. **Order Financial Reconciliation Documented**:
   - Recorded in `docs/08_ORDERS_CHECKOUT_AND_ORDER_LIFECYCLE.md` and `docs/16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md` (Rule ORDER-005).
   - Itemized lines: Subtotal, Discounts, Net Merchandise Total, Shipping (Excluded), Export Tax (5%), Total Payable Amount.
8. **ISO Consignee Country Handling Documented**:
   - Recorded in `docs/08_ORDERS_CHECKOUT_AND_ORDER_LIFECYCLE.md`, `docs/10_CUSTOMERS_ACCOUNTS_AND_DOCUMENTS.md`, and `docs/16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md` (Rule ORDER-004).
   - Resolves ISO 3166-1 alpha-2 codes (e.g., `'BD'` $\to$ `'Bangladesh'`) via `DocumentHelper::resolveCountryName()`, strictly eliminating hardcoded `'US'` fallbacks.
9. **PDF Naming & Byte-Parity Rules Documented**:
   - Recorded in `docs/01_PROJECT_OVERVIEW.md` (Invariant 2), `docs/08_ORDERS_CHECKOUT_AND_ORDER_LIFECYCLE.md`, `docs/16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md` (Rule ORDER-002), and `docs/21_GLOSSARY_AND_ARCHITECTURAL_DECISIONS.md` (ADR-008).
   - Canonical filename structure: `AYC_Proforma_Invoice_{orderNumber}.pdf`.
   - 100% SHA-256 byte parity between browser downloads and transactional email attachments.
10. **Backup & Restoration Runbooks Referenced**:
    - Recorded in `docs/17_DEPLOYMENT_RELEASE_AND_OPERATIONS.md` (Section 5.3).
    - Tooling references: `scripts/backup/ayaan-backup.sh`, `ayaan-restore-test.sh`, and `/var/backups/ayaan`.
    - Explicit reminder: CI/CD deployment jobs do not execute `pg_dump`; operator must verify external backup manifest existence prior to release.

---

## 5. VPS Pre-Deployment Backup Verification

Before authorizing the release, an on-demand pre-flight backup was executed directly on the VPS via `/usr/local/bin/ayaan-backup.sh`:

```text
[2026-11-10 13:12:20 UTC] Starting Ayaan Clothing Production Backup (v1.1.0)
[2026-11-10 13:12:20 UTC] Timestamp: 2026-11-10_13-12-20
[2026-11-10 13:12:20 UTC] Disk space check passed (26989MB available).
[2026-11-10 13:12:20 UTC] Starting PostgreSQL database backup...
[2026-11-10 13:12:20 UTC] PostgreSQL backup verified: size=862122B, sha256=47bda19aae616c9f6e6ad1d520d36210c86980bfdab2176ce3004de866b354ac
[2026-11-10 13:12:31 UTC] Media backup verified: size=254860756B, files=1666, sha256=cf39151d72697819edeccb2510930ce9ff448e9a3cf72d850439fcd61f4ea567
[2026-11-10 13:12:31 UTC] Configuration backup verified: size=30979B, sha256=dacb92c240f41354faff02379acaf6f1ea403620b781e4d3656fa852f8303387
[2026-11-10 13:12:31 UTC] Manifest generated at: /var/backups/ayaan/manifests/backup_2026-11-10_13-12-20.manifest
[2026-11-10 13:12:32 UTC] Backup completed successfully in 11 seconds.
```

### Backup Artifact Verification

| Backup Component | File Path on VPS | File Size | Verification Method | Result |
|---|---|:---:|:---:|:---:|
| **Manifest** | `/var/backups/ayaan/manifests/backup_2026-11-10_13-12-20.manifest` | `1.1 KB` | Shell audit | `BACKUP_STATUS=SUCCESS` |
| **PostgreSQL 16 Dump** | `/var/backups/ayaan/database/ayaan_production_2026-11-10_13-12-20.dump` | `862,122 bytes` | `sudo pg_restore -l` | 654 TOC entries, format CUSTOM, gzip verified |
| **PostgreSQL Globals** | `/var/backups/ayaan/database/ayaan_globals_2026-11-10_13-12-20.sql` | `799 bytes` | SHA-256 match | Roles & permissions preserved |
| **Persistent Media** | `/var/backups/ayaan/media/ayaan_media_2026-11-10_13-12-20.tar.gz` | `254.8 MB` | `sudo tar -tzf` | 1,666 media assets verified intact |
| **Host Configuration** | `/var/backups/ayaan/config/ayaan_config_2026-11-10_13-12-20.tar.gz` | `30,979 bytes` | `sudo tar -tzf` | Nginx, PM2, Supervisor, and env snapshots verified |

---

## 6. CI/CD Deployment Workflow Execution

- **Deployment Workflow**: [Production VPS CI/CD Deployment — Run #42823252428](https://github.com/ayaanclproject26-max/ayaan/actions/runs/42823252428)
- **Event**: `workflow_dispatch` on `refs/heads/main`
- **Inputs**:
  - `enable_deployment`: `true`
  - `run_migrations`: `false`
  - `target_commit`: `b42119b03c95e24d4e5fc92e7cfd2eb751be747e`
- **Total Execution Time**: 8m 10s

### Pipeline Job Summary

| Job | Job ID | Duration | Status | Notes |
|---|---|:---:|:---:|---|
| **Frontend Validation & Test Suite** | `129853869905` | 2m 15s | **PASSED** | Next.js build clean, TypeScript zero errors, sorting & coupon suites passed |
| **Backend Validation & Test Suite** | `129853869293` | 2m 57s | **PASSED** | PHP 8.4 & PostgreSQL 16 container, 11 backend test suites passed (all 90 tests) |
| **Full-Stack E2E Browser Verification** | `129855405343` | 2m 24s | **PASSED** | 42 real daemon Puppeteer scenarios executed without regression |
| **Production VPS Deployment** | `129856603641` | 2m 57s | **PASSED** | Staged script verified, candidate release compiled, atomic symlink swap, live runtime adopted |

---

## 7. VPS Runtime State & Release Inspection

Audited via SSH on `200.97.169.230`:

```text
=== CURRENT SYMLINK ===
lrwxrwxrwx 1 ayaan ayaan 55 Nov 10 13:25 /var/www/ayaan/current -> /var/www/ayaan/releases/release_20261110_132358_b42119b

=== RELEASE MARKERS ===
Active Release (CURRENT_RELEASE):   release_20261110_132358_b42119b
Previous Release (PREVIOUS_RELEASE): release_20261110_112607_5a36e45

=== PM2 STATUS ===
ayaan-customer status: online cwd: /var/www/ayaan/current (Port 3000)
ayaan-admin    status: online cwd: /var/www/ayaan/current (Port 3001)

=== SUPERVISOR WORKER ===
ayaan-worker   RUNNING   pid 1696572, uptime 0:06:30
```

---

## 8. Live Production Health & Business Logic Verification

### 8.1 Public Health Endpoint Query

```http
GET https://ayaanclothing.com/api/v1/health HTTP/1.1
Host: ayaanclothing.com

HTTP/1.1 200 OK
Content-Type: application/json

{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "b42119b03c95e24d4e5fc92e7cfd2eb751be747e",
    "release_id": "release_20261110_132358_b42119b",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-10T13:39:15+00:00"
  }
}
```

### 8.2 Live Business Logic & Regression Re-Certification

Executed via `scripts/certify-commercial-documents-live-production.mjs` against active release `release_20261110_132358_b42119b`:

| # | Test Area | Target / Verification | Observed Result | Status |
| :-: | :--- | :--- | :--- | :---: |
| **1** | **API Health & Release** | `GET /api/v1/health` | HTTP 200 OK; Commit `b42119b03c95e24d4e5fc92e7cfd2eb751be747e`; Release `release_20261110_132358_b42119b` | **PASS** |
| **2** | **Reference Order Totals** | `POST /api/v1/coupons/validate` (BULK100 on $4,900.00) | Subtotal: $4,900.00; Discount: -$245.00; Net: $4,655.00; Tax: $232.75; Shipping: Excluded; Total Payable: **$4,887.75** | **PASS** |
| **3** | **PI 7-Day Validity** | Date math & layout fingerprint | Issued: `2026-11-10`; Valid Until: `2026-11-17` (+7 days); Version: `v12.0_pi_7_day_validity_totals_reconciled` | **PASS** |
| **4** | **Consignee Country** | Code resolution | `'BD'` $\to$ `'Bangladesh'`; `'US'` $\to$ `'United States'`; `'GB'` $\to$ `'United Kingdom'` (zero `'US'` fallback) | **PASS** |
| **5** | **Canonical PDF Filename** | Name format generator | `AYC_Proforma_Invoice_ORD-20261110-884920.pdf` (redundant `PI_` prefix eradicated) | **PASS** |
| **6** | **Per-Piece Commission** | Manager commission accounting | 2,600 pieces $\times$ $0.0010/piece = **$2.60** (4-decimal precision intact) | **PASS** |
| **7** | **Storefront Web UI** | Browser `GET /` | HTTP 200 OK; "Ayaan Clothing \| Garment Manufacturer & Exporter in Bangladesh" | **PASS** |
| **8** | **Admin Workspace Web UI** | Browser `GET /ayc` | HTTP 200 OK; "AYC Admin \| Management Portal \| Ayaan Clothing" | **PASS** |

---

## 9. Security Gate Restoration

Following deployment verification, the repository variable was restored to the safe closed state:

```bash
$ gh variable list
NAME                          VALUE  UPDATED
ENABLE_PRODUCTION_DEPLOYMENT  false  less than a minute ago
ENABLE_PRODUCTION_MIGRATIONS  true   about 9 days ago
```

- **`ENABLE_PRODUCTION_DEPLOYMENT=false`** is confirmed active.
- Unintentional pushes or automated jobs cannot trigger VPS deployments without explicit administrative approval.

---

## 10. Remaining Differences & Final Certification

- **Local Device vs. GitHub `main`**: 0 commits ahead, 0 commits behind (100% SHA Parity).
- **GitHub `main` vs. GitHub `backend-development`**: 0 commits ahead, 0 commits behind (100% SHA Parity).
- **GitHub `main` vs. VPS Live Runtime**: 0 commits difference (`b42119b03c95e24d4e5fc92e7cfd2eb751be747e`).
- **Unresolved Inconsistencies**: **NONE**.

### Authoritative Classification:
# **100% SYNCHRONIZED ACROSS DEVICE, GITHUB AND VPS**

