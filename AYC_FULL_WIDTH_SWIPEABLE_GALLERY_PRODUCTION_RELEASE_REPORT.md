# AYAAN CLOTHING (AYC) — Full-Width Product Detail Page & Swipeable Media Gallery Production Release Report

**Release Date (UTC):** 2026-11-28  
**Release Commit SHA:** `53f5b03323a0b8740379e5d60005ebbab96920fe` (`53f5b03`)  
**Production Release ID:** `release_20261128_115949_53f5b03`  
**Previous Verified Release (Rollback Baseline):** `release_20261128_111555_b857ba1` (`b857ba13a8532a1803770460e799f54365153de3`)  
**Release Type:** Frontend-only App Router UI & interaction release (zero backend schema/code changes, zero database migrations executed)

---

## Section A — Executive Release Summary & Feature Scope

This release promotes the local AYAAN CLOTHING Product Detail Page (PDP) full-width layout and swipeable media gallery implementation to production (`https://ayaanclothing.com`) via GitHub synchronization and atomic single-pointer deployment on Hostinger VPS `srv2010990` (`200.97.169.230`).

### Released Storefront Enhancements
1. **Landing-Page-Matched Content Width (`src/app/products/[slug]/ProductDetailView.tsx`, `src/app/products/[slug]/pdp-reference.css`)**:
   - Expanded `<main className="wrap">` across loading, not-found, and main PDP states to match the storefront header/landing container (`mx-auto max-w-[1728px] 2xl:max-w-[1760px] px-4 sm:px-6 lg:px-8 xl:px-8`).
   - Rebalanced two-column desktop `.layout` proportions across `>=1400px`, `1100–1399px`, `1024–1099px`, and stacked single-column mobile (`<=850px`), while enlarging desktop main gallery dimensions (`clamp(440px, 46vw, 720px)` in CSS and verified `914×720` at `1600px`, `816×662` at `1440px`).
2. **Swipeable Multi-Input Main Carousel (`src/components/product/ProductReferenceGallery.tsx`)**:
   - Added unified horizontal media carousel supporting touch swipe (`PointerEvent` with `touch-action: pan-y` preserving vertical scrolling), desktop mouse drag, arrow navigation (`.photo-nav`), keyboard shortcuts (`ArrowLeft`/`ArrowRight`), synchronized slide counter (`.photo-counter`), and drag-vs-tap isolation so dragging never accidentally triggers the full-screen lightbox.
3. **Complete Single-Row Horizontally Scrollable Thumbnail Strip & Video Sequencing (`src/components/product/ProductReferenceGallery.tsx`, `src/app/products/[slug]/pdp-reference.css`)**:
   - Removed the legacy `+N` overflow tile (`hasOverflowThumbs`/`hiddenCount`) so every valid product image renders as an individual thumbnail inside a single-row horizontally scrollable strip (`flex-wrap: nowrap; overflow-x: auto`) with left/right chevron controls (`.thumbs-scroll-btn`), mouse drag-to-scroll, active thumbnail auto-scrolling into view, and optional product video placed as the final thumbnail item (with non-autoplay behavior on slide switch).
4. **Preserved Platform Behavior**:
   - Kept the transparent, borderless `.photo` container (`background-color: rgba(0, 0, 0, 0)`, `0px` border), `ProductDescriptionSection` positioned directly underneath the left-hand gallery, `More from <Brand>` (`BrandProductsCarousel`), MOQ / Bulk / Full Stock order tiers, Courier / Sea Cargo / FOB shipping calculators, Cart/Checkout integrations, and full-screen zoom lightbox.

---

## Section B — Local Verification & Pre-Release Quality Gates

All targeted type checks, lint checks, unit checks, headless Chrome PDP E2E tests, deployment safety guard tests, and production Next.js builds were executed cleanly before committing:

