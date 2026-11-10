# 21 — Glossary & Architectural Decision Records (ADRs)

## 1. Domain Glossary & Technical Terminology

| Term / Acronym | Domain | Technical / Business Definition |
|---|---|---|
| **ADR** | Architecture | Architectural Decision Record; structured documentation of architectural choices. |
| **B2B** | Business | Business-to-Business; wholesale commercial transactions between enterprises. |
| **CBM** | Logistics | Cubic Meter ($m^3$); volume measurement calculated as $\frac{L \times W \times H \text{ (cm)}}{1,000,000}$. |
| **Dompdf** | Technology | PHP-based HTML-to-PDF rendering engine used for Offer Sheets and Invoices. |
| **FCL** | Logistics | Full Container Load; ocean container dedicated to a single buyer. |
| **FOB** | Commercial | Free on Board; international Incoterm where seller clears goods for export at origin port. |
| **GSM** | Apparel | Grams per Square Meter; standard metric unit quantifying fabric weight and density. |
| **Incoterms** | Commercial | International Commercial Terms published by the International Chamber of Commerce. |
| **LCL** | Logistics | Less than Container Load; consolidated ocean freight sharing container space. |
| **Lax (SameSite)** | Security | Cookie attribute restricting cross-site transmission while allowing top-level navigation. |
| **MMDB** | Technology | MaxMind binary database format used for high-speed local GeoIP country lookups. |
| **MOQ** | Commercial | Minimum Order Quantity; lowest number of units a buyer must order for a style. |
| **ODM / OEM** | Apparel | Original Design / Equipment Manufacturer; custom apparel production from buyer tech packs. |
| **PDP** | Storefront | Product Detail Page; single style view at `/products/[slug]`. |
| **PI** | Commercial | Proforma Invoice; binding pre-shipment invoice with banking wire coordinates. |
| **PLP** | Storefront | Product Listing Page; catalog style browsing and search at `/products` or `/search`. |
| **POS** | Operations | Point of Sale; showroom register terminal at `/ayc/pos` for walk-in orders. |
| **RBAC** | Security | Role-Based Access Control; database-driven role and permission governance. |
| **RFQ** | Commercial | Request for Quotation; formal buyer inquiry for bespoke apparel manufacturing. |
| **RMG** | Apparel | Ready-Made Garments; mass-manufactured apparel industry sector of Bangladesh. |
| **Sanctum** | Technology | Laravel featherweight authentication library providing API bearer tokens. |
| **Sliding TTL** | Security | Time-To-Live window that extends on every active request (30 min for preview grants). |
| **SWIFT / TT** | Financial | Society for Worldwide Interbank Financial Telecommunication / Telegraphic Transfer wire. |
| **Tech Pack** | Apparel | Technical Package; blueprint containing garment measurements, grading, and trims. |
| **Turbopack** | Technology | High-performance Rust-based incremental bundler powering Next.js 16. |

---

## 2. Architectural Decision Records (ADRs)

### ADR-001: Decoupled Next.js 16 App Router Frontend + Laravel 13 Backend
- **Status**: Accepted & Active
- **Context**: The platform requires high-performance, SEO-optimized public catalog browsing worldwide alongside robust enterprise data modeling, complex financial transactions, and PDF compilation.
- **Decision**: Decouple the presentation tier (Next.js 16.3.2 standalone server via PM2 on port 3000) from the API engine (Laravel 13 on PHP 8.4-FPM on port 8000). Both communicate over localhost loopback FastCGI/HTTP.
- **Consequences**: Enables sub-second SSR catalog rendering and instant SEO revalidation while keeping business calculations and database integrity secured in Laravel.

---

### ADR-002: Single-Pointer Shared-Release Deployment Model
- **Status**: Accepted & Active
- **Context**: Independent deployments of frontend and backend risk commit SHA drift, broken API contracts, and partial failure states on the Hostinger VPS.
- **Decision**: Maintain both Next.js and Laravel within the **exact same immutable release directory** under `/var/www/ayaan/releases/release_<timestamp>_<sha>`, pointed to by an atomic symlink `/var/www/ayaan/current`. Shared data (storage, uploads, `.env`) is symlinked from `/var/www/ayaan/shared/`.
- **Consequences**: Guarantees 100% commit SHA parity across the entire stack. Atomic switchover enables instant, zero-downtime promotions and rollbacks.

---

### ADR-003: Redis Multi-Database Partitioning (DB 0: Cache, DB 1: Queues)
- **Status**: Accepted & Active
- **Context**: Mixing high-frequency cache invalidations with asynchronous background job processing risks key evictions, queue starvation, and accidental queue purges during cache flushes.
- **Decision**: Partition Redis into logical databases: DB 0 is reserved strictly for application caching, GeoIP cache, and admin preview grants; DB 1 is dedicated exclusively to Supervisor-managed job queues (`emails`, `default`, `documents`).
- **Consequences**: `php artisan cache:clear` can be executed safely on DB 0 without clearing or stalling active email and document dispatch queues in DB 1.

---

### ADR-004: Fail-Closed Regional Geo-Blocking (Bangladesh Visitors)
- **Status**: Accepted & Active
- **Context**: AYAAN CLOTHING is strictly an international wholesale exporter. Domestic retail inquiries from Bangladesh cause operational friction and misaligned consumer expectations.
- **Decision**: Restrict public storefront browsing from Bangladesh IPs using local MaxMind GeoIP2 resolution at the Nginx and Next.js proxy (`src/proxy.ts`) level. Untrusted client headers are stripped; missing IP headers fail closed with `HTTP 403 Forbidden` or `HTTP 503`.
- **Consequences**: Shields the platform from domestic retail traffic while keeping wholesale export routes open to international buyers.

