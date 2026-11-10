# 15 — Security, Privacy & Access Control

## 1. Security Architecture & Threat Defense Model

AYAAN CLOTHING operates a multi-layered defense-in-depth security architecture designed to safeguard wholesale commercial transactions, proprietary garment pricing, customer tax credentials, and internal administrative controls.

```mermaid
graph TD
    Client["Client Request"]

    subgraph Layer1["Layer 1: Edge & Network Security"]
        NginxTLS["TLS 1.3 Encryption & HSTS"]
        HeaderStrip["Strip Untrusted Admin & Preview Headers"]
        GeoIPDetect["MaxMind GeoIP2 Country Resolution"]
    end

    subgraph Layer2["Layer 2: Gateway & Rate Limiting"]
        NextProxy["Next.js Fail-Closed Proxy (src/proxy.ts)"]
        ThrottleGate["Laravel Route Throttling (Redis Token Bucket)"]
        BotShield["NativeBotProtectionService (Honeypot & Timed Tokens)"]
    end

    subgraph Layer3["Layer 3: Authentication & Token Security"]
        SanctumAuth["Sanctum Bearer Token Validation"]
        PreviewGrant["Admin Preview Grant Hash Check (Redis DB 0)"]
        UserStatusCheck["Active Account Status Assertion (status === 'active')"]
    end

    subgraph Layer4["Layer 4: Authorization & Application Defense"]
        RBACGate["Granular RBAC Permission Verification"]
        CustomerBoundary["Multi-Tenant Customer Isolation (WHERE user_id = :id)"]
        ParametrizedSQL["Eloquent ORM SQL Injection Prevention"]
        SvgSanitizer["SVG / WebP Media Sanitization"]
    end

    Client --> Layer1 --> Layer2 --> Layer3 --> Layer4
```

---

## 2. Regional Access Control: Bangladesh Storefront Geo-Blocking

### 2.1 Business Rationale & Policy
AYAAN CLOTHING is strictly an export-oriented international B2B manufacturing platform. Domestic retail transactions within Bangladesh are handled through separate physical channels. By executive directive, public storefront browsing from Bangladesh IP addresses is restricted to prevent domestic consumer retail inquiries and maintain wholesale export focus.

### 2.2 Global Setting Control
The regional restriction is governed dynamically by the database setting in `system_settings`:
- Key: `storefront.restrict_bangladesh`
- Value: `true` (Enabled) or `false` (Disabled)
- Cached in Redis DB 0 (`ayc:settings:public`) with automated invalidation upon administrative update.

### 2.3 IP Resolution & Fail-Closed Behavior
1. **IP Extraction**: Nginx extracts the client's public IP from the TCP connection socket (`$remote_addr`) and sets authoritative `X-Real-IP` and `X-Forwarded-For` headers.
2. **GeoIP Resolution (`GeoIpDatabaseManager`)**: Evaluates the IP against the local MaxMind `GeoLite2-Country.mmdb` database.
3. **Fail-Closed Principle**: If an incoming request to `src/proxy.ts` lacks a valid IP header or if the internal validation endpoint times out, the gateway **fails closed**, returning `HTTP 503 Service Unavailable` or `HTTP 403 Forbidden`. Untrusted client-supplied headers are completely ignored.
4. **Visitor Experience**: Blocked visitors receive a custom branded HTML screen (`HTTP 403 Forbidden`) explaining the international export restriction.

---

## 3. Administrative Storefront Preview Architecture

To allow internal merchandisers and executives in Dhaka to inspect the live storefront without disabling the global restriction, the platform implements an **authenticated administrative preview grant system**.

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Internal Admin in Bangladesh
    participant AdminApp as Admin Portal (/ayc)
    participant AuthApi as AuthController (/api/v1/auth/admin/login)
    participant GrantService as AdminStorefrontPreviewGrantService
    participant Redis as Redis DB 0
    participant Storefront as Next.js Storefront (ayaanclothing.com)
    participant Proxy as Next.js Gateway (src/proxy.ts)

    Admin->>AdminApp: Authenticate with Active Admin Credentials
    AdminApp->>AuthApi: POST /api/v1/auth/admin/login
    AuthApi->>GrantService: issueGrant(user, clientIp, sanctumToken)
    GrantService->>GrantService: Generate 256-bit CSPRNG Token
    GrantService->>Redis: Set Key ayc:admin_preview:grant:<sha256> (30m Sliding TTL)
    AuthApi-->>AdminApp: Set-Cookie: ayc_admin_preview=<grant>; HttpOnly; Secure; SameSite=Lax
    Note over Admin,Storefront: Direct Navigation in Second Tab across Browser
    Admin->>Storefront: GET / (Address bar navigation in same profile)
    Storefront->>Proxy: Intercept Request & Extract Cookie
    Proxy->>GrantService: Validate Grant & Sanctum Binding
    GrantService->>Redis: Check Key Exists & User Active
    Redis-->>Proxy: Grant Valid
    Proxy-->>Storefront: Inject Admin Preview Mode Banner
    Storefront-->>Admin: HTTP 200 OK (Public Storefront Rendered)
