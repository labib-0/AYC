# AYAAN CLOTHING (AYC) — PDP Courier Carrier Logo Presentation Release Report (Aramex, UPS & DHL)

**Release Date (UTC):** 2026-11-28  
**GitHub Commit SHA:** `2f2ec840254277545a254dc26d4c4524b7ba0558` (`2f2ec84`)  
**Production Release ID:** `release_20261128_151815_2f2ec84`  
**Previous Release (Rollback Baseline):** `release_20261128_115949_53f5b03` (`53f5b03323a0b8740379e5d60005ebbab96920fe`)  
**Release Type:** Frontend UI presentation update (zero shipping calculation/business-logic changes, zero database migrations executed)

---

## 1. Carrier Logo Assets Used

Inspected `public/` and `public/brands/` prior to implementation:
- **Aramex:** `/brands/aramex.svg` (`public/brands/aramex.svg`, tracked asset matching `public/Aramex_logo.svg`, `viewBox="0 0 79.374825 12.914946"`, aspect ratio `~6.15:1`)
- **UPS:** `/brands/ups.svg` (`public/brands/ups.svg`, tracked asset matching `public/United_Parcel_Service_logo_2014.svg`, `viewBox="0 0 52.242191 61.978519"`, aspect ratio `~0.84:1`) paired horizontally with crisp bold `"UPS"` label (`#301506`)
- **DHL:** **`/DHL_Logo.svg`** (`public/DHL_Logo.svg`, newly uploaded user asset, `3,074` bytes, `viewBox="0 0 175.748 38.786"`, aspect ratio `~4.53:1`)

---

## 2. Modified & Added Files

