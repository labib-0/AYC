# AYC Cross-Device Product Image Compatibility — Root Cause Analysis & Remediation Report

**Status**: Pre-Deployment Engineering Audit & Fix Verification Complete  
**Target Branch**: `main`  
**Baseline Production Commit**: `d2b5e7d29878e0f1517b6c5299a8beff823b64d5` (`release_20261128_191357_d2b5e7d`)  
**Engine Environments Verified**: Real Apple WebKit (`WKWebView` / macOS Safari 27.2 engine with iOS 18 iPhone Portrait `390×844`, iOS 18 Landscape `844×390`, Desktop Safari `1440×900`) & Headless Google Chrome (`1600, 1440, 1280, 1024, 850, 480, 375`)

---

## 1. Executive Summary & Observed Cross-Device Symptoms

Testing of live production `https://ayaanclothing.com` inside a real Apple WebKit browser engine (`WKWebView`) alongside Chromium confirmed an asymmetric, engine-specific failure affecting multi-image Product Detail Pages (PDPs):

- **Symptom in Apple WebKit (`WKWebView` / iOS & macOS Safari WebKit)**: While single-image cards, navigation chrome, product badges, slide counters (`1 / 29`), chevron buttons, and thumbnail strips rendered normally, **the main `.photo` product gallery area rendered completely blank cream/white** on every multi-image PDP tested (`men-s-branded-knit-polo-shirts-mixed-styles`, `guess-mens-apparel-wholesale-01`, `men-s-branded-denim-shirts`, and `men-s-hoodies`).
- **Symptom in Google Chrome / Chromium**: All of the same PDPs displayed product images centered properly at `4:5`, completely masking the CSS layout loop.
- **Additional Cross-Device Pipeline Failures Identified During End-to-End Trace**:
  1. `GET /_next/image?url=%2Fstorage%2F...` and `GET /_next/image?url=%2Fbrands%2Faramex.svg` returned **HTTP `400 Bad Request`** on production because `/var/www/ayaan/current/public/storage` did not exist and `dangerouslyAllowSVG` was not enabled in `next.config.ts`.
  2. iPhone `.heic`/`.heif` uploads failed with server `422` without browser-native conversion on Safari/iOS or actionable container diagnostics when `.heic` photos were renamed `.jpg`; high-density uploads exceeding `500 KB` could remain oversized up to `1.28 MB`; and RFQ customer JPEG uploads bypassed EXIF orientation normalization.
  3. Gallery failure handling hid errored images from `validImages` (shifting slide numbers mid-browse), coupled thumbnail and main-slide error states, omitted loading indicators and manual retry recovery on main slides, and lacked post-hydration `img.complete && naturalWidth === 0` detection on SSR-rendered images.

---

## 2. End-to-End Lifecycle Trace (Upload → Storage → Database → API → Next.js → Browser)

