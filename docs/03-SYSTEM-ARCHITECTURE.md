> **Document:** `03-SYSTEM-ARCHITECTURE.md` | **Audience:** Both | **Scope:** `End-to-end decoupled architecture, runtime components, sequence flows, trust boundaries, async jobs & failure modes` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# System Architecture

## 1. High-Level Architectural Topology — `Implemented`

AYAAN CLOTHING (AYC) separates a **Next.js 16.5.0 / React 19 App Router** frontend from a **Laravel 13.x (`v13.46.0`) / PHP 8.4 REST API** backend, co-packaged under an immutable single-pointer release directory (`/var/www/ayaan/current`) backed by **PostgreSQL 16** and **Redis 7** (`[CONFIRMED]`):

```mermaid
flowchart TD
    Browser["Buyer / Admin Browser"] -->|HTTPS 443| Nginx["Nginx 1.24.0 Edge Proxy & Rate Limiter"]
    Nginx -- "/, /products/*, /checkout, /dashboard, /_next/*" --> Next["Next.js Server (:3000)"]
    Nginx -- "/efg27/*" --> AdminGW["Admin Gateway Proxy (:3001, scripts/admin-proxy.js)"]
    AdminGW -- "Injects X-Admin-App & X-Is-Admin-Host" --> Next
    Next -- "GET /api/v1/internal/storefront/access-check\n(+ X-Internal-Secret)" --> InternalNginx["Nginx Loopback Vhost (:8000)"]
    Nginx -- "/api/*, /efg27/api/*, /sanctum/*\n(scrubs HTTP_X_INTERNAL_SECRET)" --> PHP["PHP 8.4-FPM (Laravel 13 API)"]
    InternalNginx --> PHP
    Nginx -- "/storage/* (non-RFQ public disk)" --> PublicDisk["/var/www/ayaan/shared/storage/app/public/"]
    PHP --> PG["PostgreSQL 16.15 (ayaan_production)"]
    PHP --> Redis["Redis 7.0.15 (DB 0 Queue, DB 1 Cache)"]
    PHP --> PrivateDisk["/var/www/ayaan/shared/storage/app/private/\n(PDF cache, proofs, RFQ files)"]
    Worker["Supervisor Queue Worker (ayaan-worker)"] --> Redis
    Worker --> PG
    Worker --> PrivateDisk
```

*Sources: `ayaan-customer.conf`, `src/proxy.ts` (`391L`), `scripts/admin-proxy.js`, `backend/routes/api.php` (`948L`), `backend/config/database.php`, `backend/app/Support/MediaUrlNormalizer.php` — see also UI design contracts in [23-UI-UX-DESIGN-SYSTEM.md](23-UI-UX-DESIGN-SYSTEM.md) (`[CONFIRMED]`).*

---

## 2. Core Trust Zones & Entry Boundaries — `Implemented`

| Trust Zone | Entry Point & Transport | Boundary Controls | Architecture Link |
| :--- | :--- | :--- | :--- |
| **Public Storefront Edge** | HTTPS `443` -> Nginx `/` -> Next.js `:3000` | `default_server` drops direct-IP traffic (`444`); Nginx injects `X-Real-IP`, blanks `X-Admin-App` / `X-Is-Admin-Host`, enforces rate limits (`30r/s` storefront, `25` conn/IP). `src/proxy.ts` (`skipProxyUrlNormalize: true` + `createInternalRewriteUrl`) rewrites `/admin/set-password` & `/admin/setup-account` cleanly while `404`ing `/ayc*` & remaining `/admin*`, and gates BD IPs fail-closed via `:8000` (`[CONFIRMED]`). | [15-INFRASTRUCTURE-AND-VPS.md](15-INFRASTRUCTURE-AND-VPS.md) |
| **Administrative Portal** | HTTPS `443` -> Nginx `/efg27*` -> `:3001` (`admin-proxy.js`) -> `:3000` | `:3001` injects trusted admin headers (never geo-blocked). Legacy `/admin` returns `404`. Frontend isolates `ayaan_admin_token`; backend enforces `auth:sanctum` -> `impersonation` -> `role:admin` -> `password.change.enforced` -> `permission:*` (`[CONFIRMED]`). | [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md) |
| **Loopback Internal Plane** | `127.0.0.1:8000` (`Nginx internal`) | Only accepts loopback socket connections; forwards `X-Internal-Secret` to `InternalStorefrontAccessController`. Public Nginx FastCGI blocks zero out `HTTP_X_INTERNAL_SECRET ""` (`[CONFIRMED]`). | [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md) |
| **Protected Storage Plane** | `shared/storage/app/private` & `/storage/rfq/` | Nginx returns `404` on `/storage/rfq/` and `/efg27/storage/rfq/`. RFQ files, payment proofs, and commercial PDFs stream exclusively through authorized PHP controllers (`[CONFIRMED]`). | [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md) |

