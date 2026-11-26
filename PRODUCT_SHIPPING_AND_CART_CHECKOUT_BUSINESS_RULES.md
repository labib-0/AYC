# Product-Specific Shipping, Cart & Checkout Business Rules

**Document Scope:** Authoritative business logic and calculation contract across Admin Catalog, Storefront Product Pages, Shopping Cart, Checkout, Order Snapshots, Commercial Documents, and Transactional Emails.

---

## 1. Two Exclusive Customer Shipping Methods

All new customer workflows expose **strictly two** shipping options:

| Customer Option | Canonical API Value | Buyer Responsibility | AYAAN Pricing Rule |
|---|---|---|---|
| **DOOR TO DOOR** | `door_to_door` | Selects destination country & places order | Adds product's resolved Door-to-Door USD/piece charge (`rate * qty`) to payable total; AYAAN fulfills via Aramex or UPS (internal Admin carrier dispatch). |
| **FOB** | `fob` | Arranges own freight forwarder & overseas shipping | Adds product's resolved FOB USD/piece handling/export charge (`rate * qty`) to payable total. |

### Removed Legacy Option Handling
- **`discuss_directly` / `manual` / `aramex` are removed** from all new storefront selectors (`ProductShippingEstimator`, Cart, `CheckoutModal`) and rejected with HTTP `422` (`Only DOOR TO DOOR and FOB shipping methods are available for customer checkout.`) on:
  - `POST /api/v1/cart` and `POST /api/v1/cart/items` (when an explicit invalid `shipping_method` is supplied)
  - `POST /api/v1/shipping/quote`
  - `POST /api/v1/checkout/validate`
  - `POST /api/v1/orders`
- **Historical Preservation:** Existing historical orders stored prior to this architecture (`orders.shipping_pricing_model IS NULL`) retain their original `shipping_method`, `shipping_delivery_mode`, `shipping_cost`, and financial snapshots untouched.

---

## 2. Authoritative Rate Resolution Formula (`ProductShippingPricingService`)

For each product $P$, requested method $M \in \{\text{door\_to\_door}, \text{fob}\}$, and optional 2-letter ISO-2 country code $C$:

1. **Country Override Lookup (`product_shipping_country_rates`):**
   - Normalize $C$ to uppercase 2-letter ISO-3166 alpha-2 (e.g. `US`, `GB`, `AE`).
   - Query row matching `(product_id = P.id, country_code = C)`.
   - If $M = \text{door\_to\_door}$ and `door_to_door_price_usd !== null`, return **`door_to_door_price_usd`** (`source = 'country_override'`).
   - If $M = \text{fob}$ and `fob_price_usd !== null`, return **`fob_price_usd`** (`source = 'country_override'`).
   - **Never cross-apply** `door_to_door_price_usd` to `fob` or vice versa.
2. **Product Default Fallback (`products`):**
   - If $M = \text{door\_to\_door}$ and `shipping_door_to_door_default_usd !== null`, return **`shipping_door_to_door_default_usd`** (`source = 'product_default'`).
   - If $M = \text{fob}$ and `shipping_fob_default_usd !== null`, return **`shipping_fob_default_usd`** (`source = 'product_default'`).
3. **Unconfigured / Unavailable State:**
   - Blank/`null` defaults never coerce to `0`.
   - When the resolved rate is `null`, checkout/quote validation rejects submission cleanly instead of falling back to `$12.00/kg` or `$0.00`.

### Line & Order Calculation (Single Calculation — Zero Double-Counting)
$$\text{line\_shipping\_total\_usd} = \text{round}(\text{rate\_per\_piece\_usd} \times \text{quantity}, 2)$$
$$\text{order\_shipping\_cost} = \text{round}\Big(\sum_{i} \text{line\_shipping\_total\_usd}_i,\, 2\Big)$$
$$\text{taxable\_base} = \max(0, \text{merchandise\_subtotal} - \text{discount\_amount})$$
$$\text{total\_amount} = \text{round}(\text{taxable\_base} + \text{tax\_amount} + \text{order\_shipping\_cost} + \text{other\_charges}, 2)$$

- Both `door_to_door` and `fob` under `shipping_pricing_model = 'per_piece_product'` set `orders.shipping_included_in_payable = true`.
- Weight (`gross_weight`, `unit_weight_kg`, cartons, CBM) **never** enters shipping price math.

---

