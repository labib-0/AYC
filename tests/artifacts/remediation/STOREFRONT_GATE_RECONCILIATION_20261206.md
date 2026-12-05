# Storefront regression gate reconciliation — 2026-12-06

Baseline reviewed: `development@05cb65aceff3317ea1b93cd5ebc49521db89b3ec`.

## Changes and observed verification

- `npm test` now completes with **53/53 current storefront suites passing** and **contract fixtures passing** (TypeScript and ESLint). The local Laravel/PostgreSQL/Redis integration section correctly reports **BLOCKED** because no local API daemon is running. This is not an integration pass; the separate required real-daemon E2E job remains unchanged.
- Eleven overlapping tests for superseded PDP markup, demo catalog data, and the retired warehouse form remain preserved unchanged. The runner prints their replacement mappings explicitly. The suite count changed from 59 to 53: eleven historical entries were replaced by five current suites, including three existing suites and two new suites.
- The runner now uses the pinned local TSX loader, passes its resolved API target to every suite, does not count blocked suites as passed, and fails when `REQUIRE_SERVERS=true` and integration did not pass. A nonzero child exit cannot be hidden by an earlier BLOCKED marker. Ten Node regression cases verify these behaviors.
- Both GitHub workflows now execute `npm test` in frontend validation, alongside their existing typecheck, lint, build, backend and browser gates. The frontend-only step pins its API target to loopback and explicitly permits the separately reported offline integration state.
- Fixed a real PI preview discrepancy: missing validity now displays **7 calendar days**, replacing the incorrect 30-day fallback. Rendering tests verify the fallback, preserve a supplied expiry, and validate numeric API strings in PI/CI summaries.
- Reconciled current brand fetching, checkout conversion ordering, footer/MOQ wording, optional signup navigation, and compressed PDF assertions. Brand tests use controlled API responses and verify parameters/order/pagination instead of depending on removed demo stock. Clipboard tests use descriptor-safe globals and await real test completion.
- Targeted ESLint checks completed with zero errors. Full-project typecheck/build/backend/E2E must be judged from the candidate commit's CI run; this local review used a partial exact-commit source checkout.

## Preserved historical suites and current coverage

| Historical suite (unchanged) | Current replacement coverage |
| --- | --- |
| `shop-by-brand-and-banner.test.ts` | `storefront-featured-api-contract.test.ts` verifies authoritative filtering/pagination/empty results; `strict-landing-page-pagination.test.ts` retains UI pagination checks. |
| `size-colour-specifications-and-package-assortment.test.ts` | `pdp-description-and-brand-carousel.test.ts` renders authentic specifications; `pdp-current-commerce-contract.test.ts` checks sanitization, positive matrix totals and visibility. |
| `simplify-product-detail-price-header.test.ts` | Current PDP header/card structure plus real tier-price evaluation in `pdp-current-commerce-contract.test.ts` and `product-pricing-engine-and-tier-consistency.test.ts`. |
| `product-detail-refinement.test.ts` | Current quantity/MOQ/full-stock/assortment contracts and `lowest-customer-unit-price.test.ts`. |
| `product-detail-simplified-commerce-and-logistics.test.ts` | Current per-piece courier/sea country overrides, availability and payable totals, with zero added FOB freight. |
| `product-detail-ui-hierarchy.test.ts` | Current tier cards, purchase controls and action wiring; rendered description/specification/same-brand components. |
| `product-gallery-4-5-size-and-overlays.test.ts` | Current 4:5 CSS, fullscreen body portal, dynamic viewport and pointer-cancellation contracts; existing media-security tests in `stf-phase-ef-refinements.test.ts`. |
| `dynamic-product-specification-boxes.test.ts` | Current `ProductDescriptionSection` rendering, authentic field gating and safe formatted content in `pdp-description-and-brand-carousel.test.ts`. |
| `header-full-stock-replacement.test.ts` | Exact authoritative full-stock quantity, current stock/MOQ description rendering and tier calculations. |
| `compact-inventory-ui.test.ts` | Current single-pool form contract: permission-gated initial stock, create-only initial-stock payload and current pricing-section control. |
| `storefront-pdp-and-pricing-refinement.test.ts` | Current corrupt-record filtering, pre-order controls, exact full-stock pricing, primary CTA and subordinate description actions. |

These unit/source contracts complement browser verification. They do not certify physical iPhone gestures, production deployment, or database migrations.

## Preserved behavior and limits

No checkout email-verification middleware was attached, no warehouse endpoints were restored, and no retired UI components were reintroduced. The documents supplied for review were stale about warehouse service requests: the inspected development snapshot already avoids both retired endpoints.

The tests continue to require USD pricing, no fallback to internal cost prices, MOQ rules with an exact full-stock exception, independent shipping rates, and seven-day PI validity. Infrastructure rollout and the final candidate's full CI results are tracked separately by the release review.
