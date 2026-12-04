# AYAAN CLOTHING (AYC) — UNIFIED SHIPPING PRICING ADMIN UI RELEASE REPORT

**Final Status:** Deployed with documented non-critical issues.
**Production URL:** `https://ayaanclothing.com`
**Release Commit SHA:** `4fc9eb56236a3441c6801e354a40f3ce14d9861a`
**Active VPS Release:** `release_20261128_054313_4fc9eb5`

---

## A. Existing implementation analysis

Prior to this release, [`ProductShippingPricingSection.tsx`](src/components/admin/products/form/ProductShippingPricingSection.tsx) rendered two separate full-width administration cards inside [`ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx):

1. **Door-to-Door Shipping Pricing (USD / Piece)**
2. **Sea Cargo Shipping Pricing (USD / Piece)**

Both panels duplicated nearly identical controls: a default USD/piece input, a searchable country selector (`SearchableCountryCombobox`), a country-specific USD/piece input, an Add button, an independent list of configured country overrides, and duplicate status/informational messaging. Configuring multi-channel country overrides forced administrators to repeatedly search and add the same destination country twice across two separated sections.

In addition, inspection of [`ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx) revealed that `shippingSeaCargoDefaultUsd` had been omitted from `getCurrentDraftData()`, `resumeDraft` draft restoration, and `hasUserEdited` / debounced autosave dependencies, and client-side shipping validation errors (such as an invalid `<= 0` Sea Cargo draft) needed to explicitly block submission instead of silently nulling saved defaults.

Meanwhile, backend inspection of [`ProductController.php`](backend/app/Http/Controllers/Api/V1/ProductController.php), [`ProductShippingPricingService.php`](backend/app/Services/Shipping/ProductShippingPricingService.php), [`ProductResource.php`](backend/app/Http/Resources/Api/V1/ProductResource.php), and [`ProductPackagingValidationService.php`](backend/app/Services/Catalog/ProductPackagingValidationService.php) confirmed that the Laravel API and `product_shipping_country_rates` table **already supported unified single-row storage** (`country_code`, `door_to_door_price_usd`, `sea_cargo_price_usd`, `fob_price_usd: null`), ISO-2 deduplication, independent channel validation, and independent channel clearing. Zero backend changes or database migrations were necessary.

---

## B. New UI design

Replaced the two separate cards in [`ProductShippingPricingSection.tsx`](src/components/admin/products/form/ProductShippingPricingSection.tsx) (`data-testid="admin-shipping-pricing-section"`) with one compact **SHIPPING PRICING** card retaining the header `FOB ALWAYS AVAILABLE` badge, FOB helper guidance (`FOB shipping is arranged by the buyer. AYC does not charge international shipping for FOB.`), and live `saveStatus` indicator (`Saving...`, `Saved`, `Unsaved changes`, `Save error`).

- **Unified default-rate inputs (`DEFAULT SHIPPING RATES`)**:
  - Places **Door-to-Door Courier** (`Aramex / UPS`, `#product-shipping-d2d-default`) and **Sea Cargo** (`Door-to-Door by Sea Cargo`, `#product-shipping-sea-cargo-default`) side-by-side on `md+` breakpoints and stacked on mobile (`< md`).
  - Both inputs occupy full card width (`256px` at `1440px`, `209px` at `1280px`, `207px` at `850px`, `372px` at `480px`, `267px` at `375px`), with `Clear` buttons (`#clear-d2d-default-btn`, `#clear-sea-cargo-default-btn`) placed cleanly on the label row alongside independent `Configured` / `Not configured` pills and strict validation (`>= 0` for Courier; strict `> 0` for Sea Cargo).
- **Combined country selector**:
  - Uses a single `SearchableCountryCombobox` excluding countries already present in `CONFIGURED COUNTRY RATES`, paired with side-by-side Courier (`#new-shipping-country-d2d`) and Sea Cargo (`#new-shipping-country-sea`) inputs and a single `+ Add country rates` button (`#add-shipping-country-rate-btn`), preventing duplicate country rows (`upsertUnifiedCountryRow` / `normalizeAndDeduplicateCountryRates`).