1. **Admin Upload**: [ProductImagesSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/admin/products/form/ProductImagesSection.tsx) accepts `accept="image/*"`, enforces a `20 MB` client cap, and uploads multipart files via `uploadProductImage()` in [storage.ts](file:///Users/labibhasan/Documents/AYC/src/lib/services/storage.ts) to `POST /api/v1/upload`.
2. **Backend Validation & Canonical Conversion**: [UploadController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/UploadController.php) delegates to [ProductImagePipelineService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Media/ProductImagePipelineService.php), which inspects magic bytes (`finfo`), decodes via Laravel `Image::fromUpload($file)->orient()`, constrains dimensions to `2560px`, encodes to canonical WebP (`24`-char `Str::random(24)` filename), and stores under `storage/app/public/{folder}/`.
3. **Database & API Serialization**: `ProductImage` rows and `ProductResource` / `ProductImageResource` persist and return canonical `/storage/...` paths normalized on the client by `normalizeImageUrl()` in [media.ts](file:///Users/labibhasan/Documents/AYC/src/lib/media.ts).
4. **Reverse Proxy & Next.js Media Serving**: Nginx serves `/storage/` directly from `/var/www/ayaan/shared/storage/app/public/`. Any component using Next `<Image>` without `unoptimized` hits `/_next/image` inside the Node server at `/var/www/ayaan/current/`.
5. **Browser Rendering**: Storefront cards use [ProductImageFrame.tsx](file:///Users/labibhasan/Documents/AYC/src/components/common/ProductImageFrame.tsx); PDP uses [ProductReferenceGallery.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductReferenceGallery.tsx) and [pdp-reference.css](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/pdp-reference.css); quick-view uses [ProductGallery.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductGallery.tsx).

---

## 3. Production Storage & Media Audit (`srv2010990`)

Direct inspection of live VPS production media (`/var/www/ayaan/shared/storage/app/public/products/`) established that **the stored product image files themselves are NOT corrupt or mis-encoded**:

- **Total product image files audited**: `1,800`
- **Actual MIME / container format**: `1,800 / 1,800` valid `image/webp` (`1,795` RIFF `VP8 `, `5` RIFF `VP8X`)
- **Database integrity**: `0` missing files across `1,744` `ProductImage` DB records
- **Edge anomalies found in historical assets**:
  - `1` tiny legacy file (`72` bytes, `10×10`) on an unpublished product (`id=5`)
  - `1` legacy `VP8X` asset (`2026-09-28`) on `product_id=6` retaining an EXIF chunk (`Orientation: 1`)
  - `32` files `> 500 KB` and `21` files `> 2000px` wide/tall (largest `1,276,836` bytes on `guess-mens-apparel-wholesale-01`, totaling `6.36 MB` across `26` images)
- **VPS PHP 8.4 Capabilities**: `gd`, `exif`, and `fileinfo` extensions are installed (`libheif`, `imagick`, `vips` are not installed).

---

## 4. Confirmed Root Causes

### Root Cause #1 (Catastrophic): WebKit Intrinsic Width Feedback Loop on `.photo` Multi-Slide Carousel (`pdp-reference.css`)
- **Affected Surface**: Every multi-image PDP viewed on iOS Safari, iPadOS Safari, macOS Safari, or any iOS WKWebView browser (Chrome/Instagram/WhatsApp in-app browsers on iOS).
- **Exact Live Telemetry Before Fix**:
  - On `men-s-branded-knit-polo-shirts-mixed-styles` (29 images): `.photo` outer frame measured `341×426.25px` (`390×844` iOS UA) and `540×675px` (`1440×900` Desktop UA), yet inner `.photo-carousel-viewport`, `.photo-carousel-track`, `.photo-slide`, and `img.photo-img` expanded horizontally to **`N × width`** (`9,889px` on `390px` mobile; `15,660px` on `1440px` desktop; `tr.scrollWidth = 286,781px`).
  - Because `img.photo-img` used `object-fit: contain; object-position: center` inside a `9,889px`-wide container clipped by `.photo { overflow: hidden }`, WebKit painted the centered product photo ~4,700px off-screen to the right — resulting in a completely blank main gallery frame while badges, counter (`1 / 29`), arrows, and thumbnails appeared normally.
- **Root Mechanism**: Combining `aspect-ratio: 4 / 5` on BOTH `.photo` (`aspect-ratio: 4 / 5`) AND `.photo-carousel-viewport` (`position: absolute; inset: 0; width: 100%; height: 100%; aspect-ratio: 4 / 5`) plus `display: flex` `.photo-carousel-track` and `aspect-ratio: 4 / 5; display: grid` on `.photo-slide` caused WebKit to resolve auto/percentage track widths back against `N` flex items multiplied by viewport width.
- **Live Proof Prior to Deploy**: Injecting the CSS fix directly into live `WKWebView` (`wk_ios_polo_PATCHED_PROOF.png`) immediately collapsed `.photo-carousel-viewport`, `.photo-carousel-track`, `.photo-slide`, and `img.photo-img` from `9,889px` back to `341×426.25px`, making the product photo visible immediately.

### Root Cause #2: Next.js `/_next/image` Returns HTTP `400` on `/storage/...` Assets and `.svg` Logos
- Direct `curl` test against VPS port `3000`:
  - `GET /_next/image?url=%2Fstorage%2Fbrands%2FHLVlrYIiZlHHW6mRRFurcODZ.webp&w=256&q=75` → **`400 Bad Request` (`"The requested resource isn't a valid image."`)** because Nginx aliased `/storage/` outside the Next release directory while `/var/www/ayaan/current/public/storage` did not exist on disk.
  - `GET /_next/image?url=%2Fbrands%2Faramex.svg&w=256&q=75` → **`400 Bad Request` (`"url parameter is valid but image type is not allowed"`)** because `next.config.ts` omitted `dangerouslyAllowSVG: true`.

### Root Cause #3: Fragile Gallery State, Missing Pre-Hydration Error Recovery & Mobile Decode Overhead
- `ProductReferenceGallery.tsx` previously shared a single `failedImages` map across main slides and thumbnails, and filtered `validImages` whenever an image errored — causing slide indices and counters (`3 / 15`) to shift unpredictably if any slide failed temporarily.
- Main slides rendered neither a post-hydration loading spinner nor a Retry action on failure.
- SSR-rendered `<img loading="eager">` elements whose network request failed before React hydration never fired `onError` after hydration (reproduced live during E2E test development on `resilient-gallery`).
- Multi-image 29-slide PDPs mounted all 29 full-resolution images simultaneously in the DOM rather than windowing active neighbors, increasing mobile Safari bitmap memory pressure.
- `ProductImageFrame.tsx` did not reset `hasError` when `src` changed, and `ProductGallery.tsx` lacked a single-attempt `fallbackApplied` guard on `/placeholder.jpg`.

### Root Cause #4: iPhone HEIC/HEIF Gaps, RFQ EXIF Orientation & Oversized Upload Compression
- `ProductImagesSection.tsx` allowed `file.type.startsWith("image/")` without HEIC/HEIF conversion or ISO-BMFF header checks, so iPhone HEIC captures either passed client validation only to fail `422` server-side or failed ambiguously when renamed `.jpg` (while naive ISO-BMFF `mif1` brand matching must explicitly exempt AVIF containers, caught and fixed during testing).
- `ProductImagePipelineService.php` called `toWebp()->quality(step)` on an already-encoded WebP instance and performed no proportional dimension step-down (`1920`, `1600`) when a photo exceeded `500 KB`.
- `RfqController::uploadImage()` stored buyer JPEGs raw without calling `Image::fromUpload($file)->orient()` when EXIF `Orientation` tags (`2–8`) were present.

---

## 5. Remediation Changes Mapped to Root Causes

| Root Cause | Fix Implemented | File(s) Modified |
| --- | --- | --- |
| #1 WebKit `9889px` carousel width feedback loop | Enforced `display: block; contain: layout style` on `.photo`, removed redundant `aspect-ratio: 4 / 5` from `.photo-carousel-viewport` and `.photo-slide`, switched `.photo-slide` to `display: block; min-width: 0; max-width: 100%`, and constrained `.thumb img` with `object-fit: contain`. | [pdp-reference.css](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/pdp-reference.css) |
| #2 Next `/_next/image` `400` on `.svg` & `/storage/` | Enabled `dangerouslyAllowSVG: true` + strict sandboxed CSP in Next image config; wired safe subfolder symlinks (`products brands categories banners branding`) into `public/storage` in deployment script (excluding private `rfq/`); added bounded `unoptimized` fallback in CMS image components. | [next.config.ts](file:///Users/labibhasan/Documents/AYC/next.config.ts), [deploy-production.sh](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh), [ImageTextSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/cms/sections/ImageTextSection.tsx), [GalleryGridSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/cms/sections/GalleryGridSection.tsx) |
| #3 State coupling, SSR pre-hydration 404s, retry & windowing | Decoupled `loadedMainUrls`, `mainErrorUrls`, `thumbErrorUrls`, `lightboxFailedKey`; added windowed mounting (`±4` neighbors + loaded/error slides); added hydrated loading spinner (`.photo-slide-loading`), `.photo-slide-error` retry recovery (`Retry image`), isolated `.thumb-fallback`, and `useEffect` check for `img.complete && img.naturalWidth === 0` on both slides and thumbs; hardened `ProductImageFrame` and `ProductGallery`. | [ProductReferenceGallery.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductReferenceGallery.tsx), [ProductImageFrame.tsx](file:///Users/labibhasan/Documents/AYC/src/components/common/ProductImageFrame.tsx), [ProductGallery.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductGallery.tsx) |
| #4 HEIC/HEIF handling, EXIF & >500 KB encoding | Added ISO-BMFF `ftyp` HEIC/HEIF detection (explicitly exempting AVIF `ftypavif`/`avis` with `mif1` compatible brand) and browser-native HEIC → oriented JPEG `<canvas>` conversion in `media-upload.ts`; wired into `ProductImagesSection`; added clean base-bitmap quality stepping + `[1920, 1600]` dimension step-down and `isIsoBmffHeifContainer` guard in `ProductImagePipelineService`; clarified HEIC error in `UploadController`; added EXIF `Orientation` `2–8` correction in `RfqController::uploadImage`. | [media-upload.ts](file:///Users/labibhasan/Documents/AYC/src/lib/media-upload.ts), [ProductImagesSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/admin/products/form/ProductImagesSection.tsx), [ProductImagePipelineService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Media/ProductImagePipelineService.php), [UploadController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/UploadController.php), [RfqController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/RfqController.php) |

---

## 6. Preserved Platform Invariants & Exclusions

- Preserved exact `4:5` PDP gallery portrait aspect ratio, non-cropping `object-fit: contain`, transparent gallery surface (`rgba(0, 0, 0, 0)`), desktop left-mouse drag, mobile touch swipe, full horizontal thumbnail strip, final `Video` tile, Product Description section, and More from Brand carousel.
- Preserved pricing tiers (MOQ/Bulk/Full Stock), shipping rates (Door-to-Door/Sea Cargo/FOB), existing `1,800` VPS product WebP files, private `rfq/` isolation (`public/storage` exposes public asset folders only), and unrelated dirty files in the working tree.
- No database migrations created or required (`--run-migrations` is **not** passed during deployment).

---

## 7. Pre-Deployment Verification Matrix (Latest Runs After Final Edit)

| Verification Command / Suite | Engine / Scope | Exact Observed Result |
| --- | --- | --- |
| `ARTIFACT_DIR=... npx tsx tests/cross-device-image-compatibility-e2e.test.ts` | Unit media/HEIC/AVIF checks + Headless Chrome 7-viewport (`1600..375`) + `/_next/image` SVG `200` + error isolation/retry + **Real Apple `WKWebView` (Safari 27.2 engine)**: `ios-portrait-390` (`390×844`), `ios-landscape-844` (`844×390`), `macos-safari-1440` (`1440×900`) on 29-slide gallery | **PASS**: WebKit `photoW=341, photoH=426.3, vpW=341, trW=341, s0W=341, c0W=341, imgW=341` (portrait) & `540×675` (landscape/desktop), `overflowPx=0`, `0` spinner overlay after hydration, Chrome error/retry passed |
| `npx tsx tests/pdp-full-width-swipe-gallery-e2e.test.ts` | Headless Chrome 7-viewport 4:5 multi-ratio, desktop drag, mobile swipe, video & lightbox | **PASS** |
| `npx tsx tests/pdp-reference-reconstruction-e2e.test.ts && npx tsx tests/pdp-description-and-brand-carousel-e2e.test.ts` | Headless Chrome PDP reconstruction, courier carrier logos (Aramex/UPS/DHL), description & brand carousel | **PASS** |
| `npx tsc --noEmit` | Full TypeScript compilation | **PASS (0 errors)** |
| `npx eslint` on all touched TS/TSX files | Static lint check | **PASS (0 errors, 10 pre-existing `<img>`/`any` warnings)** |
| `node --test tests/deploy-production-script.test.mjs` | Single-pointer VPS deployment script & symlink contract | **PASS: 76 / 76 passed (0 failed, 0 skipped)** |
| `cd backend && ./vendor/bin/phpunit tests/Feature/Catalog/ProductImageStorageAndPipelineTest.php` | Backend WebP pipeline, EXIF `6`/`8` pixel rotation + EXIF stripping, disguised `ftypheic` rejection, `>500KB` scaling (`1600×1600`), AVIF `mif1` pass | **41 passed, 1 pre-existing skip** (`test_frontend_image_upload_component_source_is_correct` skipped due to pre-existing `base_path('../../src/...')` relative path resolution) |
| `cd backend && ./vendor/bin/phpunit tests/Feature/Rfq/RfqAttachmentPrivacyAndSecurityTest.php` | Private RFQ storage isolation + JPEG EXIF Orientation 6 rotation (`240×120` → `120×240`) | **PASS (all tests in file passed; combined 2-file run: 54 tests, 53 passed, 1 skipped above)** |
| `cd backend && ./vendor/bin/phpunit` | Full backend regression sweep | **2124 tests: 1903 passed, 193 pre-existing unrelated failures (carton metrics in `AdminApiTest`, coupon binding/POS/concurrency suites), 1 skipped — 0 failures caused by media/image changes** |
| `npm run build` | Next.js 16.3.2 Turbopack production build | **PASS (71/71 pages compiled)** |

---

## 8. Physical Device Scope Disclosure

- Apple WebKit behavior was verified directly using macOS `WKWebView` (Safari 27.2 WebKit engine) under iOS 18 iPhone portrait/landscape user agents and desktop Safari framing, alongside real Headless Google Chrome desktop and mobile emulation.
- Physical iPhone, iPad, Android Chrome, and Firefox hardware were not physically attached during automated CI execution and are recommended for post-deploy visual spot-check on `https://ayaanclothing.com`.

---

## 9. Deployment Readiness & Next Steps

All release-scoped code changes compile, build (`npm run build`), and pass cross-device WebKit and Chrome E2E verification. Next steps:
1. Commit strictly release-scoped files to `main` and push to `origin` (`ayaanclproject26-max/ayaan`) and `labib` (`labib-0/AYC`).
2. Execute `scripts/deploy-production.sh` (`--dry-run` followed by `--execute --commit <SHA> --branch main --expected-checksum <HASH>`, without `--run-migrations`).
3. Re-verify live `https://ayaanclothing.com` in both Headless Chrome and Apple `WKWebView`, confirm `/_next/image?url=%2Fstorage%2F...` returns `200 OK`, and publish `AYC_CROSS_DEVICE_IMAGE_COMPATIBILITY_PRODUCTION_RELEASE_REPORT.md`.
