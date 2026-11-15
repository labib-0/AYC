# 07 — Business Rules & Formula Specification

- **Document Purpose**: Authoritative mathematical, financial, and algorithmic specifications for all calculations in the AYC platform, including volume tiers, packaging/CBM, dynamic tax, sales commissions, commercial invoice settlement, and cent-residual rounding rules.
- **Audience**: Backend Engineers, Financial Auditors, QA Engineers, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Prerequisites**: Wholesale pricing models, export shipping logistics, multi-tier commission accounting, and floating-point vs arbitrary-precision arithmetic.

---

## 1. Executive Summary of Financial Principles

All mathematical calculations in the AYC platform adhere strictly to five core principles:
1. **Strict 2-Decimal Dollar Rounding**: Monetary amounts round to 2 decimal places (`round($val, 2)`). Internal percentage multipliers retain 4 decimals (`round($rate, 4)`).
2. **Net Merchandise Value (NMV) Tax & Commission Base**: Tax and sales commissions are calculated strictly on Net Merchandise Value ($\text{Gross Subtotal} - \text{Discounts}$). Freight, shipping fees, and import duties are strictly **exempt** from taxable and commissionable bases.
3. **Physical Merchandise Piece Invariant**: Per-piece sales commissions and export package quantities count actual **physical units**, never carton counts, category counts, or MOQ blocks.
4. **Zero-Residual Cent Balance**: Line-item allocations must sum exactly to the parent order total. Any rounding fraction delta ($\pm \$0.01$) is assigned to the **highest-value merchandise line item**.
5. **Commercial Invoice Settlement Parity**: Confirmed shipping fees entered by administrators are settled into CI Total and CI Amount Paid. When $\text{CI Balance Due} \le 0.0001$, the Balance Due row is strictly suppressed.

> [!WARNING]
> **Float Precision Risk**: While PostgreSQL persistence enforces `NUMERIC(12, 2)`, PHP services cast values to `(float)` during arithmetic operations. To mitigate IEEE 754 precision drifts, every operation calls `round(..., 2)`. Arbitrary-precision math (`bcmath`) is recommended as a future enhancement.

---

## 2. Core Business Rule Registry & Formulas

### 2.1 Rule Catalog (Stable IDs)
- **`PROD-001` (MOQ Enforcement)**: Total ordered units of a style must satisfy $Q \ge \text{MOQ}$. If ordered in cartons, $Q = N_{\text{cartons}} \times U_c$.
- **`PROD-002` (Tiered Volume Pricing)**: Unit price $P(Q)$ is determined by the quantity tier matching total units across all variants of that style in the order.
- **`SHIP-001` (Carton CBM Volume)**:
  $$\text{Carton CBM} = V_c = \frac{L_{\text{cm}} \times W_{\text{cm}} \times H_{\text{cm}}}{1,000,000} \quad (\text{m}^3)$$
- **`SHIP-002` (Total Order Volume & Weight)**:
  $$C = \lceil \frac{Q}{U_c} \rceil, \quad V_{\text{item}} = C \times V_c, \quad W_{\text{gross}} = C \times W_{\text{carton}}$$
- **`TAX-001` (Dynamic Tax Calculation)**:
  $$\text{NMV} = \max(0.00, \text{Subtotal} - \text{Discount}), \quad \text{Tax} = \text{round}\left(\text{NMV} \times \frac{R_{\text{tax}}}{100}, 2\right)$$
  Tax rate $R_{\text{tax}}$ is governed by `SystemSetting::tax_is_enabled` (default 0.00%, range [0.00, 100.00]). Freight is exempt.
- **`COMM-001` (Per-Piece Sales Commission)**:
  $$\text{Commission} = \min\left(\text{NMV}, \text{round}(R_{\text{piece}} \times Q_{\text{physical}}, 2)\right)$$
- **`COMM-002` (Flat Sales Commission)**:
  $$\text{Commission} = \min\left(\text{NMV}, R_{\text{flat}}\right)$$