## 3. Catalog Draft Reset & Publish Gate Rules

1. **Non-Destructive Draft Migration (`2026_11_26_000006`):**
   - Moves active published products (`status = 'published'`, `deleted_at IS NULL`) lacking either `shipping_door_to_door_default_usd` or `shipping_fob_default_usd` to `status = 'draft'` while preserving stock, pricing tiers, images, offer sheets, packaging profiles, and orders.
   - Logs a summary entry in `activities` (`action = 'product.shipping_pricing_draft_migration'`).
2. **Publish Validation Gate (`ProductPackagingValidationService`):**
   - Blocks `status = 'published'` across product creation (`POST /api/v1/products`), updates (`PUT /api/v1/products/{id}`), restores (`POST /api/v1/products/{id}/restore`), and bulk publish (`POST /api/v1/products/bulk-publish`) unless:
     - `shipping_door_to_door_default_usd` is non-null numeric `>= 0`
     - `shipping_fob_default_usd` is non-null numeric `>= 0`
     - Packaging specs are valid (`carton_count >= 1`, `gross_weight > 0`, `L > 0`, `W > 0`, `H > 0`).
3. **Draft Tolerance:** Draft saves (`status = 'draft'`) permit blank shipping rates (`null`) and incomplete packaging.

---

## 4. Cart & Checkout Reconciliation Rules

1. **Unconstrained Storefront Browsing & Cart Addition:**
   - Buyers may browse products and add items to the cart without selecting a shipping method or destination country first.
   - On the product page estimator (`ProductShippingEstimator`), buyers may preview rates with or without selecting a country; when both country and method are selected and added to Cart, `cart_items` stores `(shipping_method, shipping_country_code, applied_shipping_rate_usd)`.
   - Adding the same product/variant with a **different** `(shipping_method, shipping_country_code)` creates a **separate `cart_items` line** instead of overwriting the existing line's shipping context.
2. **Consolidated Checkout Reconciliation (`CheckoutModal.tsx` & `OrderController`):**
   - **Case A (Uniform Valid Selection):** All cart items carry the exact same valid `(shipping_method, shipping_country_code)` matching the destination country -> checkout preselects that method & country directly.
   - **Case B (Conflicting Selections Across Items):** Cart contains mixed methods (e.g. Door-to-Door vs FOB) or mixed countries -> checkout does **not** bill mismatched per-line methods simultaneously; user is warned and chooses **one** consolidated `(shipping_method, shipping_country_code)` applied uniformly to every item in the order.
   - **Case C (Missing / Incomplete Selection):** One or more items lack a shipping selection or valid country -> checkout prompts user to pick destination country and `DOOR TO DOOR` or `FOB`, resolving every line's rate from `ProductShippingPricingService`.
3. **Zero Double-Counting Invariant:** Shipping charges on PDP/Cart previews are replaced — never summed — by the consolidated order-level calculation (`SUM(rate_per_piece_usd * qty)`).

---

## 5. Order Persistence, Documents & Transactional Emails

- **`orders` Table Snapshot:**
  - `shipping_delivery_mode` (`'door_to_door'` or `'fob'`)
  - `shipping_method` (`'door_to_door'` or `'fob'`)
  - `shipping_country_code` (2-letter ISO destination country)
  - `shipping_cost` (authoritative sum)
  - `shipping_included_in_payable` (`true`)
  - `shipping_pricing_model` (`'per_piece_product'`)
  - `shipping_snapshot` (JSON audit payload: `pricing_model`, `delivery_mode`, `country_code`, per-item breakdown `items[]` with `source`, `rate_per_piece_usd`, `line_shipping_total_usd`, plus logistics weight/carton totals)
- **`order_items` Table Snapshot:**
  - `shipping_method`
  - `shipping_country_code`
  - `shipping_rate_per_piece_usd`
  - `shipping_line_total_usd`
- **Commercial Documents & Emails:**
  - Proforma Invoice (`ProformaInvoiceService`), Commercial Invoice (`CommercialInvoiceService`), Admin/Customer Order Views, Offer Sheets (`ProductOfferSheetService`), and Order Confirmation Emails display the selected **DOOR TO DOOR** or **FOB** label, destination country, per-piece shipping rate breakdown, included shipping charge, and exact `total_amount`.
  - `CommercialPdfArtifactService` ensures SHA-256 byte parity between browser PDF downloads and automated email attachments.
