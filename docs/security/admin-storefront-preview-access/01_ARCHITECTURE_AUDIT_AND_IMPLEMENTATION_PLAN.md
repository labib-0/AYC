# AYAAN CLOTHING (AYC) — Production Architecture Audit & Implementation Plan
## Admin Storefront Preview Access Under Regional Geo-Blocking

**Document Reference:** `docs/security/admin-storefront-preview-access/01_ARCHITECTURE_AUDIT_AND_IMPLEMENTATION_PLAN.md`  
**Authoritative Merged PR Reference:** [PR #20](https://github.com/ayaanclproject26-max/ayaan/pull/20) (Base Commit: `0269228016767c3e5d1be06f85ad2432000a6e9b`)  
**Scope:** Production VPS (`200.97.169.230`), Next.js 16 App Router Frontend, Laravel 13 Backend, Redis 7, Nginx Gateway  
**Status:** Audit & Architecture Specification (Prompt 1 of 3 — Implementation Deferred to Prompt 2)  
**Security Posture:** Fail-Closed, Least-Privilege Read-Only Preview, Defense-in-Depth  

---

## 1. Executive Summary & Core Objectives

### 1.1 The Business Requirement
AYAAN CLOTHING enforces regional access control for its public customer storefront. When Bangladesh storefront blocking is enabled in the administrative settings (`bangladesh_storefront_block_enabled = true`):
1. **Public Visitors connecting from Bangladesh** must receive the standard HTTP 403 Forbidden response and customer geo-block page (`GEO_BLOCKED_HTML`).
2. **Customer Accounts connecting from Bangladesh** must remain strictly blocked from accessing the catalog, shopping cart, checkout, and ordering systems.
3. **International Visitors** (e.g. US, UK, Europe, Australia) must experience uninterrupted, normal storefront browsing.
4. **Authoritative Administrators** who are authenticated in the `/ayc` administrative portal must be able to navigate to the normal public storefront (`https://ayaanclothing.com/`) and inspect the live customer experience without restriction, even when connecting from Bangladesh.

**Target User Experience:**
- Administrator logs into the admin portal at `https://ayaanclothing.com/ayc`.
- Administrator clicks "Preview Storefront" or directly navigates to `https://ayaanclothing.com/`.
- The system cryptographically recognizes their valid administrative status.
- The storefront renders normally with full product catalog data and images.
- A discreet banner indicates **ADMIN PREVIEW MODE**.
- The public Bangladesh geo-block remains 100% active and uncompromised for all other visitors.
- The administrator requires no VPN, no static IP allowlisting, no alternate domain, and no toggle of the global security setting.

### 1.2 Architectural Constraints & Governance Boundaries
- **Zero Modification of Core Geolocation System**: Retain `stevebauman/location` (version 7.6.3) and the local MaxMind GeoLite2 Country database (`GeoLite2-Country.mmdb`).
- **Zero Weakening of Admin Isolation**: Never pass high-privilege Sanctum administrative API tokens (`ayaan_admin_token`) to the public storefront client scripts.
- **Fail-Closed Security Model**: If the Redis cache, internal loopback daemon, or token validation fails, the system must immediately fall back to the standard regional geo-blocking decision. It must never fail open to grant unauthorized preview access.
- **Read-Only Privilege Scope**: The preview grant authorizes only safe, read-only public catalog queries (products, categories, brands, CMS pages, shipping specifications). It must never authorize customer mutations (cart modifications, RFQ submissions, order creation, coupon validation, profile edits).
- **Audit Only for Prompt 1**: In strict adherence to operational directives, this document represents an architectural audit and implementation blueprint. Zero source code, database tables, or production environments are modified during this phase.

---

## 2. Current Architecture Audit & Verified Code Paths

### 2.1 Component Ground-Truth Matrix
The current implementation of storefront access control spans four distinct architectural layers:

| Layer | Component File | Responsibility & Verified Behavior | Code Symbols / Line Range |
| :--- | :--- | :--- | :--- |
| **Nginx Edge** | `backend/security/nginx-virtual-host.conf` | TLS termination, rate limiting, static asset handling, and upstream proxy routing to Next.js (`:3000`), Admin Gateway (`:3001`), and PHP-FPM (`:9000` / unix socket). | Lines 147–203 (`location /`, `location ^~ /ayc`) |
| **Next.js Proxy** | `src/proxy.ts` | Next.js 16 server-side proxy handling admin gateway rewrites and authoritative customer storefront access checks. | Lines 19–222 (`proxy()`) |
| **Internal API** | `backend/app/Http/Controllers/Api/V1/Internal/InternalStorefrontAccessController.php` | Protected server-to-server loopback endpoint validating `X-Internal-Secret` and evaluating client IP. | Lines 29–82 (`check()`) |
| **Backend Core** | `backend/app/Services/Security/StorefrontCountryAccessService.php` | Authoritative GeoIP resolution, cache management, and setting evaluation. | Lines 21–240 (`checkAccess()`, `resolveCountry()`) |
| **API Middleware** | `backend/app/Http/Middleware/EnforceStorefrontCountryAccess.php` | Laravel API middleware guarding catalog endpoints against restricted countries. | Lines 31–61 (`handle()`) |
| **Admin Auth** | `src/services/admin/admin-auth.service.ts` & `src/lib/AdminAuthContext.tsx` | Administrative authentication, Sanctum token storage in `localStorage`, and RBAC permissions. | `ADMIN_STORAGE_KEYS.ADMIN_TOKEN` |
| **API Client** | `src/services/api-client.ts` | Frontend HTTP client managing header injection and context-dependent token retrieval. | Lines 139–179 (`isAdminContext()`, `getToken()`) |
| **Storefront Shell** | `src/app/layout.tsx` & `src/components/layout/StorefrontShell.tsx` | Root Next.js layout and visual shell isolating admin layout from customer ecommerce layout. | Lines 113–156 (`RootLayout`), Lines 30–52 (`StorefrontShell`) |

---

### 2.2 Trace of Current Geo-Blocking Lifecycle

#### Scenario 1: Visitor Opens the Public Storefront Homepage (`https://ayaanclothing.com/`)
1. **Nginx Ingress**:
   - Connection reaches port 443 with TLS.
   - Nginx matches `location /`.
   - Sets headers: `X-Real-IP: $remote_addr`, `X-Forwarded-For: $remote_addr`, `X-Forwarded-Proto: https`.
   - Passes request upstream to Next.js server on `http://127.0.0.1:3000`.
2. **Next.js Server Proxy (`src/proxy.ts`)**:
   - Executes `proxy(request)`.
   - Evaluates path: `url.pathname === '/'`.
   - Evaluates admin context: `isPathAyc` is `false`. `isExplicitAdminSubdomain` is `false`.
   - Evaluates `isAdminGateway`: checks if `request.headers.get('x-admin-app') === 'true'` or `x-is-admin-host === '1'`. In legitimate public traffic, both are null/false.
   - Bypasses static asset exclusions.
   - Reaches **Customer Storefront Access Check** (line 145):
     - Resolves internal endpoint URL: `http://127.0.0.1:8000/api/v1/internal/storefront/access-check`.
     - Extracts client IP from `x-real-ip` or rightmost `x-forwarded-for`.
     - Dispatches HTTP GET to loopback port 8000 with headers:
       - `X-Internal-Secret: <secret>`
       - `X-Internal-Client-IP: <client_ip>`
3. **Laravel Internal Access Check (`InternalStorefrontAccessController.php`)**:
   - Validates `X-Internal-Secret` against `config('services.internal.secret')` via `hash_equals()`.
   - Verifies absence of query parameter `?ip=...` (rejects spoofing attempts).
   - Validates `X-Internal-Client-IP` format via `FILTER_VALIDATE_IP`.
   - Invokes `StorefrontCountryAccessService::checkAccess($clientIp)`.
4. **GeoIP Resolution & Decision (`StorefrontCountryAccessService.php`)**:
   - Checks `isBlockEnabled()`: queries `SystemSetting::isBangladeshStorefrontBlockEnabled()`.
   - If enabled:
     - Checks cache for `geoip_country:v{salt}:{$clientIp}` (30-minute TTL).
     - If miss: invokes `Location::get($clientIp)` (MaxMind GeoLite2 Country database).
     - If country code is `'BD'`: returns `['enabled' => true, 'country' => 'BD', 'blocked' => true, 'allowed' => false]`.
5. **Proxy Enforcement Response**:
   - Controller returns `{ "allowed": false }` (HTTP 200).
   - `src/proxy.ts` receives `{ "allowed": false }`.
   - Intercepts request and immediately returns `new NextResponse(GEO_BLOCKED_HTML, { status: 403 })`.
   - **Result**: The browser receives an HTML document explaining that storefront access is restricted in Bangladesh. Neither the Next.js page components nor the React tree execute.

---

#### Scenario 2: Visitor Requests Catalog API (`GET /api/v1/products`)
1. **Nginx Routing**:
   - Matches `location /api`.
   - Forwards to PHP-FPM socket via `@laravel`.
   - Sets `HTTP_X_INTERNAL_SECRET ""` (strips any client-supplied internal secret).
2. **Laravel Route Middleware Pipeline**:
   - Request matches route `Route::get('/products', [ProductController::class, 'index'])` in `backend/routes/api.php` line 171.
   - Route group enforces middleware `'storefront.country.access'` (`EnforceStorefrontCountryAccess.php`).
3. **Middleware Evaluation (`EnforceStorefrontCountryAccess::handle()`)**:
   - **Step 1**: Checks `$this->accessService->isBlockEnabled()`. If false, passes through.
   - **Step 2**: Evaluates user:
     ```php
     $user = $request->user('sanctum') ?? $request->user();
     if ($user && method_exists($user, 'isAdmin') && $user->isAdmin()) {
         return $next($request);
     }
     ```
   - **Step 3**: If user is unauthenticated or not an admin, resolves `$clientIp = $request->ip()`.
   - **Step 4**: Calls `checkAccess($clientIp)`.
   - If blocked (BD IP): returns HTTP 403 Forbidden:
     ```json
     {
       "success": false,
       "message": "Storefront access is restricted in Bangladesh.",
       "error_code": "GEO_BLOCKED_BANGLADESH"
     }
     ```
     With header `Cache-Control: no-store, no-cache, must-revalidate`.

---

#### Scenario 3: Administrator Accessing the Admin Portal (`/ayc/*`)
1. **Nginx Routing**:
   - Matches `location ^~ /ayc`.
   - Upstream proxies to Next.js Admin Gateway on port 3001 (`http://127.0.0.1:3001`).
   - Injects authoritative headers:
     ```nginx
     proxy_set_header X-Admin-App "true";
     proxy_set_header X-Is-Admin-Host "1";
     ```
2. **Next.js Proxy Evaluation**:
   - Matches line 104: `if (isPathAyc || isAdminGateway)`.
   - Attaches `x-is-admin-host: 1`, `x-admin-app: true`, and passes immediately to `NextResponse.next()`.
   - **Zero GeoIP checks are executed for `/ayc/*`**. Administrative operations remain globally accessible.
3. **API Routing for Admin Operations (`/ayc/api/*`)**:
   - Nginx rewrites `/ayc/api/(.*)` to `/api/$1` and forwards to PHP-FPM.
   - Admin routes in `routes/api.php` are protected by `middleware(['auth:sanctum', 'role:admin'])`.
   - Catalog reordering, product editing, inventory management, and system settings require valid Sanctum bearer tokens with administrative roles and granular RBAC permissions (`permission:product.edit`).

---

## 3. Current Administrator Authentication & Root Cause Analysis

### 3.1 Sanctum Token Issuance & Storage Architecture
1. **Authentication Endpoint**: Dedicated `POST /api/v1/auth/admin/login` handled by `AuthController::adminLogin()` ([`AuthController.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/AuthController.php#L100-L166)):
   - Validates bot protection nonce (`NativeBotProtectionService`).
   - Verifies credentials against database password hash (`Hash::check`).
   - Confirms account is active (`$user->status !== 'inactive'`).
   - Confirms user is an administrator (`$user->isAdmin()`).
   - Issues personal access token via Sanctum:
     ```php
     $token = $user->createToken('auth_token')->plainTextToken;
     ```
   - Returns JSON payload containing `{ "user": UserResource, "token": string }`.
2. **Client-Side Storage**: Handled by `AdminAuthService::loginAdmin()` ([`admin-auth.service.ts`](file:///Users/labibhasan/Documents/AYC/src/services/admin/admin-auth.service.ts#L141-L146)):
   - Stores session user in browser `localStorage`: `ayaan_admin_session`.
   - Stores bearer token in browser `localStorage`: `ayaan_admin_token`.
   - Sets runtime token in `ApiClient`: `apiClient.setAdminToken(token)`.
   - Dispatches custom DOM event `ayaan:admin-auth-changed`.
3. **Customer Storage Isolation**:
   - Customer authentication tokens reside under key: `ayaan_auth_token`.
   - Customer sessions reside under key: `ayaan_user`.

---

### 3.2 The Three Root Causes Preventing Admin Storefront Preview
Why does an administrator who is fully logged in at `/ayc` get blocked when opening `https://ayaanclothing.com/` from Bangladesh?

```
+---------------------------------------------------------------------------------------------------------+
|                                ROOT CAUSE ARCHITECTURAL DISCONNECT                                      |
+---------------------------------------------------------------------------------------------------------+
|  Browser LocalStorage                        Next.js Server Proxy (src/proxy.ts)                        |
|  [ayaan_admin_token]  -------------------X   CANNOT read LocalStorage during HTTP request               |
|                                              Evaluates request as anonymous visitor                     |
|                                              Dispatches loopback check with BD IP                       |
|                                              Result: 403 GEO_BLOCKED_HTML                               |
+---------------------------------------------------------------------------------------------------------+
|  Storefront API Calls (api-client.ts)        Laravel API Middleware (EnforceStorefrontCountryAccess)   |
|  Context: window.location.pathname === '/'   Checks $request->user('sanctum')                           |
|  isAdminContext() === FALSE           ---X   No Authorization header attached                           |
|  Only attaches 'ayaan_auth_token' (null)     Result: 403 GEO_BLOCKED_BANGLADESH                         |
+---------------------------------------------------------------------------------------------------------+
```

1. **Server-Side Execution Boundary (Next.js Proxy)**:
   - When the administrator navigates from `/ayc/dashboard` to `https://ayaanclothing.com/`, the browser sends an HTTP GET request to the origin.
   - Next.js `proxy.ts` executes on the Node.js server before any HTML, JavaScript, or React components are served.
   - **`window.localStorage` is strictly a client-side browser API and does not exist in HTTP request headers**. The server has zero knowledge that `ayaan_admin_token` exists in the user's browser.
   - The proxy treats the incoming connection as an unauthenticated public visitor, runs the GeoIP loopback check, resolves the Bangladesh IP, and serves the `GEO_BLOCKED_HTML` page.
2. **Context-Dependent Token Isolation (`ApiClient`)**:
   - In [`src/services/api-client.ts`](file:///Users/labibhasan/Documents/AYC/src/services/api-client.ts#L139-L179), the method `getToken()` explicitly isolates tokens based on pathname:
     ```ts
     public isAdminContext(): boolean {
       const pathname = window.location.pathname || "";
       return pathname === "/ayc" || pathname.startsWith("/ayc/") || ...;
     }
     public getToken(): string | null {
       const isAdmin = this.isAdminContext();
       if (isAdmin) return localStorage.getItem("ayaan_admin_token");
       return localStorage.getItem(this.tokenKey); // "ayaan_auth_token"
     }
     ```
   - When browsing the storefront (`/`, `/products`), `isAdminContext()` returns `false`.
   - Even if the HTML shell loaded, all catalog fetch calls (`/api/v1/homepage`, `/api/v1/products`) execute without the admin bearer token.
   - Laravel's `EnforceStorefrontCountryAccess` checks `$request->user('sanctum')`. Because no token is present, `$user` is `null`. The middleware applies the Bangladesh IP block and returns `403 GEO_BLOCKED_BANGLADESH`.
3. **Security Inadmissibility of Sharing Sanctum Admin Tokens**:
   - Why not simply configure `ApiClient` to attach `ayaan_admin_token` on public storefront pages?
   - **This would be a catastrophic architectural failure**:
     - The Sanctum admin token carries unrestricted administrative permissions across the API.
     - The public storefront executes third-party tracking scripts (Google Tag Manager, Google Analytics as seen in `StorefrontHeadTracking`), customer form handlers, and public components.
     - Exposing an administrative bearer token in public storefront network traffic or client scripts exposes the core administration plane to token harvesting, XSS compromise, and privilege escalation.
     - A completely decoupled, short-lived, read-only preview grant is mandatory.

---

## 4. Vulnerability & Infrastructure Audit

### 4.1 Nginx Trusted Header Pass-Through Risk
Audit of `backend/security/nginx-virtual-host.conf` revealed a critical header pass-through discrepancy between the admin gateway and public storefront locations:

**In Admin Location (`location ^~ /ayc`, lines 147–162)**:
```nginx
location ^~ /ayc {
    proxy_pass http://127.0.0.1:3001;
    proxy_set_header X-Admin-App "true";
    proxy_set_header X-Is-Admin-Host "1";
    ...
}
```
Here, Nginx authoritatively sets the headers to identify traffic arriving via the administrative gateway.

**In Public Storefront Location (`location /`, lines 190–203)**:
```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    ...
}
```
Notice that `location /` **does not define `proxy_set_header X-Admin-App` or `proxy_set_header X-Is-Admin-Host`**.

#### The Vulnerability:
Under standard Nginx reverse-proxy behavior, client-supplied HTTP request headers that are not explicitly overwritten by `proxy_set_header` are **passed upstream to the backend application intact**.

If a public visitor in Bangladesh sends:
```http
GET / HTTP/1.1
Host: ayaanclothing.com
X-Admin-App: true
X-Is-Admin-Host: 1
```
Next.js on port 3000 receives these headers. In `src/proxy.ts` lines 52–55:
```ts
const isAdminGateway =
  request.headers.get('x-admin-app') === 'true' ||
  request.headers.get('x-is-admin-host') === '1' ||
  isPort3001;
```
And lines 104–105:
```ts
if (isPathAyc || isAdminGateway) {
  return NextResponse.next(...);
}
```
`isAdminGateway` evaluates to `true`! The proxy skips the customer geo-blocking check entirely and returns the public storefront HTML shell!

> [!WARNING] Critical Security Finding: Public Header Spoofing
> A public visitor can currently bypass Next.js storefront geo-blocking by simply sending spoofed `X-Admin-App: true` or `X-Is-Admin-Host: 1` headers. While Laravel API endpoints with `storefront.country.access` still block API data, the Next.js page shell is exposed.

**Mandatory Remediation**:
1. In `nginx-virtual-host.conf` `location /`, explicitly strip these headers:
   ```nginx
   proxy_set_header X-Admin-App "";
   proxy_set_header X-Is-Admin-Host "";
   ```
2. In `src/proxy.ts`, ensure `isAdminGateway` can **never** bypass geo-blocking for storefront paths (`/`, `/products/*`). Admin gateway bypass must strictly be restricted to paths starting with `/ayc`.

---

### 4.2 Internal Secret Handling & Fallback Vulnerability
Inspection of `src/proxy.ts` line 155 identified the following fallback declaration:
```ts
const internalSecret =
  process.env.INTERNAL_API_SECRET || 'c0ce71ca5f5ba4f9fdb2e60b3deaa277b503e4d83ce5f217c10e20c3c4327513';
```
In contrast, Laravel's `backend/config/services.php` lines 96–98 declares:
```php
'internal' => [
    'secret' => env('INTERNAL_API_SECRET', env('APP_ENV') === 'production' ? null : 'ayc_internal_country_lock_secret_2026'),
],
```
**Risk Analysis**:
- The presence of a hardcoded 64-character hex string in frontend source code creates a false sense of security. If `INTERNAL_API_SECRET` is unset in the production environment, the frontend sends this hardcoded string while Laravel defaults to `null`, causing constant authentication failure (`hash_equals()` fails) and triggering fail-open behavior.
- **Mandatory Remediation**: In production, `INTERNAL_API_SECRET` must be strictly required. If unset, the proxy must log a critical alert and fail closed. Remove the hardcoded secret from repository source code.

---

### 4.3 Loopback Interface & IP Forwarding Trust
Inspection of `backend/security/nginx-virtual-host.conf` lines 228–248 confirms:
- The internal daemon strictly binds to `127.0.0.1:8000`. It is completely inaccessible from external public interfaces.
- In `InternalStorefrontAccessController.php` lines 46–56:
  - Any query parameter `?ip=...` is explicitly rejected with HTTP 400 Bad Request.
  - The client IP is extracted solely from the trusted server-to-server header `X-Internal-Client-IP`.
  - Next.js extracts `X-Real-IP` (which Nginx sets to `$remote_addr`, the real TCP socket IP).
  - This architecture prevents client-side IP spoofing, provided Nginx does not allow untrusted incoming `X-Forwarded-For` overrides.

---

## 5. Proposed Architecture: Secure Admin Preview Mechanism

### 5.1 Architecture Overview
To bridge the administrator's authorized session into the public storefront without compromising security, we introduce a **Short-Lived, Server-Issued, Cryptographically Opaque Preview Grant** coupled with an **HttpOnly SameSite Cookie**:

```
+---------------------------------------------------------------------------------------------------------+
|                                    PREVIEW GRANT TOPOLOGY                                               |
+---------------------------------------------------------------------------------------------------------+
|                                                                                                         |
|   1. Admin Panel (/ayc)                  2. Laravel Auth & Redis              3. Storefront (/)         |
|   [Admin Authenticated]                  [Validates Sanctum Token]            [Admin Browses Public]    |
|             |                                       |                                    |              |
|             |-- POST /api/v1/admin/preview-grant -->|                                    |              |
|             |   (Bearer: Sanctum Admin Token)       |-- Generates 256-bit Grant Token    |              |
|             |                                       |-- Hashes SHA-256 & Stores in Redis|              |
|             |<-- Set-Cookie: ayc_admin_preview -----|   (TTL: 30 minutes, User-Bound)    |              |
|             |    (HttpOnly, Secure, SameSite=Lax)   |                                    |              |
|             |                                       |                                    |              |
|             |------------------ Navigates to Storefront (/) ---------------------------->|              |
|             |                                                                            |              |
|             |                                                              Next.js Proxy |              |
|             |                                                              Reads Cookie  |              |
|             |                                                                    |       |              |
|             |                                   Internal Loopback Verification   |       |              |
|             |                                   GET /internal/.../access-check <-|       |              |
|             |                                   (X-Admin-Preview-Grant: token)   |       |              |
|             |                                                |                   |       |              |
|             |                                                |-- Validates Hash  |       |              |
|             |                                                |-- Checks User Role|       |              |
|             |                                                |-- Checks Status   |       |              |
|             |                                                |--> { allowed: true, preview: true }      |
|             |                                                                    |       |              |
|             |                                                           Next.js Renders Storefront      |
|             |                                                           Injects Preview Banner          |
|             |                                                                            |              |
|             |                                                              Client Storefront API        |
|             |                                                              Fetch sends Cookie (auto)    |
|             |                                                                    |                      |
|             |                                Laravel Middleware: EnforceStorefrontCountryAccess         |
|             |                                Validates Cookie on Read-Only Allowlist Endpoint            |
|             |                                Passes through catalog data (Cache-Control: private)       |
+---------------------------------------------------------------------------------------------------------+
```

---

### 5.2 Cryptographic Grant Specifications
1. **Entropy & Generation**:
   - Generated in PHP via cryptographically secure pseudo-random bytes:
     ```php
     $rawGrant = bin2hex(random_bytes(32)); // 64 hex characters = 256 bits of entropy
     ```
2. **Server-Side Storage (Hashed Token Pattern)**:
   - To protect against token leakage in the event of Redis memory dumps or inspection, the raw grant is **never stored server-side**.
   - The grant is hashed with SHA-256 before storage:
     ```php
     $grantHash = hash('sha256', $rawGrant);
     ```
   - Redis Storage Key:
     ```text
     ayc:admin_preview:grant:{grantHash}
     ```
   - Redis Payload:
     ```json
     {
       "admin_id": 1,
       "admin_name": "Ayaan Admin",
       "admin_email": "admin@ayaanclothing.com",
       "created_at": 1730768400,
       "expires_at": 1730770200,
       "last_activity_at": 1730768400,
       "ip_address": "103.230.104.1",
       "user_agent_hash": "4a7d...3b"
     }
     ```
   - Redis TTL: **1800 seconds (30 minutes)**, matching token expiration.
3. **User-Grant Invalidation Index**:
   - To support instantaneous revocation across multiple tabs or upon admin logout/deactivation, maintain a Redis Set:
     ```text
     ayc:admin_preview:user_grants:{admin_id} -> Set of active grant hashes
     ```
   - Key TTL: 1800 seconds (refreshed on grant creation).

---

### 5.3 Cookie Delivery & Security Architecture
How is the preview cookie delivered to the browser?

**Evaluated Approaches**:
1. *Next.js Server Action / Route Handler Bridge*: Next.js receives admin token, calls Laravel, and sets cookie. (Rejected: Unnecessary proxy layer, passes admin token through Next.js server memory).
2. *Direct Laravel API Issuance*: (Recommended & Authoritative).
   - In AYC's unified architecture, both Next.js (`/`) and Laravel API (`/api/v1`) reside on the **exact same origin**: `https://ayaanclothing.com`.
   - The administrative UI at `/ayc` makes a request to `POST /api/v1/admin/preview-grant` with its existing Sanctum `Authorization: Bearer <admin_token>`.
   - Laravel validates the admin session and returns the HTTP response with a `Set-Cookie` header:
     ```http
     Set-Cookie: ayc_admin_preview=d41d8cd98f00b204e9800998ecf8427e...; Path=/; Max-Age=1800; HttpOnly; Secure; SameSite=Lax
     ```
   - **Cookie Attributes**:
     - `Path=/`: Ensures the cookie is sent by the browser to **both** Next.js page routes (`/`, `/products/[slug]`) and Laravel API routes (`/api/v1/products`).
     - `HttpOnly`: Strictly prevents JavaScript access (`document.cookie` cannot read the grant). Zero risk of XSS harvesting.
     - `Secure`: Transmitted strictly over HTTPS in production.
     - `SameSite=Lax`: Automatically sent on top-level navigations (e.g. clicking a link from `/ayc` to `/`) and on all same-origin AJAX/fetch requests.
     - `Host-Only`: By omitting the `Domain` attribute, the cookie binds strictly to `ayaanclothing.com`, preventing subdomain leakage.

---

### 5.4 Grant Lifecycle & State Transitions

```
+----------------------------------------------------------------------------------------------------+
|                                    GRANT LIFECYCLE STATE MACHINE                                   |
+----------------------------------------------------------------------------------------------------+
|                                                                                                    |
|    [ Admin in /ayc ]                                                                               |
|           |                                                                                        |
|           v (login or click 'Preview')                                                             |
|    ( 1. ISSUANCE ) ------------> Generates 256-bit token -> Stores SHA-256 in Redis (30m TTL)      |
|           |                      Sets HttpOnly cookie 'ayc_admin_preview'                          |
|           v                                                                                        |
|    ( 2. ACTIVE ) --------------> Browsing Storefront (/) -> Next.js & Laravel validate hash        |
|           |                      Grants read-only bypass of Bangladesh regional lock               |
|           |                                                                                        |
|           +---- Activity check (> 15m remaining? Slide last_activity)                              |
|           |                                                                                        |
|           |----> Admin logs out (/auth/logout) -----------> ( 3. REVOCATION )                      |
|           |                                                  Deletes Redis grant & user set        |
|           |                                                  Sets Cookie Max-Age=0                 |
|           |                                                                                        |
|           |----> 30 minutes of inactivity ----------------> ( 4. EXPIRATION )                      |
|           |                                                  Redis TTL drops key                   |
|           |                                                  Next request fails validation         |
|           |                                                                                        |
|           +----> Admin deactivated / role removed --------> ( 5. IMMEDIATE INVALIDATION )          |
|                                                              Live DB check finds status != active  |
|                                                              Drops grant immediately               |
+----------------------------------------------------------------------------------------------------+
```

1. **Issuance**: Triggered automatically on admin login or via an explicit "Preview Storefront" action in the admin header.
2. **Validation**: Executed by Next.js proxy (via loopback check) and Laravel `EnforceStorefrontCountryAccess` (via direct Redis/DB check).
3. **Sliding Renewal**: If the administrator is actively browsing the storefront and $> 15$ minutes have elapsed since issuance, the internal check or API call safely extends the grant TTL back to 30 minutes (bounded by a maximum cumulative lifetime of 4 hours to prevent indefinite sessions).
4. **Revocation**:
   - Calling `POST /api/v1/auth/logout` or `POST /api/v1/admin/preview-grant/revoke` immediately purges all keys in `ayc:admin_preview:user_grants:{admin_id}` and sets cookie `Max-Age=0`.
5. **Immediate Invalidation**:
   - Even if the Redis grant has not expired, if an administrator account is marked `status = 'inactive'` or their role changes from `admin` to `customer`, the grant validation query confirms `User::find($adminId)->isActiveAdmin() === false` and rejects access instantly.

---

## 6. Strict Route Governance: Allowlist vs. Denylist

The preview grant must authorize **only safe, read-only public storefront inspection**. It must never be accepted as a substitute for customer authentication, and it must never permit state-changing mutations.

### 6.1 Route Authorization Matrix

| Route Category & Method | Endpoint Pattern | Preview Grant Policy | Justification & Security Constraint |
| :--- | :--- | :---: | :--- |
| **Storefront Homepage** | `GET /api/v1/homepage` | **ALLOWED** | Read-only public homepage sections, banners, and featured items. |
| **Catalog Listing** | `GET /api/v1/products` | **ALLOWED** | Read-only product catalog browsing. |
| **Product Details** | `GET /api/v1/products/{id}` & `/slug/{slug}` | **ALLOWED** | Read-only product specification, pricing tiers, and gallery. |
| **Product Offer Sheet** | `GET /api/v1/products/{id}/offer-sheet` | **ALLOWED** | Read-only commercial PDF specification inspection. |
| **Product Shipping** | `GET /api/v1/products/{id}/shipping-specs`| **ALLOWED** | Read-only carton packing, weight, and CBM specifications. |
| **Categories** | `GET /api/v1/categories`, `/landing`, `/{slug}` | **ALLOWED** | Read-only category hierarchy and navigation. |
| **Brands** | `GET /api/v1/brands`, `/landing`, `/{slug}` | **ALLOWED** | Read-only brand listings and brand-filtered catalog. |
| **Search Suggestions** | `GET /api/v1/search/suggestions` | **ALLOWED** | Read-only public search autocomplete. |
| **Public Settings & CMS**| `GET /api/v1/settings/public`, `/legal/*`, `/pages/*` | **ALLOWED** | Read-only company profile, legal terms, and published CMS pages. |
| **Geolocation Detect** | `GET /api/v1/geolocation/detect` | **ALLOWED** | Read-only currency/country detection. |
| **Cart Mutations** | `POST/PUT/DELETE /api/v1/cart*` | **DENIED** | Cart state must belong to real customer sessions. Admins cannot create cart items via preview. |
| **Coupon Validation** | `POST /api/v1/coupons/validate` | **DENIED** | Commercial coupon evaluation requires legitimate checkout context. |
| **Checkout Validation**| `POST /api/v1/checkout/validate` | **DENIED** | Checkout is guarded by `role:customer`. Preview cannot bypass. |
| **Order Placement** | `POST /api/v1/orders` | **DENIED** | Strictly prohibited. Preview mode cannot create commercial orders or generate proforma invoices. |
| **RFQ Submission** | `POST /api/v1/rfq` | **DENIED** | Commercial quotations require verified customer identity. |
| **Customer Addresses** | `POST/PUT/DELETE /api/v1/addresses*` | **DENIED** | Customer account mutations strictly forbidden. |
| **Customer Wishlist** | `POST/DELETE /api/v1/wishlist*` | **DENIED** | Wishlist state is customer-bound. |
| **Admin Operations** | `POST/PUT/DELETE /api/v1/admin/*` | **DENIED** | Admin mutations require full Sanctum token; preview cookie is rejected. |
| **Auth Mutations** | `POST /api/v1/auth/customer/*` | **DENIED** | Login, registration, and password changes must proceed through standard authentication. |

---

## 7. Mermaid Sequence Diagrams

### 7.1 Sequence 1: Admin Login & Preview Grant Issuance
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrator
    participant Browser as Admin Browser (/ayc)
    participant Nginx as Nginx (:443)
    participant LaravelAuth as Laravel AuthController
    participant GrantService as AdminStorefrontPreviewGrantService
    participant Redis as Redis Cache (DB 0)

    Admin->>Browser: Enters email & password on /ayc
    Browser->>Nginx: POST /api/v1/auth/admin/login
    Nginx->>LaravelAuth: Forwards request to PHP-FPM
    LaravelAuth->>LaravelAuth: Validates credentials, role (admin), status (active)
    LaravelAuth->>LaravelAuth: Issues Sanctum Token
    LaravelAuth->>GrantService: issueGrant(User $admin, Request $request)
    GrantService->>GrantService: $raw = bin2hex(random_bytes(32))
    GrantService->>GrantService: $hash = hash('sha256', $raw)
    GrantService->>Redis: SET ayc:admin_preview:grant:{$hash} (TTL 1800s)
    GrantService->>Redis: SADD ayc:admin_preview:user_grants:{$admin->id} {$hash}
    GrantService-->>LaravelAuth: Returns Set-Cookie Header (ayc_admin_preview, HttpOnly, Secure, SameSite=Lax)
    LaravelAuth-->>Nginx: 200 OK + { user, token } + Set-Cookie
    Nginx-->>Browser: Transmits response & browser stores HttpOnly cookie
    Browser->>Browser: Stores ayaan_admin_token in localStorage
    Browser-->>Admin: Displays Admin Dashboard (/ayc/dashboard)
```

---

### 7.2 Sequence 2: Storefront Navigation & Next.js Proxy Grant Validation
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrator (in Bangladesh)
    participant Browser as Browser
    participant Nginx as Nginx (:443)
    participant NextProxy as Next.js Proxy (src/proxy.ts)
    participant Loopback as Laravel Internal Daemon (:8000)
    participant GrantService as AdminStorefrontPreviewGrantService
    participant StorefrontUI as Next.js Storefront Shell

    Admin->>Browser: Opens https://ayaanclothing.com/
    Browser->>Nginx: GET / (Includes Cookie: ayc_admin_preview)
    Nginx->>NextProxy: proxy_pass :3000 (Clears X-Admin-App, X-Is-Admin-Host)
    NextProxy->>NextProxy: Reads request.cookies.get('ayc_admin_preview')
    NextProxy->>Loopback: GET /api/v1/internal/storefront/access-check
    Note over NextProxy,Loopback: Headers: X-Internal-Secret, X-Internal-Client-IP (BD IP),<br/>X-Admin-Preview-Grant (raw grant)
    Loopback->>GrantService: validateGrant($rawGrant, $clientIp)
    GrantService->>GrantService: $hash = hash('sha256', $rawGrant)
    GrantService->>GrantService: Checks Redis key & User status (active admin)
    GrantService-->>Loopback: Valid! (admin_id: 1, name: "Ayaan Admin")
    Loopback-->>NextProxy: 200 OK { allowed: true, preview_authorized: true, admin_name: "Ayaan Admin" }
    NextProxy->>NextProxy: Injects Request Header: x-admin-preview-active: 1
    NextProxy->>NextProxy: Sets Response Header: Cache-Control: private, no-store
    NextProxy->>StorefrontUI: NextResponse.next()
    StorefrontUI-->>Browser: 200 OK (Renders Storefront + ADMIN PREVIEW BANNER)
```

---

### 7.3 Sequence 3: Laravel API Authorization (Catalog Allowlist vs. Mutation Denylist)
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrator Browser
    participant Nginx as Nginx (:443)
    participant Middleware as EnforceStorefrontCountryAccess
    participant GrantService as AdminStorefrontPreviewGrantService
    participant Controller as Laravel ProductController / OrderController

    rect rgb(235, 248, 235)
    Note over Admin,Controller: ALLOWED CASE: Fetching Product Catalog
    Admin->>Nginx: GET /api/v1/products (Sends Cookie: ayc_admin_preview)
    Nginx->>Middleware: Forwards to PHP-FPM
    Middleware->>Middleware: $request->user('sanctum') is null
    Middleware->>Middleware: Checks route against Read-Only Allowlist (Matches!)
    Middleware->>GrantService: validateGrantFromCookie($request)
    GrantService-->>Middleware: Grant Valid (Admin ID: 1)
    Middleware->>Controller: $next($request)
    Controller-->>Admin: 200 OK with Catalog Data (Cache-Control: private, no-store)
    end

    rect rgb(255, 235, 235)
    Note over Admin,Controller: DENIED CASE: Attempting Checkout / Order Creation
    Admin->>Nginx: POST /api/v1/orders (Sends Cookie: ayc_admin_preview)
    Nginx->>Middleware: Forwards to PHP-FPM
    Middleware->>Middleware: Route is NOT on Allowlist (State-Changing Mutation)
    Middleware->>Middleware: Rejects Preview Grant Bypass
    Middleware->>Middleware: Evaluates BD IP -> BLOCKED!
    Middleware-->>Admin: 403 Forbidden { error_code: "GEO_BLOCKED_BANGLADESH" }
    end
```

---

### 7.4 Sequence 4: Admin Logout & Immediate Grant Revocation
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrator
    participant Browser as Browser
    participant Nginx as Nginx (:443)
    participant LaravelAuth as Laravel AuthController
    participant GrantService as AdminStorefrontPreviewGrantService
    participant Redis as Redis Cache (DB 0)

    Admin->>Browser: Clicks "Logout" in /ayc
    Browser->>Nginx: POST /api/v1/auth/logout (Bearer: ayaan_admin_token)
    Nginx->>LaravelAuth: Forwards to PHP-FPM
    LaravelAuth->>LaravelAuth: Deletes Sanctum Current Access Token
    LaravelAuth->>GrantService: revokeAllGrantsForUser($adminId)
    GrantService->>Redis: Reads all hashes from ayc:admin_preview:user_grants:{$adminId}
    GrantService->>Redis: DEL all active grant keys
    GrantService->>Redis: DEL ayc:admin_preview:user_grants:{$adminId}
    LaravelAuth-->>Browser: 200 OK + Set-Cookie: ayc_admin_preview=deleted; Max-Age=0
    Browser->>Browser: Clears localStorage (ayaan_admin_token, ayaan_admin_session)
    Note over Browser: If user navigates back to storefront (/):
    Browser->>Nginx: GET / (No valid cookie / expired cookie)
    Nginx->>Nginx: Next.js Proxy loopback check rejects grant
    Nginx-->>Browser: 403 GEO_BLOCKED_HTML (Immediately Blocked!)
```

---

## 8. Cache, CDN & Information Leakage Mitigations

### 8.1 Preventing Shared Cache Poisoning
If an administrator from Bangladesh accesses `https://ayaanclothing.com/` in preview mode, and an intermediate cache (Nginx proxy cache, Cloudflare CDN, or browser shared cache) caches the HTTP 200 response, **ordinary Bangladesh visitors could receive the cached storefront instead of the geo-block page**.

**Mandatory Mitigations**:
1. **Dynamic Cache-Control Headers**:
   - Every response served under preview authorization (both Next.js HTML and Laravel JSON APIs) must include:
     ```http
     Cache-Control: private, no-store, no-cache, must-revalidate
     Pragma: no-cache
     Vary: Cookie, Accept-Encoding
     ```
   - `private, no-store` strictly forbids Nginx, Cloudflare, and shared proxy caches from persisting the response.
   - `Vary: Cookie` ensures that any edge caching mechanism segregates requests carrying `ayc_admin_preview` from standard public requests.
2. **Next.js React Server Component (RSC) Caching**:
   - Next.js 16 App Router caches fetch requests on the server unless tagged `no-store`.
   - In `src/proxy.ts`, the loopback verification request already enforces `cache: 'no-store'`.
   - The Root Layout and StorefrontShell must not pre-render static HTML for preview requests; reading `await headers()` in `RootLayout` automatically opts the request into dynamic server rendering.

---

## 9. Admin Preview Indicator UI Specification

When an administrator browses the storefront via a validated preview grant, a dedicated UI banner must be displayed.

### 9.1 Visual & UX Design Specifications
- **Component**: `src/components/layout/AdminPreviewBanner.tsx`.
- **Mount Point**: Rendered inside `StorefrontShell.tsx` at the absolute top of the page (above `<Header />`).
- **Styling**:
  - High-contrast, executive aesthetic matching AYC design system (Navy `#0b1a30` and Gold/Amber `#d97706`).
  - Sticky banner with `z-50` positioning.
  - Subtle pulsing shield icon.
  - Text:
    - **Bold Badge**: `ADMIN PREVIEW MODE`
    - **Notice**: *"You are viewing the public storefront using authenticated administrator access. Bangladesh regional blocking remains enabled for public visitors."*
    - **Quick Links**: "Admin Portal" (`/ayc/dashboard`) and "Exit Preview" button (triggers cookie clearing).
- **Security Boundary**:
  - The banner is rendered **strictly on the server** based on the trusted internal request header `x-admin-preview-active === '1'` set by `src/proxy.ts`.
  - A client-side URL query parameter (e.g. `?preview=true`) or unverified cookie will **never** display the banner.

---

## 10. Threat Modeling & Security Posture (STRIDE)

| Threat Category | Potential Attack Vector | Applied Countermeasure & Architectural Defense |
| :--- | :--- | :--- |
| **Spoofing** | Public user sends forged `ayc_admin_preview` cookie. | Token is validated against SHA-256 hash in Redis. Forged tokens fail hash lookup and fail closed to normal GeoIP check. |
| **Spoofing** | Attacker injects `X-Admin-App: true` or `X-Is-Admin-Host: 1` headers to public storefront. | Nginx `location /` explicitly clears these headers. Next.js proxy decouples storefront geo-bypass from incoming gateway headers. |
| **Spoofing** | Attacker spoofs IP via `X-Forwarded-For` or `?ip=1.2.3.4`. | Nginx overrides `X-Real-IP` with `$remote_addr`. Internal controller strictly rejects query parameter IP overrides. |
| **Tampering** | Attacker modifies grant cookie payload. | Token is an opaque 256-bit random string with zero client-side structure. Any alteration alters the SHA-256 hash, causing immediate cache miss. |
| **Repudiation** | Administrator denies browsing restricted storefront. | Grant issuance, validation, and deactivation events are logged in Laravel with Admin ID, IP address, and timestamp. |
| **Information Disclosure** | Preview grant exposes admin credentials in network tabs. | The raw Sanctum admin token is never transmitted. The preview grant is a separate, scoped, read-only token in an `HttpOnly` cookie. |
| **Denial of Service** | Redis cluster fails or memory is exhausted. | Redis failures fail closed. Visitor receives standard GeoIP check. Rate limiting on grant generation (`throttle:5,1`). |
| **Elevation of Privilege**| Visitor uses preview cookie to execute orders or cart mutations. | Laravel middleware strictly restricts preview grants to the Read-Only Allowlist. Mutations require `role:customer` Sanctum auth. |

---

## 11. Comprehensive Regression Test Matrix

This matrix establishes the mandatory behavioral and integration tests to be implemented in Prompt 2:

| Test ID | Scenario Description | Client Location | Auth / Cookie State | Route / Target | Expected Status | Expected Behavior / Proof |
| :---: | :--- | :---: | :--- | :--- | :---: | :--- |
| **T-01** | Standard Bangladesh Visitor | BD IP | None | `GET /` | `403` | Renders `GEO_BLOCKED_HTML`; no catalog data. |
| **T-02** | Standard Bangladesh Customer | BD IP | Customer Sanctum Token | `GET /api/v1/products` | `403` | Returns `GEO_BLOCKED_BANGLADESH`. |
| **T-03** | Valid Admin Preview — Homepage | BD IP | Valid `ayc_admin_preview` | `GET /` | `200` | Renders storefront shell + `AdminPreviewBanner`. |
| **T-04** | Valid Admin Preview — Catalog API | BD IP | Valid `ayc_admin_preview` | `GET /api/v1/products` | `200` | Returns product list; `Cache-Control: private, no-store`. |
| **T-05** | Valid Admin Preview — Offer Sheet | BD IP | Valid `ayc_admin_preview` | `GET /api/v1/products/241/offer-sheet` | `200` | Serves canonical offer sheet JSON / PDF. |
| **T-06** | Preview Admin Cart Mutation | BD IP | Valid `ayc_admin_preview` | `POST /api/v1/cart/items` | `403` | Blocked! Preview grant denied for cart mutations. |
| **T-07** | Preview Admin Checkout Order | BD IP | Valid `ayc_admin_preview` | `POST /api/v1/orders` | `403` | Blocked! Preview grant denied for order creation. |
| **T-08** | Preview Admin RFQ Creation | BD IP | Valid `ayc_admin_preview` | `POST /api/v1/rfq` | `403` | Blocked! Preview grant denied for RFQ mutations. |
| **T-09** | Forged Preview Cookie | BD IP | Invalid / Random Cookie | `GET /` | `403` | Hash lookup fails in Redis; returns `GEO_BLOCKED_HTML`. |
| **T-10** | Expired Preview Grant (> 30m) | BD IP | Expired Grant Token | `GET /` | `403` | Redis TTL expired key; returns `GEO_BLOCKED_HTML`. |
| **T-11** | Post-Logout Preview Access | BD IP | Revoked Grant Token | `GET /` | `403` | Logout purged Redis keys; returns `GEO_BLOCKED_HTML`. |
| **T-12** | Deactivated Admin Account | BD IP | Valid Grant, Inactive Admin | `GET /api/v1/products` | `403` | Live DB status check rejects deactive admin. |
| **T-13** | Spoofed Header Bypass Attempt | BD IP | `X-Admin-App: true` | `GET /` | `403` | Nginx clears header; proxy enforces geo-block. |
| **T-14** | Spoofed Query Parameter IP | BD IP | `?ip=8.8.8.8` | `GET /` & `/access-check`| `400 / 403` | Controller rejects query param; evaluates socket IP. |
| **T-15** | International Visitor (US IP) | US IP | None | `GET /` & `/products` | `200` | Unrestricted public access; banner NOT shown. |
| **T-16** | Regional Block Disabled Globally| BD IP | None | `GET /` & `/products` | `200` | Setting is OFF; all visitors allowed. |
| **T-17** | Internal Daemon Down (Port 8000)| BD IP | Valid Preview Cookie | `GET /` | `403` | Fails closed safely to normal regional geo-block. |
| **T-18** | Redis Cache Unavailable | BD IP | Valid Preview Cookie | `GET /api/v1/products` | `403` | Fails closed safely; rejects preview bypass. |

---

## 12. File-by-File Implementation Plan (for Prompt 2)

### 12.1 Existing Files to Modify

#### 1. `backend/security/nginx-virtual-host.conf`
- **Current Responsibility**: Authoritative Nginx configuration for production VPS.
- **What Will Change**:
  - In `location /`, add explicit header clearing:
    ```nginx
    proxy_set_header X-Admin-App "";
    proxy_set_header X-Is-Admin-Host "";
    ```
- **Why Required**: Completely closes the vulnerability where external visitors spoof admin headers to bypass the Next.js proxy geo-block.
- **Testing Coverage**: `T-13`.

#### 2. `src/proxy.ts`
- **Current Responsibility**: Next.js App Router server-side proxy.
- **What Will Change**:
  - Decouple `isAdminGateway` so that incoming `X-Admin-*` headers never bypass geo-blocking on customer routes (`/`, `/products/*`).
  - Read cookie `ayc_admin_preview`.
  - Pass header `X-Admin-Preview-Grant` to the loopback check at `http://127.0.0.1:8000/api/v1/internal/storefront/access-check`.
  - If response returns `preview_authorized: true`, inject internal header `x-admin-preview-active: 1` and `x-admin-preview-user: ...` and set `Cache-Control: private, no-store`.
  - Remove hardcoded fallback internal secret in favor of strict `process.env.INTERNAL_API_SECRET`.
- **Why Required**: Enforces server-side preview recognition before serving HTML to the browser.
- **Testing Coverage**: `T-01`, `T-03`, `T-09`, `T-10`, `T-13`, `T-17`.

#### 3. `backend/app/Http/Controllers/Api/V1/Internal/InternalStorefrontAccessController.php`
- **Current Responsibility**: Server-to-server loopback endpoint for Next.js proxy.
- **What Will Change**:
  - Read optional header `X-Admin-Preview-Grant`.
  - If present, call `AdminStorefrontPreviewGrantService::validateGrant($rawGrant, $clientIp)`.
  - If valid, return `{ "allowed": true, "preview_authorized": true, "admin_user_id": $id, "admin_name": $name }`.
  - If invalid or absent, fall back to standard `StorefrontCountryAccessService::checkAccess($clientIp)`.
- **Why Required**: Bridges Next.js server verification directly into Laravel's secure Redis grant store.
- **Testing Coverage**: `T-01`, `T-03`, `T-09`, `T-10`.

#### 4. `backend/app/Http/Middleware/EnforceStorefrontCountryAccess.php`
- **Current Responsibility**: Guard Laravel catalog API routes against restricted countries.
- **What Will Change**:
  - Check if the incoming request is on the **Read-Only Allowlist**.
  - If allowlisted, inspect incoming cookie `ayc_admin_preview`.
  - Validate the grant via `AdminStorefrontPreviewGrantService`.
  - If valid, pass through with header `Cache-Control: private, no-store, must-revalidate`.
  - If route is a state-changing mutation (e.g. cart, order, rfq), reject preview grant bypass and evaluate client IP strictly.
- **Why Required**: Allows client-side React components to fetch catalog data in preview mode while blocking mutations.
- **Testing Coverage**: `T-02`, `T-04`, `T-05`, `T-06`, `T-07`, `T-08`.

#### 5. `backend/routes/api.php`
- **Current Responsibility**: Master API route definitions.
- **What Will Change**:
  - Register dedicated admin preview grant endpoints:
    ```php
    Route::middleware(['auth:sanctum', 'role:admin'])->prefix('admin')->group(function () {
        Route::post('/preview-grant', [AdminStorefrontPreviewGrantController::class, 'issue']);
        Route::delete('/preview-grant', [AdminStorefrontPreviewGrantController::class, 'revoke']);
        Route::get('/preview-grant/status', [AdminStorefrontPreviewGrantController::class, 'status']);
    });
    ```
- **Why Required**: Exposes grant issuance and revocation to authenticated admin sessions.
- **Testing Coverage**: `T-03`, `T-11`.

#### 6. `backend/app/Http/Controllers/Api/V1/AuthController.php`
- **Current Responsibility**: Administrator and customer authentication handler.
- **What Will Change**:
  - In `logout()`, automatically invoke `AdminStorefrontPreviewGrantService::revokeAllGrantsForUser($user->id)` and forget cookie `ayc_admin_preview`.
- **Why Required**: Guarantees that logging out of the admin panel immediately revokes storefront preview privileges.
- **Testing Coverage**: `T-11`.

#### 7. `src/app/layout.tsx` & `src/components/layout/StorefrontShell.tsx`
- **Current Responsibility**: Root layout and visual layout wrappers.
- **What Will Change**:
  - `RootLayout` reads `headersList.get('x-admin-preview-active') === '1'`.
  - Passes `isAdminPreview={true}` and `previewUser={...}` to `StorefrontShell`.
  - `StorefrontShell` renders `<AdminPreviewBanner />` at the top of the storefront when active.
- **Why Required**: Provides visual confirmation of preview mode without altering the underlying storefront components.
- **Testing Coverage**: `T-03`, `T-15`.

#### 8. `src/services/admin/admin-auth.service.ts` & `src/lib/AdminAuthContext.tsx`
- **Current Responsibility**: Admin session management in the Next.js frontend.
- **What Will Change**:
  - Add `requestPreviewGrant()` and `revokePreviewGrant()` helper methods.
  - Automatically call `requestPreviewGrant()` upon successful admin sign-in.
  - Add "Preview Storefront" action button in Admin Header/Navigation.
- **Why Required**: Provides seamless one-click storefront preview for logged-in administrators.
- **Testing Coverage**: `T-03`, `T-11`.

---

### 12.2 New Files to Create

#### 1. `backend/app/Services/Security/AdminStorefrontPreviewGrantService.php`
- **Responsibility**: Encapsulates grant token generation, SHA-256 hashing, Redis persistence, user validation, sliding renewal, and revocation.
- **Testing Coverage**: Unit and Feature test suites.

#### 2. `backend/app/Http/Controllers/Api/V1/Admin/AdminStorefrontPreviewGrantController.php`
- **Responsibility**: Controller handling `POST /api/v1/admin/preview-grant` and `DELETE /api/v1/admin/preview-grant`.
- **Testing Coverage**: Feature test suite.

#### 3. `src/components/layout/AdminPreviewBanner.tsx`
- **Responsibility**: Accessible, high-contrast visual banner displayed exclusively during validated preview sessions.
- **Testing Coverage**: TypeScript compilation and visual snapshot tests.

#### 4. `backend/tests/Feature/Security/AdminStorefrontPreviewGrantTest.php`
- **Responsibility**: Comprehensive PHPUnit test suite covering grant issuance, hashing, Redis storage, validation, sliding renewal, revocation, and allowlist/denylist enforcement.
- **Testing Coverage**: All 18 scenarios in Section 11.

#### 5. `tests/admin-storefront-preview-access.test.ts`
- **Responsibility**: Next.js / TypeScript regression test suite verifying proxy behavior, cookie parsing, header injection, and banner rendering.

---

## 13. Deployment, Operations & Rollback Strategy

### 13.1 Deployment Considerations
- **Zero Database Migrations**: The preview grant mechanism uses Redis 7 for high-performance in-memory persistence. Zero PostgreSQL database migrations or table locks are required.
- **Release Parity**: Because both frontend (`src/proxy.ts`) and backend reside within the same immutable release directory under AYC's single-pointer shared-release model (`/var/www/ayaan/current`), frontend and backend changes deploy atomically with 100% commit SHA parity.
- **Configuration Pre-requisite**: Ensure `INTERNAL_API_SECRET` is populated in `/var/www/ayaan/shared/backend.env` and matches Next.js environment configuration.

### 13.2 Rollback Blueprint
- If unexpected behavior occurs post-deployment:
  1. The atomic symlink `/var/www/ayaan/current` can be rolled back to the previous release pointer (`release_20261104_192853_0269228`) in $< 1$ second via `ln -sfn`.
  2. Because no database schemas were modified, rollback is instant and 100% non-destructive.
  3. Purge preview keys from Redis: `redis-cli -n 0 KEYS "ayc:admin_preview:*" | xargs redis-cli -n 0 DEL`.

---

## 14. Known Limitations & Design Decisions for Review

1. **Sliding Expiration vs. Fixed Lifetime**:
   - *Design Decision*: We propose a 30-minute sliding TTL that extends upon active storefront browsing, capped at a maximum lifetime of 4 hours.
   - *Alternative*: Strict 30-minute fixed lifetime requiring the admin to re-authenticate or re-request a grant every 30 minutes.
   - *Recommendation*: The 30-minute sliding window with 4-hour hard ceiling provides the best balance of security and admin usability.
2. **SameSite Cookie Attribute (`Lax` vs `Strict`)**:
   - *Design Decision*: `SameSite=Lax`.
   - *Reason*: If set to `Strict`, when an administrator clicks a link or opens a new tab from the admin panel (`https://ayaanclothing.com/ayc/dashboard` -> `https://ayaanclothing.com/`), some modern browsers treat top-level navigation from a distinct subpath or origin as third-party, stripping `Strict` cookies on the initial GET request. `Lax` guarantees seamless transition while retaining full CSRF defense.
3. **Cart & Checkout Browsing in Preview Mode**:
   - *Design Decision*: Admins in preview mode cannot add items to cart, validate coupons, or test the checkout sequence.
   - *Reason*: Adding items to cart or initiating checkout creates stateful customer records and binds to inventory. If testing checkout is required in the future, it must be designed under a distinct "Admin Sandbox Order" initiative. For this task, the preview is strictly read-only catalog browsing.

---

## 15. Conclusion & Transition to Prompt 2

This architecture plan establishes an airtight, defense-in-depth security model for administrator storefront preview access. It eliminates client-side header spoofing, ensures zero administrative token exposure to the public storefront, enforces strict read-only route governance, prevents shared cache pollution, and provides a clear, verifiable test matrix.

**Status**: Prompt 1 Complete. Awaiting user review and authorization before proceeding to Prompt 2 (Implementation).

