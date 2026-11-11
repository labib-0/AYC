# 16 — Business Rules & Validation Matrix

## 1. Master Business Rules Inventory

This document serves as the **authoritative, single-source-of-truth business rules catalog** for the entire AYAAN CLOTHING platform. Every business constraint, financial calculation, security boundary, and validation requirement is assigned a permanent, searchable identifier.

---

## 2. Authentication, RBAC & Customer Vetting

| Rule ID | Domain | Rule Statement & Condition | Formula / Criteria | Result & Error | Source Implementation | Relevant Test | Status |
|---|---|---|---|---|---|---|:---:|
| **AUTH-001** | Auth | Mandatory Email Verification for Checkout | Order placement requires `email_verified_at != null` | Rejects with `403 Forbidden` (`EMAIL_VERIFICATION_REQUIRED`) | `EnsureEmailIsVerified.php` | `customer-email-verification.test.ts` | **Implemented** |
| **AUTH-002** | Auth | Inactive Administrator Rejection | Admin login requires `status === 'active'` | Rejects with `401 Unauthorized` | `AuthController::adminLogin()` | `admin-functional-audit.test.ts` | **Implemented** |
| **AUTH-003** | Auth | Google OAuth Customer Isolation | Google Socialite auth can only create `customer` accounts | Sets `role = 'customer'`. Admin role denied | `GoogleAuthController.php` | `customer-google-signin.test.ts` | **Implemented** |
| **AUTH-004** | Auth | Native Bot & Honeypot Protection | Form token required; honeypot empty; duration $\ge 1.0\text{s}$ | Rejects with `422 Unprocessable Entity` | `NativeBotProtectionService.php` | `phase2-native-bot-and-ddos.test.ts` | **Implemented** |
| **AUTH-005** | Auth | Instant Session Revocation on Logout | Logout deletes token and purges preview grants | Sanctum token deleted; Redis key purged | `AuthController::logout()` | `admin-storefront-preview-access.test.ts` | **Implemented** |
| **RBAC-001** | RBAC | Super Admin Unrestricted Bypass | `is_super_admin === true` bypasses permission checks | Grants access to all `/ayc/*` routes | `AdminAuthorizationService.php` | `RbacGranularEnforcementTest.php` | **Implemented** |
| **RBAC-002** | RBAC | Sales Manager Scoped Isolation | `sales_manager` role views only assigned coupon data | Database queries enforce `WHERE coupon_id IN (...)` | `CouponSalesReportController.php` | `SalesManagerCouponRoleAndDashboardTest.php` | **Implemented** |
| **RBAC-003** | RBAC | Admin Page URL Direct Guard | URL access requires role permission | Inline access denial screen rendered | `AdminPageGate.tsx` | `admin-modals-and-dropdowns-recovery.test.ts`| **Implemented** |

---

## 3. Products, Catalog & Inventory Invariants

