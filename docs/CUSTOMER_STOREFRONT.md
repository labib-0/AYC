# AYAAN CLOTHING (AYC) — Customer Storefront Architecture & User Experience

**Document Purpose**: Definitive technical reference for the public customer storefront, homepage hierarchy, product discovery, manual sorting presentation, responsive breakpoints, and buyer shopping journeys.
**Audience**: Frontend Developers, UI/UX Designers, Product Managers, and QA Automation Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Storefront Architecture & Design Philosophy

The AYC Customer Storefront is engineered for international B2B wholesale buyers, fashion retail sourcing agents, and commercial apparel importers. It balances high-speed, server-rendered product discovery with the complex data requirements of international garment export commerce (tiered pricing, minimum order quantities, package assortment size curves, and instant trade document downloads).

```mermaid
flowchart TD
    Home["Storefront Homepage (/)<br/>Hero Banners, Categories, Featured Products in Manual Sequence"] --> Search["Typeahead Search Modal<br/>Instant Suggestions for SKU & Title"]
    Home --> Categories["Category Navigation Grid<br/>Men, Women, Boys, Girls, Unisex"]
    Home --> Brands["Featured Brands Showcase<br/>Original Export Brand Collections"]

    Categories --> Catalog["Wholesale Catalog (/products)<br/>Faceted Filtering & Sorting"]
    Search --> Catalog
    Brands --> Catalog

    Catalog --> MobileFilters["Responsive Filter Drawer<br/>Categories, Brands, Fabrics, Availability"]
    MobileFilters --> FilteredCatalog["Filtered Product Grid<br/>Sequential 1-Based Manual Order"]

    FilteredCatalog --> PDP["Product Detail Page (/products/[slug])<br/>Tiered Volume Table, Assortment Ratios, Offer Sheets"]
    PDP --> Cart["Carton-Aware Cart Modal (/cart)<br/>Carton Step Multipliers & MOQ Validation"]
    Cart --> Checkout["B2B Wholesale Checkout (/checkout)<br/>Idempotency Key, Email Verification Gate"]
    Checkout --> OrderSummary["Order Placed Confirmation Modal<br/>Direct Proforma Invoice & Offer Sheet Downloads"]
```

---

## 2. Global Header & Navigation System

The storefront header ([`Header.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/layout/Header.tsx)) provides persistent access to critical buyer controls:

1. **Top Announcement Bar**:
   - Displays official WhatsApp sales hotline (`+880 1620-853502`), export shipping notice, and location modal trigger.
2. **Location Selection (`LocationModal.tsx`)**:
   - Allows buyers to select their international shipping destination country and postal code.
   - Persists country selection in `PreferencesContext.tsx` without triggering full-page reloads.
3. **Instant Search Trigger**:
   - Triggers [`SearchModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/search/SearchModal.tsx), offering debounced live search querying `/api/v1/search/suggestions`.
4. **Clean Action Buttons**:
   - [Deliver to] location indicator.
   - [RFQ] Quick link to custom manufacturing inquiry.
   - [Wishlist] Quick access drawer for saved export styles.
   - [Mini-Cart] Reactive counter badge indicating carton and unit totals.
5. **Native Browser Translation Standard**:
   - All proprietary internal translation dictionaries (`translations.ts`) and language dropdowns have been removed.
   - The root document is declared canonically as `<html lang="en" dir="ltr">`. International buyers translate the site using their browser's native translation engines (Chrome, Edge, Safari) with zero layout disruption.

---

## 3. Homepage Architecture & Featured Products

The homepage ([`src/app/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/page.tsx)) organizes discovery into high-contrast visual sections:

1. **Top Banner View ([`TopBannerView.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/home/TopBannerView.tsx))**:
   - High-impact promotional hero showcasing new factory overruns and seasonal collections.
2. **Category Cards Section ([`CategoriesSection.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/home/CategoriesSection.tsx))**:
   - Grid cards for primary garment taxonomies: Men, Women, Boys, Girls, and Accessories.
3. **Featured Products Section ([`FeaturedProducts.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/home/FeaturedProducts.tsx))**:
   - **Sequence Invariant**: Renders products strictly following the administrative catalog manual sequence (`sort_order ASC`).
   - If Product Alpha is position 1 and Product Beta is position 2 in the administrative table, Alpha appears before Beta on the storefront.
   - Pinned products with lower `sort_order` values appear ahead of unpinned items; unpinned items with earlier manual positions never appear behind unpinned items with later manual positions.
   - Temporary smoke-test copy (`"Wholesale-ready styles, curated for global buyers."`) has been removed, ensuring a clean presentation conforming to the high-contrast B2B design system.

---

## 4. Product Detail Page (PDP) Architecture

The PDP ([`src/app/products/[slug]/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/page.tsx)) represents the core decision-making hub for wholesale apparel buyers:

### A. High-Resolution Media Gallery
* Multi-angle garment photography served in high-efficiency WebP format.
* Interactive thumbnail switcher, zoom inspection, and lightbox preview.

### B. Dynamic Wholesale Volume Pricing Table
Unit prices automatically scale based on volume thresholds defined in `product_pricing_tiers`:
```text
┌──────────────────────┬──────────────────────┬──────────────────────┐
│  Tier 1 (MOQ Base)   │ Tier 2 (Mid-Volume)  │ Tier 3 (Container)   │
│  $18.50 / unit       │ $16.20 / unit        │ $13.90 / unit (Best) │
└──────────────────────┴──────────────────────┴──────────────────────┘
```
As the buyer adjusts order quantity, the active tier highlights, and total wholesale savings update dynamically.

### C. Carton Assortment & Size Curves
Wholesale garments are sold in factory export cartons. The PDP displays the exact assortment breakdown:
* **Package Multiplier (`quantity_step`)**: Enforces carton increments (e.g. 50 pcs per carton).
* **Assortment Curve Breakdown**:
  * *Example*: `"Each 50-piece carton contains a balanced export ratio: S:10, M:20, L:15, XL:5 in assorted colorways."`
* **MOQ Indicator**: Displays Minimum Order Quantity (e.g. `MOQ: 50 units / 1 carton`). Add-to-cart is disabled until MOQ is satisfied.

### D. Instant Offer Sheet Download
* Dedicated action button enabling buyers to download the official pre-generated product Offer Sheet PDF directly from the PDP without registering or placing an order.

---

## 5. Responsive Viewport Breakpoints & Touch Design

The storefront is engineered to provide an optimal experience across all device viewports:

| Breakpoint Name | Viewport Width | Layout Adaptations & Interaction Rules |
| :--- | :--- | :--- |
| **Mobile Compact** | `360px – 479px` | Single-column product cards, sticky bottom action bar, slide-up filter sheet, compact header with hamburger drawer. |
| **Mobile Standard** | `480px – 767px` | 2-column product grid, touch-friendly tap targets ($\ge 44 \times 44\text{ px}$), bottom modal sheets. |
| **Tablet** | `768px – 1023px` | 3-column product grid, collapsible filter sidebar, expandable horizontal category tabs. |
| **Desktop** | `1024px – 1439px` | 4-column product grid, persistent faceted filter sidebar, mega-menu navigation on hover. |
| **Wide Desktop** | `1440px+` | 5-column product grid, high-density table views, expanded visual galleries. |

---

## 6. Testing & Quality Verification

```bash
# Verify storefront featured products ordering sequence
npx tsx tests/storefront-featured-products-ordering-cases.test.ts

# Verify reconciliation between admin manual order and storefront sequence
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts

# Verify responsive layout rendering
npx tsx tests/admin-drag-drop-reorder.test.ts
```