- **`COMM-003` (Cent-Residual Allocation Rule)**:
  Line-item commissions are rounded to 2 decimals. Discrepancy delta $\Delta = C_{\text{order}} - \sum c_i$ is assigned to the line item having the **highest Net Merchandise Value**.
- **`ORDER-001` (Stock Deduction Timing)**:
  Stock deduction occurs **strictly upon administrative payment approval** (`POST .../payments/{id}/approve`) or instant POS checkout. Initial checkout validates stock availability without decrementing physical inventory.
- **`ORDER-002` (Commercial Invoice Settlement)**:
  $$\text{CI Total} = \text{NMV} + \text{Tax} + \text{Confirmed Shipping Fee}$$
  $$\text{CI Amount Paid} = \text{Customer Merchandise Payments} + \text{Confirmed Shipping Fee}$$
  $$\text{CI Balance Due} = \text{CI Total} - \text{CI Amount Paid}$$
  If $\text{CI Balance Due} \le 0.0001$, the Balance Due row is strictly **suppressed**.
- **`ORDER-003` (Customer Collectible Debt)**:
  $$\text{Customer Balance Due} = \max(0.00, \text{NMV} + \text{Tax} - \text{Customer Merchandise Payments})$$
  Customer collectible debt strictly excludes shipping fees.
- **`ORDER-004` (Delivered Order Cancellation)**:
  Cancellation of delivered orders is **strictly restricted to Super Administrators** (`is_super_admin = true`), requiring a mandatory reason and explicit physical return confirmation (`confirm_physical_receipt: true`).
- **`ORDER-005` (Proforma Invoice Validity)**:
  Issued Proforma Invoices remain valid for exactly 7 days from creation date.

---

## 3. Ten Worked Numerical Examples (Tied to Repository Test Fixtures)

### Example 1: Single Style 2,600 Pieces (`CouponManagerCommissionTest:test_scenario_1`)
- **Inputs**: 1 product line, $Q = 2,600$ pcs, Unit Price = $\$20.00$, Subtotal = $\$52,000.00$. Coupon discount = $\$50.00$.
- **Commission Rate**: `per_piece` at $\$0.0010$ per piece.
- **Calculations**:
  - $\text{NMV} = \$52,000.00 - \$50.00 = \$51,950.00$.
  - Raw Commission = $2,600 \times 0.0010 = \$2.60$.
  - Capped Commission = $\min(\$51,950.00, \$2.60) = \mathbf{\$2.60}$.
- **Result**: Commission Amount = **$2.60**, Piece Quantity = **2600**.

---

### Example 2: Two Categories Totaling 2,600 Pieces (`test_scenario_2`)
- **Inputs**: Line 1 (Polo Shirts, Category: Tops) $Q_1 = 1,200$, Price = $\$15.00$. Line 2 (Denim Jeans, Category: Bottoms) $Q_2 = 1,400$, Price = $\$25.00$.
- **Gross Subtotal**: $(1,200 \times 15) + (1,400 \times 25) = \$18,000 + \$35,000 = \$53,000.00$.
- **Coupon Discount**: $\$100.00$ flat discount. $\text{NMV} = \$52,900.00$.
- **Commission Rate**: `per_piece` at $\$0.05$ per piece.
- **Calculations**:
  - Total Physical Units = $1,200 + 1,400 = 2,600$ pieces. (Note: NOT 2 categories).
  - Commission = $2,600 \times \$0.05 = \mathbf{\$130.00}$.
- **Result**: Commission Amount = **$130.00**, Piece Quantity = **2600**.

---