- **Courier and Sea Cargo country columns (`CONFIGURED COUNTRY RATES`)**:
  - Displays each country once alongside two separate pricing columns: **Door-to-Door Courier (USD/pc)** and **Sea Cargo (USD/pc)**.
  - Unconfigured cells explicitly indicate fallback state (`Uses default` when the channel's product default is configured, or `Unavailable` when neither override nor product default exists).
- **Editing and removal behavior**:
  - Inline `Edit` opens both channel inputs in the same row with independent `Clear Courier` and `Clear Sea Cargo` actions plus `Done` and `Cancel`. Clearing one channel preserves the other; clearing both flags validation instead of dropping state silently.
  - Clicking `Remove` reveals an explicit inline `Confirm` / `Cancel` step before deleting the country row (`Cancel` preserves the row; `Confirm` removes it cleanly).
- **Availability summary (`SHIPPING AVAILABILITY`)**:
  - Renders live per-channel status for `Door-to-Door Courier`, `Sea Cargo`, and `FOB: Always available`.
- **Responsive behavior**:
  - Desktop/tablet (`md+`: `1440px`, `1280px`, `850px`) renders side-by-side default panels, combined add-country inputs, and a structured multi-column `<table>`.
  - Mobile (`< md`: `480px`, `375px`) stacks the default cards vertically and switches `CONFIGURED COUNTRY RATES` to stacked per-country cards with zero section horizontal overflow (`secOverflow: 0`, `secCulprits: []`).

---

## C. Backend and database changes

- **Modified frontend files (committed in `4fc9eb56`)**:
  - [`src/components/admin/products/form/ProductShippingPricingSection.tsx`](src/components/admin/products/form/ProductShippingPricingSection.tsx) — unified admin shipping pricing UI and exported pure helpers (`normalizeAndDeduplicateCountryRates`, `parseChannelDraft`, `upsertUnifiedCountryRow`).
  - [`src/components/admin/products/form/ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx) — added `shippingSeaCargoDefaultUsd` draft serialization, draft restoration, autosave dependency tracking, `onShippingValidationChange` blocking, and `saveStatus` / `isSubmitting` / `saveError` props.
- **Test files created / updated (committed in `4fc9eb56`)**:
  - Created [`tests/unified-admin-shipping-pricing.test.ts`](tests/unified-admin-shipping-pricing.test.ts) and [`tests/unified-admin-shipping-pricing-e2e.test.ts`](tests/unified-admin-shipping-pricing-e2e.test.ts).
  - Updated superseded two-panel admin UI assertions in [`tests/sea-cargo-shipping-pricing.test.ts`](tests/sea-cargo-shipping-pricing.test.ts), [`tests/admin-shipping-country-combobox.test.ts`](tests/admin-shipping-country-combobox.test.ts), [`tests/product-specific-shipping-pricing.test.ts`](tests/product-specific-shipping-pricing.test.ts), [`tests/shipping-precision-conditional-availability.test.ts`](tests/shipping-precision-conditional-availability.test.ts), [`tests/fob-discuss-directly-simplification.test.ts`](tests/fob-discuss-directly-simplification.test.ts), and [`tests/browser-admin-shipping-country-combobox.test.ts`](tests/browser-admin-shipping-country-combobox.test.ts).
- **Backend files modified**: **None.** Existing [`ProductController.php`](backend/app/Http/Controllers/Api/V1/ProductController.php) (`normalizeShippingPricingInputs`, `extractValidatedCountryRates`, `syncCountryShippingRates`), [`ProductShippingPricingService.php`](backend/app/Services/Shipping/ProductShippingPricingService.php), [`ProductResource.php`](backend/app/Http/Resources/Api/V1/ProductResource.php), and [`ProductPackagingValidationService.php`](backend/app/Services/Catalog/ProductPackagingValidationService.php) were verified compatible without modification.
- **Database migrations**: **No database migration was required** and `--run-migrations` was omitted during deployment. Preflight verified `Database schema is up to date (no pending migrations)`.

---

## D. Business-rule preservation

- **Courier remains independent**: Courier default (`>= 0`) and country overrides remain stored strictly in `shipping_door_to_door_default_usd` and `product_shipping_country_rates.door_to_door_price_usd`. Editing or clearing Sea Cargo never clears or alters Courier rates.
- **Sea Cargo remains independent**: Sea Cargo default (`> 0`) and country overrides remain stored strictly in `shipping_sea_cargo_default_usd` and `product_shipping_country_rates.sea_cargo_price_usd`. Courier rates are never used as Sea Cargo fallback (`men-s-hoodies` continues showing Courier `$4.00 / pc` US, `$3.00 / pc` GB, `$0.40 / pc` IN with Sea Cargo `Unavailable`).
- **Country override priority remains unchanged**: Country-specific rates override product defaults on a per-channel basis.
- **Product default fallback remains unchanged**: When a country override has a `null` channel rate, resolution falls back only to that channel's product default (or `Unavailable` when unset).
- **FOB remains zero AYC shipping**: `fob_price_usd` remains `null`, `FOB` stays always selectable at `$0.00` AYC freight, and no international shipping charge is added.
- **Existing shipping prices remain intact**: Production read-only DB counts matched identically before and after rollout (`169` active products, `61` Door-to-Door defaults configured, `0` Sea Cargo defaults, `120` `product_shipping_country_rates` rows with `120` Door-to-Door rates and `0` synthetic Sea Cargo rows, `1` genuine order).

---

## E. Test results

All checks below ran after the final edit to [`ProductShippingPricingSection.tsx`](src/components/admin/products/form/ProductShippingPricingSection.tsx), [`ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx), and the shipping test suites:

| Category / Command | Result | Details |
|---|---|---|
| **TypeScript** (`npx tsc --noEmit`) | **0 errors** | Clean full-project typecheck |
| **ESLint** (targeted `npx eslint` on `ProductShippingPricingSection.tsx`, `ProductForm.tsx`, `unified-admin-shipping-pricing*.test.ts`) | **0 errors** | Clean error count (pre-existing warnings in `ProductForm.tsx`) |
| **Build** (`npm run build`) | **Passed (Exit 0)** | `71/71` routes built cleanly |
| **Component tests** (`npx tsx tests/unified-admin-shipping-pricing.test.ts`) | **5 passed, 0 failed** | Unified panel helpers, deduplication, independent clear/edit, responsive matrix checks |
| **Admin E2E tests** (`npx tsx tests/unified-admin-shipping-pricing-e2e.test.ts`) | **Passed (Exit 0)** | Real Chromium E2E: single panel verified, invalid `0` Sea Cargo blocked `PUT`, default & US/GB/DE add/edit/clear/Remove Cancel & Confirm, `PUT` persistence + reload verified, 5 viewports (`1440px`, `1280px`, `850px`, `480px`, `375px`) with `secOverflow: 0` |
| **Admin Combobox E2E** (`npx tsx tests/browser-admin-shipping-country-combobox.test.ts`) | **15 passed, 0 failed** | Real Chromium against `next start` (`1280x800` & `375x812`) |
| **Backend shipping tests** (`./vendor/bin/phpunit` across `tests/Feature/Shipping/`, `ProductBelowMoqReadinessAndShippingFeePendingTest.php`, `ShippingPricingPublishAndDraftResetTest.php`, `OrderShippingSnapshotTest.php`) | **61 passed, 0 failed** | `809` assertions; earlier `ProductFormRestructureInventorySeparationTest.php` had 3 known pre-existing fixture failures missing carton dimensions/weight |
| **Storefront & PDP E2E tests** (`sea-cargo-pdp-and-admin-e2e.test.ts`, `pdp-description-and-brand-carousel-e2e.test.ts`) | **Both passed (Exit 0)** | Real Chromium PDP, tiers, Courier/Sea Cargo/FOB, Cart, `CheckoutModal`, description & brand carousel |
| **Storefront & Shipping unit suites** | **Passed / 1 pre-existing fail** | `sea-cargo-shipping-pricing` (`7/7`), `admin-shipping-country-combobox` (`4/4`), `product-specific-shipping-pricing` (`6/6`), `fob-discuss-directly-simplification` (`4/4`), `admin-below-moq-readiness-and-shipping-fee-pending` (`7/7`), `pdp-description-and-brand-carousel` (`7/7`), `shipping-precision-conditional-availability` (`4 passed, 1 failed` — Test 5 passed; pre-existing Test 4 failure expects legacy `>FOB<` copy vs `FOB · Chattogram, Bangladesh`) |
| **Regression tests** (sorting & deploy guard) | **126 passed, 0 failed** | `product-serial-number-and-position-sorting` (`20/20`), `admin-storefront-featured-ordering-reconciliation` (`7/7`), `storefront-featured-products-ordering-cases` (`10/10`), `admin-drag-drop-reorder` (`14/14`), `deploy-production-script.test.mjs` (`75/75`) |

---

## F. GitHub synchronization

- **Branch**: `main`
- **Commit message**: `feat(admin): unify courier and sea cargo shipping pricing UI`
- **Commit SHA**: `4fc9eb56236a3441c6801e354a40f3ce14d9861a`
- **Scoped files committed (`10`)**: `ProductShippingPricingSection.tsx`, `ProductForm.tsx`, plus the 2 new and 6 updated shipping test files. Unrelated local working-tree modifications (`AdminPagination.tsx`, `ProductPricingSection.tsx`, untracked root reports) were excluded and preserved intact.
- **Remote synchronization status**: Clean fast-forward (`fcb151ed..4fc9eb56`) verified via `git ls-remote`:
  - `origin` (`https://github.com/ayaanclproject26-max/ayaan.git`): `refs/heads/main` -> `4fc9eb56236a3441c6801e354a40f3ce14d9861a`
  - `labib` (`https://github.com/labib-0/AYC.git`): `refs/heads/main` -> `4fc9eb56236a3441c6801e354a40f3ce14d9861a`

---

## G. Production deployment

- **Production server**: Hostinger VPS `srv2010990` (`/var/www/ayaan`), deployed via [`scripts/deploy-production.sh`](scripts/deploy-production.sh) (`--dry-run` preflight followed by `--execute`, checksum `24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`, zero migrations).
- **Deployment timestamp**: `2026-11-28 05:43:11 UTC` (`deployed_at: 20261128_054313`, completed `2026-11-28 05:45:56 UTC`).
- **Previous release SHA**: `fcb151edf8d6533ee9957fbc2fb95efa7b410f0c` (`release_20261128_051716_fcb151e`, retained on disk as `PREVIOUS_RELEASE`).
- **Current release SHA**: `4fc9eb56236a3441c6801e354a40f3ce14d9861a` (`release_20261128_054313_4fc9eb5`, `BUILD_ID: 7YAbfoXY3un1ur6VDjmKE`, `frontend_sha == backend_sha`).
- **Health checks**:
  - `https://ayaanclothing.com/api/v1/health`: HTTP `200 OK` (`status: "ok"`, `database: "ok"`, `cache: "ok"`, `queue: "ok"`, `commit_sha: "4fc9eb56236a3441c6801e354a40f3ce14d9861a"`).
  - Mandatory Release Gates `0/5` through `5/5` passed (`42/42` unique static JS/CSS chunks HTTP `200 OK`; `ayaan-customer` PID `2780586` & `ayaan-admin` PID `2780611` online under user `ayaan`).
- **Queue worker status**: Supervisor `ayaan-worker` PID `2780658` `RUNNING` on SHA `4fc9eb56236a3441c6801e354a40f3ce14d9861a` (gracefully handed over from prior PID `2779066` in `3s`).
- **Live admin & storefront verification**:
  - **Live Storefront (Read-Only Chrome)**:
    - `https://ayaanclothing.com/products/men-s-hoodies` (`1280px` & `375px`): Door-to-Door Courier shows `$4.00 / pc` (`US` default), `$3.00 / pc` (`GB` override), `$0.40 / pc` (`IN` override); Sea Cargo remains `Unavailable` (`aria-disabled="true"`); FOB selectable; `375px` `0px` horizontal overflow; zero console/page errors.
    - `https://ayaanclothing.com/products/girls-short-sleeve-t-shirt-01` (`1280px`): Preserved transparent gallery `.photo` (`rgba(0, 0, 0, 0)`, `borderTopWidth: 0px`), product description beneath gallery, Door-to-Door & Sea Cargo `Unavailable`, FOB checked, zero console/page errors.
  - **Live Admin Route & Bundle Parity (`https://ayaanclothing.com`)**:
    - Navigating to `https://ayaanclothing.com/ayc/products/87/edit` returned HTTP `200 OK`, enforced `ADMIN PORTAL ACCESS` authentication cleanly (`input[type="password"]`, zero console/page errors), and inspection of live served chunk `https://ayaanclothing.com/_next/static/chunks/0abymxt72h4lx.js` verified presence of `admin-shipping-pricing-section`, `DEFAULT SHIPPING RATES`, `CONFIGURED COUNTRY RATES`, and `SHIPPING AVAILABILITY`. Authenticated live mutations were intentionally not executed on production to respect admin authorization (Rule 12) and protect genuine business shipping data (Rules 1/5).

---

## H. Outstanding issues

1. **Authenticated Live Production Admin Editor Pass Not Executed**: Live `https://ayaanclothing.com/ayc/products/*/edit` requires interactive administrator login credentials (not provided, and admin auth must never be bypassed or mutated against live catalog data). Live deployment parity (`BUILD_ID: 7YAbfoXY3un1ur6VDjmKE`, served `0abymxt72h4lx.js` chunk markers) was verified in production, and full authenticated admin UI + PostgreSQL/Laravel persistence was verified locally in headless Chromium (`unified-admin-shipping-pricing-e2e.test.ts` and `browser-admin-shipping-country-combobox.test.ts`). An administrator should sign into `/ayc/products/*/edit` once after deployment to perform a visual confirmation with an active production session.
2. **Pre-Existing `375px` Document Overhang Outside Shipping Section**: At `375px` viewport on the admin Edit Product page, `ProductShippingPricingSection` itself has zero horizontal overflow (`secOverflow: 0`, `secCulprits: []`, `secRight: 359`), while a pre-existing `13px` document-level horizontal overflow originates from unmodified `src/components/admin/products/form/ProductDescriptionEditor.tsx:140`.
3. **Pre-Existing Failing Tests Outside Scope**:
   - `tests/shipping-precision-conditional-availability.test.ts`: Test 4 fails pre-existingly expecting `>FOB<` vs `FOB · Chattogram, Bangladesh` (Test 5 admin check passes).
   - `backend/tests/Feature/Catalog/ProductFormRestructureInventorySeparationTest.php`: 3 pre-existing fixture failures missing carton dimensions/weight.
4. **Pre-Existing Runtime Log Notices (Unchanged)**: Production `ayaan-customer` PM2 error log continues emitting Next.js's notice that `/api/v1/homepage` (`2,176,436` bytes) exceeds the 2 MB Next.js data-cache item limit, alongside Next.js's lockfile root notice between `/var/www/ayaan/package-lock.json` and release-local `package-lock.json`.

---

## I. Final status

Deployed with documented non-critical issues.