- [public/DHL_Logo.svg](file:///Users/labibhasan/Documents/AYC/public/DHL_Logo.svg) — Staged uploaded vector DHL logo asset (`175.748 × 38.786`).
- [src/components/product/ProductShippingEstimator.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductShippingEstimator.tsx) — Replaced small dual-chip markup inside `#courierCard` (below `#courierText` availability copy and above `.ship-cost`) with three non-interactive `<span className="courier-logo-card">` cards for Aramex (`/brands/aramex.svg`), UPS (`/brands/ups.svg` + `UPS` label), and DHL (`/DHL_Logo.svg`); updated accessible container label and Door-to-Door info text to reflect `(Aramex / UPS / DHL)` without altering pricing, rates, Sea Cargo, FOB, cart, or checkout logic.
- [src/app/products/[slug]/pdp-reference.css](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/pdp-reference.css) — Replaced flex chip styling with balanced 3-column grid (`.pdp-ref .courier-logos`), unified white bordered cards (`.pdp-ref .courier-logo-card`, `44px` height desktop/tablet, `38px` mobile `<=480px`), `object-fit: contain` proportional image sizing, enlarged UPS shield (`25px` desktop / `21px` mobile) + `UPS` typography (`14px` / `12px`, weight `800`, `#301506`), disabled state styling, and mobile responsiveness without horizontal overflow.
- [tests/pdp-courier-carrier-logos.test.ts](file:///Users/labibhasan/Documents/AYC/tests/pdp-courier-carrier-logos.test.ts) — Unit/SSR test suite verifying asset presence, three-card placement order inside `#courierCard`, non-interactive card markup, UPS label rendering, zero FOB logos, and untouched shipping calculations.
- [tests/pdp-reference-reconstruction-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/pdp-reference-reconstruction-e2e.test.ts) — Updated real headless Chrome E2E suite to assert `["Aramex", "UPS", "DHL"]`, uniform card heights/widths in one horizontal row, `"UPS"` label, clean image load + aspect ratios across `1440px`, `1280px`, `850px`, `480px`, and `375px`, and `0px` horizontal overflow.

Pre-existing unrelated local modifications (`src/app/ayc/products/page.tsx`, `src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`, and 14 prior markdown reports) were excluded from Git staging and untouched.

---

## 3. Local Verification & Build Results

- `npx tsc --noEmit` — **PASS** (exit `0`)
- `npx eslint --quiet src/components/product/ProductShippingEstimator.tsx` — **PASS** (exit `0`)
- `npx tsx --test tests/pdp-courier-carrier-logos.test.ts` — **PASS** (`3 passed, 0 failed`)
- `npx tsx --test tests/sea-cargo-shipping-pricing.test.ts` — **PASS** (`7 passed, 0 failed`)
- `npx tsx tests/pdp-description-and-brand-carousel.test.ts` — **PASS** (`7 passed, 0 failed`)
- `ARTIFACT_DIR=... npx tsx tests/pdp-reference-reconstruction-e2e.test.ts` — **PASS** (exit `0`, verified `1440, 1280, 850, 480, 375` px with `0px` overflow)
- `npx tsx tests/pdp-full-width-swipe-gallery-e2e.test.ts` — **PASS** (exit `0`)
- `npx tsx tests/sea-cargo-pdp-and-admin-e2e.test.ts` — **PASS** (exit `0`)
- `node --test tests/deploy-production-script.test.mjs` — **PASS** (`75 passed, 0 failed`)
- `npm run build` — **PASS** (exit `0`, `71/71` static page generation)

---

## 4. Git Synchronization & Production Deployment (`srv2010990`)

- **Local `main`, `origin/main`, and `labib/main`:** `2f2ec840254277545a254dc26d4c4524b7ba0558`
- **Deployment Pipeline:** Executed `scripts/deploy-production.sh --dry-run` followed by `--execute --commit 2f2ec840254277545a254dc26d4c4524b7ba0558 --branch main` (no `--run-migrations`).
- **Active VPS Target:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261128_151815_2f2ec84`
- **Next.js `.next/BUILD_ID`:** `9bwZu47niM3mhZiYFxjoQ`
- **Release Gates (`0/5`–`5/5`):** All passed (`ayaan-customer` & `ayaan-admin` online; `42/42` static chunks HTTP `200`; `ayaan-worker` drained `PID 2808365` and restarted on `PID 2809475`; `/api/v1/health` returned `commit_sha: 2f2ec840254277545a254dc26d4c4524b7ba0558`, `database: ok`, `redis: ok`, `queue: ok`).
- **Asset Delivery (`srv2010990`):** `/brands/aramex.svg -> 200`, `/brands/ups.svg -> 200`, `/DHL_Logo.svg -> 200`.

---

## 5. Live Production Browser Verification (`https://ayaanclothing.com`)

Verified in real headless Chrome routed via an ephemeral self-closing SSH SOCKS5 tunnel (`srv2010990`, closed after run; `NO_ACTIVE_SSH_TUNNELS`) on `https://ayaanclothing.com/products/girls-short-sleeve-t-shirt-01`:

| Viewport | `overflowPx` | Card Size (`W × H`) | Same Row (`top`) | Images Loaded & Aspect Ratios (`nat` vs `rend`) | UPS Text (`fontSize` / `fontWeight`) |
| :---: | :---: | :---: | :---: | :--- | :--- |
| **1440px** | `0` | `149 × 44` (×3) | `449` | Aramex (`6.12`/`6.15`), UPS (`0.84`/`0.84`), DHL (`4.51`/`4.53`) | `"UPS"` (`14px` / `800`) |
| **1280px** | `0` | `142 × 44` (×3) | `449` | Aramex (`6.12`/`6.15`), UPS (`0.84`/`0.84`), DHL (`4.51`/`4.53`) | `"UPS"` (`14px` / `800`) |
| **850px** | `0` | `248 × 44` (×3) | `441` | Aramex (`6.12`/`6.15`), UPS (`0.84`/`0.84`), DHL (`4.51`/`4.53`) | `"UPS"` (`14px` / `800`) |
| **480px** | `0` | `126 × 38` (×3) | `417` | Aramex (`6.12`/`6.15`), UPS (`0.84`/`0.84`), DHL (`4.51`/`4.53`) | `"UPS"` (`12px` / `800`) |
| **375px** | `0` | `91 × 38` (×3) | `419` | Aramex (`6.12`/`6.15`), UPS (`0.84`/`0.84`), DHL (`4.51`/`4.53`) | `"UPS"` (`12px` / `800`) |

- **Shipping Logic Intact:** Switching between Courier (`$850.00` shipping / `$1,450.00` total), Sea Cargo (`$75.00` shipping / `$675.00` total), and FOB (`Arranged by buyer` / `$600.00` total) updated cleanly; `#fobCard` contained zero carrier images; `PAGE_ERRORS: []`, `HTTP_ERRORS: []`.
- **Saved Visual Screenshots:** `live_courier_{1440,850,375}.png` and `pdp_ayc_{1440,1280,850,480,375}.png` in `/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/`.
