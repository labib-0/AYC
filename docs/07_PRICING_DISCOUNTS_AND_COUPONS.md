# 07 — Pricing, Discounts & Coupons

## 1. Dual Independent Architecture: Customer Discounts vs Manager Commissions

The AYAAN CLOTHING coupon system manages two completely independent financial mechanisms within a single coupon record:

```mermaid
flowchart TD
    subgraph CouponRecord["Promotional Coupon Record (coupons table)"]
        CouponCode["Coupon Code: GLOBAL2026<br/>Status: Active | Validity: 2026-11-01 to 2026-12-31"]
        
        subgraph CustomerDiscount["System 1: Customer Discount (Buyer Facing)"]
            CustType["Discount Type: Percentage (%) or Flat ($)"]
            CustValue["Discount Value (e.g., 10% or $50.00)"]
            CustRules["Rules: min_spend, max_discount, usage_limit"]
        end

        subgraph ManagerCommission["System 2: Manager Commission (Internal Staff Facing)"]
            MgrType["Commission Type: Flat Order or Per-Piece"]
            MgrValue["Commission Value (e.g., $100 flat or $2.50/pc)"]
            MgrBinding["Assigned Sales Manager (coupon_admin_bindings)"]
        end
    end

    subgraph OrderExecution["Wholesale Checkout Execution"]
        Subtotal["Gross Merchandise Subtotal"]
        DeductDiscount["Deduct Customer Discount<br/>-> Net Merchandise Subtotal"]
        CalcCommission["Calculate Manager Earning<br/>(Capped at Net Merchandise Subtotal)"]
    end

    CustomerDiscount --> DeductDiscount
    ManagerCommission --> CalcCommission
    Subtotal --> DeductDiscount --> CalcCommission
```

> [!IMPORTANT]
> **Cardinal Separation Rule**: Customer discounts and manager commissions never influence each other's configuration. Modifying or selecting a manager commission type never alters customer discount calculations, and customer discount options (Percentage and Flat) remain permanently available to buyers.

---

## 2. Customer Coupon Discount Engine

### 2.1 Discount Calculation Types
Wholesale buyers applying an active coupon receive price reductions via two methods:
1. **Percentage (%) Discount**:
   $$\text{discount} = \min\left(\frac{\text{subtotal} \times \text{discount\_value}}{100}, \text{max\_discount}\right)$$
   - Reductions are bounded by the optional `max_discount` ceiling to protect profit margins on massive container-volume orders.
2. **Flat Dollar Amount ($) Discount**:
   $$\text{discount} = \min(\text{discount\_value}, \text{subtotal})$$
   - Deducted once from the gross merchandise subtotal. Cannot exceed the order subtotal.

### 2.2 Customer Eligibility & Validation Rules
Coupons must satisfy seven validation constraints in `CouponValidationService`:
- **Active State**: `coupons.is_active === true`.
- **Date Window**: `NOW() >= starts_at` and `NOW() <= expires_at`.
- **Global Usage Limit**: If `usage_limit !== null`, `used_count < usage_limit`.
- **Minimum Spend**: Order merchandise subtotal must meet or exceed `coupons.min_spend`.
- **Single Coupon Rule**: Only one promotional coupon may be applied per checkout order.
- **Excluded Fees**: Freight, export handling fees, and taxes are strictly excluded from coupon discount calculations.

---

## 3. Manager Commission System (Refined Engine)

The internal manager commission engine incentivizes Sales Managers and account executives who facilitate wholesale orders. Following the PR #23 refinement, new coupons strictly support **exactly two commission methods**.

```mermaid
graph TD
    OrderItems["Qualifying Wholesale Order Items"]
    
    subgraph FlatMethod["Method 1: Flat Commission per Order"]
        FlatConfig["Configured: $100.00 Flat"]
        FlatCalc["Earn $100.00 once<br/>(Regardless of 1 piece or 500 pieces)"]
    end

    subgraph PerPieceMethod["Method 2: Per-Piece Commission"]
        PieceConfig["Configured: $2.50 per piece"]
        PieceCount["Total Pieces = Shirt A (10) + Pants B (20) = 30 pcs"]
        PieceCalc["Commission = 30 pcs × $2.50 = $75.00"]
    end

    subgraph NetCeiling["Net Merchandise Safety Ceiling"]
        NetMax["Max Commission = Subtotal - Customer Discounts"]
    end

    OrderItems --> FlatCalc
    OrderItems --> PieceCount --> PieceCalc
    FlatCalc --> NetMax
    PieceCalc --> NetMax
```

### 3.1 Method 1: Flat Commission per Order
- **Definition**: A fixed dollar amount credited once for each qualifying completed order using the coupon.
- **Formula**:
  $$\text{commission} = \min(\text{configured\_amount}, \text{net\_merchandise})$$
- **Piece Independence**: Whether an order contains 1 piece, 50 pieces, or 500 pieces, the manager receives the configured amount once.

### 3.2 Method 2: Per-Piece Commission
- **Definition**: A fixed dollar rate multiplied strictly by the **total quantity of all physical merchandise pieces** across all product categories, styles, SKUs, sizes, colors, and variants in the qualifying order.
- **Formula**:
  $$\text{total\_merchandise\_pieces} = \sum_{i=1}^{n} \text{actual\_physical\_pieces}_i$$
  $$\text{manager\_commission} = \min(\text{configured\_per\_piece\_rate} \times \text{total\_merchandise\_pieces}, \text{net\_merchandise})$$
