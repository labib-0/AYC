# AYAAN CLOTHING (AYC) — Security Architecture

**Document Purpose**: Comprehensive technical reference for the platform's multi-layered security controls, threat mitigations, rate-limiting policies, token cryptography, boundary defense mechanisms, and geographic access restrictions.
**Audience**: Security Auditors, System Architects, DevOps Engineers, Backend Developers.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Release on Hostinger VPS `srv2010990` (`200.97.169.230`) using Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Security Architecture & Threat Model

The AYC security model enforces defense-in-depth across the network, reverse proxy, application framework, and database tiers:

```mermaid
graph TD
    Attacker["External Clients & Potential Threats"] --> Nginx["Layer 1: Nginx 1.24 Edge Security<br/>- TCP conn limit (25/IP)<br/>- Request rate limit zones (auth, upload, heavy, search)<br/>- Header stripping (HTTP_X_INTERNAL_SECRET)<br/>- Block .env, .git, vendor/"]

    Nginx --> LaravelApp["Layer 2: Laravel 13 Application Security<br/>- Trust zero proxies by default (trustProxies([]))<br/>- Sanctum token authentication<br/>- EnsureUserHasRole (customer vs admin)<br/>- EnsureEmailIsVerified gate<br/>- Order idempotency locks<br/>- Native bot protection"]

    LaravelApp --> Persistence["Layer 3: Data & Storage Security<br/>- 256-bit SHA-256 hashed tokens<br/>- WebP transcoding and EXIF metadata stripping<br/>- ACID transaction locks for inventory<br/>- Strict tenant isolation on order data"]
```

---

## 2. Authentication & Authorization Boundaries

### A. Customer vs. Administrator Role Segregation
* **Two Mutually Exclusive Roles**: Users are partitioned strictly into `customer` or `admin`.
* **Admin Storefront Prohibition**: Administrators cannot check out garments through the storefront (`OrderController::store` rejects non-customers with HTTP 403). Administrators must use the Point-of-Sale (POS) terminal (`/ayc/pos`).
* **Google OAuth Boundary**: Google OAuth authentication is strictly restricted to customer accounts. Any attempt by an administrative user to authenticate or link Google accounts is blocked with HTTP 403.

### B. Mandatory Verified-Only Ordering
* **Security Gate**: Unverified accounts cannot place orders or trigger checkout calculation mutations.
* **Cryptographic Token Challenge**: Verification tokens are generated with 256-bit entropy (`bin2hex(random_bytes(32))`) and stored solely as SHA-256 hashes. Raw tokens are never stored in the database.
* **Replay Protection**: Single-use tokens expire after 60 minutes and are permanently locked upon use (`used_at`).

---

## 3. Dual-Layer Rate Limiting & DoS Protection

The platform pairs edge Nginx rate limiters with Laravel application-level throttle middleware:

### Layer 1: Nginx Connection & Request Zones
| Zone Name | Rate Limit | Burst | Target Endpoints | Protective Role |
| :--- | :--- | :---: | :--- | :--- |
| `conn_per_ip` | 25 TCP conns | — | Global server wide | Mitigates slowloris and TCP starvation attacks |
| `req_api_general`| 30 req/sec | 30 | `/api/*`, `/ayc/api/*` | General API abuse and scraping protection |
| `req_api_search` | 10 req/sec | 10 | `/api/v1/search/suggestions` | Protects database search suggestion queries |
| `req_api_auth` | 5 req/min | 5 | `/api/v1/auth/*` | Mitigates brute-force credential stuffing |
| `req_api_heavy` | 5 req/min | 5 | `/api/v1/orders` (Checkout, PDF) | Protects CPU-intensive Dompdf rendering and order transactions |
| `req_api_upload` | 5 req/min | 3–5 | `/api/v1/rfq`, `/payment-proof` | Prevents disk space exhaustion from large uploads |

### Layer 2: Laravel Application Throttles
* `throttle:checkout-order`: Enforces per-user submission quotas.
* `throttle:documents-pdf`: Limits on-demand PDF rendering requests to 15 per minute.
* `throttle:verification-resend`: Limits verification email resend requests to 1 per minute, coupled with a server-side 60-second database cooldown.

---

## 4. Reverse Proxy Trust & Header Sanitization

### A. Zero Trust Proxy Invariant
When directly exposed to the internet without an upstream CDN, Laravel is configured with:
```php
$middleware->trustProxies(at: []);
```
* **Effect**: Laravel strictly ignores incoming `X-Forwarded-For`, `X-Forwarded-Host`, and `X-Real-IP` headers.
* **Rate Limiting Accuracy**: Rate limits are keyed against the real TCP socket address (`REMOTE_ADDR`), preventing attackers from bypassing IP throttling by spoofing client IP headers.
* **Upstream CDN Configuration**: If an upstream provider (e.g. Cloudflare) is enabled, its specific IP ranges must be populated in the `TRUSTED_PROXIES` environment variable.

### B. Internal Header Stripping
Nginx unconditionally strips incoming internal secret headers:
```nginx
fastcgi_param HTTP_X_INTERNAL_SECRET "";
```
This guarantees that external clients cannot forge internal service-to-service communication secrets.

---

## 5. Input Validation & File Upload Security

### A. File Size Enforcements
* **Standard Web & API Requests**: Capped at **2 MB** via Nginx `client_max_body_size 2M;`.
* **Authorized Large Upload Endpoints**: Dedicated locations (`/payment-proof`, `/rfq`, `/upload`) permit up to **20 MB** via `client_max_body_size 20M;`.

