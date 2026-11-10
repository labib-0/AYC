# 01 — Project Overview

## 1. Executive Summary & Brand Identity

**AYAAN CLOTHING (AYC)** is an enterprise-grade, B2B wholesale apparel manufacturing, sourcing, and export commerce platform headquartered in Dhaka, Bangladesh. The company specializes in ready-made garments (RMG), knitwear, woven apparel, and denim production for international fashion brands, global retail chains, boutique buyers, and wholesale distributors across North America, Europe, the Middle East, and Oceania.

The software platform replaces fragmented spreadsheet workflows, manual WhatsApp negotiations, and disconnected enterprise software with a unified, high-performance digital commerce system. It orchestrates:
- Real-time wholesale inventory tracking and low-stock alerts across physical warehouses.
- Multi-tier wholesale volume pricing, case pack / carton assortment specifications, and minimum order quantity (MOQ) gating.
- Dynamic Request for Quotation (RFQ) bidding and formal commercial quotation negotiations.
- Automated generation, disk-level caching, and cryptographic SHA-256 byte-parity merging of export commercial documents:
  - Canonical Product Offer Sheets (pre-generated PDF specification sheets $\le 1.5$ MB).
  - Order Proforma Invoices (PI) with international banking coordinates and SWIFT wire instructions.
  - Commercial Invoices and Packing Lists.
- Physical showroom and trade-fair Point of Sale (POS) operations with split tenders, bank transfer tracking, and receipt generation.
- A decoupled, high-performance Next.js 16 public storefront with dynamic search, brand catalogs, category navigation, and landing-page CMS builders.
- High-assurance regional access controls (strict Bangladesh visitor geo-blocking with an automatic, cryptographically secured administrative preview grant).
- A sales manager coupon attribution and commission accounting engine supporting flat order and global per-piece commission rates.

```mermaid
flowchart TD
    subgraph InternationalBuyers["Global B2B Wholesale Buyers"]
        BuyerStorefront["Next.js Public Storefront<br/>(Catalog, Search, Wishlist)"]
        BuyerAuth["Verified Customer Portal<br/>(Orders, Invoices, RFQs)"]
        BuyerCheckout["Commercial Order Checkout<br/>(MOQ, Cartons, Swifts)"]
    end

    subgraph CorePlatform["AYC Core Enterprise Architecture"]
        ReverseProxy["Edge Nginx Reverse Proxy & GeoIP Gateway<br/>(Port 443 / SSL)"]
        NextGateway["Next.js 16 App Router & Proxy Server<br/>(Node 20 / Port 3000 & 3001)"]
        LaravelBackend["Laravel 13 Core REST API<br/>(PHP 8.4-FPM / Port 8000)"]
    end

    subgraph StorageData["Persistence & Queue Infrastructure"]
        PostgresDB[("PostgreSQL 16 Engine<br/>ayaan_production")]
        RedisCache[("Redis 7.x In-Memory Store<br/>DB 0: Cache / DB 1: Queues")]
        SharedStorage["Persistent Storage Disk<br/>/var/www/ayaan/shared"]
    end

    BuyerStorefront --> ReverseProxy
    BuyerAuth --> ReverseProxy
    BuyerCheckout --> ReverseProxy
    ReverseProxy --> NextGateway
    NextGateway --> LaravelBackend
    LaravelBackend --> PostgresDB
    LaravelBackend --> RedisCache
    LaravelBackend --> SharedStorage
```

---

## 2. Business Model & Value Proposition

### 2.1 Wholesale Commerce Model
Unlike standard B2C retail e-commerce, AYC operates strictly on wholesale, high-volume commercial rules:
1. **Tiered Volume Pricing**: Every product defines multiple quantity tiers (Wholesale Tier 1, MOQ Tier 2, Bulk Volume Tier 3, and Full Stock clearance pricing). Pricing is dynamic based on purchased unit volume.
2. **Package Assortment & Carton Logistics**: Items are sold as individual pieces, pre-packed assortment packs (blister packs / bundles), and master export shipping cartons. Cubic meters (CBM) and gross kilograms are dynamically computed at checkout.
3. **Minimum Order Quantity (MOQ)**: Orders cannot be submitted below designated product MOQ thresholds without administrative exemption.
4. **Offline Wire / TT Commercial Payments**: Global B2B export transactions settle via Telegraphic Transfer (T/T), SWIFT international bank wires, or confirmed Letters of Credit (L/C). The platform generates formal Proforma Invoices with designated banking details and verifies wire slip uploads.
5. **Physical POS Showroom Operations**: Dhaka trade fairs and physical factory showrooms record wholesale walk-in cash and immediate wire orders via an integrated admin POS interface.

### 2.2 Target Customer Profiles
- **International Apparel Retailers**: Brands sourcing off-the-shelf export overruns or factory production lots.
- **Wholesale Distributors & Importers**: Regional distributors purchasing master cartons and container loads.
- **Private Label Apparel Brands**: Buyers utilizing the RFQ module to request customized GSM, custom lab dips, specialized embroidery, and private brand labeling.
- **Showroom Walk-in Commercial Clients**: Domestic and regional buyers executing spot cash orders directly at physical facilities.