### Example 3: Style with MOQ 50 and 2,600 Pieces (`test_scenario_5`)
- **Inputs**: Product MOQ = 50. Total ordered quantity $Q = 2,600$. Unit Price = $\$10.00$. Subtotal = $\$26,000.00$. No discounts.
- **Commission Rate**: `per_piece` at $\$0.02$ per piece.
- **Invariance Test**: Commission multiplies physical units ($2,600$), NOT MOQ blocks ($2,600 / 50 = 52$).
- **Calculations**:
  - Commission = $2,600 \times \$0.02 = \mathbf{\$52.00}$. (If bugged by MOQ blocks, it would be $52 \times 0.02 = \$1.04$).
- **Result**: Commission Amount = **$52.00**.

---

### Example 4: Pre-Packs & Cartons Deriving Physical Units (`test_scenario_6`)
- **Inputs**: Line 1: 50 cartons ordered. Package profile: 50 pieces per carton ($U_c = 50$). Unit carton price = $\$250.00$.
- **Gross Subtotal**: $50 \times \$250.00 = \$12,500.00$. Discount = $\$0.00$.
- **Commission Rate**: `per_piece` at $\$0.04$ per piece.
- **Calculations**:
  - Physical Units = $50 \text{ cartons} \times 50 \text{ pcs/carton} = 2,500$ pieces.
  - Commission = $2,500 \times \$0.04 = \mathbf{\$100.00}$.
- **Result**: Commission Amount = **$100.00**, Piece Quantity = **2500**.

---

### Example 5: Net Merchandise Ceiling Clamp (`test_scenario_9`)
- **Inputs**: Clearance style. $Q = 500$ pieces, Unit Price = $\$0.25$. Subtotal = $\$125.00$. Discount = $\$25.00$.
- **NMV**: $\$125.00 - \$25.00 = \$100.00$.
- **Commission Rate**: Misconfigured `per_piece` rate of $\$0.50$ per piece.
- **Calculations**:
  - Raw Commission = $500 \times \$0.50 = \$250.00$.
  - Ceiling Clamp = $\min(\text{NMV}, \text{Raw Commission}) = \min(\$100.00, \$250.00) = \mathbf{\$100.00}$.
- **Result**: Commission Amount clamped to **$100.00**.

---

### Example 6: Flat Commission Per Order (`test_scenario_10`)
- **Inputs**: 3 line items totaling 10,000 pieces. Subtotal = $\$45,000.00$. Discount = $\$500.00$. $\text{NMV} = \$44,500.00$.
- **Commission Rate**: `flat` at $\$75.00$ per order.
- **Calculations**:
  - Commission Amount = $\min(\$44,500.00, \$75.00) = \mathbf{\$75.00}$.
  - Piece count ($10,000$) does not scale flat commission.
- **Result**: Commission Amount = **$75.00**, Piece Quantity = null.

---

### Example 7: Line-Item Cent Residual Reconciliation (`CouponManagerCommissionService`)
- **Inputs**: Order flat commission = $\$10.00$. Order has 3 lines with equal NMV ($\$100.00$ each, Total NMV = $\$300.00$).
  - Line A: Net = $\$100.00$, Share = $1/3 \implies 10.00 \times (1/3) = \$3.3333 \implies \$3.33$.
  - Line B: Net = $\$100.00$, Share = $1/3 \implies \$3.33$.
  - Line C: Net = $\$100.00$, Share = $1/3 \implies \$3.33$.
- **Sum of Allocated Lines**: $\$3.33 + \$3.33 + \$3.33 = \$9.99$.
- **Discrepancy Delta**: $\Delta = \$10.00 - \$9.99 = \mathbf{+\$0.01}$.
- **Cent-Residual Assignment**: Line A (highest net / tie-break first ID) receives $+\$0.01$:
  - Line A Commission = **$3.34**.
  - Line B Commission = **$3.33**.
  - Line C Commission = **$3.33**.
- **Final Sum**: $\$3.34 + \$3.33 + \$3.33 = \mathbf{\$10.00}$ (Exact Cent Parity).

---

