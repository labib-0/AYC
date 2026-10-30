# AYAAN CLOTHING (AYC) — System Overview

**Document Purpose**: High-level architectural overview of the AYAAN CLOTHING (AYC) digital commerce and manufacturing platform, business model, operational scopes, user journeys, catalog sequencing, and core technological capabilities.
**Audience**: Product Managers, Software Engineers, Enterprise Partners, Technical Auditors, and AI Coding Agents.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230` (`srv2010990`), Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Business Context & Operational Domain

AYAAN CLOTHING (AYC) is an enterprise digital commerce and apparel manufacturing platform operating out of Dhaka, Bangladesh, serving international garment buyers, wholesale distributors, retail brand chains, and corporate importers across Europe, North America, the Middle East, and Asia.

The platform bridges ready-stock export wholesale, bespoke manufacturing negotiations, physical factory showroom ordering, and legal international trade documentation into a cohesive, high-performance technological platform:

```mermaid
graph TD
    AYC["AYAAN CLOTHING Enterprise Platform"]

    AYC --> Channel1["Ready-Stock Wholesale Commerce<br/>Sequential Catalog, Serial Numbers, 3-Tier Pricing, MOQ Assortments"]
    AYC --> Channel2["Custom Manufacturing RFQ Pipeline<br/>Tech-pack Uploads, Multi-round Negotiations, Custom Quotations"]
    AYC --> Channel3["Authoritative Export Trade Documents<br/>Pre-generated Offer Sheets, Proforma Invoices, Packing Lists"]
    AYC --> Channel4["Factory Showroom Point-of-Sale (POS)<br/>Barcode Scanning, Walk-in Accounts, Cash/Wire, Thermal Receipts"]
    AYC --> Channel5["Automated CI/CD & Deployment Engine<br/>GitHub Actions, Single-Pointer Releases, Worker Heartbeats"]
