# AYAAN CLOTHING (AYC) — GALLERY BACKGROUND FIX PRODUCTION RELEASE REPORT

**Release Status:** **SUCCESSFUL — LIVE IN PRODUCTION (`https://ayaanclothing.com`)**
**Deployment Timestamp:** `2026-11-28 05:17:14 UTC` (`deployed_at: 20261128_051716`, completed `2026-11-28 05:21:29 UTC`)
**Production URL:** `https://ayaanclothing.com`

---

## 1. Exact CSS Change

Updated `.pdp-ref .photo` in `src/app/products/[slug]/pdp-reference.css` (line 130) to remove the grey `#e9ece8` container background so the `.photo` stage blends cleanly into the AYC page background:

```diff
 .pdp-ref .photo {
   position: relative;
   height: min(66vw, 650px);
   min-height: 440px;
   border: 0;
   border-radius: 14px;
-  background: #e9ece8;
+  background: transparent;
   display: grid;
   place-items: center;
   text-align: center;
   padding: 16px;
   overflow: hidden;
   user-select: none;
 }
```

All existing structural and visual elements were preserved unchanged: `.photo` container element, `border: 0`, `border-radius: 14px`, `padding: 16px`, responsive height/width (`min(66vw, 650px)` / `min-height: 440px`, `1:1` aspect ratio below `850px`), `.photo-img` `object-fit: contain`, navigation arrows, zoom button, promotional badges (`NEW` / `HOT`), brand logo overlay, `.thumb` (`1px`) and `.thumb.active` (`2px`) borders, video playback, lightbox, Product Description positioning, brand carousel, and cart/shipping behavior.

---

## 2. Files Committed & Git Details

- **Committed file:** `src/app/products/[slug]/pdp-reference.css` (`1 file changed, 1 insertion(+), 1 deletion(-)`)
- **Commit message:** `fix(pdp): remove grey background from main product gallery`
- **Commit SHA:** `fcb151edf8d6533ee9957fbc2fb95efa7b410f0c` (`fcb151ed`)
- **Excluded local working-tree items (preserved untouched):**
  - `src/components/admin/common/AdminPagination.tsx`
  - `src/components/admin/products/form/ProductPricingSection.tsx`
  - Local untracked markdown reports in repository root

---

## 3. GitHub Synchronization Status

| Remote | Repository | Branch | Verified Remote SHA (`git ls-remote`) | Push Result |
|---|---|---|---|---|
| `origin` | `ayaanclproject26-max/ayaan` | `main` | `fcb151edf8d6533ee9957fbc2fb95efa7b410f0c` | Fast-forward `d2b8ed34..fcb151ed` |
| `labib` | `labib-0/AYC` | `main` | `fcb151edf8d6533ee9957fbc2fb95efa7b410f0c` | Fast-forward `d2b8ed34..fcb151ed` |

---

## 4. Pre-Release & Build Verification

| Check | Outcome | Details |
|---|---|---|
| `npx tsc --noEmit` | **Passed** | Exit 0 (`0` TypeScript errors) |
| `npx tsx tests/pdp-description-and-brand-carousel.test.ts` | **Passed** | `7 passed, 0 failed` |
| `node --test tests/deploy-production-script.test.mjs` | **Passed** | `75 passed, 0 failed` |
| `npx tsx tests/pdp-description-and-brand-carousel-e2e.test.ts` | **Passed** | Passed across `1440px`, `1280px`, `850px`, `480px`, `375px` (`0` page errors, `0px` horizontal overflow) |
| `npm run build` | **Passed** | Exit 0, `71/71` routes built cleanly (fallback default notice logged from API 429 rate-limiting on local build public-settings requests) |

---

## 5. Production VPS Deployment (`srv2010990` / Hostinger)

- **Target Host:** `srv2010990` (`/var/www/ayaan`)
- **Previous Active Release (`PREVIOUS_RELEASE`):** `release_20261127_221759_d2b8ed3` (SHA `d2b8ed34f0faed8002a9b8cf91d0d8f85432e14e`)
- **New Active Release (`CURRENT_RELEASE`):** `release_20261128_051716_fcb151e`
  - **Symlink pointer:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261128_051716_fcb151e`
  - **Commit SHA (`RELEASE_METADATA.json`):** `fcb151edf8d6533ee9957fbc2fb95efa7b410f0c` (`frontend_sha` == `backend_sha`)
  - **Next.js `BUILD_ID`:** `xt0FMGQ76rMDK4oJbfIWK`
- **Database Migrations:** **Not run** (`--run-migrations` omitted; schema preflight confirmed `no pending migrations`). No products, shipping rates, orders, inventory, or `.env` files were modified.

### Deployment Commands & Results
1. **Dry-Run Preflight:**
   ```bash
   ssh srv2010990 'cd /var/www/ayaan && git fetch origin main --quiet && /var/www/ayaan/scripts/deploy-production.sh --dry-run --commit fcb151edf8d6533ee9957fbc2fb95efa7b410f0c --branch main --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8'
   ```
   - **Result:** Exit `0` (`[DRY RUN COMPLETE] Preflight validation passed.`)
2. **Production Execution:**
   ```bash
   ssh srv2010990 '/var/www/ayaan/scripts/deploy-production.sh --execute --commit fcb151edf8d6533ee9957fbc2fb95efa7b410f0c --branch main --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8'
   ```
   - **Result:** Exit `0` (`[DEPLOYMENT SUCCESSFUL]`)
   - Candidate compiled cleanly, merged prior static chunks for zero-downtime in-flight clients (`15,583` chunk scripts ready), atomically swapped `current`, reloaded PM2 daemons (`ayaan-customer`, `ayaan-admin`), gracefully handed over Supervisor queue worker (`ayaan-worker`, new PID `2779066`, `RUNNING`), reloaded `php8.4-fpm` & `nginx`, pruned obsolete `release_20261127_100034_d84c1ba`, and passed all Mandatory Release Gates (`0/5` through `5/5`, `42/42` unique chunks HTTP 200 OK).

---

## 6. Health-Check Result

Queried `https://ayaanclothing.com/api/v1/health` after activation:
- **HTTP Status:** `200 OK`
- **Payload Summary:** `status: "ok"`, `environment: "production"`, `commit_sha: "fcb151edf8d6533ee9957fbc2fb95efa7b410f0c"`, `release_id: "release_20261128_051716_fcb151e"`, `services: { database: "ok", cache: "ok", queue: "ok" }`.

