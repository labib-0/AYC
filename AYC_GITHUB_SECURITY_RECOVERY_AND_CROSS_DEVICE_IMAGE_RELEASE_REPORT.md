# AYC GitHub Security Recovery & Cross-Device Image Compatibility Production Release Report

**Report Date**: `2026-11-30`  
**Deployed Production URL**: `https://ayaanclothing.com`  
**Clean Verified Release SHA**: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`  
**Pre-Deployment Root Cause Report**: [AYC_CROSS_DEVICE_PRODUCT_IMAGE_ROOT_CAUSE_REPORT.md](file:///Users/labibhasan/Documents/AYC/AYC_CROSS_DEVICE_PRODUCT_IMAGE_ROOT_CAUSE_REPORT.md)

---

## A. Security Incident

- **Compromised Reference & Commits**: `origin/main` on `ayaanclproject26-max/ayaan` was overwritten via automated force-pushes by GitHub actor `sumonprodhan-dev`:
  - `2026-11-29T17:09:33Z`: `refs/heads/main` (`d2b5e7d2` → `f9228b3d`)
  - `2026-11-30T08:51:02Z`: `refs/heads/main` (`f9228b3d` → `b176ec40df5c38145e8318d51a36b2ad84643c32`)
  - Four sibling remote branches were simultaneously force-pushed in the same bursts:
    - `backend-development` (`e7a3b6df` → `4e567cca` → `4bc039e42480f30f080fead6fc2a3b39254a93dc`)
    - `docs/pr81-fob-ui-and-admin-all-pagination-report` (`90cb7cbc` → `b09e6ad6` → `286bcfac5f1cc2b8c4e7286f7d4cac0e38496683`)
    - `feat/fob-ui-simplification-and-admin-all-pagination` (`d2317cb0` → `f742b315` → `dcebb75a64dab68fd84f8521b583fb96080f5788`)
    - `fix/partial-restoration-reopen-and-physical-return` (`53af17ce` → `456f5aa1` → `89bd886daddaadb5dd24aa8362469c40c2125cc5`)
- **Observed Malicious Payload (`b176ec40`)**:
  - `package.json` & `backend/package.json` altered to invoke `node init` in `dev`, `build`, `build:clean`, and `start`.
  - Injected `init`, `backend/init`, and `scripts/utils/session.py` (which queries `api.ethplorer.io` for address `0x87eeaf7a915e82e91c206a8d27621ae8f63eb1da` and `ethereum.publicnode.com` `eth_getTransactionByHash`, hex-decodes transaction calldata into a temp `.js` file, and runs `node`).
  - Obfuscated JavaScript appended to `postcss.config.mjs`.
  - Removal of `.env*` ignore entry from `.gitignore` plus injected CRLF edits in config/lint scripts.
- **Forensic & Execution Evidence**:
  - Offline forensic diff preserved outside Git at `/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/scratch/b176ec40_forensic.txt` (`125 KB`). Historical `forensic/evidence/compromised-*` tags from `2026-11-14`/`2026-11-15` also confirm a prior instance of the same attack vector.
  - Zero files from `b176ec40` were checked out, installed, built, or executed locally or on the production VPS (`LOCAL_TREE_CLEAN=true`, `VPS_CURRENT_CLEAN=true`).
  - GitHub Actions runs on `b176ec40` (`46385229439`, `46385229441`) and `4bc039e4` (`46385260614`, `46385260636`) failed prior to step execution (`steps: []`), and `ENABLE_PRODUCTION_DEPLOYMENT` remained `false`.
- **Credential & Access Audit Findings**:
  - Repository collaborators: `sumonprodhan-dev`, `labib-0`, `ayaanclproject26-max`, `aycdevhub`.
  - `gh auth status` confirmed `labib-0` is active (`repo`, `workflow`, `read:org`, `gist`; `permissions.push=true`, `permissions.admin=false`), while `ayaanclproject26-max` keyring token is already invalid/expired.
  - Because `sumonprodhan-dev` was the push actor for both malicious force-push waves (`2026-11-29T17:09Z` & `2026-11-30T08:51Z`) and `ayaanclproject26-max` returned HTTP `404` branch protection / GitHub Team plan limit (`403` rulesets), **account credential cleanup & malware remediation on `sumonprodhan-dev`'s workstation + PAT rotation + branch protection upgrade remain mandatory follow-up actions**.
- **Repository Security Scan & Lockfile Audits on Clean `ad4d4685`**:
  - Zero malware patterns (`node init`, `scripts/utils/session`, `ethplorer.io`, `ethereum.publicnode`, `eval(`) matched anywhere in code. Only `.env*.example` templates exist under `git ls-files`.
  - Dependencies unchanged from clean baseline `d2b5e7d2`; pre-existing audit advisories noted without unreviewed upgrades (`npm audit --omit=dev`: `next` `16.3.2`, `sharp`, `source-map-js`; `composer audit`: `15` advisories across `7` Symfony/Laravel/phpseclib packages).

---

## B. Contributor Provenance & Integration Audit

| Contributor Identity | Commit SHA | Summary / Scope | Provenance & Security Result | Status |
| --- | --- | --- | --- | --- |
| `labib-0` (`Labib Ul Hasan`) | `d2b5e7d29878e0f1517b6c5299a8beff823b64d5` | `fix(pdp): finalize portrait gallery drag and video playback` (plus ancestor PRs `#65`–`#86` via `e7a3b6df`) | Clean, verified baseline already running in production before recovery | **Included (Clean Base)** |
| `labib-0` (`Labib Ul Hasan`) | `ad4d468565fcdcaeb0fe001e62a4c0040df367cb` | `fix(media): resolve WebKit gallery layout and cross-device image compatibility` (`18` scoped files) | Inspected, tested on Chrome + Apple `WKWebView` + PHPUnit | **Included (Final Tip)** |
| `ayaanclproject26-max` (`ayaanclothing`) | `e46ec9f5`, `b1706494`, `22ea9e3c` | Squashed PRs `#20`, `#24`, `#28` (MOQ offer-sheet regex, client IP release gate, docs sync) | Equivalent changes already integrated into `main` prior to `d2b5e7d2` | **Already Contained** |
| `sumonprodhan-dev` (actor) | `b176ec40`, `4bc039e4`, `286bcfac`, `dcebb75a`, `89bd886d` | Automated force-pushes across 5 branches (`2026-11-29`/`2026-11-30`) | `git diff -w` vs clean parents (`d2b5e7d2`, `e7a3b6df`, `90cb7cbc`, `d2317cb0`, `53af17ce`) confirmed `0` legitimate features and `10` malicious/CRLF files | **Excluded & Evicted** |
| `aycdevhub` | None recent | Listed collaborator; no unmerged branches or PRs | No commits to integrate | **N/A** |
| Local uncommitted edits | `AdminPagination.tsx`, `ProductPricingSection.tsx`, `src/app/ayc/products/page.tsx` + 17 prior `*.md` reports | Unrelated local formatting / pending admin modal refactor | Explicitly preserved in local workspace outside release SHA `ad4d4685` | **Preserved Locally (Excluded)** |

---

## C. Clean Branch Recovery & SHAs

- **Clean Base SHA**: `d2b5e7d29878e0f1517b6c5299a8beff823b64d5`
- **Image Compatibility & Final Clean Release SHA**: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
- **Compromised `origin/main` Tip Replaced**: `b176ec40df5c38145e8318d51a36b2ad84643c32`
- **Recovered `origin` SHAs (via SHA-guarded `--force-with-lease`)**:
  - `origin/main`: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
  - `origin/backend-development`: `e7a3b6df0c9e23ac85827790bf241237aab2a2df`
  - `origin/docs/pr81-fob-ui-and-admin-all-pagination-report`: `90cb7cbc462a149b4020c8e3e2383fcb0495e55b`
  - `origin/feat/fob-ui-simplification-and-admin-all-pagination`: `d2317cb054f2ee6a80df6681df4d4286ecc92aa5`
  - `origin/fix/partial-restoration-reopen-and-physical-return`: `53af17ce642133972a95e3a50670ab86d37cf5a4`
- **Mirror `labib/main` (`labib-0/AYC`)**: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb` (fast-forward from `d2b5e7d2`)

---

## D. Cross-Device Image Compatibility Fixes Shipped

1. **Apple WebKit Carousel Intrinsic Width Feedback Loop ([pdp-reference.css](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/pdp-reference.css))**:
   - Set `display: block; contain: layout style` on `.photo`, removed redundant `aspect-ratio: 4 / 5` on `.photo-carousel-viewport` and `.photo-slide`, switched `.photo-slide` to `display: block; min-width: 0; max-width: 100%`, eliminating the `9,889px`/`15,660px` multi-slide expansion that pushed centered images out of view on iOS Safari / `WKWebView`. Preserved exact `4:5` frame, `object-fit: contain`, transparent surface, swipe/drag, and video-last strip.
2. **Next.js `/_next/image` `/storage/` & SVG Delivery ([next.config.ts](file:///Users/labibhasan/Documents/AYC/next.config.ts), [deploy-production.sh](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh), [ImageTextSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/cms/sections/ImageTextSection.tsx), [GalleryGridSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/cms/sections/GalleryGridSection.tsx))**:
   - Enabled `dangerouslyAllowSVG: true` with sandboxed `contentSecurityPolicy` and `contentDispositionType: "attachment"`, wired selective `public/storage/{products,brands,categories,banners,branding}` symlinks (keeping private `rfq/` isolated), and added bounded `unoptimized` fallback in CMS image sections. Verified on VPS port `3000`: `/storage/` WebP → `200 image/jpeg`, `/brands/aramex.svg` → `200 image/svg+xml`.
3. **Gallery Isolation, Retry Recovery, SSR Hydration Checks & Windowing ([ProductReferenceGallery.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductReferenceGallery.tsx), [ProductImageFrame.tsx](file:///Users/labibhasan/Documents/AYC/src/components/common/ProductImageFrame.tsx), [ProductGallery.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductGallery.tsx))**:
   - Decoupled main, thumbnail, and lightbox error states so counters/indices never shift; added post-hydration `±4` windowed slide mounting, hydrated loading spinner (no SSR overlay flash), `.photo-slide-error` Retry button, `.thumb-fallback`, and `useEffect` checks for `img.complete && naturalWidth === 0` after SSR hydration.
4. **HEIC/HEIF Handling, AVIF Differentiation & Backend EXIF/Compression ([media-upload.ts](file:///Users/labibhasan/Documents/AYC/src/lib/media-upload.ts), [ProductImagesSection.tsx](file:///Users/labibhasan/Documents/AYC/src/components/admin/products/form/ProductImagesSection.tsx), [ProductImagePipelineService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Media/ProductImagePipelineService.php), [UploadController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/UploadController.php), [RfqController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/RfqController.php))**:
   - Added ISO-BMFF `ftyp` HEIC/HEIF detection (explicitly exempting AVIF `ftypavif`/`avis` with `mif1` compatible brand) + Safari/iOS canvas JPEG normalization; clean un-encoded bitmap quality stepping & `[1920, 1600]` dimension step-down > `500 KB`; EXIF orientation `2–8` correction for RFQ customer JPEGs.

---

## E. Local Verification Results on Pure `ad4d4685` Worktree

- `npx tsc --noEmit`: **PASS (0 errors)**
- Targeted `npx eslint`: **PASS (0 errors, 10 pre-existing `<img>`/`any` warnings)**
- `npm run build` (`Next.js 16.3.2` Turbopack): **PASS (71/71 pages compiled)**
- [tests/cross-device-image-compatibility-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/cross-device-image-compatibility-e2e.test.ts): **PASS** — HEIC/AVIF/0-byte unit checks, Headless Chrome 7-viewport (`1600..375`), `/_next/image` SVG `200`, error isolation & Retry recovery, plus Apple `WKWebView` (`ios-portrait-390`, `ios-landscape-844`, `macos-safari-1440` on 29-slide gallery: `overflowPx=0`, `photoW=vpW=trW=s0W=c0W=imgW`).
- [tests/pdp-full-width-swipe-gallery-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/pdp-full-width-swipe-gallery-e2e.test.ts), [tests/pdp-reference-reconstruction-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/pdp-reference-reconstruction-e2e.test.ts), [tests/pdp-description-and-brand-carousel-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/pdp-description-and-brand-carousel-e2e.test.ts): **PASS**.
- [tests/deploy-production-script.test.mjs](file:///Users/labibhasan/Documents/AYC/tests/deploy-production-script.test.mjs): **76 / 76 passed (0 failed, 0 skipped)**.
- Modified PHP syntax (`php -l`): **0 syntax errors** across all 5 modified PHP files.
- Clean-checkout PHPUnit targeted media & RFQ (`ProductImageStorageAndPipelineTest.php` + `RfqAttachmentPrivacyAndSecurityTest.php`): **54 tests: 53 passed, 1 pre-existing skip** (`test_frontend_image_upload_component_source_is_correct` skipped on `base_path('../../src/...')`). Combined media + RFQ + `tests/Feature/Shipping` + `OrderCommercialDocumentsTest.php` run: `113 tests: 111 passed, 1 pre-existing failure (OrderCommercialDocumentsTest::test_proforma_invoice_and_order_sheet_available_before_payment expecting 5620.0 vs 5000.0), 1 skipped`.
- Full PHPUnit sweep (pre-commit identical source): **2124 tests: 1903 passed, 193 pre-existing unrelated failures, 1 skipped**.

---

## F. GitHub Synchronization & Actions Status

- `origin/main` (`ayaanclproject26-max/ayaan`): `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
- `labib/main` (`labib-0/AYC`): `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
- GitHub Actions runs triggered by recovered `main` (`46412007068` & `46412007053`) immediately exited `completed/failure` with `steps: []` (pre-existing GitHub Actions runner/billing restriction + `ENABLE_PRODUCTION_DEPLOYMENT=false`). Deployment therefore executed through the authorized direct VPS pipeline (`scripts/deploy-production.sh`).

---

## G. Production VPS Audit (`srv2010990`)

- **Pre-Deploy VPS State**: `/var/www/ayaan/current -> release_20261128_191357_d2b5e7d` (`d2b5e7d29878e0f1517b6c5299a8beff823b64d5`), `build_id: pLEPRlVAzvWWRm_59VxC4`. All 5 releases scanned cleanly (`0` `init`/`session.py`/`transport.py` files; `postcss.config.mjs` 5 lines / 70 bytes; `package.json` clean).
- **Environment & Storage**: Shared `.env.local`, `.env.production`, `backend.env` verified `600 ayaan:ayaan`; `/var/www/ayaan/shared/storage/app/public/products/` holds all `1,800` canonical WebP files (`0` missing DB rows).
- **Services & Host**: Nginx `ayaan-customer`, PHP-FPM `8.4`, PostgreSQL, Redis, Supervisor (`ayaan-worker`), PM2 (`ayaan-customer`, `ayaan-admin`), root `authorized_keys` (single key `SHA256:5jlx7uaPlaNtdHkDygHffJZO4eYG1tamtqJPOEG/foY`), and `ayaan` crontab all verified clean.

---

## H. Production Deployment Execution Summary

- **Method**: Authorized direct VPS single-pointer deployment (`scripts/deploy-production.sh`, checksum `a55712e39b6c5630bcc84699d3cef75131c065027be77abe0dfae6347ef727b8`) — `--dry-run` passed, followed by `--execute` (no `--run-migrations` required).
- **Previous Clean Release**: `release_20261128_191357_d2b5e7d` (`d2b5e7d29878e0f1517b6c5299a8beff823b64d5`)
- **Active Release**: `release_20261130_114627_ad4d468` (`/var/www/ayaan/releases/release_20261130_114627_ad4d468`)
- **Deployed Timestamp**: `20261130_114627` UTC (`2026-11-30 11:50:42 UTC` completion)
- **Production `build_id`**: `kXTAYNSoO0IX9-fSR9xx8`
- **All 6 Final SHA Reconciliation Values Match**:
  - Local `HEAD`: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
  - `origin/main`: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
  - `labib/main`: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
  - VPS `RELEASE_METADATA.json`: `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
  - Live `/api/v1/health`: `status=ok`, `database=ok`, `redis=ok`, `commit_sha=ad4d468565fcdcaeb0fe001e62a4c0040df367cb`
  - Supervisor Queue Worker (`PID 2900798`, `instance_id: 737af9b66606c215`, `status: idle`, `active: true`): `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`, `build_id: kXTAYNSoO0IX9-fSR9xx8`
- **PM2 Processes**: `ayaan-customer` (`PID 2900726`, online), `ayaan-admin` (`PID 2900751`, online). Gate 3 & 4 verified `42/42` static chunks `200 OK`.

---

## I. Live Production Verification (`https://ayaanclothing.com`)

Executed post-deploy over ephemeral auto-closed SOCKS5 SSH tunnel (`0` tunnels remaining afterward):
- **Live Apple WebKit (`WKWebView` Safari 27.2 engine)**:
  - `men-s-branded-knit-polo-shirts-mixed-styles` (29 images): `390×844` iOS Portrait (`photoW=341, vpW=341, trW=341, s0W=341, c0W=341, imgW=341, imgH=426.3, naturalW=724, naturalH=1086, overflowPx=0`), `844×390` iOS Landscape (`540×675`, `overflowPx=0`), `1440×900` Desktop Safari (`540×675`, `overflowPx=0`).
  - `guess-mens-apparel-wholesale-01` (26 images): `390×844` (`341×426.3`, `naturalW=832, naturalH=722, overflowPx=0`).
  - `men-s-branded-denim-shirts` (8 images): `390×844` (`341×426.3`, `naturalW=1024, naturalH=1536, overflowPx=0`).
  - `men-s-hoodies` (14 images + 15th video item): `390×844` (`341×426.3`, `naturalW=1600, naturalH=1600, overflowPx=0`).
- **Live Headless Chrome**:
  - Homepage (`1440×900`): `61` images total, `0` broken eager images, `0` `/_next/image` or `/storage/` `4xx`/`5xx` responses.
  - All 4 live PDPs verified across `1600, 1440, 1280, 1024, 850, 480, 375` (`overflowPx=0`, `4:5` ratio, `rgba(0, 0, 0, 0)` transparent background, desktop drag `1 / 29` → `2 / 29`, Lightbox `natW=720`, Video thumbnail present, Aramex `natW=300` / UPS `natW=52` / DHL `natW=176` carrier SVGs loaded, Product Description, Order cards, Shipping Estimator, Brand Carousel active).
- **Live `/_next/image` on Production VPS**:
  - `GET /_next/image?url=%2Fstorage%2Fbrands%2FHLVlrYIiZlHHW6mRRFurcODZ.webp&w=256&q=75` → `200 image/jpeg`
  - `GET /_next/image?url=%2Fbrands%2Faramex.svg&w=256&q=75` → `200 image/svg+xml`
- **Live VPS Backend Pipeline Non-Mutating Probe (`php8.4`)**:
  - EXIF Orientation `6` `240×120` JPEG → `120×240` `image/webp` (`VPS_EXIF_ORIENT=120x240 mime=image/webp`).
  - ISO-BMFF `ftypheic` disguised as `.jpg` → rejected cleanly with actionable Safari/iPhone conversion guidance (`VPS_HEIC_GUARD`).
- **Documented Verification & Security Boundaries Remaining**:
  1. **Physical Devices**: Physical iPhone/iPad iOS Safari, Android Chrome, and Firefox hardware were not physically attached; behavior was verified via macOS `WKWebView` (Safari 27.2 engine with iOS 18 UA) and Headless Google Chrome.
  2. **GitHub Credential Rotation & Branch Protection**: Rotate credentials / revoke compromised machine access for `sumonprodhan-dev`, rotate `ayaanclproject26-max` PATs, and enable branch rulesets/protection on `main` (requires GitHub Pro / org admin access) so force-pushes are permanently blocked.

---

## J. Final Status

**Security recovered, deployed with documented limitations** (production code, media symlinks, WebKit/Chrome compatibility, `origin/main`, `labib/main`, and VPS `release_20261130_114627_ad4d468` all cleanly aligned on `ad4d468565fcdcaeb0fe001e62a4c0040df367cb`; physical hardware spot-check plus account-owner GitHub credential rotation and `main` branch protection enforcement remain manual account-level actions).