---

### ADR-005: Cryptographic Server-Side Admin Storefront Preview Grant
- **Status**: Accepted & Active
- **Context**: Internal merchandisers and executives in Dhaka must inspect the live public storefront without disabling the global regional restriction.
- **Decision**: Authenticating as an active admin automatically issues a 256-bit CSPRNG grant token stored in an HttpOnly, Secure, SameSite=Lax cookie (`ayc_admin_preview`). The token's SHA-256 hash is stored in Redis DB 0 with a 30-minute sliding TTL, bound to the active Sanctum token. Customer mutations remain strictly blocked fail-closed from Bangladesh.
- **Consequences**: Enables seamless cross-tab browsing for administrators while maintaining ironclad mutation boundaries and automatic revocation on logout.

---

### ADR-006: Refined Manager Commission Engine (Flat & Per-Piece Only)
- **Status**: Accepted & Active (PR #23)
- **Context**: Percentage-based manager commissions produced financial ambiguity on mixed-product orders and risked negative gross margins on clearance lines.
- **Decision**: Deprecate percentage-based manager commission for all new coupons. Support exactly two calculation methods:
  1. **Flat Commission per Order**: Fixed amount credited once per qualifying order.
  2. **Per-Piece Commission**: Fixed dollar rate multiplied by total merchandise pieces across all line items in the order.
  Legacy percentage coupons are preserved read-only and require an explicit new monetary amount upon conversion.
- **Consequences**: Eliminates complex product-specific rate assignments while guaranteeing understandable, predictable sales compensation bounded by the net merchandise ceiling.

---

### ADR-007: Mandatory Email Verification for Commercial Wholesale Checkout
- **Status**: Accepted & Active
- **Context**: Unverified or throwaway accounts creating unpaid wholesale orders created inventory locks and triggered costly Proforma Invoice generation.
- **Decision**: Enforce `EnsureEmailIsVerified` middleware across all checkout and order placement endpoints. Google OAuth is restricted to customer accounts and auto-verifies email.
- **Consequences**: Ensures that every placed wholesale order corresponds to an authentic, contactable corporate buyer.

---

### ADR-008: Canonical Commercial Document Generation & SHA-256 Byte Parity
- **Status**: Accepted & Active
- **Context**: International export customs clearance and bank wire letters of credit require exact document consistency between what a buyer downloads and what the export office receives.
- **Decision**: Generate canonical Proforma Invoices and pre-generate Product Offer Sheets as immutable PDF artifacts on disk. The browser download stream and transactional email attachments must maintain 100% bit-for-bit SHA-256 byte parity.
- **Consequences**: Eliminates customs discrepancies, bank wire rejection, and redundant server-side PDF re-compilations.

---

### ADR-009: Strict 4:5 Aspect Ratio Standard for Product Photography
- **Status**: Accepted & Active
- **Context**: Inconsistent apparel photography ratios caused letterboxing, layout shifting, and broken image grids across mobile and desktop catalog views.
- **Decision**: Enforce a strict `4:5` vertical aspect ratio (`aspect-[4/5]`) across all product cards, gallery viewports, and lightboxes, supported by automated WebP compression pipelines.
- **Consequences**: Guarantees a polished, uniform catalog aesthetic optimized for mobile and desktop wholesale browsing.

---

### ADR-010: Native Bot Defense (Honeypot + Timed Cryptographic Tokens)
- **Status**: Accepted & Active
- **Context**: Third-party CAPTCHAs (reCAPTCHA, Turnstile) introduce tracking scripts, network dependencies, and international buyer friction.
- **Decision**: Implement `NativeBotProtectionService` utilizing dynamic cryptographic form tokens (`X-Form-Token`), hidden honeypot fields (`website_url_hp`), and a 1.0-second submission time floor.
- **Consequences**: Eliminates automated spam submissions and brute-force login attempts with zero third-party script overhead or buyer frustration.

---

### ADR-011: Strict Boundary Exclusion of Admin Page Builder / CMS
- **Status**: Accepted & Active (Bound per `AGENTS.md`)
- **Context**: Historical proposals suggested introducing a complex drag-and-drop page builder within the admin panel.
- **Decision**: The Admin Page Builder / CMS feature is an unapproved future initiative. Autonomous agents and developers are strictly forbidden from designing or implementing this feature.
- **Consequences**: Preserves engineering focus on core export commerce, inventory, order processing, and commercial document fulfillment.

---

## 3. Outstanding Architectural Items Requiring Project Owner Approval

The following items represent operational enhancements or business policy decisions currently flagged for review:

1. `[UNCONFIRMED — REQUIRES PROJECT OWNER DECISION]`: **Multi-Currency Storefront Display**: Whether the public storefront should offer live currency switching (EUR, GBP, AED, JPY) based on European Central Bank rates or maintain all base pricing strictly in USD.
2. `[UNCONFIRMED — REQUIRES PROJECT OWNER DECISION]`: **Automated Stock Restoration Expiration Window**: Currently, unpaid bank wire orders hold stock for 7 calendar days before cancellation. Merchandisers have requested reducing this window to 72 hours during peak holiday production cycles.
3. `[UNCONFIRMED — REQUIRES PROJECT OWNER DECISION]`: **Automated Freight API Rate Binding**: Whether Aramex and Akij freight rates should book live API consignments automatically upon wire verification or continue requiring manual logistics officer confirmation.