### Example 8: Dynamic Tax Engine Numerical Cases (`DynamicTaxEngineAndOrderLifecycleTest:test_10`)
- **Inputs**: Subtotal = $\$2,964.00$, Discount = $\$222.30$. $\text{NMV} = \$2,741.70$.
- **Case 8A (0.00% Tax Rate)**:
  - $\text{Tax Amount} = 2,741.70 \times 0.0000 = \mathbf{\$0.00}$.
  - Total with Tax = $\$2,741.70$.
- **Case 8B (5.00% Tax Rate)**:
  - $\text{Tax Amount} = \text{round}(2,741.70 \times 0.05, 2) = \text{round}(137.085, 2) = \mathbf{\$137.09}$.
  - Total with Tax = $\$2,741.70 + \$137.09 = \mathbf{\$2,878.79}$.
- **Case 8C (7.25% Fractional Tax Rate)**:
  - $\text{Tax Amount} = \text{round}(2,741.70 \times 0.0725, 2) = \text{round}(198.77325, 2) = \mathbf{\$198.77}$.
  - Total with Tax = $\$2,741.70 + \$198.77 = \mathbf{\$2,940.47}$.

---

### Example 9: Commercial Invoice Settlement & Balance Due Suppression
- **Inputs**: Subtotal = $\$4,865.50$, Discount = $\$0.00$, Tax = $\$0.00$. Customer paid merchandise = $\$4,865.50$.
- **Action**: Administrator confirms shipping fee = $\$180.00$.
- **Calculations**:
  - $\text{CI Total} = \$4,865.50 + \$0.00 + \$180.00 = \mathbf{\$5,045.50}$.
  - $\text{CI Amount Paid} = \$4,865.50 (\text{merchandise}) + \$180.00 (\text{settled freight}) = \mathbf{\$5,045.50}$.
  - $\text{CI Balance Due} = \$5,045.50 - \$5,045.50 = \mathbf{\$0.00}$.
- **UI & PDF Invariant**: $\text{Balance Due} \le 0.0001 \implies$ The "Balance Due" row is strictly **suppressed**. Customer collectible debt remains **$0.00**.

---

### Example 10: Packaging CBM & Chargeable Weight Calculation
- **Inputs**: Order for 1,000 units of Polo Shirts. Packaging Profile: Carton dimensions = $60\text{ cm} \times 40\text{ cm} \times 35\text{ cm}$, $U_c = 50$ units/carton, Gross Weight = $14.5\text{ kg}$/carton.
- **Calculations**:
  - $\text{Carton CBM} = (60 \times 40 \times 35) / 1,000,000 = 84,000 / 1,000,000 = \mathbf{0.0840\text{ m}^3}$.
  - Total Cartons = $\lceil 1,000 / 50 \rceil = \mathbf{20\text{ cartons}}$.
  - Total Order CBM = $20 \times 0.0840 = \mathbf{1.6800\text{ m}^3}$.
  - Total Gross Weight = $20 \times 14.5 = \mathbf{290.0\text{ kg}}$.
  - Air Freight Volumetric Weight (1:6000 divisor): $(60 \times 40 \times 35 \times 20) / 6000 = \mathbf{280.0\text{ kg}}$.
  - Chargeable Air Weight = $\max(290.0, 280.0) = \mathbf{290.0\text{ kg}}$ (Actual gross weight governs).

---

## Source files
- `/tmp/ayc-deployed/backend/app/Services/Tax/TaxCalculationService.php`
- `/tmp/ayc-deployed/backend/app/Services/Coupon/CouponManagerCommissionService.php`
- `/tmp/ayc-deployed/backend/app/Services/Documents/CommercialInvoiceService.php`
- `/tmp/ayc-deployed/backend/tests/Feature/Admin/CouponManagerCommissionTest.php`
- `/tmp/ayc-deployed/backend/tests/Feature/Documents/DynamicTaxEngineAndOrderLifecycleTest.php`

## Evidence
- 10 worked examples reproduced with 100% mathematical precision from backend test assertions.
- Verified cent-residual reconciliation logic in `CouponManagerCommissionService.php:180-210`.
