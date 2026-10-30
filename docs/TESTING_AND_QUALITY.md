# Testing & Quality Assurance Reference — AYAAN CLOTHING (AYC)

> [!NOTE]
> **Canonical Notice**:
> This document provides an integrated technical and historical reference for platform testing strategies, specialized automation scripts, and regression verification protocols. For active test suite inventories, CI/CD pipeline definitions, and execution commands, consult **[docs/TESTING.md](TESTING.md)**.

---

## 1. Quality Engineering Standards

The AYC platform manages international export transactions, wholesale volume calculations, and warehouse inventory. Software defects can directly disrupt factory production schedules, lead to inventory overselling, or violate international trade documentation standards.

Quality assurance enforces a strict gate: **Zero errors across static typing, linting, unit test suites, regression suites, and production release gates.**

```mermaid
flowchart LR
    Commit[Developer Commit] --> Lint[ESLint & Static Typing]
    Lint --> UnitTests[Frontend Jest & Backend PHPUnit]
    UnitTests --> Build[Next.js Production Build]
    Build --> ReleaseGate[Release Gate Script: verify-deployment-release-gate.mjs]
    ReleaseGate --> StorefrontReg[Storefront Regression Probes]
    StorefrontReg --> ProductionDeploy[Atomic Symlink Swap]
```

---

## 2. Specialized Automation & Verification Scripts

The repository includes dedicated Node.js and TypeScript automation scripts under `scripts/` designed for rapid validation:

| Script Name | Purpose & Verified Invariants | Execution Command |
| :--- | :--- | :--- |
| **`verify-deployment-release-gate.mjs`** | **Mandatory Pre/Post-Activation Gate**: Verifies live PM2 process states, `/api/v1/health` (PostgreSQL + Redis), core HTML routes, and probes 100% of compiled static chunks over HTTP without 404s. | `node scripts/verify-deployment-release-gate.mjs` |
| **`run-storefront-regression.mjs`** | Probes catalog listing, search typeahead, real product detail pages, and health check endpoints. | `node scripts/run-storefront-regression.mjs` |
| **`verify-offer-sheet-pdf.mjs`** | Validates Offer Sheet PDF generation, confirming only authentic product data renders with zero placeholder fabrication. | `node scripts/verify-offer-sheet-pdf.mjs` |
| **`verify-pi-and-offer-sheet-non-overlap.ts`** | Header collision test verifying that exporter credentials and invoice titles do not visually overlap on A4 print viewports. | `npx tsx scripts/verify-pi-and-offer-sheet-non-overlap.ts` |
| **`admin-proxy.js`** | Administrative proxy daemon injecting `X-Admin-App: true` header to separate customer and admin traffic. | `node scripts/admin-proxy.js` |

---

## 3. Regression Prevention Invariants

1. **Catalog Manual Sequence**: Reordering products via the admin Three-Dot Menu (`POST /api/v1/admin/products/reorder`) must preserve the exact sequence across the admin Products page and public storefront Featured Products section without altering product business data.
2. **Serial Number Uniformity**: Product serial numbers must render continuous natural numbers (`1, 2, 3...`) reflecting manual catalog order across search, filters, pagination, and page refreshes.
3. **Email Verification Gate**: Unverified customers cannot place storefront orders (`HTTP 403 EMAIL_VERIFICATION_REQUIRED`). Checkout modal must never automatically dispatch verification emails.
4. **Offer Sheet Byte Parity**: Product Offer Sheets strictly download the canonical, pre-generated backend PDF. Client-side jsPDF fallback is eliminated for Offer Sheets to ensure 100% byte parity.
5. **Atomic Stock Decrement**: Physical stock is decremented only upon administrative payment approval or immediately during showroom POS sales.

---

## 4. Cross-Reference Index

- **Testing Guide**: [docs/TESTING.md](TESTING.md)
- **Deployment Pipeline**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **CI/CD Architecture**: [docs/deployment/github-actions-vps-cicd.md](deployment/github-actions-vps-cicd.md)
- **Local Development**: [docs/LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md)