```

### 3.1 Cryptographic Grant Generation & Storage
- **Token Generation**: Generated using a cryptographically secure pseudo-random number generator (`random_bytes(32)`), producing a 64-character hexadecimal token.
- **Server-Side Hash Storage**: The raw token is **never stored directly**. It is hashed using SHA-256 and stored as a Redis key:
  ```text
  Key:   ayc:admin_preview:grant:<sha256(raw_grant)>
  Value: {"user_id": 3, "sanctum_token_id": 166, "issued_at": 1731148800, "client_ip": "..."}
  ```

### 3.2 Sanctum Token Binding & Instant Revocation
- **Cryptographic Binding**: The preview grant is explicitly bound to the ID of the Sanctum personal access token generated during admin login.
- **Instant Revocation on Logout**: When the administrator signs out (`POST /api/v1/auth/logout`), the Sanctum token is deleted from PostgreSQL, and `AdminStorefrontPreviewGrantService::revokeCurrentGrant()` purges the Redis grant key. Any subsequent storefront request from that browser immediately reverts to `HTTP 403 Forbidden`.

### 3.3 Sliding TTL with 4-Hour Absolute Ceiling
- **Sliding Window**: Every active navigation on the storefront refreshes the grant's Redis TTL to 30 minutes.
- **Absolute Ceiling**: Grants enforce a hard 4-hour lifetime from `issued_at`. After 4 hours, the grant expires regardless of activity, requiring the administrator to re-verify their session.

### 3.4 Protected Customer Mutation Shielding
> [!IMPORTANT]
> The admin preview grant is **strictly read-only**. Customer state-mutation endpoints (`POST /api/v1/cart`, `POST /api/v1/orders`, `POST /api/v1/rfq`, wishlist modifications) strictly reject all requests originating from Bangladesh IPs with `HTTP 403 GEO_BLOCKED_BANGLADESH`, ensuring that 0 test or accidental commercial orders are written to production from restricted territories.

---

## 4. Application Security & Defense Mechanisms

### 4.1 Native Bot & Spam Defense (`NativeBotProtectionService`)
Public forms (RFQ submissions, contact inquiries, and login forms) are guarded without intrusive third-party CAPTCHAs:
1. **Dynamic Form Token**: Submissions must present a valid `X-Form-Token` obtained within the preceding 10 minutes.
2. **Hidden Honeypot Field**: Forms include a hidden input (`website_url_hp`) styled off-screen. Automated spam scripts that populate this field are rejected instantly.
3. **Submission Timing Window**: Submissions completed in less than 1.0 second are flagged as automated bot scripts and rejected with `HTTP 422 Unprocessable Entity`.

### 4.2 SQL Injection & Mass Assignment Defense
- **Parameterized SQL**: All database interactions use Eloquent ORM or PDO parameterized bindings. Raw SQL concatenation is strictly prohibited.
- **Strict Mass Assignment**: Models define explicit `$fillable` arrays. Sensitive fields (`is_super_admin`, `role`, `status`, `buying_price`) are strictly guarded against mass assignment in public controllers.

### 4.3 Media Sanitization Pipeline
- **SVG Sanitization (`SvgSanitizer`)**: Brand logos and custom graphics uploaded as SVG are parsed via an XML DOM sanitizer that strips `<script>`, `onload`, `javascript:`, and external entity injection attempts.
- **Raster Re-encoding**: Customer wire slips and product images are re-encoded into WebP format using `Intervention/Image`, stripping malicious metadata or embedded executable payloads.

### 4.4 Data Isolation & Multi-Tenancy
- Multi-tenant data segregation is strictly enforced at the database query level:
  - Customer order queries enforce `WHERE user_id = :auth_id`.
  - Sales manager queries enforce `WHERE coupon_id IN (:manager_owned_coupons)`.
  - Direct URL access to sensitive documents (`/order-access/[reference]`) requires cryptographically signed single-use access tokens.
