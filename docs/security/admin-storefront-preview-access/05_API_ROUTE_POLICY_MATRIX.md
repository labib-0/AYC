# AYAAN CLOTHING (AYC) — API Route Security & Policy Matrix
## Document 05: Exhaustive Storefront Country Access & Admin Preview Policy Audit

**Document Purpose**: Comprehensive, exhaustive audit and architectural specification of all API route clusters in `backend/routes/api.php`. Defines authentication requirements, role boundaries, country geo-blocking enforcement, preview grant permissions, sensitivity classification, and security rationales.  
**Audience**: Security Auditors, Backend Engineers, Full-Stack Developers, DevSecOps.  
**Authoritative Status**: Active Repository Specification (PR #22 Baseline).  
**Repository**: `ayaanclproject26-max/ayaan`  
**Base Commit**: `347166ce1e8c3f41396dd891b1fd06143376bd0c`  
**Feature Branch**: `fix/admin-storefront-preview-access-hardening`  

---

## 1. Executive Summary & Policy Taxonomy

AYAAN CLOTHING enforces a multi-tier regional access policy designed to protect wholesale commercial pricing, prevent domestic market distortion in Bangladesh, and uphold high-integrity B2B export workflows.

The system distinguishes between four operational sensitivity levels:
1. **Public Operational (PO)**: Vital infrastructure, system health, legal disclosures, and edge geolocation endpoints. Accessible globally without restriction.
2. **Public Storefront (PS)**: Public-facing catalog, landing pages, CMS content, and product specifications. Subject to regional country restriction (`storefront.country.access`); accessible to international visitors, active administrators, and administrators holding valid `ayc_admin_preview` grants.
3. **Protected Customer (PC)**: Authenticated buyer operations including cart management, checkout, order submission, customer address books, RFQs, quotations, and wishlists. Strictly guarded by `auth:sanctum` + `role:customer` + `storefront.country.access`. **Preview grants are strictly read-only and CANNOT execute customer mutations.**
4. **Administrative & Internal (AI)**: Dedicated administrative management suite (`role:admin`) and server-to-server proxy verification (`X-Internal-Secret`). Administrative endpoints are isolated from storefront geo-blocking; internal endpoints reject unauthenticated external callers.

---

## 2. API Route Policy Clusters

### Cluster 1: System Health & Infrastructure

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/health` | None | None | None | N/A | Public Operational | External monitoring agents (Hostinger VPS health, Docker healthchecks) must poll health without geo-restriction. |
| `GET` | `/api/v1/health` | None | None | None | N/A | Public Operational | Standard v1 API health probe for load balancers and local dev proxies. |

---

### Cluster 2: Public Settings, Legal & Information

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/settings/public` | None | None | None | N/A | Public Operational | Required by storefront bootstrapper to determine site name, currency, contact email, and whether Bangladesh blocking is active. |
| `GET` | `/api/v1/legal/{type}` | None | None | None | N/A | Public Operational | Terms of Service, Privacy Policy, and Export Compliance terms must be readable globally for transparency and legal compliance. |
| `GET` | `/api/v1/faqs` | None | None | None | N/A | Public Operational | General informational FAQ content accessible to all visitors. |

---

### Cluster 3: Geolocation & Security Nonces

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/geolocation/detect` | None | None | None | N/A | Public Operational | Resolves client IP geolocation using MaxMind GeoLite2. Must remain open so edge proxies can discover client location. |
| `GET` | `/api/v1/location/detect` | None | None | None | N/A | Public Operational | Backward-compatible alias for `/geolocation/detect`. |
| `GET` | `/api/v1/security/form-token` | None | None | None | N/A | Public Operational | Generates HMAC-signed bot-mitigation nonces for login and public inquiry forms. |

---

### Cluster 4: Public Storefront CMS Pages

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/pages/footer` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Storefront navigation footer links. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/pages/published` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | List of published CMS content pages. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/pages/{slug}` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Full CMS page body with rich text and hero banner. Blocked in Bangladesh; viewable under admin preview. |

---

### Cluster 5: Public Form Submissions (Contact & Wholesale Inquiries)

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/public/forms/{formKey}/submissions` | None | None | `storefront.country.access` | **NO (Blocked)** | Public Mutation | Prevents domestic inquiries and spam when domestic market is blocked. Preview grants cannot submit forms. |

---

### Cluster 6: Authentication & Password Recovery

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | None | None | None | N/A | Public Auth | Customer registration. Rate-limited via `throttle:auth-register`. |
| `POST` | `/api/v1/auth/login` | None | None | None | N/A | Public Auth | Customer authentication endpoint. |
| `POST` | `/api/v1/auth/customer/login` | None | None | None | N/A | Public Auth | Explicit customer login alias. |
| `POST` | `/api/v1/auth/admin/login` | None | None | None | N/A | Admin Auth | Dedicated administrator login. Accessible globally from `/ayc` without country blocking. |
| `POST` | `/api/v1/admin/login` | None | None | None | N/A | Admin Auth | Direct alias for administrator login. |
| `POST` | `/api/v1/admin/auth/login` | None | None | None | N/A | Admin Auth | Alternative alias for administrator login. |
| `POST` | `/api/v1/auth/password/forgot` | None | None | None | N/A | Public Auth | Password reset request; rate-limited. |
| `POST` | `/api/v1/auth/password/reset` | None | None | None | N/A | Public Auth | Password reset execution; rate-limited. |
| `GET` | `/api/v1/auth/email/verify/{id}/{hash}` | None | None | None | N/A | Verification | Signed URL email verification link handler. |
| `POST` | `/api/v1/auth/email/verify-with-credentials` | None | None | None | N/A | Verification | Authenticated email verification. |
| `POST` | `/api/v1/auth/email/verification-notification` | None | None | None | N/A | Verification | Resends email verification link. |
| `GET` | `/api/v1/auth/google/redirect` | None | None | None | N/A | Customer OAuth | Socialite Google OAuth redirect; restricted to customer accounts. |
| `GET` | `/api/v1/auth/google/callback` | None | None | None | N/A | Customer OAuth | Socialite Google OAuth callback. |
| `POST` | `/api/v1/auth/logout` | `auth:sanctum` | Any | None | N/A | Protected Auth | Revokes Sanctum personal access token. |
| `GET` | `/api/v1/auth/me` | `auth:sanctum` | Any | None | N/A | Protected Auth | Returns currently authenticated user entity (customer or admin). |

---

### Cluster 7: Search Suggestions & Search History

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/search/suggestions` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Product live search autocomplete. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/search/history` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Retrieves visitor search history. Blocked in Bangladesh; viewable under admin preview. |
| `POST` | `/api/v1/search/history` | None | None | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Records visitor search term. POST method is ineligible for read-only preview allowlist; fails closed with HTTP 403 GEO_BLOCKED_BANGLADESH. |
| `DELETE` | `/api/v1/search/history` | None | None | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Clears visitor search history. DELETE method is ineligible for read-only preview allowlist; fails closed with HTTP 403 GEO_BLOCKED_BANGLADESH. |

---

### Cluster 8: Homepage & Landing Configuration

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/homepage` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Main storefront payload: hero banners, featured categories, curated showcase products. Blocked in Bangladesh. |
| `GET` | `/api/homepage` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Root alias for `/api/v1/homepage`. |

---

### Cluster 9: Products & Catalog

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/products` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Paginated product listing. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/products/featured` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Featured products ordered by `sort_order ASC`. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/products/statistics` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Catalog metrics. Blocked in Bangladesh. |
| `GET` | `/api/v1/products/slug/{slug}` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Single product detail by slug. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/products/{id}/shipping-specs` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Carton dimensions and packaging specs. Blocked in Bangladesh. |
| `GET` | `/api/v1/products/{id}/offer-sheet` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Offer Sheet metadata. Blocked in Bangladesh. |
| `GET` | `/api/v1/products/{id}/offer-sheet/pdf` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Canonical product offer sheet PDF download. Blocked in Bangladesh; viewable under admin preview. |
| `POST` | `/api/v1/products/bulk-offer-sheet` | None | None | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Merged multi-product offer sheet PDF generation. POST method is ineligible for read-only preview allowlist; fails closed with HTTP 403 GEO_BLOCKED_BANGLADESH. |

---

### Cluster 10: Categories & Brands

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/categories` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Active catalog categories list. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/categories/landing` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Curated categories for storefront landing. Blocked in Bangladesh. |
| `GET` | `/api/v1/categories/{slug}` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Category detail with product listing. Blocked in Bangladesh. |
| `GET` | `/api/v1/brands` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Brand catalog. Blocked in Bangladesh; viewable under admin preview. |
| `GET` | `/api/v1/brands/landing` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Showcase brands for storefront landing. Blocked in Bangladesh. |
| `GET` | `/api/v1/brands/{slug}` | None | None | `storefront.country.access` | YES (Read-Only) | Public Storefront | Brand detail with associated products. Blocked in Bangladesh. |

---

### Cluster 11: Shopping Cart Operations

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/cart` | None / Sanctum | Customer | `storefront.country.access` | **NO (Blocked)** | Protected Customer | Retrieves cart items. Excluded from read-only preview allowlist; fails closed with HTTP 403 GEO_BLOCKED_BANGLADESH under preview grant. |
| `POST` | `/api/v1/cart` | None / Sanctum | Customer | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Adds item to cart. Mutation shielded against preview grants from Bangladesh. |
| `POST` | `/api/v1/cart/items` | None / Sanctum | Customer | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Adds item alias. Shielded against preview grants from Bangladesh. |
| `PUT` | `/api/v1/cart/items` | None / Sanctum | Customer | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Updates item quantity. Shielded against preview grants from Bangladesh. |
| `DELETE` | `/api/v1/cart/items` | None / Sanctum | Customer | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Removes item. Shielded against preview grants from Bangladesh. |
| `DELETE` | `/api/v1/cart` | None / Sanctum | Customer | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Clears cart. Shielded against preview grants from Bangladesh. |

---

### Cluster 12: Checkout & Coupons

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/coupons/validate` | None | None | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Validates discount codes. Blocked in Bangladesh; preview grants cannot validate commercial discounts. |
| `POST` | `/api/v1/checkout/validate` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Pre-checkout order validation. Blocked in Bangladesh; preview grants cannot trigger checkout. |

---

### Cluster 13: Customer Orders & Commercial Documents

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/orders` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Order creation endpoint. Fails closed with 403 under preview grant from Bangladesh. |
| `GET` | `/api/v1/orders` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Protected Customer | Customer order history. Blocked in Bangladesh; preview grant alone lacks customer identity. |
| `GET` | `/api/v1/orders/{id}` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | Admin Only | Protected Customer | Order details. Admin with Sanctum token can inspect; preview grant cookie alone rejected. |
| `POST` | `/api/v1/orders/{id}/cancel` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Order cancellation. Shielded against preview grants. |
| `POST` | `/api/v1/orders/{id}/payment-proof` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Commercial payment receipt upload. Shielded against preview grants. |
| `GET` | `/api/v1/orders/{id}/documents/{type}` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | Admin Only | Protected Customer | Order document metadata (PI, Offer Sheet). |
| `GET` | `/api/v1/orders/{id}/documents/{type}/pdf` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | Admin Only | Protected Customer | Order document PDF download. |
| `GET` | `/api/v1/orders/documents` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | Admin Only | Protected Customer | Customer Document Center index. |
| `GET` | `/api/v1/orders/{id}/tracking` | None | None | `storefront.country.access` | **NO (Blocked)** | Public Storefront | Shipment tracking lookup. Excluded from read-only preview allowlist (orders prefix excluded); fails closed with HTTP 403 GEO_BLOCKED_BANGLADESH. |

---

### Cluster 14: Customer Profiles & Addresses

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users/me` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Protected Customer | Personal customer profile data. Blocked in Bangladesh; preview grant cannot leak buyer data. |
| `PUT` | `/api/v1/users/me` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Updates buyer profile. Blocked under preview grant. |
| `GET` | `/api/v1/addresses` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Protected Customer | Customer shipping/billing address book. Blocked under preview grant. |
| `POST` | `/api/v1/addresses` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Adds new address. Blocked under preview grant. |
| `PUT` | `/api/v1/addresses/{id}` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Edits existing address. Blocked under preview grant. |
| `DELETE` | `/api/v1/addresses/{id}` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Deletes address. Blocked under preview grant. |

---

### Cluster 15: Customer Wishlist

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/wishlist` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Protected Customer | Customer wishlist items. Blocked in Bangladesh. |
| `POST` | `/api/v1/wishlist` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Adds product to wishlist. Blocked under preview grant. |
| `POST` | `/api/v1/wishlist/toggle` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Toggles item in wishlist. Blocked under preview grant. |
| `POST` | `/api/v1/wishlist/add-selected-to-cart` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Batch cart add. Blocked under preview grant. |
| `DELETE` | `/api/v1/wishlist/{productId}` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Removes item from wishlist. Blocked under preview grant. |

---

### Cluster 16: Customer RFQ (Request for Quote) & Quotations

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/rfq` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Submits wholesale RFQ. Blocked in Bangladesh; preview grant cannot create RFQs. |
| `GET` | `/api/v1/rfq` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | Admin Only | Protected Customer | Lists buyer RFQs. Blocked in Bangladesh without admin Sanctum token. |
| `GET` | `/api/v1/rfqs` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | Admin Only | Protected Customer | Plural alias for RFQ listing. |
| `GET` | `/api/v1/quotations` | `auth:sanctum` | Customer/Admin | `storefront.country.access` | Admin Only | Protected Customer | Formal export quotations. Blocked in Bangladesh without admin Sanctum token. |
| `POST` | `/api/v1/quotations/{id}/respond` | `auth:sanctum` | `customer` | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Customer accepts or rejects quotation. Shielded against preview grants. |

---

### Cluster 17: Shipping Quotes & Settings

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/shipping/settings` | None | None | None | N/A | Public Operational | Shipping origin port and supported export destinations. Globally accessible. |
| `POST` | `/api/v1/shipping/quote` | None | None | `storefront.country.access` | **NO (Blocked)** | Customer Mutation | Calculates real-time sea/air freight quotes. Shielded against preview grants from Bangladesh. |

---

### Cluster 18: Payment Webhooks

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/payments/webhook` | Webhook Sig | Gateway | None | N/A | Operational Webhook | Payment gateway callback handler. Bypasses country blocking to accept server-to-server notifications. |

---

### Cluster 19: Dedicated Admin Management Suite

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/admin/dashboard` | `auth:sanctum` | `admin` | None | N/A | Administrative | Dashboard business KPIs and analytics. Accessible globally from `/ayc` for active admins. |
| `GET` | `/api/v1/admin/analytics/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Sales, profit, and conversion reports. |
| `POST` | `/api/v1/products` | `auth:sanctum` | `admin` | None | N/A | Administrative | Creates new catalog product. |
| `PUT` | `/api/v1/products/{id}` | `auth:sanctum` | `admin` | None | N/A | Administrative | Updates catalog product. |
| `DELETE` | `/api/v1/products/{id}` | `auth:sanctum` | `admin` | None | N/A | Administrative | Deletes catalog product. |
| `PUT` | `/api/v1/products/reorder` | `auth:sanctum` | `admin` | None | N/A | Administrative | Manual position sorting and catalog sequencing. |
| `*` | `/api/v1/admin/categories/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Full category management and sorting. |
| `*` | `/api/v1/admin/brands/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Full brand management and sorting. |
| `*` | `/api/v1/admin/coupons/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Wholesale coupon configuration and binding. |
| `*` | `/api/v1/admin/customers/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Customer account management. |
| `*` | `/api/v1/admin/inventory/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Stock control and inventory audit logs. |
| `*` | `/api/v1/admin/orders/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Commercial order fulfillment and document generation. |
| `*` | `/api/v1/admin/pos/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Point-of-sale transactions. |
| `*` | `/api/v1/admin/rbac/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Role-based access control and admin permission assignments. |
| `*` | `/api/v1/admin/cms-pages/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | CMS rich text pages and hero banner management. |
| `*` | `/api/v1/admin/forms/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | Form builder and customer submission audits. |
| `*` | `/api/v1/admin/settings/*` | `auth:sanctum` | `admin` | None | N/A | Administrative | System configuration including Bangladesh blocking toggle. |

---

### Cluster 20: Admin Storefront Preview Grant Management

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/admin/preview-grant` | `auth:sanctum` | `admin` | None | N/A | Administrative | Issues cryptographically secure 64-character preview cookie bound to active admin Sanctum token. |
| `DELETE` | `/api/v1/admin/preview-grant` | `auth:sanctum` / Any | `admin` / Any | None | N/A | Administrative | Revokes preview grant, purges Redis grant record, and invalidates preview cookie. |
| `GET` | `/api/v1/admin/preview-grant/status` | `auth:sanctum` | `admin` | None | N/A | Administrative | Audits status and time-to-live of the active preview grant. |

---

### Cluster 21: Internal Server-to-Server Endpoints

| Method | Route Path | Auth Guard | Role | Country Access | Preview Grant | Sensitivity | Architectural Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/internal/storefront/access-check` | Secret Guard | Internal | None | Evaluated | Internal Private | Invoked exclusively by Next.js `src/proxy.ts` using `X-Internal-Secret`. Rejects public callers. |

---

## 3. Security Policy Guardrails & Invariants

### Invariant 1: Preview Grant Mutation Shielding
A preview grant is **strictly read-only**. It grants the administrator the ability to inspect the storefront visual layout, catalog data, category listings, and CMS content. It **never** confers permission to execute buyer-side mutations (cart updates, order placement, form submission, or shipping calculations) from a restricted country. If an administrator attempts to perform a checkout or cart addition from Bangladesh, `EnforceStorefrontCountryAccess` intercepts the request and terminates it with HTTP 403 `GEO_BLOCKED_BANGLADESH`.

### Invariant 2: Active Administrator Sanctum Binding
Preview grants are bound to the specific `sanctum_token_id` issued during administrator authentication. If the administrator logs out of `/ayc`, or if their token is revoked from the `personal_access_tokens` table in PostgreSQL, the preview grant is immediately rendered invalid in real-time. Deactivated or suspended administrators (`status !== 'active'`) cannot bypass geo-blocking even if tokens remain cached.

### Invariant 3: Infrastructure Fail-Closed vs. GeoIP Fail-Open
1. **Next.js Infrastructure Fail-Closed**: In `src/proxy.ts`, any infrastructure failure between Next.js and Laravel (missing client IP, 2500ms network timeout, HTTP 500 status from internal access-check, malformed JSON response, or unhandled exception) **fails closed** with an HTTP 503 `Service Unavailable` response.
2. **Backend GeoIP Fail-Open**: In `StorefrontCountryAccessService`, if a client IP address cannot be resolved in the MaxMind database (e.g. unassigned or private range in non-production), it **fails open** (`allowed: true`) to avoid incorrectly blocking legitimate international visitors.

### Invariant 4: Edge Header Stripping
Public requests arriving at Nginx on port 80/443 have all internal administrative headers cleared:
```nginx
proxy_set_header X-Ayc-Admin-Bypass "";
proxy_set_header X-Internal-Secret "";
```
Administrative headers can only be injected by authenticated requests passing through the internal Next.js admin proxy (`scripts/admin-proxy.js`) on port 3001 targeting upstream `@laravel_ayc`.

---

## 4. Automated Verification Matrix

The policy specifications defined in this document are verified by the following automated test suites:
- `backend/tests/Feature/Security/ApiRoutePolicyMatrixTest.php` (All 6 policy categories)
- `backend/tests/Feature/Security/AdminStorefrontPreviewGrantTest.php` (34 test cases)
- `backend/tests/Feature/Security/StorefrontCountryAccessTest.php` (27 test cases)
- `tests/admin-storefront-preview-access.test.ts` (36 frontend test cases)
- `tests/admin-homepage-bangladesh-storefront-access.test.ts` (18 frontend test cases)
- `tests/admin-storefront-preview-mock-browser.test.ts` (13 mock browser scenarios)
- `tests/admin-storefront-preview-real-e2e.test.ts` (42 real application browser scenarios)

Document 05 is permanently indexed in [`docs/README.md`](../../README.md) and [`docs/architecture/documentation-inventory.md`](../../architecture/documentation-inventory.md).

