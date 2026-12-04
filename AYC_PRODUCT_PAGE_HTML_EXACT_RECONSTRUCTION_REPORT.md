# AYAAN CLOTHING — Prompt 1: Product Page Exact HTML Reconstruction Report

**Scope**: Frontend-only Product Detail Page (`/products/[slug]`) layout and styling reconstruction matching the uploaded reference file `ADD TO CART .html`, with zero backend/database/pricing/inventory business-logic modifications and no production deployment.

---

## 1. Visual Identity & Scoped Styling Architecture

- **Scoped Stylesheet**: Created `src/app/products/[slug]/pdp-reference.css`, strictly scoped under `.pdp-ref` so no global styles or non-PDP routes are modified.
- **Permitted Identity Adaptations Only**:
  1. Retained AYC background treatment (`background: var(--background)` instead of `#f5f6f3`).
  2. Retained AYC typography tokens (`--font-sans` / Inter body copy and `--font-display` / Manrope headings at the exact reference sizes: `29px` title desktop, `25px` title at `<= 850px`, `14px` section headings).
  3. Kept genuine `/brands/aramex.svg` and `/brands/ups.svg` SVG marks inside the Courier card (`FOB` has zero carrier logos).

---

## 2. Exact Section Sequence & Component Changes

1. **Breadcrumbs (`src/components/product/ProductBreadcrumbs.tsx`)**:
   - Added `variant="reference"` rendering the semantic accessible `<ol>` trail (`Catalog / Audience / Category / Brand / Product Title`) inside `.crumb` (`12px`, `--pdp-muted`, `#a1aaa5` `/` separators, `4px 0 20px` margin).
2. **Sticky Left Gallery (`src/components/product/ProductReferenceGallery.tsx`)**:
   - Kept `ProductGallery.tsx` untouched for `ProductQuickAddModal` compatibility.
   - Built `.gallery` -> `.photo` (`height: min(66vw, 650px)`, `min-height: 440px`, `border-radius: 14px`, `#e9ece8` surface, `object-fit: contain`), `.thumbs` (`58px × 58px`, `9px` radius, `2px solid var(--pdp-ink)` active state, `+ N` overflow tile for `> 4` images), video trigger (`getSafeEmbedUrl` allowlisting YouTube, Vimeo, Facebook, and direct video), promotion badges (`ProductPromotionBadges`), brand overlay (`ProductBrandLogoOverlay`), and keyboard-accessible lightbox zoom.
   - Offset `.gallery` sticky position (`top: 88px` desktop, `78px` tablet, `position: static` at `<= 850px`) so scrolling clears AYC's fixed top navigation cleanly without changing initial `scrollY === 0` alignment.
3. **Order Selection Cards (`src/app/products/[slug]/ProductDetailView.tsx`)**:
   - Preserved the exact reference sequence and styling while adding the requested third tier card in position 2:
     1. **MOQ order** (`#moqCard`): sage-green border/surface, minimum order pill, `/ pc` price badge, stepper (`−`, numeric `<input>`, `+`, `PCS`), `Total order value`, and live `calculateProductPackagingSummary` weight & CBM rows.
     2. **Bulk order** (`#bulkCard`): rendered when `resolveStorefrontPricingTiers` reports bulk pricing enabled & configured (`bulkVisible`), styled in the `--pdp-amber` / `--pdp-amber-soft` token family matching `#moqCard` and `#fullCard`, showing the `Bulk pricing` pill, MOQ-multiple threshold/stepper validation, and live packaging metrics.
     3. **Full stock order** (`#fullCard`): indigo accent, `.stock-quantity` display (`19px` / `800`), `Take all available stock`, `Total order value`, and live full-stock packaging metrics.
   - Unconfigured packaging displays `Not configured` honestly inside `.pack-estimate` without fabricating zero weights/volumes.
4. **Destination & Three Shipping Options (`src/components/product/ProductShippingEstimator.tsx`)**:
   - Step `1. Select destination`: searchable `ProductCountryCombobox` (`249` ISO countries, bidirectionally synchronized with Header `PreferencesContext` and checkout shipping preferences).
   - Step `2. Select shipping method`:
     1. **Door-to-door by Courier** (`#courierCard`): mapped to AYC `door_to_door` pricing via `resolveProductPerPieceShippingRate`, displaying Aramex & UPS SVG logos and per-piece/order shipping cost rows (or `Unavailable` when unconfigured for the selected destination).
     2. **Door-to-door by Sea Cargo** (`#seaCard`): exact `.ship.ship-sea` markup and table structure, clearly marked `Pending setup` / `Not configured` with `aria-disabled="true"` (Prompt 2 integration boundary; zero fabricated `$0.00` offer or fake availability).
     3. **FOB · Chattogram, Bangladesh** (`#fobCard`): mapped to AYC `fob`, always `Available`, buyer-arranged freight copy, zero courier logos.
