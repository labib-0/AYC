> **Document:** `23-UI-UX-DESIGN-SYSTEM.md` | **Audience:** Both | **Scope:** `Complete UI/UX architecture, Tailwind v4 OKLCH & PDP design tokens, typography, breakpoints, component layout geometry, Apple WKWebView gallery/lightbox rules, Checkout/Cart/Portal UX & /efg27 Admin UI patterns` | **Verified against:** Local (`development@fc20df26` / `main@0478e6e2`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-04`

# 23 — UI/UX Architecture & Design System

This specification captures the visual design tokens, typography, responsive grids, component anatomy, touch/gesture behavior, modal stacking layers, and validation UX required to reconstruct the **AYAAN CLOTHING (AYC)** storefront, customer portal (`/dashboard/*`), and administrative portal (`/efg27/*`) faithfully from scratch (`[CONFIRMED]`).

---

## 1. Design Tokens, Color Palette & Typography — `[CONFIRMED]`

### 1.1 Fonts (`src/app/layout.tsx`, `src/app/globals.css`)
- **UI Body Font (`--font-sans`, `--font-body`)**: `Inter` loaded via `next/font/google` (`--font-inter`, subsets `["latin"]`, `display: "swap"`), falling back to `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. Base storefront size uses `--storefront-body-size: 0.8125rem` (`13px`) and `--storefront-body-lh: 1.45` via `.text-storefront-body`. Root `html` fixes `font-size: 16px` (`[CONFIRMED]`).
- **Display & Heading Font (`--font-display`, `--font-heading`)**: `Manrope` loaded via `next/font/google` (`--font-manrope`, `display: "swap"`). Heading weights in `globals.css`: `h1` `700`, `h2`–`h3` `600`, `h4`–`h6` `500`.
- **Brand Wordmark Font (`--font-brand`)**: `"Alro", "ITC Bauhaus Pro Medium", sans-serif`.
- **RTL Locale Script Rule**: `[dir="rtl"] { font-family: "Noto Sans Arabic", var(--font-sans); }` (`globals.css`).
- **Fluid Heading Utilities (`globals.css`)**:
  - `.text-fluid-h1`: `clamp(2.25rem, 1.2rem + 2.6vw, 3.25rem)`, `line-height: 1.12`, `letter-spacing: -0.025em`.
  - `.text-fluid-h2`: `clamp(1.375rem, 1.1rem + 1vw, 1.875rem)`, `line-height: 1.2`, `letter-spacing: -0.02em`.
  - `.text-fluid-body`: `clamp(1rem, 0.95rem + 0.2vw, 1.125rem)`, `line-height: 1.65`.

### 1.2 Tailwind v4 `@theme inline` Breakpoints, Grids & Radii (`src/app/globals.css:5-60`)
- **Breakpoints**:
  - Standard: `sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`, `2xl: 1536px`.
  - Custom: `laptop: 1025px`, `desktop: 1440px`.
- **Extended Dense Grid Templates**: `--grid-template-columns-{7, 13, 14, 15, 16}` (`repeat(N, minmax(0, 1fr))`).
- **Radii Scale (`--radius: 0.75rem`)**: `sm` (`calc(--radius - 4px)` = `8px`), `md` (`calc(--radius - 2px)` = `10px`), `lg` (`0.75rem` / `12px`), `xl` (`16px`), `2xl` (`20px`), `3xl` (`24px`), `4xl` (`28px`).

### 1.3 OKLCH Semantic Palette & PDP Local Tokens (`src/app/globals.css:62-105`, `src/app/products/[slug]/pdp-reference.css`)

| Token | Light Mode (`:root`) | Dark Mode (`.dark`) | Usage / Role (`[CONFIRMED]`) |
| :--- | :--- | :--- | :--- |
| `--brand-orange` | `#EA580C` | `#EA580C` | Primary AYC brand accent (`A Y C` split highlights, CTAs) |
| `--background` | `oklch(0.985 0.008 85)` | `oklch(0.19 0.02 262)` | Warm off-white / deep navy page ground |
| `--foreground` | `oklch(0.22 0.02 265)` | `oklch(0.96 0.008 85)` | Primary readable ink |
| `--card` / `--popover` | `oklch(1 0 0)` | `oklch(0.24 0.025 262)` | Surface cards, modals, overlays |
| `--primary` | `oklch(0.29 0.045 262)` | `oklch(0.9 0.02 85)` | Deep navy editorial primary actions |
| `--secondary` / `--muted` | `oklch(0.945 0.014 85)` / `0.952` | `oklch(0.28 0.03 262)` | Subtle containers & borders |
| `--muted-foreground` | `oklch(0.52 0.02 265)` | — | Subtitles, metadata labels |
| `--accent` / `--brass` | `oklch(0.78 0.11 78)` | — | Warm brass rings/highlights (`--brass-ink`: `0.53` / `.dark` `0.84`) |
| `--destructive` | `oklch(0.577 0.245 27.325)` | — | Errors, destructive delete actions |
| `--border` / `--input` | `oklch(0.9 0.014 85)` | `oklch(1 0 0 / 12%)` / `16%` | Hairline container & input borders |
| `--ink` | `oklch(0.24 0.03 262)` | `oklch(0.16 0.02 262)` | Deep header/footer ink surface (`#0b1329` on Header/Footer) |
| `--gradient-ink` | `linear-gradient(140deg, oklch(0.26 0.035 262), oklch(0.35 0.05 258))` | — | Dark hero/card gradient surface |
| `--shadow-soft` | `0 1px 2px oklch(... / 0.06), 0 12px 32px -18px oklch(... / 0.35)` | — | Elevated panels |

### 1.4 Touch, Scroll, Safe-Area & Input Guards (`globals.css`, `layout.tsx`)
- **Horizontal Clipping**: `body { overflow-x: clip; overscroll-behavior-y: none; }` (`globals.css`), preserving sticky headers without creating accidental horizontal page scroll on mobile (`scrollWidth <= innerWidth`).
- **iOS Notch / Home Bar Safe Areas**: `@utility pb-safe` (`padding-bottom: max(1rem, env(safe-area-inset-bottom))`) and `@utility px-safe`.
- **Scrollbar & Motion Helpers**: `.no-scrollbar`, `.subtle-scrollbar` (`4px`), `.filter-scrollbar` (`6px`), `.animate-rise` (`320ms cubic-bezier(0.22, 0.61, 0.36, 1)`), `.press-feedback` (`active { transform: scale(0.97) }` `150ms`), and `.animate-ticker-marquee` (`36s linear infinite`, hover-paused, disabled under `@media (prefers-reduced-motion: reduce)`).
- **Numeric Spinners & Wheel Guard**: `globals.css` strips browser up/down arrows on numeric inputs cleanly (`.no-spinner` & global rules), paired with `<GlobalNumberInputWheelGuard />` in `src/app/layout.tsx` to prevent mousewheel scroll from mutating pricing/quantity inputs (`[CONFIRMED]`).

---

## 2. Storefront Navigation Shell, Header, Footer & Overlays — `[CONFIRMED]`

### 2.1 Header (`src/components/layout/Header.tsx`, `src/components/common/HeaderBranding.tsx`)
- **Visual Shell**: Fixed `#0b1329` navy bar (`z-50`).
- **Expanded vs. Compact Scroll State Hysteresis**: Starts `"expanded"` (`scrollY <= 15px`), transitions to `"compact"` when `scrollY > 80px` (`backdrop-blur-md shadow-lg`), revealing the left compact `1:1` site logo (`HeaderBranding` or split `#EA580C` `A`/`Y`/`C` fallback) while collapsing smoothly back only when returning above `15px`.
- **Logo URL Integrity**: Both `HeaderBranding.tsx` and `Header.tsx` pass `site_logo` through `normalizeImageUrl()` (`src/lib/media.ts`) so legacy `/ayc/storage/` paths resolve as `/storage/` on public storefront pages (`fc20df26`).
- **Controls**: Location country/currency trigger (`LocationModal`), Catalog/Search bar (`SearchOverlay`), Customer account/portal menu (`AuthContext`), Wishlist badge, RFQ workspace link, Cart badge (`MiniCart`), and Mobile Drawer button (`z-[100]`, closes on `Escape`).

### 2.2 Search Overlay (`src/components/layout/SearchOverlay.tsx`)
- **Backdrop & Sizing**: Anchored overlay (`z-40` backdrop) whose popup bounds clamp dynamically to avoid right-edge overflow on narrow viewports.
- **Query Debounce & Abort**: `280ms` debounce guarded by `AbortController`.
- **State Views**:
  - *Empty Query*: Displays `3` curated popular/brand logo tiles + recent search history (`search-history.service.ts`).
  - *Active Query*: Displays matching catalog products using `3:4` thumbnails (`normalizeImageUrl`) alongside brand chips (`getBrandLogoUrl`).
- **Auto-Dismiss**: Closes on `Escape`, outside click, route navigation, or page scroll delta `> 120px`.

### 2.3 Footer (`src/components/layout/Footer.tsx`)
- `#0b1329` surface switching between `lg:grid-cols-6` and `lg:grid-cols-12`, displaying dynamically normalized `settings.site_logo`, navigation/legal links (`/compliance`, `/privacy-policy`, `/terms-and-conditions`, `/faq`), export attribution/trademark disclaimer, floating Scroll-to-Top button (`scrollY > 400`, `z-40`), and floating WhatsApp FAB (`bg-[#25D366]`, `z-50`).

### 2.4 Country Selector (`src/components/layout/LocationModal.tsx`)
- Allows international buyers to switch active delivery destination (ISO-2 country code) for real-time PDP Courier/Sea Cargo rate calculation (`PreferencesContext`).
- Uses `z-[200]`/`z-[210]` dialog layering plus a portaled country combobox at `z-[300]`; pressing `Escape` dismisses the country dropdown first before closing the modal (`[CONFIRMED]`).

---

## 3. Storefront Sections & Catalog Merchandising Geometry — `[CONFIRMED]`

### 3.1 Section Grid Matrix

| Storefront Section | Component (`src/components/`) | Mobile -> Desktop Columns | Display Limits / Caps (`[CONFIRMED]`) |
| :--- | :--- | :--- | :--- |
| **Shop By Brand Tiles** | `home/ShopByBrand.tsx` + `common/BrandLogoTile.tsx` | `grid-cols-4` → `sm:grid-cols-6` → `md:grid-cols-8` → `lg:grid-cols-10` → `xl:grid-cols-[repeat(20,minmax(0,1fr))]` (`20` desktop cols) | Initial cap: Mobile `24` (`4×6`), Desktop `40` (`20×2`) with `View All Brands` / `Show Less` toggles (`[CONFIRMED]`). |
| **Shop By Brand Catalog** | `home/ShopByBrand.tsx` + `common/GlobalFilterRail.tsx` | `grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5/6 2xl:grid-cols-5/6` | `INITIAL_BRAND_PRODUCTS_LIMIT = 21`, continuous load batches of `21`; adjusts `6` cols → `5` cols when left `280px` filter rail opens (`[CONFIRMED]`). |
| **Featured Products** | `home/FeaturedProducts.tsx` + `product/ProductCard.tsx` | `grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5/6 2xl:grid-cols-5/6` | `INITIAL_PRODUCT_LIMIT = 24`; strictly obeys admin `sort_order ASC` across pinned + unpinned items (`[CONFIRMED]`). |
| **Hot Sale Strip** | `home/HotSaleProducts.tsx` | `grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6` | Capped at max `12` hot-sale SKUs (`[CONFIRMED]`). |
| **Search / Filter Catalog** | `common/ProductGrid.tsx` + `common/GlobalFilterRail.tsx` | `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-6` | Filter rail `lg:grid-cols-[280px_minmax(0,1fr)]` desktop, `z-50` drawer sheet (`max-h-[82vh]`) mobile (`[CONFIRMED]`). |

### 3.2 Canonical Aspect Ratio & Image Resolution Contract
Every media surface enforces a strict container aspect ratio and passes through `normalizeImageUrl()` (`src/lib/media.ts`) so storefront routes always serve `/storage/*` and admin routes always serve `/efg27/storage/*` (`[CONFIRMED]`):

| Aspect Ratio | Components & Contexts | Rendering Notes (`[CONFIRMED]`) |
| :--- | :--- | :--- |
| **`3:4` (`aspect-[3/4]`)** | `ProductCard.tsx`, `ProductImageFrame.tsx` (`listing` `750×1000`, `detail` `1200×1600`, `thumbnail` `300×400`, `compact` `150×200`), `SearchOverlay.tsx`, `MiniCart.tsx`, Admin `ProductTableRow.tsx` (`w-12 h-16`) | Catalog card & table thumbnails (`object-cover` or white-canvas framed contain). |
| **`4:5` (`aspect-[4/5]`)** | `ProductReferenceGallery.tsx` (`.photo` & `.thumb`), `ProductGallery.tsx` (`QuickAddModal`), Admin `ProductImagesSection.tsx` | Wholesale PDP stage & thumbnails (`object-contain`, white/neutral frame). |
| **`1.6:1` (`aspect-[1.6/1]`)** | `BrandLogoTile.tsx` (`max-h-[76%] max-w-[84%] object-contain`) | Homepage brand grid; applies `scale-[1.12]` optical boost for 31 square/compact marks in `COMPACT_SQUARE_BRANDS`. |
| **`1.35:1` (`aspect-[1.35/1]`)** | `ProductBrandLogoOverlay.tsx` | Top-right corner brand badge (`card`: `60/66px`, `detail`: `72/84px`, `modal`: `60/72px`, `thumb`: `48px`); strictly transparent (`bg-transparent border-0 shadow-none`) and returns `null` (never letter fallbacks) if asset errors. |
| **`1:1` (`square`)** | `HeaderBranding.tsx`, `Header.tsx` compact mark, POS `pos/page.tsx` catalog row (`w-12 h-12`) | Crisp `object-contain` logo / square POS tile. |

### 3.3 Brand Logo Dictionary & Retired Path Safety (`src/lib/brand-logos.ts`, `BrandLogoTile.tsx`, `ProductBrandLogoOverlay.tsx`)
1. `getBrandLogoUrl(brandName, explicitLogo)` normalizes `explicitLogo` through `normalizeImageUrl(raw, "")` first, stripping any legacy `/ayc/storage/` or full host prefixes (`fc20df26`).
2. Filters out placeholders (`placeholder`, `/brands/generic.png`, known placeholder image hashes).
3. Verifies `/brands/*` local static paths against `VERIFIED_STATIC_BRAND_LOGOS`; otherwise maps lowercase/slugified brand names via `BRAND_LOGO_MAP` (`/logo.png` or `/brands/*.{svg,png}`), returning `null` for unmapped unknown brands so neutral tag icons or clean card chrome render without broken icons.

### 3.4 Product Promotional & Status Badge Hierarchy (`ProductBadge.tsx`, `ProductPromotionBadges.tsx`, `ProductCard.tsx`)
- **`FEATURED` Exclusion Rule**: `featured` is strictly an ordering/merchandising flag; no `"FEATURED"` badge is rendered on product cards or PDP images (`[CONFIRMED]`).
- **Sold Out Precedence (`isSoldOut`)**: When `isSoldOut` is true, `ProductPromotionBadges` renders **only** `SOLD OUT` (`bg-slate-800/90 text-white`) and suppresses `PRE-ORDER`, `NEW`, and `HOT`. On catalog cards (`ProductCard.tsx`), `hideSoldOut` moves the `SOLD OUT` pill (`bg-red-900 text-white`) into the price row while applying subtle card grayscale/opacity dimming (`[CONFIRMED]`).
- **Corner Stacking**:
  - Top-Left: `PRE-ORDER` (`bg-indigo-600/90`) → `NEW` (`neutral`: `bg-background/85 text-foreground/80 border-border/50`) → `HOT` (`bg-rose-500/90`).
  - Top-Right: `ProductBrandLogoOverlay` (`aspect-[1.35/1]`, zero text fallback).
  - Bottom-Left: Design Type pill (`ORIGINAL` or `MASTER COPY`), fading out cleanly when the hover Quick Add tray rises.

---

## 4. Product Detail Page & Apple WebKit (`WKWebView` / iOS Safari) Specification — `[CONFIRMED]`

### 4.1 PDP Layout & `.pdp-ref` Design System (`src/app/products/[slug]/ProductDetailView.tsx`, `pdp-reference.css`)
- **Surface Palette**: Scoped `.pdp-ref` variables (`--pdp-ink: #18211f`, `--pdp-muted: #68736f`, `--pdp-line: #e3e8e4`, `--pdp-paper: #ffffff`, `--pdp-wash: #f5f7f4`, `--pdp-green: #176b52`, `--pdp-amber: #8a5b12`, `--pdp-red: #9b3b36`, `--pdp-shadow: 0 8px 28px rgba(21, 44, 35, 0.06)`).
- **Responsive Container & 2-Column Geometry**:
  - `.wrap`: `max-width: 1728px` (`1760px` at `>=1536px`), padding `20px 16px 64px` → `22px 24px 72px` (`>=640px`) → `24px 32px 80px` (`>=1024px`).
  - `.layout`: `1fr` (`<=850px`), `minmax(0, 1.05fr) minmax(400px, 0.95fr)` (`>850px`), `minmax(0, 1.12fr) minmax(460px, 0.88fr)` (`>=1100px`), `minmax(0, 1.08fr) minmax(500px, 0.92fr)` (`>=1400px`).
- **Wholesale Tier & Pack Cards**:
  - `#moqCard` (`#66aa8e`, selected `#176b52` / `#f3faf6`), `#bulkCard` (`#cfa767`, selected `#9a6c20` / `#fcf5e6`), `#fullCard` (`#8299d0`, selected `#526fb2` / `#f3f6ff`).
  - Packaging metadata badges inside summary: `.weight-line` (`#eef6ff`/`#35638d`) and `.cbm-line` (`#f4efff`/`#6a4b9a`).
- **Shipping Selector Cards & Carrier Logos**:
  - `.ship` cards (`min-height: 88px; border-radius: 11px`):
    1. **Courier (`door_to_door`)**: `.ship-courier` (`#7ba9d7` / active `#397db7`), containing 3-column carrier logo grid (`.courier-logos`, `44px` desktop / `38px` `<=480px`) displaying **Aramex**, **UPS**, and **DHL**.
    2. **Sea Cargo (`sea_cargo`)**: `.ship-sea` (`#72b4a7` / active `#258c7c`), displayed/enabled strictly when resolved per-piece Sea Cargo rate is `> 0`.
    3. **FOB (`fob`)**: Always selectable (`$0.00` freight added to order subtotal).
- **Sticky Mobile CTA (`<=480px`)**: `.action` pins sticky near bottom (`bottom: 8px`) with frosted background match (`color-mix(in oklch, var(--background) 94%, transparent)`) and `height: 50px` primary Add-to-Bag button; `#add-to-rfq-button` is permanently removed from PDP (`[CONFIRMED]`).
- **Below-Gallery Blocks**: Expandable Product Description (`View more` toggle) + `"More from [Brand]"` carousel (`.pdp-brand-slide`: `4` visible desktop, `2.25` at `<=1024px`, `1.42` at `<=640px`).

### 4.2 Cross-Device Gallery, Lightbox & Apple `WKWebView` / iOS Safari Guarantees (`ProductReferenceGallery.tsx`, `ProductGallery.tsx`)
Validated across Chrome + real macOS Apple `WKWebView` Safari engine (`375×812`, `390×844`, `430×932`, `844×390`, `1440×900`):
1. **Portal Lightbox (`createPortal(..., document.body)`)**: Both `ProductReferenceGallery` (`z-[200]`) and `ProductGallery` (`z-[300]`) render the fullscreen dialog into `document.body`, escaping ancestor CSS `transform` containers (such as `ProductQuickAddModal`) that would otherwise clip `position: fixed` elements on WebKit.
2. **Viewport-Locked Chrome (`100dvh`) & Body Scroll Lock**: Lightbox wrapper uses `fixed inset-0 h-[100dvh] w-full overflow-hidden overscroll-contain`, locks `document.body.style.overflow = "hidden"` while open (restoring on close), overlays Prev/Next buttons safely inside viewport edges (never overflowing negatively offscreen), and pads bottom dot controls by `pb-[env(safe-area-inset-bottom)]`.
3. **Zero-Spinner Windowing Rule**: Carousel slides mount with `loading="eager"` across an active window of `±4` indices (`Math.abs(idx - activeIndex) <= 4 || isMainLoaded || isMainError`), thumbnails load eagerly for `idx < 8`, and `.photo-slide-loading` spinner renders **only** on the active slide before image load completes—eliminating stuck spinners on lazy off-screen slides.
4. **WebKit Swipe & `pointercancel` Recovery**:
   - `.photo-carousel-viewport` sets `touch-action: pan-y pinch-zoom` (allowing native vertical scrolling & pinch zoom while capturing horizontal gallery drags after `DRAG_INTENT_PX = 8px`).
   - `setPointerCapture` runs strictly for non-touch pointers during active horizontal drag.
   - `onPointerCancel` routes through `finishStageGesture(e, true)` so iOS WebKit's late `pointercancel` events still complete the horizontal slide transition when drag offset exceeds `SWIPE_THRESHOLD_PX` (`44px`), alongside quick flick detection (`>= 24px` under `240ms`), thumbnail strip horizontal scrolling (`scroll-snap-type: x proximity`), lightbox swipe navigation, and bounded single-retry URL sanitization on image errors.
5. **Keyboard Handling**: Gallery wrapper supports `ArrowLeft`, `ArrowRight`, `Home`, `End`. `ProductGallery` lightbox registers capture-phase `window.addEventListener("keydown", ..., true)` with `stopPropagation()` so `Escape` closes only the lightbox rather than dismissing parent `ProductQuickAddModal`.

---

## 5. Cart, Checkout, Customer Portal (`/dashboard/*`) & Admin Portal (`/efg27/*`) UX — `[CONFIRMED]`

### 5.1 Cart & Checkout Stepper (`src/app/cart/page.tsx`, `MiniCart.tsx`, `CheckoutModal.tsx`)
- **Cart Line Editor (`CartQuantityInput`)**: Enforces integer MOQ or carton package multiples in-place, supports per-item checkbox selection (`sessionStorage.ayc_cart_deselected_keys`), bulk item removal, per-item shipping method badge (`Courier` / `Sea Cargo` / `FOB`), and opens `CheckoutModal` (`z-[220]`, `max-h-[calc(100dvh-1.25rem)]`).
- **Nested Address Modal Safety (`CheckoutModal.tsx`)**: When `#address-sheet-overlay` (`z-[240]`) is open for adding/editing an address, `Escape` and backdrop clicks are intentionally disabled so accidental taps do not discard unsaved shipping address edits; only explicit `#btn-close-address-modal` closes that sheet. Outside nested address edits, `Escape` closes `CheckoutModal` (`[CONFIRMED]`).

### 5.2 Customer Portal (`/dashboard/*`) & RFQ Draft UX
- `/dashboard/*` renders behind `DashboardLayoutClient` (`noindex`), separating buyer workflow cards (Overview KPIs with **Documents** card—`/dashboard/reorder` permanently retired and redirected to `/dashboard/orders`), Orders Detail (`#section-payment-settlement` directly after `#section-order-lifecycle` with inline JPG/PNG/WebP `<=10 MB` payment receipt replacement), Quotations (`7d` countdown), Documents Center, Company/Tax profile, Addresses (unique case-insensitive labels), and Wishlist.
- `/rfq` supports guest inquiry drafting backed by IndexedDB (`AyaanRfqDraftDB`, 7-day TTL, preserving up to `8` `File`/`Blob` attachments per item across OAuth/login redirects and clearing strictly after HTTP `201`).

### 5.3 Admin Portal (`/efg27/*`) Layout, Tables, Pagination, Forms & POS
- **Shell Chrome (`AdminLayoutClient.tsx`, `AdminHeader.tsx`, `AdminSidebar.tsx`, `AdminFooter.tsx`)**:
  - Sticky `h-14 z-40` top bar (`AdminHeader`), portaled notification menu (`z-[9999]`), Super Admin `"Preview Store"` action (pre-opens blank popup synchronously before requesting `ayc_admin_preview` grant), `AdminImpersonationBanner`, `MandatoryPasswordChangeModal`, `AdminBreadcrumbs`, and `AdminFooter` (`v2.4-frontend`).
  - Collapsible desktop sidebar (`w-64` expanded / `w-16` collapsed stored in `localStorage.ayc_sidebar_collapsed`; mobile sheet `z-50 md:hidden`, closes on `Escape`) filtering **7 groups (`OVERVIEW`, `CATALOG`, `COMMERCE`, `MARKETING`, `STOREFRONT`, `DOCUMENTS`, `ADMINISTRATION`)** via `can(permission)` (`158` permissions) or locking `sales_manager_coupon` exclusively to `COUPON SALES` (`/efg27/coupon-sales`).
- **Unified Pagination (`AdminPagination.tsx`, `PageSizeSelector.tsx`, `src/types/admin-listing.ts`)**: Global admin default page size is **`5`** (`PAGE_SIZE_OPTIONS = [5, 10, 20, 50, "all"]`), while Admin Products defaults to **`10`** (`ADMIN_PRODUCTS_PAGE_SIZE = 10`, options `[5, 10, 20, 50, "all"]`). Pagination buttons hide when `perPage === "all"` or `totalPages <= 1`; page strip uses a `maxVisible = 5` sliding window with ellipses and URL query sync (`useAdminListing.ts`).
- **Products Table, Drag-Reorder & Sort Modal (`efg27/products/page.tsx`, `ProductTable.tsx`, `ProductTableRow.tsx`, `ProductSortModal.tsx`)**:
  - `16`-column fixed table (`min-w-[1485px]`): Reorder handle (`36px`), Checkbox (`34px` for bulk Publish / bulk Delete to Trash), `Serial No.` (`70px`), `3:4` Image (`60px`), ID (`86px`), Product (`250px` + `Pinned` pill), Design Type (`100px`), SKU (`125px`), Brand (`115px`), Category (`115px`), Audience (`75px`), Price (`72px`), MOQ (`65px`), Stock (`84px`), Status (`100px` readiness pills: `Missing Packaging`, `Below MOQ`, `Incomplete`, `Ready to Publish`, `Sold Out`, `Pre-Order`, `Hidden`), and Sticky Right Actions (`98px` + portaled menu `z-[9999]`).
  - Drag-and-drop (`usePointerDragReorder`) engages after `>4px` movement, prevents accidental clicks for `200ms` post-drop, rolls back optimistically on API error, and enforces pinned hierarchy (`is_pinned` stays strictly at `1..P`, unpinned at `P+1..N` in both arrows and `ProductSortModal`).
- **Product Form UX (`ProductForm.tsx`)**:
  - **Manual `Product ID`**: Never auto-generated or cloned on Duplicate; format remains required even for drafts (`<=255` chars, `/^[A-Za-z0-9\-\/]+$/`). Draft save/autosave permits duplicate IDs. Availability feedback and submit preflight only block publication or changes to a published product, and only published products reserve an ID. The API remains authoritative for simultaneous publication.
  - **Deletion timer**: Optional date-only input labelled in Bangladesh time. The selected date is inclusive; disabling sends `null`. Controls require `product.delete`. Trash shows the 60-day retention deadline and restoration clears the timer. Storefront cards, quick-add, and product detail stop exposing expired products at the same cutoff.
  - **Packaging**: Enforces `net_weight > 0` and **`gross_weight >= net_weight`** in both **draft** and **publish** modes; publishing additionally checks `carton_count >= 1`, `L/W/H > 0`, positive gross weight, non-overlapping tier profiles, pricing/MOQ completeness, and `stock >= moq`.
  - **Pricing & Badges**: `STANDARD`, optional `BULK` (`threshold > moq`), `FULL STOCK` (`available_stock` boundary), optional `costPrice`; mutually exclusive `Pre-Order` (requires future/today `estimatedDeliveryDate` with `+14/+30/+60` quick chips) vs `Sold Out`.
  - **Shipping Pricing (`ProductShippingPricingSection.tsx`)**: Independent per-piece defaults & country overrides (`<= $100,000`, up to `8` decimals): Courier allows `>= 0`; Sea Cargo strictly enforces `> 0` (`parsePositiveShippingRate`); FOB fixed at buyer-arranged (`$0.00`). Drafts autosave debounced `1500ms`.
- **Admin Orders & POS (`efg27/orders/*`, `efg27/pos`)**: Orders detail uses `lg:grid-cols-3` (`lg:col-span-2` primary items/payment card + right customer/carrier/summary sidebar) with 5 action modals; POS terminal (`/efg27/pos`) uses `max-w-[1720px]` `lg:grid-cols-12` split (`7` cols `w-12 h-12` catalog search + `5` cols cart/tender supporting Cash or Commercial Bank Transfer and launching post-sale `#pos-order-management-modal`).
- **Page Builder Governance Boundary**: Route/component implementations under `/efg27/pages/*` (`AdminCmsPageController`) remain frozen as documented in [`AGENTS.md`](../AGENTS.md) Section 2 Rule 4 and [`18-DECISIONS-LIMITATIONS-AND-DRIFT.md`](18-DECISIONS-LIMITATIONS-AND-DRIFT.md); do not expand or specify new CMS Page Builder functionality without owner authorization.

---

## 6. Global Stacking (`z-index`), Accessibility & Portal Map — `[CONFIRMED]`

| `z-index` Layer | Components / Surfaces | Keyboard / Dismissal Behavior (`[CONFIRMED]`) |
| :--- | :--- | :--- |
| `z-10` / `z-40` | Sticky table columns (`ProductTable`) & `AdminHeader` (`h-14`), Search backdrop, Footer scroll-top | Standard keyboard nav |
| `z-50` | Storefront `Header`, WhatsApp FAB, `GlobalFilterRail` mobile sheet, `AdminSidebar` mobile sheet, `#pos-order-management-modal` | `Escape` closes mobile sheets / POS modal |
| `z-[100]`–`z-[110]` | Storefront mobile menu drawer (`Header.tsx`), `MiniCart.tsx` | `Escape` closes drawer / cart; focusable buttons |
| `z-[200]`–`z-[210]` | `ProductReferenceGallery` lightbox, `ProductQuickAddModal`, `LocationModal`, `AuthModal` | `Escape` closes; lightbox supports `ArrowLeft` / `ArrowRight` |
| `z-[220]`–`z-[240]` | `CheckoutModal` (`220`), `#address-sheet-overlay` (`240`) | `Escape` closes `CheckoutModal` only when nested `#address-sheet-overlay` is closed |
| `z-[300]` | `ProductGallery` lightbox (`ProductQuickAddModal`), `LocationModal` portaled country combobox | Capture-phase `Escape` + `stopPropagation()` closes child overlay without closing parent modal |
| `z-[9999]` | Portaled `ProductTableRow` three-dot action menu, `AdminHeader` notifications popover | Portaled outside overflow containers to prevent row clipping |

---

## Unverified items and open questions

1. **[UNVERIFIED: Physical iPhone hardware touch telemetry]:** WebKit swipe, `pointercancel`, `100dvh` portal lightbox, and zero-spinner rendering were verified via Chromium DevTools and real macOS Apple `WKWebView` Safari engine across mobile user agents (`375×812`, `390×844`, `430×932`, `844×390`); live validation on physical iPhone iOS hardware remains unexecuted from CLI (`[CONFIRMED]`).
2. **[UNVERIFIED: Intentional WCAG / light-mode vs dark-mode toggle coverage]:** `.dark` tokens are fully defined in `globals.css:95-127`, though no live customer UI dark-mode switcher is exposed on the storefront; contrast ratios across `.dark` theme states are untested in browser runs.
