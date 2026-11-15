# 13 — Storefront, CMS, Search & SEO

## 1. Storefront Architecture & Rendering Strategy

The AYAAN CLOTHING storefront is built on **Next.js 16.3.2 App Router** (React 19) and optimized for sub-second international loading speeds, search engine discoverability, and high-density wholesale catalog browsing.

```mermaid
graph TD
    subgraph StorefrontRoutes["Storefront Route Topology"]
        Home["Homepage (/)<br/>Hero, Ticker, Brands, Featured"]
        Catalog["Catalog & Search (/search, /products)<br/>Filter Rails, Dynamic Sorting"]
        PDP["Product Detail (/products/[slug])<br/>4:5 Gallery, Tiered Pricing, MOQ"]
        CMS["Dynamic Pages (/[slug])<br/>Compliance, Terms, Policies"]
    end

    subgraph SearchEngine["Discovery Engine"]
        SearchOverlay["Search Overlay (SearchOverlay.tsx)<br/>Instant Suggestions & History"]
        FilterRail["Global Filter Rail (GlobalFilterRail.tsx)<br/>Categories, Brands, Price Range"]
    end

    subgraph AdminCMS["Admin Content Management (/ayc/*)"]
        HeroManager["Hero Banner Manager (/ayc/homepage)"]
        PageBuilder["CMS Dynamic Pages (/ayc/pages)"]
        FormInbox["Forms & Inquiries (/ayc/form-submissions)"]
    end

    Home --> SearchOverlay
    Catalog --> FilterRail
    HeroManager --> Home
    PageBuilder --> CMS
```

---

## 2. Catalog Discovery, Search & Filtering

### 2.1 Dynamic Search Overlay (`SearchOverlay.tsx`)
- Activated from the global header with debounced query submission (300ms delay).
- Returns instant style suggestions, brand matches, and category links without requiring a full page navigation.
- Maintains recent search queries in browser localStorage with single-click clearing.

### 2.2 Global Filter Rail (`GlobalFilterRail.tsx`)
Operates on `/search` and `/products`:
- **Brand Filter**: Multi-select filtering by licensed apparel brands.
- **Category Filter**: Filter by garment classification (T-Shirts, Polos, Denim, Outerwear).
- **Price Range Slider**: Sliders bound to effective wholesale price breaks.
- **Design Type Filter**: Filter by knitwear, woven, or denim construction.

### 2.3 Storefront Sorting Modes & Database Parity
The storefront supports five canonical sorting modes evaluated via `ProductController`:
1. **Featured / Catalog Default**: Strictly sorts by `sort_order ASC`, preserving the exact sequential ordering configured in the administrative dashboard.
2. **Price: Low to High (`price_asc`)**: Evaluates `ProductController::getEffectivePriceSql() ASC`, sorting by the lowest wholesale volume break.
3. **Price: High to Low (`price_desc`)**: Evaluates effective price `DESC`.
4. **Name: A to Z (`name_asc`)**: Evaluates `LOWER(TRIM(name)) ASC`.
5. **Name: Z to A (`name_desc`)**: Evaluates `LOWER(TRIM(name)) DESC`.

### 2.4 Storefront Merchandising Architecture & Mobile Navigation
- **Random Hot Sale Merchandising**:
  - Hot Sale is permanently defined as 12 randomly selected eligible products (`is_active = true`, `in_stock = true`, valid pricing) displayed in the customer storefront.
  - Completely decoupled from categories and `homepage_hot_sale_categories`.
  - Admin toggle in `/ayc/homepage` controls visibility via `settings.homepage_hot_sale_visible`. When ON, displays 12 random products in two desktop rows of six; when OFF, the section is completely unmounted.
- **Responsive Category Navigation**:
  - On mobile viewports, category chips dynamically measure DOM line breaks via `offsetTop` to display exactly 4 wrapped rows without clipping chips horizontally.
  - Accessible toggle control switches between `Show all categories` (ChevronDown) and `Show fewer` (ChevronUp).
  - Desktop view permanently preserves the full catalog layout with all chips displayed without collapse.