| Rule ID | Domain | Rule Statement & Condition | Formula / Criteria | Result & Error | Source Implementation | Relevant Test | Status |
|---|---|---|---|---|---|---|:---:|
| **PROD-001** | Catalog | Pinned Products Precedence Invariant | Styles with `is_pinned = true` must precede unpinned | `sort_order` recalculated to top ranks | `ProductCatalogOrderingService.php` | `pinned-products-rework-verification.test.ts`| **Implemented** |
| **PROD-002** | Catalog | Storefront Featured Ordering Parity | Storefront Featured section must follow admin order | Orders by `sort_order ASC` | `HomepageController.php` | `storefront-featured-products-ordering-cases.test.ts` | **Implemented** |
| **PROD-003** | Catalog | Sequential Serial Number Continuity | Reordering must eliminate duplicate ranks & gaps | Rank sequence: `0, 1, 2, ... N-1` | `ProductCatalogOrderingService.php` | `product-serial-number-and-position-sorting.test.ts` | **Implemented** |
| **PROD-004** | Catalog | Effective Price Sorting Alignment | Sort by price must evaluate volume breaks | Evaluates `getEffectivePriceSql()` | Sorted by real wholesale tier | `ProductController.php` | `catalog-sorting-and-filters-recovery.test.ts`| **Implemented** |
| **PROD-005** | Catalog | 4:5 Aspect Ratio Media Standard | Product cards & PDP galleries must enforce 4:5 ratio | CSS `aspect-[4/5]` | Eliminates letterboxing | `ProductImagePipelineService.php` | `product-image-ratio-4-5.test.ts` | **Implemented** |
| **PROD-006** | Catalog | Obsolete Slug 301 Redirection | Historic product slugs redirect to current canonical | `previous_slugs` checked -> HTTP 301 | Redirects browser | `PublicCmsPageController.php` | `product-rename-slug-description-sync.test.ts`| **Implemented** |
| **INV-001** | Inventory | Pessimistic Stock Locking at Checkout | Stock locked during checkout to prevent overselling | `SELECT ... FOR UPDATE` | Rejects with `422` if insufficient | `OrderCalculationService.php` | `warehouse-stock-anomaly-and-moq-gate.test.ts`| **Implemented** |
| **INV-002** | Inventory | Minimum Order Quantity (MOQ) Gate | Line item quantity must meet or exceed product MOQ | `quantity >= product.moq` | Rejects cart addition if $< \text{MOQ}$ | `CartController.php` | `warehouse-stock-anomaly-and-moq-gate.test.ts`| **Implemented** |
| **INV-003** | Inventory | Stock Restoration on Order Cancellation | Voiding or cancelling orders returns stock to warehouse | `inventories.quantity += item.quantity` | Stock restored; event logged | `OrderController::cancel()` | `canonical-customer-order-lifecycle.test.ts` | **Implemented** |
| **INV-004** | Inventory | Mandatory Inventory Adjustment Audit | Admin manual stock edits require explanation | Writes `admin_inventory_adjustments` | Audit entry with admin ID | `InventoryController.php` | `admin-inventory-product-data-and-metrics.test.ts` | **Implemented** |

---

## 4. Pricing, Coupons & Manager Commissions

| Rule ID | Domain | Rule Statement & Condition | Formula / Criteria | Result & Error | Source Implementation | Relevant Test | Status |
|---|---|---|---|---|---|---|:---:|
| **DISC-001** | Pricing | Customer Percentage Discount Cap | Percentage discount cannot exceed maximum cap | $\min(\frac{\text{subtotal} \times \%}{100}, \text{max\_discount})$ | Bounded discount applied | `CouponValidationService.php` | `coupon-validation-and-crud.test.ts` | **Implemented** |
| **DISC-002** | Pricing | Customer Minimum Spend Gate | Subtotal must meet `min_spend` threshold | $\text{subtotal} \ge \text{coupon.min\_spend}$ | Rejects coupon with `422` | `CouponValidationService.php` | `coupon-checkout-validation.test.ts` | **Implemented** |
| **DISC-003** | Pricing | Excluded Surcharges from Discounts | Freight, shipping, and taxes excluded from discounts | Calculated strictly on merchandise subtotal | Surcharges never discounted | `OrderCalculationService.php` | `commercial-invoice-redesign-and-shipping-fee.test.ts` | **Implemented** |
| **COMM-001** | Commission| Flat Manager Commission Calculation | Credited once per qualifying order regardless of pieces | $\min(\text{configured\_val}, \text{net\_merch})$ | Fixed dollar earning credited | `CouponManagerCommissionService.php` | `per-piece-manager-commission-calculation.test.ts` | **Implemented** |
| **COMM-002** | Commission| Per-Piece Manager Commission Calculation | Multiplies rate strictly by total physical garment pieces across all lines/styles/categories; excludes distinct categories, order lines, carton counts, and MOQ bundles; supports fractional rates up to 4 decimals (e.g. $0.001 * 2600 = $2.60) | $\min(\text{rate} \times \sum \text{pieces}_i, \text{net\_merch})$ | Physical merchandise pieces summed | `CouponManagerCommissionService.php` | `per-piece-manager-commission-calculation.test.ts` | **Implemented** |
| **COMM-003** | Commission| Non-Merchandise Piece Exclusion | Freight, delivery, and tax charges excluded from pieces | Pieces counted only from `order_items` | Zero freight pieces counted | `CouponManagerCommissionService.php` | `coupon-manager-commission-refinement.test.ts` | **Implemented** |
| **COMM-004** | Commission| Net Merchandise Safety Ceiling | Manager commission cannot exceed net order value | $\text{Commission} \le \text{subtotal} - \text{cust\_discounts}$ | Capped at net subtotal | `CouponManagerCommissionService.php` | `CouponManagerCommissionTest.php` | **Implemented** |
| **COMM-005** | Commission| Mandatory Single Manager Ownership | Every coupon must have exactly one assigned manager | `coupon_admin_bindings` 1:1 binding | Blocked if unassigned | `CouponAdminBindingService.php` | `CouponMandatoryAssignmentAndOwnershipTest.php`| **Implemented** |
| **COMM-006** | Commission| Legacy Percentage Read-Only Display | Existing percentage coupons displayed read-only | UI displays read-only alert banner | Input marked `readOnly` | `CouponModal.tsx` | `coupon-manager-commission-refinement.test.ts` | **Implemented** |
| **COMM-007** | Commission| Legacy Conversion Mandatory Manual Entry| Switching from percentage clears input; requires $>0$ | Amount input cleared (`setVal("")`) | Old rate never guessed | `CouponModal.tsx` | `coupon-manager-commission-refinement.test.ts` | **Implemented** |
| **COMM-008** | Commission| Legacy Conversion Backend HTTP 422 Rejection | Rejects empty, zero, or negative conversion amounts | `manager_commission_value > 0` | Returns `HTTP 422` | `CouponController::update()` | `CouponManagerCommissionTest.php` | **Implemented** |
| **COMM-009** | Commission| Deprecation of New Percentage Commissions | New coupon creation strictly permits `flat` & `per_piece` | Rejects `manager_commission_type == 'percentage'` | Returns `HTTP 422` | `CouponController::store()` | `CouponManagerCommissionTest.php` | **Implemented** |
| **COMM-010** | Commission| Immutable Commission Snapshots | Order persists manager identity, rate, pieces, and $ | Stored in `orders` columns at creation | Historical audit immutable | `OrderController.php` | `CouponManagerCommissionTest.php` | **Implemented** |

