# AYAAN CLOTHING (AYC) — Executive Project Overview

**Document Purpose**: High-level executive and technical overview of the AYAAN CLOTHING (AYC) enterprise apparel platform, business mission, core capabilities, technological stack, and architectural governance.
**Audience**: Executive Leadership, Product Managers, System Architects, Enterprise Partners, Technical Auditors, and New Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230` (`srv2010990`), Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Business Purpose & Mission

**AYAAN CLOTHING (AYC)** is a premier garment manufacturing, wholesale export, and commercial trading enterprise headquartered in Uttara, Dhaka, Bangladesh. The company specializes in supplying bulk ready-made garments (RMG), factory surplus stock lots, original brand overruns, and custom Original Equipment Manufacturing (OEM) production to international B2B wholesale buyers, boutique retail chains, and commercial importers worldwide.

The digital platform functions as an integrated **B2B Wholesale Portal, Export Document Generation Engine, Showroom Point-of-Sale (POS) System, and Automated Release Platform**. It bridges Bangladesh's world-class RMG manufacturing sector with commercial buyers across North America, Europe, the Middle East, and Asia.

```mermaid
graph TD
    subgraph GlobalB2BCommerce ["Global B2B Wholesale Commerce"]
        Buyers["International Apparel Importers<br/>(Retailers, Wholesalers, Distributors)"] -->|Browse & Purchase| Storefront["AYC Wholesale Storefront<br/>Sequential Catalog, Serial Numbers, 3-Tier Pricing"]
        Buyers -->|Submit Tech-Packs| RFQ["Custom Manufacturing Pipeline<br/>Multi-Round Negotiations & Quotes"]
        Buyers -->|Download Trade Bills| Docs["International Trade Documents<br/>Offer Sheets, Proforma Invoices (PI)"]
    end

    subgraph FactoryOperations ["Factory Showroom & Administrative Operations"]
        WalkIn["Showroom Wholesale Buyers"] -->|In-Person Purchase| POS["Showroom POS Terminal<br/>Barcode Scanner, Walk-In Accounts, Receipts"]
        Merchandisers["Factory Merchandisers & Admins"] -->|Curate Sequence & Review| AdminPortal["Admin Portal (/ayc)<br/>Position Sorting Modal, Order Audit, Payments"]
    end
```

---

## 2. Core Capabilities & Business Solutions

### A. Wholesale Catalog with Manual Position Sorting & Serial Numbers
* **Sequential Manual Catalog Order**: The platform implements full manual sequence control over the product catalog (`sort_order` integer).
* **Serial Number Indexing**: Merchandisers and buyers view an explicit `Serial No.` column (`1, 2, 3...`) reflecting manual position, maintaining correct ordering across search, brand/category filters, and pagination.
* **Dedicated Sort Modal**: Administrators reposition products by clicking **Sort** in the three-dot menu, entering a target numeric position, and triggering automated sequential shifting.
* **Pinned Hierarchy Invariant**: Products flagged as pinned (`is_pinned = true`) remain anchored at the top of the catalog without displacing relative manual order.
* **Storefront Featured Synchronization**: Storefront Featured Products strictly follow the admin catalog sequence (`sort_order ASC`).
* **3-Tier Volume Pricing**: Automatic unit price discounts applied at quantity thresholds (Tier 1: MOQ baseline, Tier 2: Mid-tier volume, Tier 3: Container export pricing).
* **Package Assortments**: Orders are fulfilled in pre-packed carton ratios (e.g., 30 pcs/carton with balanced size curves S:6, M:12, L:8, XL:4).

### B. International Export Documentation & Byte Parity
* **Canonical Product Offer Sheets**: 2–3-page product specification documents pre-generated, compressed ($\le 1.5$ MB target, 2.0 MB hard limit), and cached on disk. Multi-product order downloads merge these pre-generated PDFs using `PdfMergerService` in pure PHP.
* **Order-Specific Proforma Invoices (PI)**: Legally binding pre-shipment invoices required by international buyers for opening Letters of Credit (L/C) or sending wire transfers (TT), generated dynamically with international banking SWIFT coordinates.
* **100% SHA-256 Byte Parity**: The exact PDF artifact downloaded by a customer in the browser is identical to the file attached to their transactional confirmation email.

### C. Identity Verification & Checkout Gate
* **Cryptographic Email Verification**: SHA-256 hashed challenge tokens (24-hour expiration) enforced via backend middleware (`EnsureEmailIsVerified`).
* **Verified-Only Ordering**: Buyers cannot place commercial orders or generate proforma invoices without verifying their email address.
* **Google OAuth Isolation**: Socialite Google Sign-In is restricted to customer accounts and strictly isolated from administrative role privileges.

### D. Physical Factory Showroom Point-of-Sale (POS)
* **High-Speed Barcode Terminal**: Operates at `/ayc/pos` supporting hardware barcode scanners, synthetic walk-in customer creation, cash/wire/card payment recording, and instant thermal receipt printing.
* **Immediate Stock Depletion**: Adjusts warehouse inventory balances atomically upon checkout.

### E. Single-Pointer Zero-Downtime Deployment & CI/CD
* **Single-Pointer Shared-Release Layout**: Both frontend and backend reside inside timestamped immutable release directories (`/var/www/ayaan/releases/release_<timestamp>_<sha>`) activated simultaneously via `/var/www/ayaan/current`.
* **Tri-Tier CI/CD Architecture**:
  1. *GitHub Actions Validation (CI)*: Automated parallel jobs (`validate-frontend`, `validate-backend`) run on pushes to `main`, pushes to `backend-development`, and pull requests, validating Next.js builds, TypeScript, sorting suites, 55 deployment safety tests, and Laravel tests on PostgreSQL 16.
  2. *Vercel Decoupled Previews*: Decoupled frontend preview builds operate separately from the live production full-stack VPS.
  3. *Production VPS Deployment Gate*: Automated deployment to Hostinger VPS (`200.97.169.230`) runs on pushes to `main` **only** if both validation jobs pass AND the repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true` is set. When unset or false, deployment is safely skipped.