| Verification Check | Scope & Target | Result |
| :--- | :--- | :--- |
| TypeScript check (`npx tsc --noEmit`) | Entire Next.js frontend workspace | **PASS** (exit `0`) |
| ESLint (`npx eslint --quiet src/app/products/[slug]/ProductDetailView.tsx src/components/product/ProductReferenceGallery.tsx`) | Modified TSX source files | **PASS** (exit `0`) |
| PDP Description & Brand Carousel Unit Suite (`npx tsx tests/pdp-description-and-brand-carousel.test.ts`) | Layout placement, borderless gallery, authentic normalization, `BrandProductsCarousel` filtering | **PASS** (`7 passed, 0 failed`) |
| PDP Reconstruction Parity Chrome E2E (`npx tsx tests/pdp-reference-reconstruction-e2e.test.ts`) | `1728px` wrap parity, `68px` nowrap thumbnails, no `+N` tile, Bulk & Full stock totals, `1280/850/480/375` responsiveness (`0px` overflow) | **PASS** (exit `0`) |
| PDP Description & Carousel Chrome E2E (`npx tsx tests/pdp-description-and-brand-carousel-e2e.test.ts`) | Real Chrome description position, borderless gallery stage, brand carousel scrolling | **PASS** (exit `0`) |
| Full-Width Swipe Gallery 7-Viewport Chrome E2E (`ARTIFACT_DIR=... npx tsx tests/pdp-full-width-swipe-gallery-e2e.test.ts`) | `1600, 1440, 1280, 1024, 850, 480, 375` px (`0px` overflow), swipe carousel, `8/9` photo + `VIDEO` thumbnail sequencing, 375px `scrollLeft` verification | **PASS** (exit `0`) |
| Deployment Safety Guard (`node --test tests/deploy-production-script.test.mjs`) | Single-pointer release invariants, lockfile & node_modules isolation, worker drain, rollback | **PASS** (`75 passed, 0 failed`) |
| Production Next.js Build (`npm run build`) | Full Next.js `16.3.2` Turbopack production bundle (`71/71` static page generation) | **PASS** (exit `0`) |

> **Scope Note on Unrelated Legacy Test File:** Pre-existing `tests/product-detail-refinement.test.ts` (targeting removed pre-reconstruction strings such as `title="Package Assortment"`, `<QuantityStepper`, and `name="Standard"`) was not part of this release's scope and failed in an earlier baseline run; it was left untouched and is excluded from passing assertions above.

---

## Section C — Git Synchronization & Scoped File Inventory

Only the 5 files belonging to this PDP & gallery release were staged, committed, and pushed cleanly (`git diff --cached --check` passed):

- `src/app/products/[slug]/ProductDetailView.tsx` (`+3 / -3`)
- `src/app/products/[slug]/pdp-reference.css` (responsive full-width & single-row thumbnail strip rules)
- `src/components/product/ProductReferenceGallery.tsx` (swipeable carousel, unified media sequence, non-autoplay video thumbnail)
- `tests/pdp-reference-reconstruction-e2e.test.ts` (updated layout & full thumbnail strip assertions)
- `tests/pdp-full-width-swipe-gallery-e2e.test.ts` (new Chrome E2E test suite with 7-viewport coverage)

### Git & Remote Alignment
- **Commit Message:** `feat(pdp): expand product page width and add swipeable full media gallery`
- **Commit SHA:** `53f5b03323a0b8740379e5d60005ebbab96920fe`
- **Local `main`:** `53f5b03323a0b8740379e5d60005ebbab96920fe`
- **`origin/main` (`https://github.com/ayaanclproject26-max/ayaan.git`):** `53f5b03323a0b8740379e5d60005ebbab96920fe`
- **`labib/main` (`https://github.com/labib-0/AYC.git`):** `53f5b03323a0b8740379e5d60005ebbab96920fe`

---

## Section D — Production Deployment Execution (`srv2010990`)

Executed safely via the repository's single-pointer deployment pipeline (`/var/www/ayaan/current/scripts/deploy-production.sh`) without `--run-migrations`:

1. **Pre-Flight Dry Run (`--dry-run --commit 53f5b03323a0b8740379e5d60005ebbab96920fe --branch main`)**:
   - Mutex lock, architecture compatibility gate, environment `.env` SHA-256 verification, source commit authenticity, deployment script checksum, and schema status (`Database schema is up to date (no pending migrations)`) all passed cleanly with zero mutations.
2. **Production Execution (`--execute --commit 53f5b03323a0b8740379e5d60005ebbab96920fe --branch main`)**:
   - Built isolated release `/var/www/ayaan/releases/release_20261128_115949_53f5b03`.
   - Atomically updated `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261128_115949_53f5b03`.
   - Reloaded PM2 daemons (`ayaan-customer`, `ayaan-admin`) with `--update-env`.
   - Gracefully drained prior Supervisor Laravel worker (`PID 2798391` exited cleanly within 3s) and confirmed replacement worker (`PID 2801755`, subsequently verified active as `PID 2804844` in `idle` state with active heartbeat).
   - Reloaded PHP-FPM 8.4 opcode cache and Nginx reverse proxy.
   - Pruned obsolete release `release_20261127_221025_bfadc99` while retaining recent rollback history (`release_20261128_111555_b857ba1`).
