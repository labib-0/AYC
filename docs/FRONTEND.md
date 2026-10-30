# AYAAN CLOTHING (AYC) — Frontend Architecture

**Document Purpose**: Detailed technical specification for the Next.js 16 frontend application, Turbopack App Router architecture, UI component hierarchy, design token system, state management, and API service layers.
**Audience**: Frontend Engineers, Full-Stack Developers, UI/UX Designers, and Technical Architects.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Technology Stack & Framework Core

* **Framework**: Next.js 16.3.2 (App Router) with Turbopack production compilation.
* **Language**: TypeScript 5.x with strict type checking enabled.
* **UI Library**: React 19.2.8 with React Server Components (RSC) and Concurrent Mode.
* **Styling**: Tailwind CSS 4.3.3 with `@tailwindcss/postcss` and semantic design tokens.
* **Iconography**: Lucide React (`^1.33.0`).
* **Process Model (PM2)**: Managed on localhost as two isolated process instances under user `ayaan`:
  - `ayaan-customer`: Port 3000 (Customer Storefront, Cart, Checkout, Customer Dashboard).
  - `ayaan-admin`: Port 3001 (`scripts/admin-proxy.js` gateway injecting `X-Admin-App: true` and proxying internally to Next.js port 3000).

---

## 2. Directory Structure & Route Organization

The frontend codebase is located under `src/`:

```text
src/
├── app/                          # Next.js App Router route segments
│   ├── (storefront)/             # Public customer browsing routes
│   │   ├── page.tsx              # Storefront Homepage (Featured Products in manual sequence)
│   │   ├── products/             # Product catalog browse & slug pages
│   │   ├── cart/                 # Full-page shopping cart view
│   │   ├── checkout/             # Standalone checkout redirect page
│   │   ├── rfq/                  # Custom manufacturing inquiry submission
│   │   └── compliance/           # Factory compliance & certification credentials
│   ├── auth/                     # Authentication callback & verification routes
│   │   ├── callback/             # OAuth token exchange & session storage
│   │   └── verify-email/         # Cryptographic email verification landing
│   ├── dashboard/                # Authenticated customer portal (orders, quotes, documents)
│   │   ├── orders/               # Order history & live tracking
│   │   ├── quotes/               # Submitted RFQs & active quotations
│   │   ├── documents/            # Commercial Document Center (PI, Offer Sheets)
│   │   └── settings/             # Profile, company info & address book
│   └── ayc/                      # Administrative Management Portal (Admin role)
│       ├── dashboard/            # High-level KPIs & sales analytics
│       ├── products/             # Catalog management, position sorting & inventory
│       ├── orders/               # Order fulfillment & wire payment audit
│       ├── pos/                  # Point-of-Sale terminal
│       ├── rfq/                  # RFQ processing & quotation builder
│       └── settings/             # Global store configurations & banners
│
├── components/                   # Modular React components organized by domain
│   ├── admin/                    # Administrative management components
│   │   ├── ProductTable.tsx      # Catalog table with Serial No column & drag handles
│   │   ├── ProductTableRow.tsx   # Individual table row with three-dot Sort action trigger
│   │   ├── ProductSortModal.tsx  # Numeric repositioning modal with automated shifting
│   │   └── AdminPos.tsx          # Showroom POS terminal barcode scanner & sales form
│   ├── auth/                     # Login modal, signup forms, Google button
│   ├── cart/                     # CartDrawer, CheckoutModal, OrderPlacedModal
│   ├── common/                   # Honeypots, badges, status pills, modals
│   ├── home/                     # FeaturedProducts (sequential sort_order ASC), Hero banners
│   ├── layout/                   # Header, LocationModal, MobileDrawer, Footer
│   └── products/                 # ProductCard, VolumePricingTable, ImageGallery, Filters
│
├── lib/                          # Utility libraries, formatters, and contexts
│   ├── api.ts                    # Centralized fetch client with Sanctum token handling
│   ├── PreferencesContext.tsx    # Location and USD currency context (language switching removed)
│   ├── services/                 # API service adapters (products.ts, etc.)
│   └── utils.ts                  # Tailwind class merge helper (cn)
│
├── services/                     # Domain API client services
│   ├── product.service.ts        # Catalog browsing, manual sequence API, Offer Sheets
│   ├── order.service.ts          # Order creation, tracking & PDF download
│   └── auth.service.ts           # Authentication & token management
│
└── types/                        # Global TypeScript interface definitions
```

---