* **Branch Invariants**: `backend-development` and pull requests run validation only and never deploy to production. Manual deployment (`workflow_dispatch`) requires explicit parameter authorization (`enable_deployment: true`) targeting `main`.
* **Worker Observability**: Background queue workers log heartbeats in Redis every loop cycle; stale workers (>30s) trigger deployment release gate rejections.

---

## 3. Technology Stack & Operational Baseline

| Domain | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | Next.js (App Router, Turbopack) | `16.3.2` | Server-Side Rendering (SSR), Static Generation (SSG), and interactive UI |
| **UI Library & Language** | React, TypeScript | `19.2.8`, `5.x` (Strict) | Component architecture, state management, static type safety |
| **Styling & Icons** | Tailwind CSS, Lucide React | `4.3.3`, `1.33.0` | Token-based high-contrast B2B design system, responsive UI |
| **Backend Framework** | Laravel Core | `13.x` (`^13.17`) | REST API v1, Eloquent ORM, service layers, middleware pipeline |
| **Backend Runtime** | PHP CLI & PHP-FPM | `8.4.26` | High-performance opcode-cached execution engine |
| **Relational Database** | PostgreSQL | `16.x` | Transactional ACID persistence (`ayaan_production`), foreign keys, indexes |
| **In-Memory Cache & Queue**| Redis | `7.x` | DB 0: Application cache & worker heartbeats; DB 1: Queue jobs |
| **Process Supervision** | PM2, Supervisor | PM2 (User: `ayaan`), `4.2+` | PM2: `ayaan-customer` (3000), `ayaan-admin` (3001); Supervisor: `ayaan-worker` |
| **Web Server & Proxy** | Nginx | `1.24+` | TLS 1.3 termination, rate limiting, gzip compression, static file offload |
| **PDF Generation Engine** | Dompdf, Intervention Image, PdfMergerService | `3.1.6`, `4.3` | Pre-generation, image compression, and native pure PHP PDF merging |
| **CI/CD Platform** | GitHub Actions | Ubuntu Latest | Automated testing, linting, build validation, and SSH VPS deployment |
| **Hosting Infrastructure** | Hostinger VPS | Ubuntu 24.04.5 LTS | Isolated, hardened virtual private server (`200.97.169.230`) in Mumbai, India |

---

## 4. Architectural Invariants & Governance

1. **Authoritative Codebase Truth**: Active code, database migrations, and verified server state supersede any outdated notes or assumptions.
2. **Zero Credential Exposure**: Never commit or document real passwords, API secret keys, database credentials, or private SSH keys.
3. **Explicitly Excluded CMS Scope**: The Admin Page Builder / CMS feature is an unapproved future initiative. No specifications, schemas, or implementation work are authorized.
4. **Historical Provenance**: All QA reports and audit records are preserved permanently in `docs/qa/`.

---

## 5. Master Documentation Navigation

* **Master Documentation Index**: [`docs/README.md`](README.md)
* **Detailed Architecture**: [`docs/ARCHITECTURE.md`](ARCHITECTURE.md)
* **Codebase Walkthrough**: [`docs/CODEBASE_GUIDE.md`](CODEBASE_GUIDE.md)
* **Documentation Inventory**: [`docs/architecture/documentation-inventory.md`](architecture/documentation-inventory.md)
* **Deployment Guide**: [`docs/DEPLOYMENT.md`](DEPLOYMENT.md)