---

## 3. Platform Capabilities & Core Modules

The platform is organized into twelve primary business and operational domains:

| Module | Core Purpose | Primary Users |
|---|---|---|
| **Wholesale Catalog** | High-density product display, responsive galleries (4:5 ratio), search overlay, category rails, and brand showcases. | Public Visitors, Buyers |
| **Wholesale Cart & Checkout** | MOQ enforcement, package assortment breakdowns, country freight quotes, coupon discount validation. | Verified Wholesale Buyers |
| **Export Document Engine** | Canonical Offer Sheets, Proforma Invoices, Commercial Invoices, Packing Lists with SHA-256 byte parity. | Buyers, Export Managers, Admins |
| **Customer Portal** | Order tracking, payment receipt upload (WebP compression), quote review, address book, document archive. | Registered B2B Customers |
| **RFQ & Quotation Engine** | Custom apparel manufacturing inquiries, tech pack uploads, structured price bidding, quotation revisions. | Buyers, Sales Engineers, Admins |
| **Point of Sale (POS)** | Showroom barcode scanning, walk-in customer creation, cash/bank split tenders, instant invoice printing. | Cashiers, Showroom Staff, Admins |
| **Admin Operations** | Product master data, SKU auto-generation, serial ordering, warehouse stock adjustments, supplier bindings. | Catalog Admins, Inventory Officers |
| **Coupon & Sales Management**| Promotional codes, customer discount limits, sales manager ownership, flat and per-piece commission tracking. | Super Admins, Sales Managers |
| **Dynamic CMS & Forms** | Page builder for custom legal/content pages, hero banners, rich-text WYSIWYG, and dynamic CSR forms. | Content Editors, Admins |
| **Granular RBAC** | Role creation, permission assignments, admin activation/deactivation, audit logging. | Super Administrators |
| **Storefront Geo-Access Control**| Automatic GeoIP resolution, strict Bangladesh storefront restriction, fail-closed security proxies. | Infrastructure & Security |
| **Admin Storefront Preview** | Real-time storefront browsing for authenticated admins behind geo-blocking via cryptographically signed grants. | Internal Administrators |

---

## 4. User Roles & Operational Boundaries

```mermaid
flowchart LR
    subgraph ExternalUsers["External Users"]
        Anonymous["Anonymous Visitor<br/>(Browsing only)"]
        VerifiedCustomer["Verified B2B Customer<br/>(Full commerce access)"]
    end

    subgraph InternalUsers["Internal Staff (RBAC)"]
        SalesManager["Sales Manager<br/>(Assigned coupon tracking)"]
        CatalogAdmin["Catalog & Inventory Admin<br/>(Product & stock management)"]
        SuperAdmin["Super Administrator<br/>(Full platform control)"]
    end

    Anonymous -->|"Email Verification"| VerifiedCustomer
    SalesManager -->|"RBAC Scoped"| InternalUsers
    CatalogAdmin -->|"RBAC Scoped"| InternalUsers
    SuperAdmin -->|"Unrestricted"| InternalUsers
```

### 4.1 Anonymous Visitors
- Browse published products, categories, and brand landing pages.
- Access public CMS pages (Terms, Privacy, Compliance, FAQ).
- Submit custom RFQs with contact verification.
- **Boundary**: Cannot initiate cart checkout, generate formal Proforma Invoices, or view private wholesale clearance pricing without email verification. Visitors detected with Bangladesh IPs are redirected to a branded HTTP 403 restriction page.

### 4.2 Verified B2B Customers
- Verified wholesale buyers who have completed mandatory email verification (`email_verified_at != null`).
- Manage corporate address books, view order history, download Proforma Invoices and Offer Sheets.
- Upload wire transfer receipts (SWIFT copies) for commercial order confirmation.
- Review and accept customized sales quotations.

### 4.3 Sales Managers
- Internal account executives assigned to specific coupons via `coupon_admin_bindings`.
- Access the scoped `/ayc/coupon-sales` dashboard.
- Track real-time sales volume, qualifying order counts, and earned commissions (Flat or Per-Piece).
- **Boundary**: Strictly isolated from modifying other managers' coupons, global financial settings, or system administration panels.

### 4.4 Catalog & Operational Administrators
- Manage product specifications, bulk pricing tiers, package allocations, and physical inventory counts.
- Execute POS showroom orders and manage order fulfillment states.
- Respond to incoming RFQs and issue formal quotation revisions.

### 4.5 Super Administrators
- Unrestricted platform governance (`is_super_admin = true`).
- Manage administrator accounts, granular RBAC permissions, and system settings.
- Oversee bank wire coordinates, company credentials, WhatsApp business endpoints, and Nginx/GeoIP rules.
- View unredacted financial analytics, gross margins, and coupon commission liability reports.

---

## 5. System Invariants & Operational Constraints

The AYC platform enforces five unbendable architectural and operational invariants:

