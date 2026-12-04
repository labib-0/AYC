# AYC — Phase 2 Security Remediation Report

**Audit Date:** 2026-12-04  
**Branch:** `remediation/full-platform-hardening-20261204`  
**Status:** Repository Security Hardening Verified Locally (`173` PHPUnit security & receipt workflow tests passing, `1,112` assertions; `npx tsc --noEmit` exit `0`). Live VPS config reload & SSH/UFW hardening remain gated on explicit operator authorization.

---

## 1. Critical (`P0`) Vulnerabilities Fixed

### 1.1 Client-Controlled Checkout Discount Tampering & Coupon Race (`SEC-FIN-01` / `SEC-COUP-01`)
- **Finding:** `OrderController::store()` trusted unvalidated client-submitted `discount_amount` when no coupon was supplied, enabling arbitrary order price manipulation, and applied `Coupon` quota increments without row-level locking.
- **Remediation:** Removed client `discount_amount` acceptance for customer checkouts in [OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php) and wrapped coupon lookup/increment in `Coupon::lockForUpdate()`.
- **Verification:** `SecurityHardeningRegressionTest::test_checkout_ignores_client_supplied_discount_amount_without_coupon` confirms `discount_amount=99.00` yields `0.00` discount and `$100.00` authoritative total (`CheckoutTest` also passing).

