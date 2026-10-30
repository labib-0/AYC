# Known Issues & Open Work — AYAAN CLOTHING (AYC)

**Document Purpose**: Comprehensive register of active operational issues, upstream network investigations, and closed technical defects backed by verified forensic evidence.
**Audience**: DevOps Engineers, Site Reliability Engineers, Full-Stack Developers, Product Owners.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`), Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Active Issues Under Investigation

The following technical items represent active investigations backed by verified network diagnostic evidence:

---

### Issue AYC-NET-01: Regional IPv4 TCP Return-Path Failure to Specific South Asian Networks

* **Status**: **Under Investigation Upstream** (Escalated to Hostinger Network Engineering)
* **Impact**: Buyers and administrators connecting from specific South Asian IPv4 networks (specifically verified on Axiata Bangladesh / Robi, AS24432, test IP: `36.255.81.149`) experience connection timeouts (`HTTP 000`) over IPv4.
* **Verified Forensic Evidence**:
  1. Synchronized packet captures on VPS `eth0:443` show inbound TCP SYN packets arriving cleanly (`TTL=49`).
  2. The VPS kernel and Nginx immediately reply by transmitting TCP SYN-ACK packets out `eth0` toward default gateway `200.97.169.254` in under 0.25 ms.
  3. The client never receives the SYN-ACK and repeatedly retransmits SYN at 1s, 2s intervals.
  4. Zero final ACKs return to the VPS.
  5. The packet drop is independent of TCP options (tested with `net.ipv4.tcp_ecn=0`; failure persisted).
* **Working Control Comparisons**:
  * **IPv6 is 100% Operational**: The exact same client connecting over IPv6 (`2404:1c40:39f:3793:ec02:7fef:934e:fe81` to `2a02:4780:63:21bf::1`) completes the TCP handshake in 136 ms and achieves full TLS 1.3 connectivity.
  * **Global IPv4 is Operational**: Google Cloud crawler infrastructure (`192.178.16.130`) and international clients complete the TCP handshake and retrieve pages over IPv4 without packet loss.
* **Leading Hypothesis**: Asymmetric return-path routing or transit packet filtering between Hostinger Mumbai (AS47583) and Bharti Airtel (AS9498) / Axiata Bangladesh (AS24432).
* **Owner / Next Action**: Hostinger Network Engineering investigating BGP reverse-path routing policies and transit ACLs.
* **Resolution Criteria**: The affected South Asian client network can establish a TCP connection over IPv4 and receive HTTP 200 reliably.

---

## 2. Explicitly Excluded Features & Architectural Boundaries

> [!IMPORTANT]
> **Admin Page Builder / CMS Feature Status**:
> The proposed Admin Page Builder / CMS feature is explicitly **excluded from active development**.
> - Do not design, implement, scaffold, or create specifications for the Page Builder / CMS feature.
> - Historical QA and architecture files referencing the Page Builder are preserved strictly as historical records and must not be activated or extended.

---

## 3. Closed Technical Issues (Verified Resolved)

The following issues have been conclusively resolved in current production releases and are documented here to prevent regressions:

### Closed Issue 01: Single-Pointer Shared-Release Infrastructure Migration
* **Resolution Date**: October 30, 2026
* **Root Cause**: Host operated on legacy in-place paths and old `.next_releases` model, complicating atomic deployments and worker process adoption.
* **Permanent Fix**: Executed `scripts/migrate-to-shared-release.sh` on host `200.97.169.230`. Activated single-pointer `/var/www/ayaan/current -> releases/<release-id>`, symlinked persistent shared storage (`/var/www/ayaan/shared/`), and reconfigured Nginx, PM2, and Supervisor to point to `current`.

### Closed Issue 02: Automated Production Deployment Skip in GitHub Actions
* **Resolution Date**: October 30, 2026
* **Root Cause**: GitHub Actions pipeline had `deploy-production` job skipped or unconfigured for automatic SSH triggering on `main` push.
* **Permanent Fix**: Hardened `.github/workflows/deploy-production.yml` so that a push to `main` executes `validate-frontend` and `validate-backend` in parallel, and upon success, automatically runs `/var/www/ayaan/scripts/deploy-production.sh --execute --run-migrations` via SSH. Verified live across runs `41050497682` and `41050497471`.

### Closed Issue 03: Storefront Featured Products Ordering Desynchronization
* **Resolution Date**: October 30, 2026
* **Root Cause**: Storefront Featured Products query did not respect admin manual catalog ordering (`sort_order ASC`), and pinned products took precedence ahead of manual positioning.
* **Permanent Fix**: Updated `HomepageController.php`, `ProductController.php`, `products.ts`, and `product.service.ts` to strictly order by `sort_order ASC`. Added automatic cache invalidation in `CatalogCacheService` when manual positions are updated.

### Closed Issue 04: Missing Product Serial Number Column on Admin Products Table
* **Resolution Date**: October 30, 2026
* **Root Cause**: Product table column ordering and responsive settings concealed the serial number.
* **Permanent Fix**: Placed `serial_no` column immediately after checkboxes in `ProductTable.tsx` and `ProductTableRow.tsx`. Computes natural numbers (`1, 2, 3...`) reflecting manual catalog order across searches, filters, pagination, and refreshes.

### Closed Issue 05: Backend CI Test Inconsistency in `CatalogPersistentReorderingTest`
* **Resolution Date**: October 30, 2026
* **Root Cause**: Test database records retained dirty state across transactional test runs, causing assertion mismatch on position count.
* **Permanent Fix**: Enforced database transaction isolation and isolated test fixtures in `CatalogPersistentReorderingTest.php`.

### Closed Issue 06: Unsupported GSM Claims in Product Metadata
* **Resolution Date**: 17 October 2026 (Commit `18c11ba`)
* **Root Cause**: Automated SEO metadata generators appended generic boilerplate *"Premium 200+ GSM"* claims to products without supporting fabric weight data.
* **Permanent Fix**: Replaced with factual specification interpolation. Products without verified GSM omit the attribute cleanly, highlighting verified fabric blend and weave instead.

### Closed Issue 07: Customer Reorder Stale Pricing & Phantom Inventory
* **Resolution Date**: 16 October 2026 (Commit `3fd8150`)
* **Root Cause**: A customer dashboard "Reorder" button allowed repeating historical purchases, risking selling exhausted stock lots at obsolete pricing tiers.
* **Permanent Fix**: Feature permanently removed. Wholesale buyers configure repeat purchases through the active catalog where current stock availability and active pricing tiers are validated.

### Closed Issue 08: Commercial Document Header Layout Overlap
* **Resolution Date**: 16 October 2026 (Commit `85b8bed`)
* **Root Cause**: Exporter identity blocks and invoice title badges collided when rendered on narrow PDF viewports.
* **Permanent Fix**: Converted header layout to an isolated two-column CSS grid with explicit min-height constraints in `DocumentHeader.tsx`. Verified across all document types.

### Closed Issue 09: Payment Receipt Replacement Vulnerability
* **Resolution Date**: 16 October 2026 (Commit `3fd8150`)
* **Root Cause**: Unauthenticated or post-payment receipt overwrites risked compromising financial audit records.
* **Permanent Fix**: Enforced strict state locking. Once an order is marked `paid`, receipt replacement returns `HTTP 403 Forbidden`. Enforced 10 MB limit and automated WebP transcoding.

### Closed Issue 10: Product Name Uniqueness Collisions
* **Resolution Date**: October 2026
* **Root Cause**: An artificial unique constraint on product display names prevented merchants from listing repeat production runs of standard garment styles.
* **Permanent Fix**: Removed uniqueness requirement from `products.name`. Uniqueness is strictly enforced on `products.sku`, `products.product_id`, and `products.slug`.

---

## 4. Cross-Reference Index

- **Troubleshooting Guide**: [docs/TROUBLESHOOTING.md](TROUBLESHOOTING.md)
- **Deployment Pipeline**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **Product Sorting**: [docs/PRODUCTS_AND_CATALOG.md](PRODUCTS_AND_CATALOG.md)
- **Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