---

## 3. Core Request & Async Flows

### 3.1 Storefront Checkout, Payment Review & Byte-Parity Document Flow

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Buyer Browser
    participant FE as Next.js Storefront
    participant API as Laravel OrderController / AdminOrderController
    participant Calc as OrderCalculationService
    participant DB as PostgreSQL (lockForUpdate)
    participant Queue as Redis Queue + ayaan-worker
    participant PDF as CommercialPdfArtifactService / OfferSheet

    Buyer->>FE: Submit Checkout (items, coupon, country)
    FE->>API: POST /api/v1/orders (+ Bearer token, Idempotency-Key)
    API->>Calc: Validate whole-number MOQ multiples & compute USD prices + Tax
    API->>DB: Persist pending Order & OrderItems (Zero stock deduction!)
    API->>Queue: Dispatch SendOrderConfirmationEmailJob (queue=default)
    Queue->>PDF: Render/fetch cached Offer Sheet + Proforma Invoice
    Queue-->>Buyer: Email confirmation with identical SHA-256 PDF attachment
    Buyer->>API: POST /api/v1/orders/{id}/payment-proof (receipt upload)
    API->>Queue: Dispatch SendPaymentProofReceivedEmailJob
    API->>DB: Admin reviewPaymentProof (lockForUpdate -> decrementInventory!)
    API->>Queue: Dispatch SendOrderConfirmedEmailJob (unlocks Commercial Invoice)
    Buyer->>API: GET /api/v1/orders/{id}/documents/COMMERCIAL_INVOICE/pdf
    API->>PDF: Return cached SHA-256 identical PDF (X-PDF-Hash)
```

*Sources: `OrderController.php`, `Admin/OrderController.php`, `OrderCalculationService.php`, `CommercialPdfArtifactService.php`, `ProductOfferSheetService.php` (`[CONFIRMED]`).*

### 3.2 RFQ Submission & Quotation Negotiation Flow

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Buyer Browser
    participant Nginx as Nginx Edge
    participant RFQ as RfqController / QuotationController
    participant Priv as Local Disk (private)
    participant Admin as Admin Portal (/efg27/rfq)

    Buyer->>RFQ: POST /api/v1/rfq/upload-image (image/tech pack)
    RFQ->>Priv: Store under private/rfq/... (Nginx /storage/rfq/* -> 404)
    Buyer->>RFQ: POST /api/v1/rfq (+ NativeBotProtection token)
    RFQ-->>Admin: Visible in /efg27/rfq (RfqCreatedNotification)
    Buyer->>Nginx: GET /api/v1/rfq/attachments/{id}
    Nginx->>RFQ: RfqAttachmentController verifies owner or rfq.view permission
    RFQ-->>Buyer: Stream file with Cache-Control private headers
    Admin->>RFQ: POST Quotations & Revisions (Pdf / Offer Sheet -> 7-day PI rules)
    Buyer->>RFQ: POST /api/v1/quotations/{id}/respond (Accept / Reject)
```

*Sources: `RfqController.php`, `RfqAttachmentController.php`, `QuotationController.php`, `ayaan-customer.conf` (`[CONFIRMED]`).*

### 3.3 Geo-Gate & Admin Preview Resolution

