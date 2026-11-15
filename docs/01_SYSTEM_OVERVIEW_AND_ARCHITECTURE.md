# 01 — System Overview & Architecture

- **Document Purpose**: Authoritative architectural blueprint, system topology, actor personas, core request lifecycles, and cross-tier data flows for the AYAAN CLOTHING (AYC) platform.
- **Audience**: Systems Architects, Lead Engineers, Operations Managers, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Prerequisites**: Understanding of decoupled Next.js + Laravel architectures, RESTful APIs, relational databases (PostgreSQL), and in-memory brokers (Redis).

---

## 1. Business Purpose & Domain Context

**AYAAN CLOTHING (AYC)** is an enterprise B2B wholesale apparel manufacturing, sourcing, and export commerce platform headquartered in Dhaka, Bangladesh. The company produces ready-made garments (RMG), knitwear, woven apparel, and denim for international retail chains, boutique apparel importers, and wholesale distributors in North America, Europe, Oceania, and the Middle East.

The software platform replaces manual spreadsheet pricing and fragmented messaging workflows with an integrated digital export engine. It orchestrates:
- Real-time wholesale inventory tracking across physical warehouse facilities.
- Multi-tier volume pricing, case pack / carton assortment specifications, and Minimum Order Quantity (MOQ) enforcement.
- Custom apparel Request for Quotation (RFQ) inquiries and formal commercial export quotations.
- Automated generation, disk-level caching, and cryptographic SHA-256 byte-parity merging of export commercial documents:
  - Canonical Product Offer Sheets (pre-generated PDF specification sheets $\le 1.5$ MB).
  - Order Proforma Invoices (PI) with factory SWIFT banking coordinates.
  - Customs Commercial Invoices (CI) with shipping settlement.
  - Ocean and air freight Packing Lists.
- Physical showroom and trade-fair Point of Sale (POS) operations with split tenders and instant stock deduction.
- A decoupled, high-performance Next.js 16 storefront with dynamic search, brand catalogs, category navigation, and landing-page CMS capabilities.
- High-assurance regional access controls (strict Bangladesh visitor geo-blocking with an automatic administrative preview grant).
- A sales representative commission accounting engine supporting flat order and global per-piece commission rates.

---

## 2. System Actors & Operational Roles

| Actor Role | Authentication / Entry Point | Primary System Capabilities |
| :--- | :--- | :--- |
| **Wholesale Buyer (Customer)** | Public Storefront (`/login`, `/signup`) via email/password or Google OAuth | Browses catalog, reviews tiered FOB pricing, downloads Offer Sheets, places orders, uploads wire transfer receipts, submits custom RFQs, tracks order consignments. |
| **Super Administrator** | Dedicated Admin Portal (`/ayc/login`) | Unrestricted operational authority. Manages roles/permissions, system settings, dynamic tax rates, cancels delivered orders with physical return receipt confirmation, audits logs. |
| **Sales Manager** | Dedicated Admin Portal (`/ayc/login`) | Manages inbound RFQs, prepares export quotations, converts quotes to orders, binds sales representative coupons, tracks piece-based sales commissions. |
| **Merchandiser** | Dedicated Admin Portal (`/ayc/login`) | Manages style catalog, size/color variant matrix, carton packaging profiles, MOQ tiers, hero carousels, and product sort order. |
| **Warehouse Manager** | Dedicated Admin Portal (`/ayc/login`) | Manages physical inventory stock, executes stock adjustments with audit reasons, manages warehouse locations, dispatches partial/full delivery consignments. |
| **Showroom Cashier (POS)** | Factory Showroom Terminal (`/ayc/pos`) | Rapid in-person order capture, barcode scanning, cash and card split tenders, instant invoice printing. |

---

## 3. High-Level Runtime Architecture

The platform operates a decoupled architecture hosted on a single Hostinger VPS (`200.97.169.230`) under an atomic single-pointer shared-release directory layout (`/var/www/ayaan/current -> releases/release_<ts>_<sha>`):

