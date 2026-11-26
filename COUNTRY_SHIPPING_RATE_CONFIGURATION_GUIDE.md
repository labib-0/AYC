# Country-Specific & Per-Product Shipping Rate Configuration Guide

**Document Scope:** Admin Portal operational guide for configuring product-specific Door-to-Door and FOB USD-per-piece shipping charges and country-specific overrides.
**Applies To:** Admin Product Editor (`/ayc/products/new`, `/ayc/products/[id]/edit`), Admin Products Table (`/ayc/products`), and Admin System Settings (`/ayc/settings`).

---

## 1. Core Pricing Principle

AYAAN CLOTHING does **not** use an application-wide weight-based `$12.00/kg` calculation or a `$0.00` free-shipping fallback on new customer estimates, carts, or orders.

Instead, every product defines its own **USD-per-piece shipping prices** for both customer shipping methods:

1. **Default Door-to-Door Price (`$ USD/pc`)** — Applied per piece when a buyer selects **DOOR TO DOOR** (delivered via Aramex or UPS), unless an override exists for the destination country.
2. **Default FOB Price (`$ USD/pc`)** — Applied per piece when a buyer selects **FOB** (buyer arranges freight forwarder), unless an override exists for the destination country.

> **Important:** Blank/`null` inputs are **never** treated as `0`. If a product truly carries zero USD/piece Door-to-Door or FOB shipping charge, you must enter `0.00` explicitly.

---

## 2. Step-by-Step: Configuring Product Shipping Rates

### Step 1: Open the Product Form
1. Sign in to the Admin Portal (`https://ayaanclothing.com/ayc/products` or local port `3001/ayc/products`).
2. Click **Edit** on a Draft (or Published) product, or click **Add Product**.
3. Scroll in the left column below **Logistics Packaging (Cartons & Dimensions)** to the **Shipping Pricing** section (`ProductShippingPricingSection`).

### Step 2: Enter Required Default USD/Piece Rates
Under **Shipping Pricing**:
- **`Default Door-to-Door Price *`** (`#product-shipping-d2d-default`):
  - Enter a non-negative USD per-piece amount (`>= 0`, up to 2 decimal places, e.g. `2.50`).
  - Leave blank only while keeping the product in **Draft**.
- **`Default FOB Price *`** (`#product-shipping-fob-default`):
  - Enter a non-negative USD per-piece amount (`>= 0`, e.g. `1.00`, or explicit `0.00` if intentionally zero charge).
  - Leave blank only while keeping the product in **Draft**.

No field is ever prefilled automatically on new or migrated products.

### Step 3: Add Optional Country-Specific Rate Overrides
Under **Country-Specific Rate Overrides (Optional)**:
1. Choose the destination country in **`Country`** (`#new-shipping-country-code`, ISO-2 country list). Only one override row per country per product is allowed (`UNIQUE (product_id, country_code)`).
2. Enter either or both method overrides for that country:
   - **`Door-to-Door ($/pc)`** (`#new-shipping-country-d2d`)
   - **`FOB ($/pc)`** (`#new-shipping-country-fob`)
3. Click **`Add Country Rate`** (`#add-shipping-country-rate-btn`).
4. You may edit an existing row's Door-to-Door or FOB input inline, or click the row's remove button to revert that country to the product defaults.
5. Click **Save** / **Publish** to persist all product fields and country override rows atomically.

---

## 3. Strict Method Isolation Rule (Zero Cross-Application)

Country overrides resolve **independently per shipping method**. Configuring a rate for one method on a country row never transfers to or alters the other method for that country:

| Country Override Row (`US`) | Default Door-to-Door | Default FOB | Buyer Selects `US` + `DOOR TO DOOR` | Buyer Selects `US` + `FOB` |
|---|---:|---:|---:|---:|
| Door-to-Door: `$3.20`, FOB: *(blank)* | `$2.50` | `$0.90` | Uses US Override: **`$3.20/pc`** | Uses Product Default FOB: **`$0.90/pc`** |
| Door-to-Door: *(blank)*, FOB: `$0.65` | `$2.50` | `$0.90` | Uses Product Default D2D: **`$2.50/pc`** | Uses US Override: **`$0.65/pc`** |
| Door-to-Door: `$0.00`, FOB: `$0.75` | `$2.50` | `$0.90` | Uses US Override: **`$0.00/pc`** | Uses US Override: **`$0.75/pc`** |
| No row for `DE` | `$2.50` | `$0.90` | Uses Product Default D2D: **`$2.50/pc`** | Uses Product Default FOB: **`$0.90/pc`** |

---

## 4. Packaging Fields Remain Strictly Logistics Metadata

In the **Packaging** section (`ProductShippingSection`) of the Admin product editor:
- Keep configuring **Pieces per Carton**, **Carton Count** (`>= 1`), **Gross Weight per Carton** (`> 0 kg`), and **Master Carton Dimensions (L × W × H)** (`> 0`, defaulting to `60 × 40 × 30 cm`).
- Do **not** expect weight or carton count to multiply shipping fees: shipping fees come exclusively from **Door-to-Door** and **FOB USD/piece** rates. Packaging data appears on product specs, Cart/Checkout logistics summaries, and commercial documents (PI/CI/Offer Sheet).
- The per-piece unit weight input (`#product-unit-weight-kg`) has been removed from Admin forms.

---

## 5. Publish Validation & Bulk Publishing Workflow

Before any product can transition to **`published`** (via **Create**, **Edit**, **Restore**, status toggle, or **Bulk Publish**):

1. Both `shipping_door_to_door_default_usd` (`>= 0`) and `shipping_fob_default_usd` (`>= 0`) must be explicitly set (non-null).
2. Packaging must be complete (`carton_count >= 1`, `gross_weight > 0`, `L × W × H > 0`).

### Bulk Publish After Draft Migration (`POST /api/v1/products/bulk-publish`)
1. Filter Admin Products (`/ayc/products`) to **Draft**.
2. Configure each product's default Door-to-Door and FOB USD/piece rates (and any desired country overrides) and save.
3. Select multiple ready products using row checkboxes and click **`Publish`** in the bulk action toolbar (`ProductBulkActions`).
4. Any selected products missing required shipping rates or packaging specs are safely kept in **`draft`** with per-product reasons reported, while all complete products transition to **`published`**.

---

## 6. Legacy Admin Shipping Settings (`/ayc/settings`)

Under **Admin Settings -> System Preferences**:
- The historical weight-based shipping rate field (`shipping_rate_per_kg_usd`) is clearly labeled **`Legacy Weight-Based Shipping Rate (Historical Reference Only)`**.
- Updating or viewing that legacy setting does **not** affect any new customer product estimates, carts, or orders.