### 1.2 Arbitrary File Read via RFQ Reference Attachment Path Injection (`SEC-FILE-01`)
- **Finding:** Client JSON `reference_images` payloads in `RfqController::store()` and `updateItemImage()` persisted caller-supplied strings into `QuoteItemAttachment.storage_path`, which `RfqAttachmentController::deliverAttachment()` could later read from both `local` and `public` disks.
- **Remediation:**
  - Added `resolveOwnedRfqStoragePath()` in [RfqController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/RfqController.php) so non-staged reference URLs must map strictly to pre-uploaded files inside the authenticated customer's own `rfq-attachments/{userId}/` or `rfq/reference-images/{userId}/` folder.
  - Restricted inline `data:image/*` decoding in `RfqController::store()` strictly to `png|jpeg|jpg|webp|gif` verified via `@getimagesizefromstring()`, rejecting `svg+xml` payloads, and derived `updateItemImage()` extension from `$imageInfo['mime']`.
  - Confined [RfqAttachmentController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/RfqAttachmentController.php) `deliverAttachment()` via `realpath()` disk root checks and regex validation (`#^(rfq-attachments|rfq/reference-images)/[0-9]+/[A-Za-z0-9._-]+$#`), adding `Referrer-Policy: no-referrer` alongside `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
- **Verification:** `SecurityHardeningRegressionTest::test_rfq_store_ignores_arbitrary_storage_path_injection_and_rejects_svg_base64` PASS.

### 1.3 Stored XSS via Unsanitized & Case-Sensitivity-Bypassable SVG Pipelines (`SEC-SVG-01`)
- **Finding:**
  - `SvgSanitizer` previously used case-sensitive XPath `local-name() = "..."`, allowing `<feImage>`, `<foreignObject>`, and `<animateTransform>` to survive, lacked `<animate*>`, `<set>`, `<discard>`, `<use>`, and `<feImage>` in `$disallowedTags`, and required a trailing colon after `data:text/html`.
  - `BrandController`, `ProductImagePipelineService`, and `HomepageManagementController` bypassed full DOM sanitization or persisted files before checking RBAC.
- **Remediation:**
  - Hardened [SvgSanitizer.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Media/SvgSanitizer.php) to iterate DOM nodes and strip disallowed tags case-insensitively (`animate`, `animatetransform`, `animatemotion`, `set`, `discard`, `use`, `feimage`, etc.), block `data:` payloads unless valid raster `data:image/(png|jpeg|jpg|gif|webp)[;,]`, and strip CSS `url(...)` inside `<style>`.
  - Enforced `SvgSanitizer` + size/raster checks across [BrandController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/BrandController.php), [ProductImagePipelineService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Media/ProductImagePipelineService.php), and [HomepageManagementController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/HomepageManagementController.php) (moving `permission:cms.banners.manage` check before storing banner files).
- **Verification:** `SecurityHardeningRegressionTest::test_svg_sanitizer_strips_animation_use_feimage_and_data_uris` and `test_admin_brand_endpoint_sanitizes_svg_logo_upload` PASS.

---

## 2. High (`P1`) & Medium (`P2`) Vulnerabilities Fixed

### 2.1 Private Payment Receipt Storage & Signed Delivery (`SEC-RCPT-01`)
- Updated [ReceiptImageService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/ReceiptImageService.php) to write WebP derivatives, original receipts, and verified PDFs (strict `application/pdf` MIME + `%PDF-` signature header check for non-empty files) to the private **`local`** disk with `$origExt` derived exclusively from `$realMime`, minting 24-hour signed URLs (`orders.payment-proof.signed`).
- Added `OrderController::downloadPaymentProofFile()` (`GET /api/v1/orders/{id}/payment-proof/file` in [api.php](file:///Users/labibhasan/Documents/AYC/backend/routes/api.php)) requiring a valid signed URL (`hasValidSignature()`) OR authenticated order owner (`user_id` or `user_id === null && hasVerifiedEmail()`) / admin (`payment.receipt.view` or `order.view`), verifying the path belongs to that order, checking `realpath()` containment on `local` (with read-only fallback for legacy `public` receipts), blocking active MIME types (`svg/html/xml/php/js`), and serving with `X-Content-Type-Options: nosniff` + `Cache-Control: private, no-store`.
- Updated [OrderResource.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Resources/Api/V1/OrderResource.php) (`resolveProtectedReceiptUrl`) to re-sign internal `order-receipts/` / `receipts/` paths while keeping external URLs untouched and stripping receipt fields from `payment_details` if `!$canViewReceipt`. Updated [Admin/OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/OrderController.php) receipt rollback cleanup across both `local` and `public` disks.

### 2.2 Authorization, IDOR, Session & Token Controls (`SEC-IDOR-01`, `SEC-AUTH-01`)
- **Email-Claim IDOR Guard:** Restricted email-based access fallback in [RfqController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/RfqController.php), [QuotationController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/QuotationController.php), and [OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php) (`tracking`, `document`, `documentCenter`) so email matching applies **only** when `$record->user_id === null && $user->hasVerifiedEmail()`.
- **Guest Cart Session Entropy:** Replaced `Math.random()` in [api-client.ts](file:///Users/labibhasan/Documents/AYC/src/services/api-client.ts) with `crypto.randomUUID()` / `crypto.getRandomValues()` and validated incoming `session_id` / `X-Session-Id` in [CartController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/CartController.php) (`^[A-Za-z0-9_-]{12,128}$`), regenerating a CSPRNG `sess_<32hex>` ID on weak/malformed input.
- **Mass Assignment & Token Controls:** Restricted [UserController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/UserController.php) `update()` explicitly to `['name', 'phone', 'company_name', 'avatar_url']`, changed default Sanctum token expiration in [sanctum.php](file:///Users/labibhasan/Documents/AYC/backend/config/sanctum.php) from `null` to configurable `10080` minutes (`7` days), added route `permission:order.view|payment.receipt.view` middleware on `GET /api/v1/admin/orders/{id}/refunds/{refundId}/proof`, and restricted query `?token=` acceptance in `Admin/OrderController::resolveAdminUser()` strictly to `downloadRefundProof()`.

### 2.3 Security Headers, Edge Nginx, SSR XSS & Path Confinement (`SEC-HDR-01`, `SEC-XSS-01`, `SEC-PDF-01`)
- Hardened [nginx-virtual-host.conf](file:///Users/labibhasan/Documents/AYC/backend/security/nginx-virtual-host.conf) to block public web access to `/storage/(rfq|order-receipts|receipts)/`, repeat security headers in `/storage/` and `/efg27/storage/`, enforce strict SVG sandbox CSP (`default-src 'none'; style-src 'unsafe-inline'; sandbox`), strip `HTTP_X_ADMIN_PREVIEW_{ACTIVE,USER}` in `@laravel_efg27`, and point paths to `/var/www/ayaan/current/backend` and `/var/www/ayaan/shared/storage/app/public`.
- Updated [next.config.ts](file:///Users/labibhasan/Documents/AYC/next.config.ts) to set `typescript.ignoreBuildErrors: false`, gate `images.dangerouslyAllowLocalIP` to `process.env.NODE_ENV !== "production"`, and attach global OWASP response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`).
- Escaped HTML attribute delimiters in [sanitize-hero-html.ts](file:///Users/labibhasan/Documents/AYC/src/lib/cms/sanitize-hero-html.ts) SSR `<a href>` rendering.
- Hardened [DocumentHelper.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/DocumentHelper.php), [ProductOfferSheetService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/ProductOfferSheetService.php), and [CommercialPdfArtifactService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialPdfArtifactService.php) with `realpath()` containment inside `storage/app/public` and `public/`.

### 2.4 Artisan Command Guards & Sample Secret Cleanup (`SEC-CMD-01`, `SEC-DOC-01`)
- Guarded all 6 destructive/QA Artisan commands against `production` execution and removed hardcoded demo passwords (`ProductionDatabaseCleanupCommand`, `RbacTestAssignCommand`, `CompleteOrderCleanupCommand`, `ResetTestBusinessDataCommand`, `ResetCustomerAccountsCommand`, `CleanupSpecificDemoOrdersCommand`), plus escaped `LIKE` wildcards in `CleanupCategoryImagesCommand`.
- Removed the committed sample 64-hex `INTERNAL_API_SECRET` literal from `.env.example`, `.env.local.example`, `backend/.env.example`, `AYC-LOCAL-DEVELOPMENT/*`, `LOCAL_SETUP_TROUBLESHOOTING.md`, and utility scripts (`local-api-proxy.js`, `verify-location-modal.mjs`, `run-complete-rbac-audit.mjs`), updating [setup-local.sh](file:///Users/labibhasan/Documents/AYC/scripts/setup-local.sh) to replace placeholders automatically with a generated 256-bit hex secret. Removed hardcoded `'SecretPass123!'` fallback in [services.php](file:///Users/labibhasan/Documents/AYC/backend/config/services.php).

---

## 3. Verification Evidence & Open Live Dependencies
- **`cd backend && ./vendor/bin/phpunit tests/Feature/Security tests/Feature/Order/PaymentReceiptVerificationWorkflowTest.php`**: `173` tests passed, `1,112` assertions, `0` failures, `0` errors.
- **`./vendor/bin/phpunit tests/Feature/Order/PartialShipmentDeliverySafetyAndAdminShippingTest.php tests/Feature/Order/CheckoutTest.php tests/Feature/Cart/CartTest.php`**: previously run with `tests/Feature/Security` + `PaymentReceiptVerificationWorkflowTest.php` (`211` tests passed, `1,325` assertions).
- **`npx tsc --noEmit`**: exited `0` after `next@16.5.0` & `next.config.ts` hardening.
- **Requires Operator Authorization (`SEC-VPS-01`):** Deploying updated `nginx-virtual-host.conf`, tightening VPS UFW/SSHD rules, and rotating any environment secrets on `srv2010990` remain blocked until operator sign-off in Phase 10/14.
