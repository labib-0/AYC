# AYAAN CLOTHING (AYC) — Quality Assurance & Audit Archives Index

**Document Purpose**: Definitive registry and directory index of all 59 historical QA audit reports, verification dossiers, and test logs across the project history.
**Audience**: QA Engineers, Auditors, Systems Architects, Compliance Reviewers.
**Last Verified Date**: October 30, 2026
**Archive Policy**: Strictly historical and preserved. Historical QA files contain forensic test logs, screenshots, and defect remediation records that must never be deleted.

> [!NOTE]
> **Canonical Active Testing Documentation**:
> For active testing commands, testing pyramid architecture, CI/CD pipeline definitions, and test suites, consult **[docs/TESTING.md](../TESTING.md)** and **[docs/TESTING_AND_QUALITY.md](../TESTING_AND_QUALITY.md)**.
>
> **Excluded Feature Notice (Page Builder / CMS)**:
> Documents in this archive referencing the "Admin Page Builder" or "CMS" represent historical explorations only. The Page Builder / CMS feature is explicitly **excluded from active development**.

---

## 1. Archive Categorization Matrix

The 59 historical audit documents in `docs/qa/` are classified across the following primary functional domains:

```mermaid
mindmap
  root((Historical QA Archives))
    Offer Sheet & Commercial Docs
      Persistence Audits
      Pricing & Lifecycle Recovery
      Header & A4 Alignment
    Admin & Storefront Hotfixes
      Hotfixes #15-#22
      Hotfixes #23-#30
      Hotfixes #31-#38
      Customer Portal Fixes
    Responsive & Mobile Audits
      Live Storefront Audits
      POS Responsiveness
      Dropdown Viewport Bounds
    Security & Architecture
      RBAC Browser Audits
      Token Safety & SHA Reconciliation
      Language Switching Removal
    Historical Feature Explorations
      Page Builder CMS Audits
```

---

## 2. Master Archive Catalog

### A. Root QA Audits & Hotfix Reports
| Document Path | Audit Date | Topic / Scope | Preservation Note |
| :--- | :---: | :--- | :--- |
| `docs/qa/production-43-issue-audit-2026-10-29.md` | 2026-10-29 | Comprehensive 43-issue system audit across frontend, backend, and database | Authoritative audit baseline |
| `docs/qa/production-43-issue-repair-roadmap-2026-10-29.md` | 2026-10-29 | Remediation roadmap for 43 verified issues | Historical roadmap |
| `docs/qa/post-deployment-audit-token-safety-and-sha-reconciliation-2026-10-29.md` | 2026-10-29 | Release gate verification, SHA reconciliation, and token safety | Historical release audit |
| `docs/qa/offer-sheet-global-persistence-audit-2026-10-29.md` | 2026-10-29 | Product offer sheet persistence and template rendering audit | Core document audit |
| `docs/qa/offer-sheet-global-persistence-implementation-roadmap-2026-10-29.md` | 2026-10-29 | Offer sheet implementation milestones | Historical roadmap |
| `docs/qa/offer-sheet-pricing-and-lifecycle-production-recovery-2026-10-29.md` | 2026-10-29 | Volume pricing recovery in generated offer sheets | Pricing recovery log |
| `docs/qa/google-ads-conversion-tracking-audit-2026-10-28.md` | 2026-10-28 | Google Ads conversion script integration audit | Marketing tech audit |
| `docs/qa/prompt1-hotfix-wishlist-cart.md` | 2026-10-27 | Wishlist state persistence and cart badge refresh | Hotfix verification |
| `docs/qa/prompt3-viewport-aware-dropdown.md` | 2026-10-27 | Viewport-aware positioning for admin actions dropdown | UI hotfix verification |
| `docs/qa/prompt4-dashboard-pos-responsiveness.md` | 2026-10-27 | POS mobile responsiveness and touch interactions | POS UI verification |
| `docs/qa/remove-internal-language-switching.md` | 2026-10-27 | Removal of internal multi-language switcher | Architecture simplification |
| `docs/qa/admin-page-builder-cms-audit-2026-10-29.md` | 2026-10-29 | CMS Page Builder feature audit | **Excluded feature** (historical record) |
| `docs/qa/admin-page-builder-cms-final-read-only-verification-2026-10-29.md` | 2026-10-29 | CMS Page Builder read-only verification | **Excluded feature** (historical record) |
| `docs/qa/admin-page-builder-live-browser-e2e-2026-10-29.md` | 2026-10-29 | CMS Page Builder E2E browser tests | **Excluded feature** (historical record) |

### B. Admin UI Hotfixes Subdirectory (`docs/qa/admin-ui-hotfixes-2026-10-27/`)
Contains granular verification reports for admin interface hotfix cycles #15 through #22:
- `plan.md`: Master execution plan.
- Individual issue reports: `issue-15-*.md` through `issue-22-*.md` covering sidebar collapses, stock metrics, modal dismissal, dropdown positioning, and number spinner removals.

### C. Customer Portal Fixes Subdirectory (`docs/qa/customer-portal-fixes-2026-10-27/`)
Contains granular verification reports for customer portal hotfix cycles #23 through #30:
- `plan.md`: Execution plan.
- Individual issue reports: `issue-23-*.md` through `issue-30-*.md` covering order details UX, receipt upload UI, payment pending tiles, and document center redesigns.

### D. Storefront Hotfixes Subdirectory (`docs/qa/storefront-hotfix-2026-10-26/`)
Contains granular verification reports for storefront hotfix cycles #31 through #38:
- `plan.md`: Execution plan.
- Individual issue reports: `issue-31-*.md` through `issue-38-*.md` covering category tiles, search dropdowns, product card styling, and wishlist syncing.

### E. Responsive & Full Regression Subdirectories
- `docs/qa/live-storefront-responsive-audit-2026-10-28/`: Comprehensive cross-device viewport audit (mobile 375px, tablet 768px, desktop 1280px).
- `docs/qa/full-regression-audit-2026-10-28/`: End-to-end regression audit across catalog browsing, RFQ submission, checkout, and document generation.
- `docs/qa/admin-rbac-browser-audit/`: Live browser permission enforcement verification for admin user roles (`super_admin`, `catalog_manager`, `pos_cashier`).

---

## 3. Cross-Reference Index

- **Master Documentation Index**: [docs/README.md](../README.md)
- **Documentation Inventory**: [docs/architecture/documentation-inventory.md](../architecture/documentation-inventory.md)
- **Active Testing Architecture**: [docs/TESTING.md](../TESTING.md)