- **Fractional Rate Support & Storage Precision**: The system supports fractional decimal per-piece rates (e.g., `$0.001` or 1 mill per physical piece) using 4 decimal places in database storage (`decimal(14, 4)`) and Eloquent model casting (`decimal:4`). Commission amounts are rounded to standard 2-decimal currency after piece multiplication.
- **Concrete Example**:
  - Customer orders 1,500 pieces of T-Shirts (Category 1) and 1,100 pieces of Cargo Pants (Category 2).
  - Total physical pieces: $1,500 + 1,100 = 2,600\text{ pieces}$.
  - Configured per-piece commission rate: $\$0.001\text{ / piece}$.
  - Calculated manager commission: $2,600 \times \$0.001 = \$2.60$.
- **Strict Invariants (What Is NEVER Counted or Divided)**:
  - **Category Counts**: Distinct categories ($2$) are NEVER multiplied by the rate (which would erroneously produce $\$0.002$).
  - **Distinct Product IDs**: Distinct styles ($2$) are NEVER treated as multipliers.
  - **Line Items**: Distinct order lines ($2$) are NEVER counted as pieces.
  - **Carton / Prepack Bundles**: Carton counts (e.g., $10\text{ cartons}$) are derived into physical pieces ($10 \times 260 = 2,600\text{ pcs}$), never multiplied bare.
  - **MOQ Bundles**: Minimum Order Quantities (e.g. $\text{MOQ}=50$) are wholesale gates, NEVER commission divisors. The calculation NEVER divides pieces by MOQ ($2,600 / 50 = 52\text{ bundles} \times \$0.001 = \$0.052$).
- **Excluded Charges**: Shipping fees, freight charges, delivery surcharges, and taxes are strictly excluded from merchandise piece calculations. Only physical apparel units are counted.

### 3.3 Net Merchandise Safety Ceiling
To prevent negative gross margins on heavily discounted clearance sales:
$$\text{Net Merchandise} = \text{subtotal} - \text{customer\_discounts}$$
$$\text{Final Manager Commission} = \min(\text{calculated\_commission}, \text{Net Merchandise})$$
Under no circumstances can manager commission exceed the net merchandise proceeds of the transaction.

---

## 4. Legacy Percentage Commission Conversion Safeguards

Prior to the PR #23 refinement, coupons supported an obsolete percentage-based manager commission. To safeguard financial integrity and prevent data corruption:

### 4.1 Read-Only Legacy Display
When opening an existing legacy percentage coupon in the admin modal:
- The old rate is displayed as read-only (e.g., `Legacy Percentage: 15% (Read-only)`).
- A warning banner alerts the administrator: *"Percentage-based manager commission is deprecated. Please convert this coupon to Flat Commission per Order or Per-Piece Commission."*

### 4.2 Zero Auto-Conversion / Zero Guessing Invariant
> [!IMPORTANT]
> The system must NEVER automatically convert, carry over, or guess a new monetary amount from an old percentage rate (e.g., reinterpreting `20%` as `$20.00 flat` or `$20.00/pc` is strictly forbidden).

### 4.3 Mandatory Manual Entry & HTTP 422 Rejection
1. Selecting either `Flat Commission per Order` or `Per-Piece Commission` immediately clears the monetary input (`setManagerCommissionValue("")`).
2. The administrator must explicitly type a new positive monetary amount.
3. Backend validation in `CouponController::update()` verifies:
   - `manager_commission_type` in `['flat', 'per_piece']`.
   - `manager_commission_value` is explicitly provided, non-empty, and strictly positive (`gt:0`).
4. Any attempt to convert a legacy coupon with an empty, zero, or negative value is rejected with **HTTP 422 Unprocessable Entity**.

### 4.4 Preservation of Historical Snapshots
Historical orders booked under legacy percentage coupons are **never recalculated**. Their existing snapshots in `orders` remain 100% immutable and intact for historical auditing.

---

## 5. Order Commission Snapshots & Database Schema

Every commercial wholesale order snapshots the complete state of the coupon and assigned manager at the exact moment of order placement.

#### Snapshot Fields in `orders` Table:
- **`coupon_id`**: FK reference to `coupons(id)`.
- **`coupon_code`**: Alphanumeric code redeemed.
- **`coupon_manager_id`**: Assigned Sales Manager user ID.
- **`coupon_manager_name`**: Manager full name at time of order.
- **`coupon_manager_email`**: Manager email at time of order.
- **`coupon_manager_commission_type`**: `'flat'` or `'per_piece'`.
- **`coupon_manager_commission_value`**: Rate snapshot ($ flat or $/pc).
- **`coupon_manager_commission_piece_quantity`**: Total merchandise pieces in the order (added in migration `2026_11_09_000001`).
- **`coupon_manager_commission_amount`**: Final calculated commission credited to the manager.

---

## 6. Dashboard & Reporting Specifications

### 6.1 Sales Manager Portal (`/ayc/coupon-sales`)
- **Scoped Visibility**: Sales Managers can strictly view orders, customers, and earnings generated by coupons they currently own.
- **Earning Display Breakdown**:
  - Flat orders: Displayed as `$100.00 flat`.
  - Per-piece orders: Displayed as `$15.00 / pc` with total pieces badge (e.g., `4 pieces`).
- **Order Detail Drawer (`CouponSalesOrderDetailDrawer.tsx`)**: Renders the complete mathematical formula:
  - `Per piece: $10.00 × 6 pieces = $60.00`
  - `Flat per order: $100.00`

### 6.2 Super Admin Overview (`SuperAdminCouponsOverviewTable.tsx`)
- Displays all platform coupons with assigned manager identities, active rates, total qualifying orders, and cumulative commission liabilities.
- Highlights unassigned coupons in amber requiring manager attribution.