```

### The Four Core Commercial Pillars:
1. **Ready-Stock Export Wholesale**: Immediate purchase and dispatch of bulk ready-made garments (RMG) categorized across Men's, Women's, Boys', Girls', and Unisex apparel. Items are governed by strict Minimum Order Quantities (MOQ), package assortment ratios, and sequential manual catalog ordering with an explicit `Serial No.` column (`1, 2, 3...`).
2. **Custom Manufacturing Request for Quotation (RFQ)**: Direct negotiation pipeline for bespoke apparel production runs where international buyers submit tech-packs (up to 20 MB), fabric compositions, target quantities, and custom labeling requirements.
3. **Official Commercial Trade Document Issuance**: Automated generation, compression, and delivery of authoritative international trade documents complying with global export standards (Product Offer Sheets, Proforma Invoices, Commercial Invoices, Packing Lists).
4. **Physical Factory Showroom Point-of-Sale (POS)**: In-person wholesale ordering terminal at factory showrooms supporting hardware barcode scanning, synthetic walk-in customer accounts, cash/wire payments, coupon applications, and direct inventory depletion.

---

## 2. Core User Personas & System Journeys

### A. International Wholesale Buyer (Customer)
* **Discovery & Selection**: Browses published catalog items, searches by title or SKU, and filters by category, brand, fabric, and availability (Ready Stock vs. Pre-Order).
* **Deterministic Catalog Sequence**: Views products in the authoritative manual sequence curated by factory merchandisers, with storefront Featured Products strictly following the admin manual sequence (`sort_order ASC`).
* **Tiered Wholesale Pricing**: Selects pricing modes based on order volume:
  - *Tier 1*: MOQ baseline wholesale price.
  - *Tier 2*: Mid-tier volume discount (typically 500+ units).
  - *Tier 3*: High-volume container pricing (1000+ units).
* **Account Registration**: Registers with email/password or Google OAuth (Socialite).
* **Mandatory Email Verification Gate**: Before placing any commercial order, the buyer must verify their email address via AYC's cryptographic challenge link (SHA-256 hashed token, 24-hour expiration window).
* **Checkout & Order Placement**: Submits commercial shipping details, chooses freight methods, and completes checkout under client-supplied idempotency protection (`uuid`).
* **Instant Document Retrieval**: Immediately downloads official Proforma Invoices (PI) and merged Product Offer Sheets directly from the Order Placed confirmation modal or Customer Documents portal.
* **Payment Submission**: Conducts international wire transfer (SWIFT/TT) to the export banking coordinates provided in the PI and uploads proof of remittance via the order tracking portal.

### B. Enterprise Apparel Importer (RFQ Negotiator)
* **Custom Inquiries**: Submits comprehensive RFQ forms detailing required GSM, fabric composition, custom stitching, target delivery dates, and size breakdown tables with attached PDF/ZIP tech-packs up to 20 MB.
* **Quote Iteration**: Reviews itemized supplier quotations generated by the administrative merchandising team, responds with amendments, and accepts quotes.
* **Order Transition**: Upon quote acceptance, converts the quotation directly into a confirmed commercial order.

### C. Factory Merchandiser & Administrator
* **Catalog Management**: Creates and publishes product profiles, uploads high-resolution media galleries, defines 3-tier pricing curves, and configures ratio package assortments.
* **Position-Based Sorting & Serial Numbers**:
  - Uses the admin Products page to visually inspect products ordered by manual sequence, indexed by an explicit `Serial No.` column (`1, 2, 3...`).
  - Repositions products using drag-and-drop handles or the dedicated three-dot menu **Sort** modal for precise numeric landing.
  - Configures pinned products (`is_pinned = true`), with server-side invariants guaranteeing pinned items precede unpinned items without displacing relative ordering.
* **Automatic PDF Pre-Generation**: Catalog publishing dispatches asynchronous queue jobs that render, compress, and cache 2–3-page product Offer Sheets ($\le 1.5$ MB target, 2.0 MB hard limit).
* **Order Audit & Payment Verification**: Inspects uploaded customer wire receipts, verifies bank deposits against the export accounting ledger, transitions order status to confirmed, and releases shipment dispatch events.
* **RFQ Quoting**: Constructs official quotations with component-level pricing breakdowns and exporter commitments.

### D. Factory Showroom Sales Operator (POS)
* **Terminal Operation**: Operates the high-speed `/ayc/pos` terminal using hardware barcode scanners.
* **Walk-In Customer Creation**: Automatically generates lightweight synthetic customer profiles for in-person wholesale buyers.
* **Real-Time Stock Depletion**: Adjusts warehouse inventory balances atomically upon checkout.
* **Commercial Documentation**: Prints on-demand commercial receipts and export invoices.

---

## 3. Technology Blueprint & Operational Roles

| Layer | Selected Technology | Operational Role & Characteristics |
| :--- | :--- | :--- |
| **Storefront & Admin UI** | Next.js 16.3.2 (Turbopack App Router), React 19.2.8, TypeScript | Server-Side Rendering (SSR), Static Site Generation (SSG), and client interactions. Managed under PM2 (`ayaan-customer`: port 3000, `ayaan-admin`: port 3001). |
| **Design System** | Tailwind CSS 4.3.3, Lucide React | Curated high-contrast design token system (`bg-card`, `bg-secondary`, `text-primary`, `border-border`) optimized for dark/light themes and international enterprise usability. Native browser translation compatibility (internal translation scripts removed). |
| **Backend REST API** | Laravel 13.x Core, PHP 8.4 | Enterprise domain service layers, Sanctum token authentication, form request validation, Eloquent ORM, and artisan commands. Runs on PHP 8.4-FPM Unix sockets. |
| **Relational Database** | PostgreSQL 16 | ACID-compliant transactional persistence for orders, catalog `sort_order`, inventory balances, users, commercial document metadata, and RFQ negotiations. |
| **Cache & Asynchronous Queues** | Redis 7.x, Laravel Queue Worker | High-speed cache for catalog statistics, session tokens, worker heartbeats (DB 0), and async job queues (DB 1, `ayaan-worker` managed by Supervisor). |
| **PDF Generation Engine** | Dompdf 3.1.6, Intervention Image 4.3, Custom Pure PHP Merger | Pre-generates compressed product Offer Sheets; merges multi-product order PDFs natively without external binary dependencies. |
| **Reverse Proxy & Web Server** | Nginx 1.24+ | Dual vhost TLS termination (Let's Encrypt SSL), gzip compression, HTTP/2, client upload routing, and multi-tier IP rate limiting. |
| **Host Infrastructure** | Hostinger VPS `srv2010990` (`200.97.169.230`) | Hardened Ubuntu 24.04.5 LTS server located in Mumbai, India. Single-pointer shared-release filesystem (`/var/www/ayaan/current -> releases/<id>`). |
| **CI/CD Pipeline** | GitHub Actions (`ayaanclproject26-max/ayaan`) | Automated testing and deployment on push to `main`; validation-only on `backend-development`. |

---

## 4. Key Architectural & Business Invariants

1. **Email Verification Before Ordering**: Unverified customer accounts cannot place orders or trigger checkout calculation mutations, regardless of authentication provider (Password or Google OAuth).
2. **Product Ordering Invariant**:
   - Pinned products (`is_pinned = true`) always occupy the top positions of the catalog.
   - Unpinned products maintain sequential `sort_order` without gaps or collisions.
   - Storefront featured products follow the admin catalog sequence (`sort_order ASC`) without pinned items artificially displacing earlier manual catalog entries.
3. **Canonical PDF Pre-Generation**: Catalog Offer Sheets are never rendered on the fly during customer requests if a valid, compressed artifact is cached on disk.
4. **Strict PDF Size Caps**: Every standard 2–3-page product Offer Sheet must target $\le 1.5$ MB and strictly respect a 2.0 MB hard limit.
5. **100% SHA-256 Byte Parity**: The PDF file downloaded by a customer in the portal and the file attached to their transactional confirmation email originate from the exact same disk artifact.
6. **Zero-Downtime Atomic Deployment**: Application releases use atomic symlink switching (`/var/www/ayaan/current`) and multi-gate health probes (PM2, PHP-FPM, `/api/v1/health`, worker heartbeats) to guarantee zero downtime and zero asset 404s for active users.

---

## 5. Related Architecture Documents

* **[`ARCHITECTURE.md`](ARCHITECTURE.md)**: Deep dive into network topology, process execution, and service boundaries.
* **[`APPLICATION_MODULES.md`](APPLICATION_MODULES.md)**: Exhaustive functional inventory of storefront and administrative modules.
* **[`PRODUCTS_AND_CATALOG.md`](PRODUCTS_AND_CATALOG.md)**: Product catalog lifecycle, 3-tier pricing, serial numbers, and position sorting.
* **[`ORDERS_AND_CHECKOUT.md`](ORDERS_AND_CHECKOUT.md)**: Order creation lifecycle and checkout pipeline.
* **[`PRODUCT_OFFER_SHEETS.md`](PRODUCT_OFFER_SHEETS.md)**: Canonical Offer Sheet pre-generation and merging architecture.
* **[`DEPLOYMENT.md`](DEPLOYMENT.md)**: Single-pointer zero-downtime deployment pipeline and safety test gates.