- **Dynamic Header Spacer & Zero-Gap Layout**:
  - The storefront header utilizes a dynamic height spacer in `Header.tsx` transitioning between `106px` (expanded search) and `58px` (compact) on mobile (`4.25rem` on desktop).
  - Scroll hysteresis thresholds (`y > 80` to collapse, `y <= 15` to expand) prevent rapid toggling or jitter.
  - Navigation listeners reset the header to expanded state and scroll to top strictly on cross-page route transitions (`pathname` changes), while preserving the customer's in-page scroll position during filter, sorting, or pagination query parameter updates on `/search`.

---

## 3. Product Detail Page (PDP) Experience

Located at `/products/[slug]`:
- **4:5 Aspect Ratio Gallery**: Displays high-resolution apparel photography locked to a `4:5` vertical aspect ratio, preventing letterboxing and layout shifts. Includes a modal lightbox.
- **Volume Pricing Table**: Highlights wholesale Tier 1, MOQ Tier 2, Bulk Tier 3, and Full Stock clearance price breaks.
- **Pre-pack Assortment Matrix**: Itemizes size and color distribution per master carton.
- **Carton Geometry Display**: Surfaces carton dimensions, gross weight, and calculated CBM for export freight planning.
- **Direct WhatsApp Sourcing Link**: Formats an authoritative WhatsApp inquiry link pre-populated with the product ID, style title, and requested volume.

---

## 4. Dynamic CMS & Dynamic Page Builder

Content pages (e.g., Compliance, Sustainability, Factory Audit Reports, Terms, Privacy Policy) are powered by `cms_pages`:

### 4.1 Section Block Model
Dynamic pages are constructed from modular JSONB section blocks:
- **`hero_banner`**: Full-width header with background image, badge, title, subtitle, and primary/secondary CTAs. Features a rich-text description editor supporting bold, italics, underlines, lists, and hyperlinks.
- **`image_text`**: Two-column alternating storytelling layout.
- **`features_grid`**: Multi-column icon cards highlighting factory capabilities.
- **`faq_accordion`**: Collapsible question-and-answer pairs.

### 4.2 Slug Governance & 301 Redirects
- When a page slug is updated, the previous slug is appended to `previous_slugs`.
- Requests to obsolete slugs automatically return an HTTP 301 permanent redirect to the current canonical URL.

---

## 5. Dynamic Forms & Submissions Inbox

Public contact, CSR inquiries, and custom sourcing forms are captured via `POST /api/v1/public/forms/{formKey}/submissions`:
- **Bot & Spam Shielding**: Intercepted by `NativeBotProtectionService`. Requires a dynamic cryptographic form token (`X-Form-Token`), verifies a hidden honeypot field, and rejects submissions completed under 1.0 second.
- **Idempotency Guard**: Rejects duplicate rapid-fire submissions via `idempotency_key`.
- **Admin Inbox (`/ayc/form-submissions`)**: Admins review incoming leads, inspect submission metadata, update review statuses, and export CSV logs.

---

## 6. Technical SEO, Sitemaps & Structured Data

- **Dynamic Sitemap (`src/app/sitemap.ts`)**: Automatically indexes all published styles, categories, brands, and CMS pages with appropriate `changefreq` and `priority` weights.
- **Robots Governance (`src/app/robots.ts`)**: Directs search engine crawlers to the sitemap while explicitly blocking administrative paths (`/ayc/*`, `/admin/*`) and private customer dashboards (`/dashboard/*`).
- **JSON-LD Schema Markup**: PDP pages render `Product` and `Offer` structured data schemas for Google Rich Snippets, including wholesale price ranges and availability states.
- **OpenGraph & Twitter Cards**: Dynamic social sharing images generated with canonical branding for LinkedIn and WhatsApp sharing.
- **Google Site Verification**: Authenticated via `GoogleVerificationService` with configurable meta tag tokens in system settings.