3. **Mandatory Post-Deployment Release Gates (`0/5` through `5/5`)**:
   - **Gate 0/5:** Verified release `release_20261128_115949_53f5b03` (`53f5b03323a0b8740379e5d60005ebbab96920fe`).
   - **Gate 1/5:** Both `ayaan-customer` and `ayaan-admin` PM2 daemons `online` under `/var/www/ayaan/current`.
   - **Gate 2/5:** `/api/v1/health` returned `database: ok`, `cache: ok`, `queue: ok`, `commit_sha: 53f5b03323a0b8740379e5d60005ebbab96920fe`.
   - **Gate 3/4:** HTML routes (`/`, `/products` `[307]`, `/rfq`, `/dashboard/rfq`, `/ayc`, `/ayc/rfq`, `/ayc/products`) all returned expected live statuses.
   - **Gate 4/4:** `42/42` (`100%`) unique static chunks returned HTTP `200 OK`.
   - **Gate 5/5:** Supervisor queue worker `RUNNING` on `53f5b03323a0b8740379e5d60005ebbab96920fe`.

---

## Section E — End-to-End SHA & Runtime Identity Reconciliation

All local Git refs, GitHub remotes, active VPS release pointers, Next.js build identity, and Laravel runtime diagnostics align on the identical commit:

| Verification Target | Observed Value |
| :--- | :--- |
| Local Git `HEAD` (`main`) | `53f5b03323a0b8740379e5d60005ebbab96920fe` |
| GitHub `origin/main` | `53f5b03323a0b8740379e5d60005ebbab96920fe` |
| GitHub `labib/main` | `53f5b03323a0b8740379e5d60005ebbab96920fe` |
| VPS `/var/www/ayaan/current` symlink target | `/var/www/ayaan/releases/release_20261128_115949_53f5b03` |
| VPS Next.js `.next/BUILD_ID` | `skmteHsqcS2bwjoo9Yegh` |
| VPS `/api/v1/health` `commit_sha` & `release_id` | `53f5b03323a0b8740379e5d60005ebbab96920fe` / `release_20261128_115949_53f5b03` |
| VPS Queue Worker Runtime Identity (`PID 2804844`) | `commit_sha: 53f5b03323a0b8740379e5d60005ebbab96920fe`, `build_id: skmteHsqcS2bwjoo9Yegh`, `active: true` |

*(Note: `/var/www/ayaan/current/release-metadata.json` is not used/generated by the runtime; compiled Laravel `App\Support\ReleaseIdentity` and `.next/BUILD_ID` serve as the authoritative runtime identity.)*

---

## Section F — Live Production Storefront Verification (`https://ayaanclothing.com`)

### Access & Methodology
Direct requests to public storefront URLs from the local Bangladesh workstation network receive HTTP `403` due to the storefront's Bangladesh geo-restriction policy, whereas VPS `srv2010990` receives HTTP `200`. Live browser verification was therefore performed in real headless Google Chrome (`puppeteer-core`) routed through an ephemeral auto-closing SSH SOCKS5 tunnel to `srv2010990` (`https://ayaanclothing.com`), with HTTP `200` confirmed on both `/` and PDP URLs, `PAGE_ERRORS: []`, and `HTTP_ERRORS: []`.

### Live Products Inspected (Read-Only Catalog Discovery Across All 58 Published Products)
- **Primary Multi-Image PDP (`29` images):** `https://ayaanclothing.com/products/men-s-branded-knit-polo-shirts-mixed-styles` (Bershka)
- **Brand Carousel PDP (`12` images + sibling carousel):** `https://ayaanclothing.com/products/girls-short-sleeve-t-shirt-01` (Sinsay)

> **Honest Video Status Note:** Across all 58 published catalog products queried read-only from `http://127.0.0.1:8000/api/v1/products`, `0` currently have a `video_url` or `youtube_url` populated (`WITH_VIDEO_COUNT: 0`). Because production data was strictly kept read-only without catalog mutations, video-thumbnail last placement and non-autoplay playback were verified in real Chrome via the local E2E test suite (`tests/pdp-full-width-swipe-gallery-e2e.test.ts` with `video_url` active, confirmed `8` image thumbnails + final `VIDEO` tile `9`), rather than modifying a live catalog item.

### 7-Viewport Responsive Live Production Metrics (`men-s-branded-knit-polo-shirts-mixed-styles`)

| Viewport (px) | `overflowPx` | `.wrap` Width / `max-width` | Layout Columns | `.photo` Dimensions | `.photo` Bg & Border | Thumbs (`count` / `wrap` / `scrollW` vs `clientW`) | Description Below Gallery |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1600** | `0` | `1600px` / `1760px` | `2` | `914 × 720` | `rgba(0,0,0,0)` / `0px` | `29` / `nowrap` / `2200` vs `874` | `true` |
| **1440** | `0` | `1440px` / `1728px` | `2` | `816 × 662` | `rgba(0,0,0,0)` / `0px` | `29` / `nowrap` / `2200` vs `776` | `true` |
| **1280** | `0` | `1280px` / `1728px` | `2` | `683 × 589` | `rgba(0,0,0,0)` / `0px` | `29` / `nowrap` / `2200` vs `643` | `true` |
| **1024** | `0` | `1024px` / `1728px` | `2` | `505 × 471` | `rgba(0,0,0,0)` / `0px` | `29` / `nowrap` / `2200` vs `465` | `true` |
| **850** | `0` | `850px` / `1728px` | `1` | `818 × 818` | `rgba(0,0,0,0)` / `0px` | `29` / `nowrap` / `2200` vs `778` | `true` |
| **480** | `0` | `480px` / `1728px` | `1` | `448 × 448` | `rgba(0,0,0,0)` / `0px` | `29` / `nowrap` / `1968` vs `448` | `true` |
| **375** | `0` | `375px` / `1728px` | `1` | `343 × 343` | `rgba(0,0,0,0)` / `0px` | `29` / `nowrap` / `1968` vs `343` | `true` |

