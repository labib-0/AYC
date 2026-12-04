# AYAAN CLOTHING (AYC) — PDP 4:5 Portrait Uncropped Main Gallery & Thumbnails Implementation Report

**Date (UTC):** 2026-11-28  
**Scope:** Local implementation & verification only (not pushed to GitHub, not deployed to production, zero database/media/shipping mutations)

---

## 1. Exact Files & CSS Selectors Modified

### [src/app/products/[slug]/pdp-reference.css](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/pdp-reference.css)
- `.pdp-ref .layout`, `@media (min-width: 1100px) .pdp-ref .layout`, `@media (min-width: 1400px) .pdp-ref .layout`: Rebalanced two-column grid ratios (`1.05fr / 0.95fr`, `1.12fr / 0.88fr`, `1.08fr / 0.92fr`) while raising right-column `minmax(...)` minimums (`400px`, `460px`, `500px`) so the right purchase column is never narrower and excessive horizontal whitespace around a portrait gallery is avoided.
- `.pdp-ref .gallery`: Added `width: 100%; max-width: 540px; margin-inline: auto;` so the portrait gallery + single-row thumbnail strip align together cleanly above the full-width `ProductDescriptionSection`.
- `.pdp-ref .photo`: Replaced oversized landscape sizing (`height: clamp(440px, 46vw, 720px); min-height: 440px; padding: 16px`) and mobile override (`@media (max-width: 850px)` `aspect-ratio: 1 / 1; min-height: 310px`) with unified `width: 100%; height: auto; min-height: 0; aspect-ratio: 4 / 5; padding: 0; background: transparent; border: 0; overflow: hidden;` across every breakpoint.
- `.pdp-ref .photo-carousel-viewport`: Changed to `position: absolute; inset: 0; width: 100%; height: 100%; aspect-ratio: 4 / 5; background: transparent;` so child image heights can never resize or shift the `4:5` stage.
- `.pdp-ref .photo-carousel-track`, `.pdp-ref .photo-slide`, `.pdp-ref .photo-media-btn`: Enforced `aspect-ratio: 4 / 5` on `.photo-slide`, `min-height: 0`, and `background: transparent`.
- `.pdp-ref .photo-img`: Enforced `width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; object-position: center; background: transparent;`.
- `.pdp-ref .photo-video-wrap`, `.pdp-ref .photo-video-player`, `.pdp-ref .photo-video-iframe`: Constrained HTML5 video (`object-fit: contain; object-position: center;`) and 16:9 embed iframes (`width: 100%; aspect-ratio: 16 / 9; max-height: 100%;`) inside the transparent `4:5` stage without cropping.
- `.pdp-ref .thumb`, `@media (max-width: 640px) .pdp-ref .thumb`: Changed from `1:1` (`68 × 68` / `60 × 60`) to `height: auto; aspect-ratio: 4 / 5; background: transparent;` (`68 × 85` desktop/tablet, `60 × 75` mobile `<=640px`).
- `.pdp-ref .thumb img`, `.pdp-ref .thumb.thumb-video img.thumb-video-poster`: Enforced `aspect-ratio: 4 / 5; object-fit: contain; object-position: center; background: transparent;` and changed video poster from `object-fit: cover` to `position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain;`.

### [src/components/product/ProductReferenceGallery.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductReferenceGallery.tsx)
- Updated `measureImageBounds` to read `window.getComputedStyle(stage)` padding dynamically instead of hardcoded `16px` padding so promotion badges and brand watermarks stay aligned cleanly to the rendered uncropped image rectangle across all aspect ratios (`4:5`, `1:1`, `3:4`, `16:9`, `2:5`).
- Updated `<video>` and `<iframe>` inside `.photo-video-wrap` to use CSS classes `.photo-video-player` and `.photo-video-iframe` matching the uncropped `4:5` stage styles.