### B. Media Sanitization (`ReceiptImageService`)
* **MIME Verification**: Inspects magic byte headers rather than relying on client-supplied extensions.
* **EXIF Stripping**: Strips embedded EXIF metadata (GPS coordinates, camera serial numbers, timestamps) from uploaded wire receipts to protect buyer privacy.
* **Format Transcoding**: Re-encodes uploaded images into WebP format within strict bounding boxes, defusing potential image-based buffer overflow exploits.
* **Strict Zero PDF Rule**: Rejects PDF files uploaded to payment proof endpoints to prevent PDF-based cross-site scripting and embedded macro vectors.

---

## 6. Order Idempotency Protection

To protect international buyers against duplicate charges or repeated inventory deductions on network timeouts or double-clicks:
* **Mechanism**: Every checkout request transmits an `X-Idempotency-Key` or payload key.
* **Registry (`order_idempotency_keys` table)**: Records key hash, user ID, request payload hash, and generated order ID.
* **Replay Response**: Identical keys submitted within 24 hours immediately return the cached order payload without re-executing inventory deductions or database insertions.

---

## 7. Sensitive Files & Secrets Management

* **Filesystem Rules**: Nginx blocks public access to:
  ```nginx
  location ~ /\.env { deny all; return 404; }
  location ~ /\.git { deny all; return 404; }
  location ~* ^/vendor/ { deny all; return 404; }
  ```
* **Zero Secrets in Code**: Database credentials, SMTP passwords, Google OAuth secrets, and application keys reside exclusively in the server's `/var/www/ayaan/shared/.env.production` file and are never committed to version control.

---

## 8. Storefront Country Access Control (Bangladesh Storefront Restriction)

The platform provides an authoritative geographic access control toggle on the administrator Homepage management dashboard (`/ayc/homepage`), allowing administrators to restrict customer-facing storefront access from visitors in Bangladesh.

### A. Authoritative Setting & Persistence
* **Key**: `bangladesh_storefront_block_enabled` stored in PostgreSQL `system_settings` table.
* **Control Endpoint**: `PATCH /api/v1/admin/homepage/bangladesh-storefront-access` (authorized via `isSuperAdmin()`, `settings.edit`, or `homepage.banner.edit` permissions).
* **Cache Invalidation**: Toggling this setting immediately calls `CatalogCacheService::invalidateAll()` to purge cached catalog objects.

### B. Dual-Tier Enforcement Path
1. **Next.js 16 Edge / Server Proxy (`src/proxy.ts`)**:
   - Intercepts all public storefront page requests (`/`, `/products`, `/categories`, `/brands`, etc.).
   - Dispatches a server-to-server HTTP request with `X-Internal-Secret` and `X-Internal-Client-IP` directly to the local daemon: `http://127.0.0.1:8000/api/v1/internal/storefront/access-check`.
   - **Loopback Invariant**: Next.js strictly queries the loopback port 8000 daemon. It avoids external HTTPS domain calls (`https://ayaanclothing.com`) because Nginx intentionally strips `HTTP_X_INTERNAL_SECRET` on public-facing endpoints.
   - If blocked, returns a lightweight self-contained HTTP 403 `GEO_BLOCKED_HTML` response with `Cache-Control: no-store, no-cache, must-revalidate`.
2. **Laravel Public API Guard (`EnforceStorefrontCountryAccess`)**:
   - Middleware alias: `storefront.country.access`.
   - Protects public catalog APIs: `/homepage`, `/products/*`, `/categories/*`, `/brands/*`, and `/search/suggestions`.
   - Resolves visitor IP from request TCP socket address (`REMOTE_ADDR`) and queries the local MaxMind GeoLite2 binary database (`GeoLite2-Country.mmdb`) via `StorefrontCountryAccessService`.
   - Returns structured HTTP 403 JSON:
     ```json
     {
       "success": false,
       "message": "Storefront access is restricted in Bangladesh.",
       "error_code": "GEO_BLOCKED_BANGLADESH"
     }
     ```

### C. Admin & Buyer Safety Invariants
* **Admin Portal Unrestricted**: The `/ayc` admin gateway and authenticated administrators (`$user->isAdmin()`) are strictly exempt from storefront country restrictions.
* **Buyer Fulfillment Services Preserved**: Routes essential for buyer operations (`/login`, `/signup`, `/auth/*`, `/rfq`, `/orders/*`, `/dashboard`, `/order-access`, `/settings/public`) remain globally reachable.
* **Fail-Open Policy**: If GeoIP resolution fails, the IP is unresolvable, or the MaxMind database is unavailable, access fails open safely to guarantee uninterrupted international storefront availability.
* **Zero Client Bypass**: External query parameters (e.g. `?bypass=1`, `?ip=8.8.8.8`) and spoofed client headers (`X-Forwarded-For`, `X-Admin-App`) are strictly rejected.

---

## 9. Cross-Reference Index

- **Authentication & Verification**: [docs/AUTHENTICATION_AND_VERIFICATION.md](AUTHENTICATION_AND_VERIFICATION.md)
- **Google OAuth**: [docs/GOOGLE_OAUTH.md](GOOGLE_OAUTH.md)
- **Configuration Reference**: [docs/CONFIGURATION_REFERENCE.md](CONFIGURATION_REFERENCE.md)
- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
