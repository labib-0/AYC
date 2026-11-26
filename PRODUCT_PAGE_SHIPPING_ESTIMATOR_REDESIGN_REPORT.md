# Product Page Shipping & Price Estimate Redesign & Subtotal Hierarchy Report

**Repository:** `ayaanclproject26-max/ayaan` (`main`)
**Live Domain:** `https://ayaanclothing.com`
**Modified Files:**
- `src/components/product/CommerceSummary.tsx`
- `src/components/product/ProductShippingEstimator.tsx`
- `tests/product-detail-simplified-commerce-and-logistics.test.ts`
- `tests/product-page-shipping-estimator-redesign.test.ts`
- `PRODUCT_PAGE_SHIPPING_ESTIMATOR_REDESIGN_REPORT.md`

---

## 1. Final Pricing & Total Hierarchy Refinement

### A. Top Amount (`src/components/product/CommerceSummary.tsx`)
- Renamed label **`Est. Total`** -> **`PRODUCT SUBTOTAL`** (`data-testid="pdp-product-subtotal"`).
- Represents **Selected Quantity × Applicable Product Unit Price** (cost before shipping, e.g., `$64.00` for `32 pcs × $2.00`).
- Adjusted typography to remain intentionally understated beneath Order Quantity: slightly smaller sizing (`text-base sm:text-lg`), medium font weight (`font-medium`), and neutral foreground tone (`text-foreground/90`) while preserving the active pricing tier badge (`Standard Tier` / `Bulk Tier` / `Full Stock Tier`) and responsive wrapping (`flex-wrap`).

### B. Bottom Amount (`src/components/product/ProductShippingEstimator.tsx`)
- Kept compact **SHIPPING & PRICE ESTIMATE** layout (`Package Volume` | `Gross Weight` | `Shipping Cost`, `Product Price / Piece`, `Shipping / Piece`, divider -> `Estimated Unit Price`) with `/kg` rate, calculation equations, country selector, and PDP shipping-method radio buttons omitted.
- Renamed **`ESTIMATED TOTAL`** -> **`ESTIMATED TOTAL WITH SHIPPING`** (`data-testid="pdp-estimated-total-with-shipping"`).
- Added concise supporting caption immediately underneath: **`Product subtotal + shipping cost`** (`data-testid="pdp-estimated-total-caption"`, secondary muted styling).
- Styled as the dominant monetary figure on the product page (`text-xl sm:text-2xl font-black font-mono text-primary tabular-nums text-right`) with responsive alignment (`min-w-0` label + `shrink-0` amount).

### C. Three-Level Customer Hierarchy
1. **Level 1 — `PRODUCT SUBTOTAL`** (`$64.00`): Neutral medium typography next to Order Quantity.
2. **Level 2 — `Shipping Cost`** (`$44.48`): Highlighted in the 3-metric packaging summary inside `SHIPPING & PRICE ESTIMATE`.
3. **Level 3 — `ESTIMATED TOTAL WITH SHIPPING`** (`$108.48` + `Product subtotal + shipping cost`): Prominent brand-accent figure (`text-primary`).

---

## 2. Preserved Business Logic & Checkout Controls

- **Zero Calculation Modifications:** `calculateProductPackagingSummary()`, `calculateWeightBasedShipping()`, backend `WeightBasedShippingService`, Admin `$12/kg` rate configuration, MOQ rules, hidden unconfigured `Bulk` tiers (`resolveStorefrontPricingTiers()`), and dynamic quantity/tier recalculations remain untouched with zero duplicate shipping charges.
- **Checkout Options Intact:** `CheckoutModal` continues offering strictly **`DOOR TO DOOR`** (`Aramex / UPS`) and **`DISCUSS DIRECTLY`**.

---

## 3. Pre-Release Verification Summary

- Frontend redesign, hierarchy, calculation, and checkout regression suites executed via `npx tsx --no-cache` and `node --test tests/deploy-production-script.test.mjs`, TypeScript (`npx tsc --noEmit`), ESLint, and Next.js production build (`npm run build`).
- Production VPS release executed via `scripts/deploy-production.sh --execute` following PostgreSQL backup and `--dry-run` preflight validation.

---

## Update — Product Subtotal Typography Strengthened (PR #56)

**Date:** 2026-11-26

**Change:** `CommerceSummary.tsx` — `PRODUCT SUBTOTAL` label and amount (`$XX.XX`) weights promoted from `font-medium` → `font-semibold`.

| Element | Before | After |
|---|---|---|
| `PRODUCT SUBTOTAL` label | `font-medium` | `font-semibold` |
| Amount (`$XX.XX`) | `font-medium` | `font-semibold` |
| Font sizes | unchanged | unchanged |
| Colors | unchanged | unchanged |
| Spacing / layout | unchanged | unchanged |
| Active tier badge | unchanged | unchanged |

**Visual hierarchy preserved:** `ESTIMATED TOTAL WITH SHIPPING` retains `font-black` in `ProductShippingEstimator.tsx`, keeping the shipping-inclusive total as the dominant visual anchor. `font-semibold` on the subtotal provides intentional, consistent weight without competing.

**Tests updated:** `tests/product-page-shipping-estimator-redesign.test.ts` line 65 assertion updated `font-medium` → `font-semibold`.