### E2E Test Updates
- [tests/pdp-full-width-swipe-gallery-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/pdp-full-width-swipe-gallery-e2e.test.ts) — Added controlled SVG fixtures (`4:5` `400×500`, `1:1` `500×500`, `3:4` `300×400`, `16:9` `800×450`, `2:5` `200×500`), verified HTML5 `<video>` `object-fit: contain` + YouTube `<iframe>` uncropped presentation, confirmed `0px` stage size variance across image switches, verified `4:5` gallery and `4:5` thumbnail dimensions, transparent backgrounds, swipe/lightbox isolation, and `0px` horizontal overflow across all 7 viewports.
- [tests/pdp-reference-reconstruction-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/pdp-reference-reconstruction-e2e.test.ts) — Updated desktop `.photoWidth` check (`420–560px` instead of obsolete `>=780px`) and added explicit `4:5` ratio assertions for `.photo` across `1440, 1280, 850, 480, 375` px and `68×85` `.thumb` assertions.

---

## 2. Resulting Gallery & Thumbnail Dimensions (Measured in Real Chrome)

| Viewport | `overflowPx` | `.photo` Width × Height | `.photo` Ratio | `.thumb` Ratio (`W × H`) | `.photo` Background |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **1600px** | `0` | `540 × 675` | `0.80` (`4:5`) | `0.80` (`68 × 85`) | `rgba(0, 0, 0, 0)` |
| **1440px** | `0` | `540 × 675` | `0.80` (`4:5`) | `0.80` (`68 × 85`) | `rgba(0, 0, 0, 0)` |
| **1280px** | `0` | `540 × 675` | `0.80` (`4:5`) | `0.80` (`68 × 85`) | `rgba(0, 0, 0, 0)` |
| **1024px** | `0` | `491 × 614` | `0.80` (`4:5`) | `0.80` (`68 × 85`) | `rgba(0, 0, 0, 0)` |
| **850px** | `0` | `540 × 675` | `0.80` (`4:5`) | `0.80` (`68 × 85`) | `rgba(0, 0, 0, 0)` |
| **480px** | `0` | `448 × 560` | `0.80` (`4:5`) | `0.80` (`60 × 75`) | `rgba(0, 0, 0, 0)` |
| **375px** | `0` | `343 × 429` | `0.80` (`4:5`) | `0.80` (`60 × 75`) | `rgba(0, 0, 0, 0)` |

---

## 3. Local Test & Build Results

- `npx tsc --noEmit` — **PASS** (exit `0`)
- `npx eslint --quiet src/components/product/ProductReferenceGallery.tsx tests/pdp-full-width-swipe-gallery-e2e.test.ts tests/pdp-reference-reconstruction-e2e.test.ts` — **PASS** (exit `0`)
- `npx tsx tests/pdp-description-and-brand-carousel.test.ts` — **PASS** (`7 passed, 0 failed`)
- `npx tsx --test tests/pdp-courier-carrier-logos.test.ts` — **PASS** (`3 passed, 0 failed`)
- `npx tsx --test tests/sea-cargo-shipping-pricing.test.ts` — **PASS** (`7 passed, 0 failed`)
- `ARTIFACT_DIR=... npx tsx tests/pdp-full-width-swipe-gallery-e2e.test.ts` — **PASS** (exit `0`, all 10 multi-ratio/transparent/video/swipe/viewport assertions passed)
- `ARTIFACT_DIR=... npx tsx tests/pdp-reference-reconstruction-e2e.test.ts` — **PASS** (exit `0`)
- `npx tsx tests/pdp-description-and-brand-carousel-e2e.test.ts` — **PASS** (exit `0`)
- `npm run build` — **PASS** (exit `0`, `71/71` static page generation)

---

## 4. Saved Screenshots & Remaining Issues

- **Screenshots:** Saved in `/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/` (`pdp_4x5_gallery_{1600,1440,1280,1024,850,480,375}.png`, `pdp_4x5_landscape_1600.png`, `pdp_ayc_{1440,1280,850,480,375}.png`, `pdp_v2_1440_collapsed.png`).
- **Remaining Issues:** None observed locally. Changes remain strictly uncommitted and unpushed per Section 11 scope instructions until approved for release.