## 3. Rendering Strategy: Server vs. Client Components

The platform strategically balances Server Components (RSC) and Client Components (`"use client"`):

### A. Server Components (RSC - Default)
Used for fast initial rendering, search engine crawlability (SEO), and minimal JavaScript client payloads:
* **Product Detail Pages (`src/app/products/[slug]/page.tsx`)**: Pre-renders technical specs, packaging details, and dynamic Open Graph tags.
* **Homepage (`src/app/page.tsx`)**: Pre-renders hero banners, category grids, and SEO metadata.
* **Compliance & Legal Pages**: Server-rendered static credentials, terms of service, and privacy policy.

### B. Client Components (`"use client"`)
Used wherever user interaction, local browser state, or authenticated session tokens are required:
* **`ProductTable.tsx` & `ProductSortModal.tsx`**: Manages interactive manual product sequence reordering, drag-and-drop operations, and optimistic serial number recalculations.
* **`CheckoutModal.tsx` & `OrderPlacedModal.tsx`**: Multi-step B2B checkout form with consignee details, shipping method selection, payment selection, and post-order document retrieval.
* **`CartDrawer.tsx` & `CartContext.tsx`**: Tracks wholesale carton increments, MOQ validations, and local storage synchronization.

---

## 4. Product Serial Number & Position Sorting Architecture

In the administrative catalog ([`ProductTable.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductTable.tsx)), products are rendered with an explicit **Serial No.** column:

```text
Table Layout:
Drag Handle | Checkbox | Serial No. | Image | ID | Product | Brand | Categories | Price | Stock | MOQ | Status | Actions
```

### Component Breakdown:
1. **`ProductTable.tsx`**:
   - Manages catalog state and listens for sort updates.
   - Computes 1-based serial numbers (`1, 2, 3...`) reflecting the product's position within the full catalog order.
   - Preserves correct serial numbers during keyword search, brand filtering, category filtering, and pagination.
2. **`ProductTableRow.tsx`**:
   - Renders individual product cells and registers drag handle hooks (`useSortable`).
   - Houses the three-dot dropdown action menu with the **Sort** trigger button.
3. **`ProductSortModal.tsx`**:
   - Prompts the administrator to enter a target numeric position (`1` to `totalProducts`).
   - Executes automatic sequential shifting: moving a product to position $K$ shifts intervening items accordingly without creating duplicate ranks.
   - Dispatches `PUT /api/v1/products/reorder` with updated `{id, sort_order}` pairs.

---

## 5. Storefront Featured Products Ordering

In [`FeaturedProducts.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/home/FeaturedProducts.tsx):
- Queries `GET /api/v1/homepage/featured-products`, which returns published featured products ordered strictly by `sort_order ASC`.
- The relative sequence established in the administrative catalog is preserved 1:1 on the public storefront.
- Pinned products with lower `sort_order` values appear ahead of unpinned items; unpinned items with earlier manual positions never appear behind unpinned items with later manual positions.
- Temporary smoke-test copy (`"Wholesale-ready styles, curated for global buyers."`) has been removed, ensuring a clean presentation conforming to the high-contrast B2B design system.

---

## 6. Design System Tokens & Styling (Tailwind CSS 4)

The application utilizes Tailwind CSS 4 with semantic CSS variables defined in `@theme`:
* `--color-primary`: Brand action color for buttons, active tabs, and links.
* `--color-background` / `--color-foreground`: High-contrast root surface and typography.
* `--color-card` / `--color-card-foreground`: Elevated surface for product cards, tables, and dialogs.
* `--color-border`: Subdued borders separating table rows and form controls.
* `--color-muted` / `--color-muted-foreground`: Secondary informational labels.

### Native Browser Translation Compatibility
All proprietary internal translation scripts, dictionary files (`translations.ts`), and language modals were purged. The storefront root layout is declared canonically as `<html lang="en" dir="ltr">`, allowing native browser translation engines (Google Chrome, Safari, Edge) to translate content seamlessly without script conflicts.

---

## 7. Testing & Verification Commands

```bash
# Static type checking across all frontend files
npx tsc --noEmit

# Product serial number and position sorting unit tests
npx tsx tests/product-serial-number-and-position-sorting.test.ts

# Storefront featured products sequence reconciliation tests
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
npx tsx tests/storefront-featured-products-ordering-cases.test.ts

# Drag-and-drop table container registration tests
npx tsx tests/admin-drag-drop-reorder.test.ts

# Turbopack production compilation
npm run build
```