```mermaid
graph TD
    Client["Client Browser (Storefront Buyer / Admin Staff)"]

    subgraph EdgeLayer["Edge Reverse Proxy & Security Tier (Hostinger VPS)"]
        Nginx["Nginx 1.24+ Reverse Proxy (Port 443 / 80)<br/>TLS Termination & GeoIP2 MaxMind Module"]
    end

    subgraph AppTier["Application Server Tier"]
        AdminProxy["Admin Gateway Proxy (:3001)<br/>scripts/admin-proxy.js<br/>Injects x-ayc-admin-mode: 1"]
        NextServer["Next.js 16.3.2 App Router (:3000)<br/>PM2 Standalone Cluster<br/>Storefront & Admin UI"]
        LaravelApi["Laravel 13.x REST API Engine<br/>PHP 8.4-FPM Unix Domain Socket<br/>Routes: /api/v1/*"]
    end

    subgraph AsyncTier["Background Processing & Queues"]
        Supervisor["Supervisor Daemon Manager"]
        QueueWorker["Laravel Queue Workers (:default, :emails)<br/>php artisan queue:work redis"]
    end

    subgraph PersistenceTier["Persistence & Data Tier (Localhost Isolated)"]
        Postgres[("PostgreSQL 16 Database<br/>Port 5432: ayaan_production")]
        RedisDB0[("Redis 7.x DB 0<br/>Cache, Sessions, Grants")]
        RedisDB1[("Redis 7.x DB 1<br/>Asynchronous Job Queues")]
        SharedDisk["Shared Storage (/var/www/ayaan/shared)<br/>PDFs, Uploads, .env, GeoIP DB"]
    end

    Client -->|"HTTPS"| Nginx
    Nginx -->|"Proxy Pass /ayc/*"| AdminProxy
    AdminProxy -->|"Forward with Admin Headers"| NextServer
    Nginx -->|"Proxy Pass /*"| NextServer
    Nginx -->|"FastCGI Pass /api/*"| LaravelApi
    NextServer -->|"Internal SSR Loopback (:8000)"| LaravelApi
    LaravelApi -->|"SQL Queries"| Postgres
    LaravelApi -->|"Cache & Sessions"| RedisDB0
    LaravelApi -->|"Push Jobs"| RedisDB1
    Supervisor -->|"Manages"| QueueWorker
    QueueWorker -->|"Pop Jobs"| RedisDB1
    QueueWorker -->|"Read/Write Storage"| SharedDisk
```

---

## 4. Process, Daemon & Port Allocation Map

| Process / Daemon | Runtime / Manager | Bind Host / Port / Socket | Purpose |
| :--- | :--- | :--- | :--- |
| **Nginx Web Server** | `systemd` (`nginx.service`) | `0.0.0.0:80`, `0.0.0.0:443` | Edge TLS termination, HTTP/2 proxying, GeoIP2 country filtering, static asset caching. |
| **Next.js Storefront**| PM2 (`ayaan-storefront`) | `127.0.0.1:3000` | Server-Side Rendering (SSR) and client bundle serving for public storefront and admin pages. |
| **Admin Gateway Proxy**| PM2 (`ayaan-admin-proxy`) | `127.0.0.1:3001` | Express reverse proxy injecting `x-ayc-admin-mode: 1` and forwarding admin traffic to port 3000. |
| **Laravel REST API** | `systemd` (`php8.4-fpm.service`) | `unix:/run/php/php8.4-fpm.sock` | Backend API controller execution, Sanctum authentication, commercial business logic. |
| **PostgreSQL Database**| `systemd` (`postgresql.service`) | `127.0.0.1:5432` | Relational datastore (`ayaan_production`), foreign key constraints, JSONB snapshots. |
| **Redis Broker** | `systemd` (`redis-server.service`) | `127.0.0.1:6379` | In-memory key-value cache (DB 0) and queue broker (DB 1). |
| **Supervisor Workers**| `systemd` (`supervisor.service`) | Multi-process workers | Background queue workers running `php artisan queue:work redis --queue=default,emails`. |