---

## 7. Live Production Verification (`https://ayaanclothing.com`)

Inspected live product detail page `https://ayaanclothing.com/products/girls-short-sleeve-t-shirt-01` across all five responsive viewports:

| Viewport | `.photo` Box | `backgroundColor` | `padding` | `borderRadius` | `borderWidth` | `.photo-img` | `overflowPx` | Layout Order / Controls |
|---|---|---|---|---|---|---|---|---|
| `1440px` | `595×650` | `rgba(0, 0, 0, 0)` | `16px` | `14px` | `0px` | `563×735` (`contain`) | `0` | Gallery left, order right, description below gallery, carousel & shipping intact |
| `1280px` | `595×650` | `rgba(0, 0, 0, 0)` | `16px` | `14px` | `0px` | `563×735` (`contain`) | `0` | Same intact two-column layout |
| `850px` | `822×822` | `rgba(0, 0, 0, 0)` | `16px` | `14px` | `0px` | `790×1031` (`contain`) | `0` | Stacked: gallery -> description (`descTop 1114`) -> purchase (`orderTop 1743`) |
| `480px` | `452×452` | `rgba(0, 0, 0, 0)` | `16px` | `14px` | `0px` | `420×548` (`contain`) | `0` | Stacked: gallery -> description (`descTop 744`) -> purchase (`orderTop 1540`) |
| `375px` | `347×347` | `rgba(0, 0, 0, 0)` | `16px` | `14px` | `0px` | `315×411` (`contain`) | `0` | Stacked: gallery -> description (`descTop 675`) -> purchase (`orderTop 1534`) |

- **Pixel Verification (`live_1440.png`):** Sampled perimeter around `.photo` (`x=300`, `y=130..154` and `y=300`, `x=124..149`) confirmed pixels transition directly from cream page background `(252, 250, 244)` straight to the product photograph (`(181, 183, 185)` / `(185, 187, 186)`) with **zero `#e9ece8` (`(233, 236, 232)`) surround pixels**.
- **Interactive & Visual Checks (`1440px` live):**
  - Clicking `.photo-nav.next` updated the displayed `.photo-img` `src` and marked thumbnail 2 active (`thumb2Active: true`).
  - Clicking thumbnail 3 updated `.photo-img` `src` and marked thumbnail 3 active (`thumb3Active: true`).
  - Clicking the zoom button (`button[aria-label="Open full-screen photo zoom"]`) opened the image lightbox cleanly, and `Escape` closed it.
  - Thumbnail borders (`1px` unselected, `2px` selected `.active`), `NEW`/`HOT` badges, `Sinsay` brand overlay, Product Description, `More from Sinsay` carousel (`scrollLeft` advanced on Next click), MOQ/FOB shipping options, and `Add selected order to cart` button rendered with zero page errors (`pageErrors: []`).

---

## 8. Outstanding Warnings or Operational Notes

1. **PM2 Runtime Log Notices (Pre-existing, Unrelated):** Customer PM2 logs still contain the pre-existing Next.js notice that `/api/v1/homepage` (`2,176,436` bytes) exceeds Next.js's 2 MB data-cache item limit, alongside Next.js's workspace-root lockfile detection warning between `/var/www/ayaan/package-lock.json` and release-local `package-lock.json`. Zero runtime crashes or new release errors appeared in PM2 or Laravel logs.
2. **Deploy Script Summary Banner Note:** `deploy-production.sh` prints the root repo clone `HEAD` (`8d33048a...`) on the `Git Commit:` line at banner end, whereas `RELEASE_METADATA.json`, `/var/www/ayaan/current`, `/api/v1/health`, and Supervisor `ayaan-worker` verify the deployed release SHA `fcb151edf8d6533ee9957fbc2fb95efa7b410f0c`.
3. **Rollback Target Available:** Prior verified release `release_20261127_221759_d2b8ed3` remains preserved on disk (`PREVIOUS_RELEASE`) for immediate non-database rollback if ever required.
