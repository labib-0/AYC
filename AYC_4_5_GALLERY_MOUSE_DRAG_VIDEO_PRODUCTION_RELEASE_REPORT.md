# AYC 4:5 Portrait Product Gallery, Desktop Mouse Drag, Mobile Swipe & Video Playback — Production Release Report

**Release Commit**: `d2b5e7d29878e0f1517b6c5299a8beff823b64d5` (`fix(pdp): finalize portrait gallery drag and video playback`)  
**Previous Rollback Release**: `release_20261128_151815_2f2ec84` (`2f2ec840254277545a254dc26d4c4524b7ba0558`)  
**Active VPS Release**: `release_20261128_191357_d2b5e7d` (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261128_191357_d2b5e7d`)  
**Next.js Build ID**: `pLEPRlVAzvWWRm_59VxC4`  
**Production URL**: `https://ayaanclothing.com`  
**Release Date (UTC)**: `2026-11-28T19:17:06Z`  

---

## 1. Executive Summary

Completed, locally verified, pushed to GitHub (`origin/main` and `labib/main`), deployed via atomic single-pointer shared release on `srv2010990` (`200.97.169.230`) without database migrations, and live-verified via real headless Chrome over an ephemeral SSH SOCKS5 tunnel on `https://ayaanclothing.com`.

All architectural invariants hold: exact `4:5` portrait gallery & thumbnail frames across all 7 tested viewports (`1600, 1440, 1280, 1024, 850, 480, 375` px), `0px` horizontal overflow, transparent `.photo` container (`rgba(0, 0, 0, 0)`) and borderless uncropped `object-fit: contain` media rendering, intentional left-mouse-button-only desktop drag (`grab` idle, `grabbing` active), hover/right-click immunity, mobile touch swipe & vertical page scrolling preservation, video-as-final-thumbnail with stop/pause on slide change, and `videoPoster` / `video_poster` preservation across API normalization.

---

## 2. Scoped Changes Committed (`d2b5e7d2`)

Exactly 7 release-scoped files were staged and committed (`895 insertions(+), 142 deletions(-)`). Unrelated dirty workspace files (`src/app/ayc/products/page.tsx`, `src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`, and existing root Markdown reports) were left untouched.

| File | Summary of Changes |
| :--- | :--- |
| `src/app/products/[slug]/pdp-reference.css` | Set `.photo`, `.photo-carousel-viewport`, and `.photo-slide` to exact `aspect-ratio: 4 / 5` with `background: transparent` and `border: 0`; kept `.gallery` at `max-width: 540px`; enforced `object-fit: contain; object-position: center;` on `.photo-img` and `.photo-video-player`; set cursor rules (`grab` idle on `.photo-media-btn`, `grabbing` on `.is-dragging`, `pointer` on `.photo-zoom-btn`, `default` on `.photo-video-wrap`); styled `4:5` thumbnails (`68×85` desktop, `60×75` mobile) including transparent poster/preview thumbnails and compact overlay `.thumb-video-badge.is-overlay`; maintained 16:9 `.photo-video-iframe`. |
| `src/components/product/ProductReferenceGallery.tsx` | Computed dynamic padding in `measureImageBounds` via `getComputedStyle(stage)`; hardened left-mouse-button-only drag (`e.button === 0`, `(e.buttons & 1)`, `DRAG_INTENT_PX = 8`, `SWIPE_THRESHOLD_PX = 44`, `QUICK_FLICK_THRESHOLD_PX = 24`), `cancelActiveStageGesture`, `handleStageLostPointerCapture`, capture-phase click suppression, native drag prevention, and mobile `touch` handling without premature pointer capture cancellation; paused `videoRef.current` inside `setActiveIndex` when leaving video slide; added muted non-autoplaying HTML5 first-frame preview (`<video src="...#t=0.1" preload="metadata" muted playsInline>`) when no poster image is configured, with `failedPoster` / `failedVideoPreview` fallbacks; preserved strict `getSafeEmbedUrl` / `isSafeDomain` allowlist (`/storage/`, `/ayc/storage/`, `https://`). |
| `src/services/product.service.ts` | Added `resolveVideoPoster(p)` and propagated `videoPoster` / `video_poster` through both `normalizeToB2BProduct` and API product normalization so configured posters reach `ProductReferenceGallery`. |
| `src/types/b2b.ts` | Added optional `videoPoster`, `video_poster`, `videoThumbnail`, `video_thumbnail` properties to `B2BProductInput`. |
| `src/types/index.ts` | Added optional `videoPoster` and `video_poster` properties to `Product`. |
| `tests/pdp-full-width-swipe-gallery-e2e.test.ts` | Embedded a faststart all-keyframe H.264 Baseline MP4 (`320×180`, 1.5s, `6,536` bytes) + multi-ratio SVGs (`4:5`, `1:1`, `3:4`, `16:9`, `2:5`); verified Tests A–G desktop hover/left-drag/reverse-drag/jitter/right-button/click-vs-drag lightbox, Section 6A/6B/6C direct MP4 preview/play/pause/stop-on-switch + poster transparency + `javascript:` URL rejection, `375px` mobile touch swipe & thumbnail scroll, and all 7 viewports. |
| `tests/pdp-reference-reconstruction-e2e.test.ts` | Updated `.photo` (`540×675` desktop, `4:5` across `1280/850/480/375` viewports) and `.thumb` (`68×85`) assertions while preserving all layout, courier logo (`Aramex`, `UPS`, `DHL`), Sea Cargo, and pricing assertions. |

---

## 3. Pre-Release Local QA & Build Verification (Post-Final-Edit)

All checks ran sequentially after the final code edit to `src/types/index.ts` and passed with exit code `0`:

| Check | Command | Outcome |
| :--- | :--- | :--- |
| **TypeScript** | `npx tsc --noEmit` | Exit `0` (0 errors) |
| **ESLint** | `npx eslint --quiet src/components/product/ProductReferenceGallery.tsx src/services/product.service.ts src/types/b2b.ts src/types/index.ts tests/pdp-full-width-swipe-gallery-e2e.test.ts tests/pdp-reference-reconstruction-e2e.test.ts` | Exit `0` |
| **PDP Desc & Brand Unit Suite** | `npx tsx tests/pdp-description-and-brand-carousel.test.ts` | `7 passed, 0 failed` |
| **Courier Carrier Logos Unit Suite** | `npx tsx --test tests/pdp-courier-carrier-logos.test.ts` | `3 passed, 0 failed` |
| **Sea Cargo Pricing Unit Suite** | `npx tsx --test tests/sea-cargo-shipping-pricing.test.ts` | `7 passed, 0 failed` |
| **PDP 4:5 Gallery, Drag, Swipe & Video E2E** | `npx tsx tests/pdp-full-width-swipe-gallery-e2e.test.ts` | **PASS** (`1600..375` all `overflowPx: 0`, `photoRatio: 0.8`, `thumbRatio: 0.8`, `photoBg: rgba(0, 0, 0, 0)`, direct MP4 playback/pause/stop, poster transparency, unsafe URL rejection) |
| **PDP Reference Reconstruction E2E** | `npx tsx tests/pdp-reference-reconstruction-e2e.test.ts` | **PASS** (`540×675` / `68×85`, Courier `Aramex`/`UPS`/`DHL`, MOQ/Bulk/Full tier math, WhatsApp CTA, 4 viewports `0px` overflow) |
| **PDP Desc & Brand Carousel E2E** | `npx tsx tests/pdp-description-and-brand-carousel-e2e.test.ts` | **PASS** |
| **Deploy Script Safety Suite** | `node --test tests/deploy-production-script.test.mjs` | `75 passed, 0 failed` |
| **Production Build** | `npm run build` | Compiled (`71/71` pages generated) |

---

## 4. Git Synchronization & VPS Deployment Audit

- **Git Parity**:
  - `HEAD` (`main`): `d2b5e7d29878e0f1517b6c5299a8beff823b64d5`
  - `origin/main` (`git@github.com:ayaanclproject26-max/ayaan.git`): `d2b5e7d29878e0f1517b6c5299a8beff823b64d5`
  - `labib/main` (`https://github.com/labib-0/AYC.git`): `d2b5e7d29878e0f1517b6c5299a8beff823b64d5`
- **Production VPS Deployment (`srv2010990` / `200.97.169.230`)**:
  1. Verified `/dev/sda1` free space (`17G` free, `67%` used) and ran `--dry-run --commit d2b5e7d29878e0f1517b6c5299a8beff823b64d5 --branch main --expected-checksum <LOCAL_HASH>` (`✔ DRY RUN COMPLETE`).
  2. Executed `--execute --commit d2b5e7d29878e0f1517b6c5299a8beff823b64d5 --branch main --expected-checksum <LOCAL_HASH>` **without `--run-migrations`**.
  3. Release Gates `0/5` through `5/5` passed (`42/42` static Next.js chunks returned HTTP `200`).
  4. Process & Health verification after switch:
     - `readlink -f /var/www/ayaan/current`: `/var/www/ayaan/releases/release_20261128_191357_d2b5e7d`
     - `CURRENT_RELEASE`: `release_20261128_191357_d2b5e7d` / `PREVIOUS_RELEASE`: `release_20261128_151815_2f2ec84`
     - `.next/BUILD_ID`: `pLEPRlVAzvWWRm_59VxC4`
     - PM2 (`ayaan`): `ayaan-customer` (PID `2820796`, `online`), `ayaan-admin` (PID `2820821`, `online`), both running with `pm_cwd: /var/www/ayaan/current`.
     - Supervisor queue worker: `ayaan-worker` (`RUNNING`, PID `2820868`, `commit_sha: d2b5e7d29878e0f1517b6c5299a8beff823b64d5`, `build_id: pLEPRlVAzvWWRm_59VxC4`, `status: idle`).
     - `/api/v1/health`: `"status":"ok"`, `"database":"ok"`, `"redis":"ok"`, `"queue":"ok"`, `"commit_sha":"d2b5e7d29878e0f1517b6c5299a8beff823b64d5"`.

---

## 5. Live Production Verification (`https://ayaanclothing.com`)

Verified via headless Chrome routed through an ephemeral auto-closing SSH SOCKS5 tunnel to `srv2010990`, then confirmed `NO_ACTIVE_SSH_TUNNELS` on completion:

- **Primary Multi-Image PDP (`/products/men-s-branded-knit-polo-shirts-mixed-styles`, 29 photos)**:
  - Checked all 7 viewports (`1600`: `540×675`, `1440`: `540×675`, `1280`: `540×675`, `1024`: `491×614`, `850`: `540×675`, `480`: `448×560`, `375`: `343×429`): `overflowPx: 0`, `photoRatio: 0.8`, `thumbRatio: 0.8`, `photoBg: rgba(0, 0, 0, 0)`, `photoBorder: 0px`, `imgFit: contain`, `thumbsWrap: nowrap`, `hasPlusN: false`, `hasDesc: true`.
  - Desktop `1440px` interactions passed: idle cursor `grab`, cursor hover ignored (`1 / 29`), right-button drag ignored (`1 / 29`), left-button drag toggled `.is-dragging` (`cursor: grabbing`) and advanced slide without opening lightbox, reverse left-button drag returned to `1 / 29`, clean click opened/closed `[role="dialog"][aria-label$="image lightbox"]`.
  - Mobile `375px` (`hasTouch: true, isMobile: true`) touch swipe advanced slide cleanly, and wheel vertical page scroll (`scrollY`) increased as expected.
- **Secondary Landscape/Mixed-Ratio PDP (`/products/guess-mens-apparel-wholesale-01`, 26 photos)**:
  - Verified at `1440px`: `photoRatio: 0.8`, `thumbRatio: 0.8`, `photoBg: rgba(0, 0, 0, 0)`, `imgFit: contain`, `overflowPx: 0` with uncropped landscape framing.
- **Live Video & Courier Carrier PDP (`/products/men-s-hoodies`, 14 photos + YouTube Shorts video)**:
  - Live `/api/v1/products?per_page=100` reported `58` products total and `9` products with `video_url` (all `9` are YouTube Shorts URLs without custom `video_poster`).
  - Verified on `https://ayaanclothing.com/products/men-s-hoodies` at `1440px`: `thumbCount: 15`, final `.thumb-video` present (`4:5`), `ProductDescriptionSection`, `More from Brand` (`hasBrandCarousel: true`), Courier carrier logos (`Aramex`, `UPS`, `DHL`), clicking `Play product video` opened `https://www.youtube-nocookie.com/embed/fcs-jgwALyQ` (`540×304`, aspect `1.778`, no autoplay) inside the `4:5` gallery container (`0.8`), and `← Back to Photos` unmounted the iframe and restored counter to `1 / 15` with `0` `pageerror`s and `0` `HTTP >= 400` responses.
  - **Verification Boundary Note**: Because none of the `9` live production products with videos currently use a direct `.mp4` URL or custom `video_poster` field, live production verified YouTube iframe embed rendering while direct HTML5 MP4 playback, metadata first-frame thumbnail preview, pause-on-switch, and configured 16:9 poster transparency were proven in the automated Chrome E2E suite (`tests/pdp-full-width-swipe-gallery-e2e.test.ts`) against our running Next.js build without mutating live production product records.

---

## 6. Evidence Screenshots

- Local E2E (4:5 portrait, direct MP4 playback & poster transparency):
  - `pdp_4x5_gallery_1600.png`
  - `pdp_4x5_gallery_375.png`
  - `pdp_4x5_video_player.png`
  - `pdp_4x5_video_poster_thumb.png`
- Live Production (`https://ayaanclothing.com`):
  - `live_4x5_1600.png`
  - `live_4x5_1440.png`
  - `live_4x5_375.png`
  - `live_4x5_second_1440.png`
  - `live_4x5_video_1440.png`