### Verified Interactive Behavior on Live Production
- **Desktop (`1440×900`) Gallery Controls (`men-s-branded-knit-polo-shirts-mixed-styles`):**
  - Initial counter: `1 / 29`
  - Next arrow click (`.photo-nav.next`): `2 / 29`
  - Desktop mouse drag swipe across carousel viewport: `3 / 29` with lightbox remaining closed (`[role="dialog"][aria-label$="image lightbox"]` = `false`)
  - Keyboard `ArrowRight` -> `4 / 29`, `ArrowLeft` -> `3 / 29`
  - Thumbnail strip chevron click (`.thumbs-scroll-btn.next`): `.thumbs.scrollLeft` advanced `2 -> 531`
  - Clicking thumbnail 15: counter switched to `15 / 29` and `.thumbs.scrollLeft` auto-scrolled to `762`
  - Clicking `.photo-zoom-btn`: opened full-screen lightbox (`true`), and pressing `Escape` closed it (`false`)
- **Mobile Touch-Emulated (`375×812`, `hasTouch: true, isMobile: true`):**
  - Horizontal touch swipe (`page.touchscreen`) across `.photo-carousel-viewport`: advanced `1 / 29 -> 2 / 29` without opening lightbox (`false`)
  - Vertical touch gesture: page scrolled smoothly (`window.scrollY` moved `0 -> 3234`, `touch-action: pan-y` confirmed)
- **Sinsay Product (`girls-short-sleeve-t-shirt-01` at `1440×900`):**
  - `12` thumbnails rendered with `0px` overflow
  - `ProductDescriptionSection` (`Sinsay ORIGINAL`, `98 to 128`, `100% Cotton`, `View more`, `Save to wishlist`, `Copy link`, `Share`) verified below gallery
  - Shipping cards (`Door-to-door by Courier`, `Door-to-door by Sea Cargo`, `FOB · Chattogram, Bangladesh`) and pricing summary verified intact
  - `More from Sinsay` (`BrandProductsCarousel`) rendered `2` sibling Sinsay product cards cleanly aligned to the full-width layout

### Saved Screenshot Artifacts
Stored in conversation artifact directory `/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/`:
- Live production 7 viewports: `live_prod_pdp_1600.png`, `live_prod_pdp_1440.png`, `live_prod_pdp_1280.png`, `live_prod_pdp_1024.png`, `live_prod_pdp_850.png`, `live_prod_pdp_480.png`, `live_prod_pdp_375.png`
- Live production Sinsay description, shipping, and `More from Sinsay` carousel: `live_prod_sinsay_below_1440.png`, `live_prod_sinsay_1440.png`
- Local Chrome E2E 7 viewports (with mock `VIDEO` tile): `pdp_full_width_swipe_{1600,1440,1280,1024,850,480,375}.png`

---

## Section G — Unrelated Workspace Preservation & Operational Hygiene

- Pre-existing unrelated working tree changes (`src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`, and 13 prior markdown reports) were strictly preserved untouched and excluded from the commit.
- Zero database tables or catalog records were modified; zero migrations were executed (`--run-migrations` omitted).
- Ephemeral SSH SOCKS5 proxy tunnels used for live verification automatically terminated on script exit (`pgrep -fl "ssh -N -D"` confirmed `NO_ACTIVE_SSH_TUNNELS`).

---

## Section H — Rollback Plan & Next-Step Notes

- **Rollback Procedure (if ever required):** Activate the retained prior verified release `release_20261128_111555_b857ba1` (`b857ba13a8532a1803770460e799f54365153de3`):
  ```bash
  ssh srv2010990 "cd /var/www/ayaan && bash /var/www/ayaan/current/scripts/deploy-production.sh --execute --commit b857ba13a8532a1803770460e799f54365153de3 --branch main"
  ```
- **Follow-up Recommendations:**
  1. When an active published product receives a real `video_url` in Admin, spot-check its live PDP in production to confirm thumbnail `VIDEO` tile rendering and player playback against live CDN/YouTube headers.
  2. Update or retire the legacy `tests/product-detail-refinement.test.ts` file in a separate cleanup PR so it aligns with the current reconstructed PDP structure.