Detailed sequence documented in [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md#6-storefront-country-access-gate-bangladesh-lock--admin-preview-grant--implemented): `src/proxy.ts` skips `/efg27*` and `:3001`, strips spoofed admin headers on storefront requests, checks HttpOnly `ayc_admin_preview` cookie against Redis (`AdminStorefrontPreviewGrantService`), or fails closed (`403 GEO_BLOCKED_HTML` / `503 SERVICE_UNAVAILABLE_HTML`) if Bangladesh restriction is enabled or backend check fails (`[CONFIRMED]`).

---

## 4. Asynchronous Jobs, Mailables, Notifications & Scheduler — `Implemented`

| Mechanism | Verified Classes / Commands | Trigger & Runtime Driver |
| :--- | :--- | :--- |
| **Queued Jobs (`6` classes in `backend/app/Jobs/`)** | `GenerateCommercialDocumentJob`, `GenerateProductOfferSheetJob`, `SendOrderConfirmationEmailJob`, `SendOrderConfirmedEmailJob`, `SendPaymentProofReceivedEmailJob`, `SendPaymentProofRejectedEmailJob` | Redis queue (`default`) consumed by Supervisor `ayaan-worker` (`numprocs=1`, `--sleep=3 --tries=3 --max-time=3600`). Uses Redis `Cache::lock` around PDF generation to prevent duplicate Dompdf renders (`[CONFIRMED]`). |
| **Mailables (`8` classes in `backend/app/Mail/`)** | `AdminInitiatedPasswordResetMail`, `AdminOnboardingMail`, `CustomerOrderConfirmationMail`, `CustomerOrderConfirmedMail`, `CustomerPasswordResetMail`, `CustomerPaymentProofReceivedMail`, `CustomerPaymentProofRejectedMail`, `UserPasswordChangedMail` | Respects `ORDER_EMAILS_ENABLED` for order lifecycle emails; attaches pre-cached SHA-256 PDFs up to `ORDER_MAIL_MAX_ATTACHMENT_SIZE_MB` (`20` MB default) (`[CONFIRMED]`). |
| **Notifications (`10` classes in `backend/app/Notifications/`)** | `AdminRfqReceivedNotification`, `CustomerVerifyEmailNotification`, `OrderCreatedNotification`, `OrderLifecycleNotification`, `QuotationCreatedNotification`, `QuotationStatusNotification`, `RfqApprovedNotification`, `RfqCreatedNotification`, `RfqMessageNotification`, `RfqRejectedNotification` | Stored in PostgreSQL `notifications` table + queued mail channels (`[CONFIRMED]`). |
| **Scheduled Tasks & Dual-Tier Backups** | `quotes:expire` (`00:05`), `coupons:sync-expired` (`hourly`), `temp-files:cleanup` (`02:00`), `geoip:update` (`Wed 03:00`), `pages:sync-scheduled` (`everyMinute`); `ayaan-backup.timer` (`02:00 UTC`), `ayaan-offsite-backup.timer` (`02:30 UTC`) | Scheduler triggered by `schedule:run` cron (currently broken on `srv2010990` due to stale `/var/www/ayaan/backend` target — [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md)). Offsite Backblaze B2 Restic snapshots run via systemd timers with documented `SEC-03` storage-path blind spots ([24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)) (`[CONFIRMED]`). |

---

## 5. Failure Modes & Graceful Degradation — `Implemented`

| Failure Scenario | System Response | Verification / Risk |
| :--- | :--- | :--- |
| **PostgreSQL 16 unreachable** | `/api/v1/health` returns HTTP `503`; storefront Geo-Gate check still fails closed (`503 SERVICE_UNAVAILABLE_HTML` on storefront pages unless admin portal `/efg27`). | Verified in `HealthController.php:47-49` & `src/proxy.ts` (`makeServiceUnavailableResponse`) (`[CONFIRMED]`). |
| **Redis 7 unreachable / degraded** | `/api/v1/health` reports `overallStatus = "degraded"` (`HTTP 200`); RBAC `AdminAuthorizationService` falls back to live Eloquent queries; preview grants (`Cache::get`) fail closed (`valid = false`), blocking BD admin preview until Redis recovers. | Verified in `HealthController.php:50-53`, `AdminStorefrontPreviewGrantService.php` (`[CONFIRMED]`). |
| **Laravel worker (`ayaan-worker`) stopped** | HTTP API requests continue uninterrupted; queued order emails & async document jobs buffer cleanly in Redis `queues:default`. | Monitored via `/api/v1/health` worker PID diagnostics (`HealthController.php:76-100`) (`[CONFIRMED]`). |
| **Offer Sheet exceeds 5.0 MB (`ProductOfferSheetService::MAX_SIZE_BYTES`)** | Throws `RuntimeException` and marks `product_offer_sheets.status = failed`; warns above `2.0 MB` (`TARGET_SIZE_BYTES`). | Verified in `ProductOfferSheetService.php:16-17,211-221` (`[CONFIRMED]`). |
| **Deploy Release Gate fails after symlink swap** | `scripts/deploy-production.sh` atomically swaps `/var/www/ayaan/current` back to `PREVIOUS_RELEASE` and reloads PM2/PHP-FPM/Nginx without rolling back PostgreSQL schema migrations. | Verified in `scripts/deploy-production.sh:1198-1265` (`[CONFIRMED]`). |

---

## Unverified items and open questions

1. **[UNVERIFIED: Cold-cache peak Dompdf rendering latency on `1` vCPU `srv2010990` (`ayaan-vps`)]:** Offer sheets use `Cache::lock` and disk caching, and Nginx limits `/orders/.../pdf` to `2r/s`, but stress/load benchmarks under concurrent multi-SKU order checkouts were not executed on production hardware.
2. **[UNVERIFIED: Cloudflare edge timeout & cache bypass rules]:** How Cloudflare caches public catalog pages vs `Vary: Cookie` / `ayc_admin_preview` preview bypass headers was inferred from `src/proxy.ts` without access to Cloudflare Page Rules / Cache Rules.