---

## 5. Core Request & Event Execution Lifecycles

### 5.1 Public Storefront Browsing & Edge Geo-Blocking
1. Visitor issues `GET /products` or `GET /`.
2. Nginx reads the client IP address and queries the MaxMind binary database (`GeoLite2-Country.mmdb`).
3. If the country code is `BD` (Bangladesh) and `bangladesh_storefront_block_enabled` is active:
   - Request is evaluated for an authenticated administrative session with an `ayc_admin_preview` grant cookie.
   - If no valid admin preview grant exists, access is rejected with `HTTP 403 Forbidden` (`GEO_BLOCKED_BANGLADESH`).
4. If country is international or admin preview is active:
   - Nginx proxies to Next.js on port 3000.
   - Next.js fetches catalog data from Laravel API on loopback `http://127.0.0.1:8000/api/v1/products`.
   - Page is rendered and returned to the buyer browser.

### 5.2 Order Placement & Checkout Lifecycle
1. Wholesale buyer initiates checkout at `POST /api/v1/orders`.
2. **Idempotency Gate**: System verifies `X-Idempotency-Key` against `order_idempotency_keys` table.
3. **Identity Gate**: Middleware verifies buyer's `email_verified_at` is non-null (`EnsureEmailIsVerified`).
4. **Validation**: Validates that all line item quantities meet style MOQ and match available stock.
5. **Pricing Calculation**: Computes tiered volume pricing, customer coupon discounts, and dynamic tax on Net Merchandise Value (freight exempt).
6. **Persistence**: Creates `orders` record in state `order_placed` (`CUSTOMER_STATUS_PAYMENT_PENDING`).
7. **Stock Invariant**: **Inventory is NOT decremented at this stage**. Stock remains on-hand until payment approval.
8. Asynchronous notification job `OrderCreatedNotification` is queued to Redis DB 1.

### 5.3 Wire Transfer Payment Approval & Stock Decrement
1. Buyer uploads bank wire transfer receipt via `POST /api/v1/customer/orders/{order}/upload-receipt`.
2. Order transitions to `waiting_for_approval` (`CUSTOMER_STATUS_WAITING_FOR_APPROVAL`).
3. Finance manager or Administrator reviews the bank deposit slip and calls `POST /api/v1/admin/orders/{order}/payments/{payment}/approve`.
4. **Atomicity**: Inside a PostgreSQL `DB::transaction()`:
   - Acquires pessimistic locks on inventories (`SELECT ... FOR UPDATE`).
   - Decrements available physical inventory in `inventories` table.
   - Pre-generates combined Commercial Invoice (CI) and Packing List PDFs on shared disk.
   - Marks payment status `verified` and order status `payment_verified` (`CUSTOMER_STATUS_ORDER_CONFIRMED`).
   - Records audit adjustment in `admin_inventory_adjustments`.
5. **Idempotency Guard**: Repeated approval calls on an already verified payment are rejected with `409 Conflict`, guaranteeing zero duplicate inventory decrements.

---

## Source files
- `/tmp/ayc-deployed/backend/routes/api.php`
- `/tmp/ayc-deployed/scripts/admin-proxy.js`
- `/tmp/ayc-deployed/scripts/deploy-production.sh`
- `/tmp/ayc-deployed/backend/app/Models/Order.php`
- `/tmp/ayc-deployed/backend/app/Services/Security/NativeBotProtectionService.php`

## Evidence
- `git worktree add /tmp/ayc-deployed 38afbff0ca45f468b0f4fff685dc8175936d09cc` executed successfully.
- `git grep -n "postinstall" -- package.json backend/package.json` confirmed 0 matches (tree verified clean).
- Evaluated topology matches `deploy-production.sh` single-pointer symlink model.