> [!IMPORTANT]
> **Invariant 1: Product Ordering & Serial Number Continuity**
> Products maintain a manual integer `sort_order` (`0, 1, 2...`). The admin catalog displays an explicit `Serial No.` column reflecting this order. Drag-and-drop or modal repositioning must preserve sequential ordering without duplicate ranks. Products marked `is_pinned = true` must strictly precede unpinned items, and the public storefront Featured Products section must mirror this sequence exactly without artificial displacement.

> [!IMPORTANT]
> **Invariant 2: Commercial Document SHA-256 Byte Parity**
> Pre-generated Product Offer Sheet PDFs, dynamic Proforma Invoices, and Commercial Invoices must maintain 100% byte parity. The exact PDF stream rendered or downloaded by the buyer in the browser must be bit-for-bit identical to the artifact attached to transactional order emails and stored on the immutable release disk.

> [!IMPORTANT]
> **Invariant 3: Mandatory Customer Identity Verification**
> Anonymous or unverified email accounts are strictly prohibited from completing checkout or generating binding commercial export orders. The middleware `EnsureEmailIsVerified` guards commercial checkout. Google OAuth (Socialite) is strictly isolated to customer accounts and can never grant administrative role privileges.

> [!IMPORTANT]
> **Invariant 4: Fail-Closed Regional Access Control**
> Visitors detected from Bangladesh are blocked from accessing the public storefront (`HTTP 403 GEO_BLOCKED_BANGLADESH`). Authenticated administrators bypass this restriction via cryptographically verified server-side grants (`ayc_admin_preview`), but customer mutations (cart additions, checkout, order generation) remain strictly blocked fail-closed under all circumstances from restricted regions.

> [!IMPORTANT]
> **Invariant 5: Single-Pointer Shared-Release Deployment Model**
> The production platform resides on an isolated Hostinger VPS (`200.97.169.230`) under `/var/www/ayaan`. The active release is pointed to by atomic symlink `/var/www/ayaan/current -> /var/www/ayaan/releases/release_<timestamp>_<sha>`. Both frontend and backend reside inside the **same immutable release directory** to guarantee SHA parity. Persistent assets, uploads, and `.env` files reside in `/var/www/ayaan/shared/` and are symlinked into active releases. Direct mutation of files in `/current` or `/releases` is strictly prohibited.

---

## 6. Implementation Status Matrix

| Domain / Feature | Status | Implementation Details |
|---|:---:|---|
| Public Storefront & PDP | **Implemented** | Next.js 16.3.2 App Router, Tailwind CSS, 4:5 aspect ratio galleries, responsive navigation. |
| Wholesale Cart & Checkout | **Implemented** | Client/server price validation, volume discount calculations, shipping fee estimators. |
| Customer Discount System | **Implemented** | Percentage (%) and Flat Amount ($) discounts with minimum spend and maximum caps. |
| Manager Commission Engine | **Implemented** | Flat Commission per Order and Per-Piece Commission ($/pc across total order pieces). |
| Export Commercial Documents | **Implemented** | Dompdf, PdfMergerService, pre-generated Offer Sheet disk caching, Proforma Invoices. |
| Physical POS Terminal | **Implemented** | Barcode scanning, walk-in customer creation, split tenders, WebP wire slip attachments. |
| Granular RBAC System | **Implemented** | Database roles & permissions, dynamic permission gate middleware, scoped views. |
| Dynamic CMS & Forms | **Implemented** | Hero banner rich-text editor, dynamic page slugs, anti-spam form submissions inbox. |
| Bangladesh Geo-Blocking | **Implemented** | GeoIP database resolution, Next.js reverse proxy fail-closed security, custom 403 page. |
| Admin Storefront Preview | **Implemented** | HttpOnly cookie grant (`ayc_admin_preview`), Redis 30m sliding TTL, Sanctum token binding. |
| Automated CI/CD Pipeline | **Implemented** | GitHub Actions 3-tier validation (PHPUnit, TypeScript, 42-scenario Puppeteer E2E). |
| Production VPS Hosting | **Implemented** | Hostinger VPS `200.97.169.230`, Nginx, PHP-FPM 8.4, PM2, PostgreSQL 16, Redis 7. |
| Admin Page Builder / CMS | **Excluded** | Unapproved future initiative. Explicitly bounded out of scope per `AGENTS.md`. |

---

## 7. Business Terminology

- **MOQ (Minimum Order Quantity)**: The lowest number of units a buyer must order for a specific style or product.
- **Pre-pack / Assortment Pack**: A fixed combination of sizes and colors packaged together by the factory (e.g., 2S, 4M, 4L, 2XL = 12-piece pack).
- **Master Carton**: The corrugated shipping container enclosing a specified quantity of pre-packs for export freight.
- **CBM (Cubic Meter)**: Metric unit of shipping volume used to compute air and ocean freight rates:
  $$\text{CBM} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{1,000,000}$$
- **Proforma Invoice (PI)**: An official pre-shipment invoice sent to buyers to secure customs clearance and international bank telegraphic transfers.
- **Offer Sheet**: A canonical PDF brochure outlining technical apparel specifications, fabric composition, GSM, available colors, and wholesale price breaks.
- **SWIFT / TT**: Society for Worldwide Interbank Financial Telecommunication wire transfer, the primary settlement method for AYC wholesale orders.