5. **Price Summary, Actions & Product Details (`src/app/products/[slug]/ProductDetailView.tsx`)**:
   - `.totalbox`: `Unit price`, `Total order value`, `Door-to-door shipping cost` / `International shipping / freight`, `Import duty and destination charges`, `.grand` total, and dynamic footnote.
   - `.action`: `.primary` (`Add selected order to cart` / `Update cart` connected to `CartContext` `addToCart` & `updateQuantity`) and `.secondary` (`Ask a question` wired directly to genuine `getProductWhatsAppUrl`).
   - `.details` `.detail-grid`: 2-column grid with Brand, Condition, Colours, Sizes, Stock, and Assortment, plus compact utility triggers for Wishlist, Copy Link, and Share.
   - Supplementary sections (Package Assortment Matrix / assortment message and Product Overview & Specifications) placed cleanly below `.layout` inside `.pdp-below-sections` so the purchase column preserves the reference sequence.

---

## 3. Prompt 2 Sea Cargo Integration Boundary

The Sea Cargo card (`#seaCard` in `src/components/product/ProductShippingEstimator.tsx`, lines `346–392`) is intentionally decoupled as the Prompt 2 handoff point:
- Currently `CustomerPerPieceShippingMethod` (`"door_to_door" | "fob"`) and `resolveProductPerPieceShippingRate` only resolve Courier (`door_to_door`) and `fob`.
- Once backend Sea Cargo rate fields, country overrides, and availability rules are added in Prompt 2, `#seaCard`, `handleSelectMethod`, `buildSelectionForState`, and cart/checkout shipping propagation can bind directly without structural changes to the PDP markup.

---

## 4. Verification Summary

| Check / Suite | Result | Details |
|---|---|---|
| `npx tsc --noEmit` | Passed (0 errors) | Clean TypeScript validation across workspace |
| `npx eslint` (touched PDP TSX files) | Passed (0 errors, 5 `<img>` warnings) | Zero lint errors on `ProductDetailView.tsx`, `ProductBreadcrumbs.tsx`, `ProductReferenceGallery.tsx`, `ProductShippingEstimator.tsx` |
| `npx tsx tests/product-breadcrumb-hierarchy.test.ts` | Passed (8/8 suites) | Verified canonical breadcrumbs, deduplication, and JSON-LD parity |
| `npx tsx tests/fob-discuss-directly-simplification.test.ts` | Passed (4/4 tests) | Verified PDP 3-card structure + Courier/Sea disabled vs FOB fallback + Cart/Checkout/PDF/Admin FOB rules |
| `npx tsx tests/whatsapp-authoritative-settings.test.ts` | Passed (27/27 tests) | Verified `Ask a question` WhatsApp URL resolution & settings usage |
| `npx tsx tests/package-assortment-message-storefront-and-backfill.test.ts` | Passed (5/5 suites) | Verified Case A matrix + Case B/C message fallback + 258 catalog products |
| `npx tsx tests/product-link-copy-and-share.test.ts` | Passed (8/8 tests) | Verified canonical share/copy URL behavior |
| `npx tsx tests/pdp-reference-reconstruction-e2e.test.ts` | Passed (Chrome Headless E2E) | Verified reference vs AYC PDP parity (`max-width: 1240px`, `gap: 30px`, 2-col desktop, `.photo` `650px` / `14px` radius, `.thumb` `58px`, `.product-title` `29px`, `+ 3` overflow tile, `[moqCard, bulkCard, fullCard]`, `[courierCard, seaCard, fobCard]`, `Aramex`+`UPS` logos, 2-tier unconfigured packaging fallback, GB override / BH unavailable / US restore, stepper increment/decrement, Add to Cart toast, `0px` horizontal overflow at `1440px`, `1280px`, `850px`, `480px`, `375px`, 1-col stack + hidden `.sku` at `<=850px`, sticky `.action` at `<=480px`) |
| `npm run build` | Passed | Next.js 16.3.2 Turbopack production build succeeded (71/71 routes generated) |

*(Note: Pre-existing static UI audit tests targeting the superseded pre-Prompt-1 PDP layout such as `PricingTierOption`/`QuantityStepper`/`CommerceSummary`/`DOOR TO DOOR` JSX assertions—including `product-detail-ui-hierarchy.test.ts`, `product-detail-refinement.test.ts`, `storefront-pdp-and-pricing-refinement.test.ts`, `product-detail-simplified-commerce-and-logistics.test.ts`, `product-gallery-4-5-size-and-overlays.test.ts`, `simplify-product-detail-price-header.test.ts`, and `dynamic-product-specification-boxes.test.ts`—expect the replaced layout markup and were not rewritten beyond `product-breadcrumb-hierarchy.test.ts` and `fob-discuss-directly-simplification.test.ts`.)*