---

## 5. Orders, Documents, Shipping & Regional Access

| Rule ID | Domain | Rule Statement & Condition | Formula / Criteria | Result & Error | Source Implementation | Relevant Test | Status |
|---|---|---|---|---|---|---|:---:|
| **ORDER-001** | Order | Order Idempotency Enforcement | Header `X-Idempotency-Key` checked for duplicates | Writes to `order_idempotency_keys` | Rejects duplicates with `409 Conflict` | `OrderController.php` | `canonical-customer-order-lifecycle.test.ts` | **Implemented** |
| **ORDER-002** | Order | Byte-Parity Document Parity | Downloaded PDF must match email attachment bit-for-bit | SHA-256 hash checksum equality | 100% byte parity enforced | `CommercialPdfArtifactService.php` | `canonical-three-commercial-documents.test.ts` | **Implemented** |
| **ORDER-003** | Order | Proforma Invoice 7-Day Validity | PI validity is strictly 7 calendar days from issuance | `pi_expiry_at = pi_issue_at + 7 days` | Displays `7 Days (M d, Y)` | `ProformaInvoiceService.php` | `order-totals-pi-address-and-validity.test.ts` | **Implemented** |
| **ORDER-004** | Order | Consignee Country Canonical Resolution | Country resolved from ISO 3166-1 alpha-2 without US default | `DocumentHelper::resolveCountryName($code)` | Full country name rendered (e.g. Bangladesh) | `DocumentHelper.php` | `OrderDocumentTotalsAndAddressConsistencyTest.php` | **Implemented** |
| **ORDER-005** | Order | Financial Itemization & Order Total Reconciliation | PI and emails must itemize subtotal, discount, net, shipping, tax, total | `total_amount = net_merch + shipping + tax + other` | Zero unexplained financial discrepancy | `proforma-invoice.blade.php`, `order-confirmation.blade.php` | `order-totals-pi-address-and-validity.test.ts` | **Implemented** |
| **ORDER-006** | Order | Canonical PI Attachment Filename | Attachment filename must use unified non-duplicated prefix | `AYC_Proforma_Invoice_{piNumber}.pdf` | Eliminates redundant `PI_PI-` tokens | `CommercialPdfArtifactService.php` | `order-totals-pi-address-and-validity.test.ts` | **Implemented** |
| **ORDER-007** | Order | Super Admin Delivered Cancellation Exclusivity | Only Super Admin can cancel delivered order; requires physical receipt | `user.is_super_admin === true && confirm_physical_receipt === true && reason` | Non-super admin receives `403`; unconfirmed receives `422` | `Admin/OrderController::updateStatus()` | `delivered-cancellation-and-item-delivery.test.ts` | **Implemented** |
| **ORDER-008** | Order | Physical Return Inventory Restoration | Verified returned merchandise restored to original warehouse inventory | `Order::restoreInventory(isDeliveredReturn: true)` | Restores warehouse/variant stock with audit trail | `Order.php`, `Admin/OrderController.php` | `DeliveredOrderCancellationAndItemDeliveryTest.php` | **Implemented** |
| **ORDER-009** | Order | Product Line-Item Individual Delivery | Shipped styles marked delivered individually by authorized staff | `PATCH /admin/orders/{id}/items/{itemId}/delivery` | Sets item `fulfillment_status = 'delivered'` & timestamp | `Admin/OrderController::deliverItem()` | `delivered-cancellation-and-item-delivery.test.ts` | **Implemented** |
| **ORDER-010** | Order | Parent Order Fulfillment Auto-Aggregation | Partial items delivered keeps `shipped`/`ON_SHIPMENT`; 100% delivered auto-transitions to `delivered` | $D = \sum \text{delivered}$; if $D < N \implies \text{partial}$; if $D = N \implies \text{delivered}$ | Automatic milestone advancement without manual double-entry | `Admin/OrderController::deliverItem()`, `Order.php` | `DeliveredOrderCancellationAndItemDeliveryTest.php` | **Implemented** |
| **SHIP-001** | Logistics | Cubic Meter (CBM) Dimensional Formula | Carton dimensions converted to volume in $m^3$ | $\frac{L \times W \times H \text{ (cm)}}{1,000,000}$ | Dynamic order CBM summed | `PackageCalculatorService.php` | `commercial-invoice-redesign-and-shipping-fee.test.ts` | **Implemented** |
| **SHIP-002** | Logistics | Master Carton Rounding Policy | Partial carton quantities rounded up to whole carton | $\lceil \frac{\text{quantity}}{\text{pack\_size}} \rceil$ | Whole cartons shipped | `PackageCalculatorService.php` | `unified-package-breakdown-storefront-visibility-single-sku.test.ts` | **Implemented** |
| **GEO-001** | Security | Bangladesh Storefront Geo-Blocking | Visitors with BD IPs blocked from public storefront | Setting `storefront.restrict_bangladesh` | Returns `HTTP 403 Forbidden` | `EnforceStorefrontCountryAccess.php` | `geo-block-403-page.test.ts` | **Implemented** |
| **GEO-002** | Security | Fail-Closed Missing IP Handling | Missing/unresolvable IP on proxy fails closed | Missing `X-Real-IP` header | Returns `HTTP 503` / `403` | `src/proxy.ts` | `admin-storefront-preview-access.test.ts` | **Implemented** |
| **APREV-001**| Preview | Automatic Admin Preview Grant Issuance | Active admin login issues 256-bit CSPRNG preview grant | Hashed in Redis; `Set-Cookie` Lax | Bypasses storefront geo-block | `AdminStorefrontPreviewGrantService.php` | `admin-storefront-preview-mock-browser.test.ts`| **Implemented** |
| **APREV-002**| Preview | Sanctum Token Binding & Instant Expiry | Preview grant bound to Sanctum token; purged on logout | Logout deletes token -> purges Redis | Storefront immediately blocked | `AdminStorefrontPreviewGrantService.php` | `admin-storefront-preview-real-e2e.test.ts` | **Implemented** |
| **APREV-003**| Preview | Sliding TTL with 4-Hour Ceiling | 30m idle timeout refreshed on navigation; 4h max | Sliding TTL $\le 1800\text{s}$; Max $14400\text{s}$ | Grant expires automatically | `AdminStorefrontPreviewGrantService.php` | `AdminStorefrontPreviewGrantTest.php` | **Implemented** |
| **APREV-004**| Preview | Customer Mutation Shielding | Cart, checkout, order mutations blocked from BD | Blocks `POST /cart`, `POST /orders` | Fail-closed `403 Forbidden` | `EnforceStorefrontCountryAccess.php` | `admin-storefront-preview-real-e2e.test.ts` | **Implemented** |
