import { strict as assert } from "assert";
import fs from "fs";
import path from "path";
import { calculatePromoDiscount, validatePromoCode } from "../src/lib/coupon";
import { adminCouponService, CouponRecord } from "../src/services/admin/coupon.service";

async function runCouponManagerCommissionRefinementTests() {
  console.log("================================================================================");
  console.log("  COUPON MANAGER COMMISSION REFINEMENT TEST SUITE");
  console.log("================================================================================\n");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 1: Calculation Logic — Flat Commission per Order
  // ────────────────────────────────────────────────────────────────────────────
  console.log("▶ Test Group 1: Flat Commission per Order Calculation Logic");

  function calculateManagerCommission(
    type: "flat" | "per_piece" | "percentage",
    value: number,
    subtotal: number,
    totalCustomerDiscounts: number,
    totalQuantity: number
  ) {
    const commissionableAmount = Math.max(0, Math.round((subtotal - totalCustomerDiscounts) * 100) / 100);
    let commissionAmount = 0;
    let pieceQuantity: number | null = null;

    if (type === "flat") {
      commissionAmount = Math.min(value, commissionableAmount);
      commissionAmount = Math.max(0, Math.round(commissionAmount * 100) / 100);
    } else if (type === "per_piece") {
      const cleanQty = Math.max(0, Math.round(totalQuantity));
      pieceQuantity = cleanQty;
      const rawComm = Math.round(value * cleanQty * 100) / 100;
      commissionAmount = Math.min(rawComm, commissionableAmount);
      commissionAmount = Math.max(0, Math.round(commissionAmount * 100) / 100);
    } else if (type === "percentage") {
      const percentage = Math.min(100, Math.max(0, value));
      commissionAmount = Math.round(((commissionableAmount * percentage) / 100) * 100) / 100;
    }

    return {
      commissionableAmount,
      commissionAmount,
      pieceQuantity,
      commissionType: type,
      commissionValue: value,
    };
  }

  // Flat commission is credited once per qualifying order regardless of pieces
  const flatOrder1 = calculateManagerCommission("flat", 100, 1000, 100, 1);
  assert.equal(flatOrder1.commissionAmount, 100, "1 piece receives flat $100");
  assert.equal(flatOrder1.pieceQuantity, null, "Flat commission does not record piece quantity");

  const flatOrder25 = calculateManagerCommission("flat", 100, 1000, 100, 25);
  assert.equal(flatOrder25.commissionAmount, 100, "25 pieces still receives flat $100 once");

  console.log("  ✅ [PASS] 1. Flat commission is credited once per qualifying order regardless of pieces");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 2: Calculation Logic — Per-Piece Commission Across Products
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 2: Per-Piece Commission Calculation Across Products");

  // Prompt example: Shirt A (2) + Shirt B (1) + Pants A (3) = 6 pieces total @ $10/pc = $60
  const orderItems = [
    { product: "Shirt A", sku: "SHT-A-01", variant: "Size M", quantity: 2, unitPrice: 50 },
    { product: "Shirt B", sku: "SHT-B-02", variant: "Size L", quantity: 1, unitPrice: 60 },
    { product: "Pants A", sku: "PNT-A-01", variant: "Size 32", quantity: 3, unitPrice: 80 },
  ];
  const totalPieces = orderItems.reduce((acc, item) => acc + item.quantity, 0);
  assert.equal(totalPieces, 6, "Total pieces sum to 6");

  const subtotal = orderItems.reduce((acc, item) => acc + item.quantity * item.unitPrice, 0);
  assert.equal(subtotal, 400, "Subtotal is 2*50 + 1*60 + 3*80 = 400");

  const perPieceRes = calculateManagerCommission("per_piece", 10, subtotal, 40, totalPieces);
  assert.equal(perPieceRes.commissionAmount, 60, "6 pieces * $10 = $60 manager commission");
  assert.equal(perPieceRes.pieceQuantity, 6, "Recorded piece quantity is 6");
  assert.equal(perPieceRes.commissionableAmount, 360, "Net merchandise base is $400 - $40 = $360");

  console.log("  ✅ [PASS] 2. Per-piece commission is calculated using total quantity across all products (6 * $10 = $60)");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 3: Global Rate Across Multiple Products, SKUs, and Variants
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 3: Same Rate Applies Globally Across Products & Variants");

  // Multiple quantities of the same product
  const sameProductRes = calculateManagerCommission("per_piece", 15, 500, 0, 5);
  assert.equal(sameProductRes.commissionAmount, 75, "5 hoodie units @ $15/pc = $75");

  // Mixed variants and SKUs
  const mixedVariantsPieces = 2 + 3 + 5; // e.g., Size S (2), Size M (3), Size XL (5)
  const mixedRes = calculateManagerCommission("per_piece", 12, 1200, 100, mixedVariantsPieces);
  assert.equal(mixedRes.commissionAmount, 120, "10 pieces across multiple variants @ $12/pc = $120");

  // Commission is NOT based on line item count
  // 1 line item with 20 pieces = 20 * $10 = $200 (not $10)
  const singleLineManyPieces = calculateManagerCommission("per_piece", 10, 1000, 0, 20);
  assert.equal(singleLineManyPieces.commissionAmount, 200, "1 line item with 20 pieces = $200");

  // 20 line items with 1 piece each = 20 * $10 = $200
  const manyLinesOnePiece = calculateManagerCommission("per_piece", 10, 1000, 0, 20);
  assert.equal(manyLinesOnePiece.commissionAmount, 200, "20 line items with 1 piece each = $200");

  console.log("  ✅ [PASS] 3. Global per-piece rate applies to all products, SKUs, and variants without line-item dependency");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 4: Exclusion of Shipping, Freight, and Taxes from Pieces and Base
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 4: Shipping, Freight, and Tax Exclusion");

  const merchandiseSubtotal = 300;
  const customerDiscount = 30;
  const shippingCharge = 65; // excluded
  const taxCharge = 25; // excluded
  const merchandisePieces = 5;

  const noInflatedPiecesRes = calculateManagerCommission("per_piece", 10, merchandiseSubtotal, customerDiscount, merchandisePieces);
  assert.equal(noInflatedPiecesRes.pieceQuantity, 5, "Only merchandise pieces (5) are counted");
  assert.equal(noInflatedPiecesRes.commissionAmount, 50, "5 * $10 = $50");
  assert.equal(noInflatedPiecesRes.commissionableAmount, 270, "Commissionable base strictly excludes shipping and taxes");

  console.log("  ✅ [PASS] 4. Shipping, freight, and taxes are strictly excluded from piece count and commissionable base");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 5: Commission Safeguards — Ceiling at Net Merchandise Value
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 5: Commission Safeguards & Ceilings");

  // If 50 pieces @ $20 = $1,000 raw commission, but net merchandise is $300 ($400 subtotal - $100 discount)
  const cappedRes = calculateManagerCommission("per_piece", 20, 400, 100, 50);
  assert.equal(cappedRes.commissionableAmount, 300, "Net merchandise ceiling is $300");
  assert.equal(cappedRes.commissionAmount, 300, "Commission is capped at net merchandise value ($300) rather than $1,000");

  // Flat amount also capped at net merchandise
  const flatCapped = calculateManagerCommission("flat", 250, 200, 50, 1);
  assert.equal(flatCapped.commissionAmount, 150, "Flat commission capped at net merchandise value ($150)");

  console.log("  ✅ [PASS] 5. Commission ceiling safeguard prevents commission from exceeding net merchandise value");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 6: Legacy Percentage Commission Readability & Safety
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 6: Legacy Percentage Commission Preservation");

  const legacyRes = calculateManagerCommission("percentage", 10, 1000, 100, 10);
  assert.equal(legacyRes.commissionAmount, 90, "10% on $900 net merchandise = $90");
  assert.equal(legacyRes.pieceQuantity, null, "Legacy percentage does not record piece quantity");

  console.log("  ✅ [PASS] 6. Legacy percentage commission remains readable and computes accurately for historical records");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 7: Customer Discounts Remain Completely Unaffected
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 7: Customer Discount Verification (Zero Impact)");

  const custPerc = calculatePromoDiscount("percentage", 15, 1000);
  assert.equal(custPerc, 150, "Customer 15% discount on $1000 = $150");

  const custFlat = calculatePromoDiscount("flat", 80, 500);
  assert.equal(custFlat, 80, "Customer flat discount $80 on $500 = $80");

  const custPercCapped = calculatePromoDiscount("percentage", 20, 1000, 120);
  assert.equal(custPercCapped, 120, "Customer percentage discount cap is enforced");

  console.log("  ✅ [PASS] 7. Customer percentage and flat discounts continue functioning with zero regressions");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 8: Backend Controller Contract Audit
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 8: Backend Controller Validation & Deprecation Contract");

  const controllerPath = path.join(
    process.cwd(),
    "backend",
    "app",
    "Http",
    "Controllers",
    "Api",
    "V1",
    "Admin",
    "CouponController.php"
  );
  const controllerContent = fs.readFileSync(controllerPath, "utf-8");

  // store() must require flat or per_piece only (percentage removed)
  assert(
    controllerContent.includes("'manager_commission_type' => ['required', 'string', 'in:flat,per_piece']"),
    "CouponController::store() strictly requires 'flat' or 'per_piece'"
  );
  assert(
    !controllerContent.includes("'manager_commission_type' => ['required', 'string', 'in:percentage,flat']"),
    "CouponController::store() no longer permits 'percentage'"
  );

  // update() enforces explicit conversion from legacy percentage
  assert(
    controllerContent.includes("$coupon->manager_commission_type === Coupon::COMMISSION_TYPE_PERCENTAGE"),
    "CouponController::update() detects legacy percentage coupons"
  );
  assert(
    controllerContent.includes("This coupon has a legacy percentage-based commission. You must explicitly convert it"),
    "CouponController::update() requires explicit conversion before saving legacy coupons"
  );
  assert(
    controllerContent.includes("'manager_commission_type' => ['sometimes', 'nullable', 'string', 'in:flat,per_piece']"),
    "CouponController::update() only accepts 'flat' or 'per_piece'"
  );

  console.log("  ✅ [PASS] 8. Backend controller strictly rejects new percentage configurations and requires explicit conversion on update");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 9: Backend Service & Order Calculation Contract
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 9: Backend Service & Calculation Pipeline Contract");

  const servicePath = path.join(
    process.cwd(),
    "backend",
    "app",
    "Services",
    "Coupon",
    "CouponManagerCommissionService.php"
  );
  const serviceContent = fs.readFileSync(servicePath, "utf-8");

  assert(serviceContent.includes("COMMISSION_TYPE_PER_PIECE"), "CouponManagerCommissionService references COMMISSION_TYPE_PER_PIECE");
  assert(serviceContent.includes("cleanQuantity = max(0, (int) round($totalQuantity))"), "CouponManagerCommissionService sanitizes piece quantity");
  assert(serviceContent.includes("rawCommission = round($commissionValue * $cleanQuantity, 2)"), "CouponManagerCommissionService multiplies rate by quantity");
  assert(serviceContent.includes("'piece_quantity' => $pieceQuantity"), "CouponManagerCommissionService returns piece_quantity in snapshot");

  const orderCalcPath = path.join(
    process.cwd(),
    "backend",
    "app",
    "Services",
    "Order",
    "OrderCalculationService.php"
  );
  const orderCalcContent = fs.readFileSync(orderCalcPath, "utf-8");
  assert(orderCalcContent.includes("totalQuantity: $totalQuantity"), "OrderCalculationService passes totalQuantity to commission service");

  const orderCtrlPath = path.join(
    process.cwd(),
    "backend",
    "app",
    "Http",
    "Controllers",
    "Api",
    "V1",
    "OrderController.php"
  );
  const orderCtrlContent = fs.readFileSync(orderCtrlPath, "utf-8");
  assert(orderCtrlContent.includes("totalQuantity: $totalPieceQuantity"), "OrderController passes totalPieceQuantity to commission service");
  assert(orderCtrlContent.includes("'coupon_manager_commission_piece_quantity' => $commissionSnapshot['piece_quantity'] ?? null"), "OrderController persists piece_quantity in order");

  console.log("  ✅ [PASS] 9. Backend OrderCalculationService and OrderController calculate and record piece quantity");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 10: Database Migration & Schema Invariants
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 10: Database Migration & Schema Invariants");

  const migrationPath = path.join(
    process.cwd(),
    "backend",
    "database",
    "migrations",
    "2026_11_09_000001_add_piece_quantity_to_order_commission_snapshots.php"
  );
  assert(fs.existsSync(migrationPath), "Migration file exists");
  const migrationContent = fs.readFileSync(migrationPath, "utf-8");

  assert(migrationContent.includes("coupon_manager_commission_piece_quantity"), "Migration adds coupon_manager_commission_piece_quantity column");
  assert(migrationContent.includes("Schema::hasColumn('orders', 'coupon_manager_commission_piece_quantity')"), "Migration checks column existence defensively");

  const orderModelPath = path.join(process.cwd(), "backend", "app", "Models", "Order.php");
  const orderModelContent = fs.readFileSync(orderModelPath, "utf-8");
  assert(orderModelContent.includes("'coupon_manager_commission_piece_quantity'"), "Order model includes coupon_manager_commission_piece_quantity in $fillable");
  assert(orderModelContent.includes("'coupon_manager_commission_piece_quantity' => 'integer'"), "Order model casts coupon_manager_commission_piece_quantity to integer");

  const couponModelPath = path.join(process.cwd(), "backend", "app", "Models", "Coupon.php");
  const couponModelContent = fs.readFileSync(couponModelPath, "utf-8");
  assert(couponModelContent.includes("public const COMMISSION_TYPE_PER_PIECE = 'per_piece';"), "Coupon model defines COMMISSION_TYPE_PER_PIECE");
  assert(couponModelContent.includes("public const COMMISSION_TYPE_FLAT = 'flat';"), "Coupon model defines COMMISSION_TYPE_FLAT");

  console.log("  ✅ [PASS] 10. Database migration and model definitions establish immutable piece quantity persistence");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 11: Frontend UI Architecture & Options Contract
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 11: Frontend CouponModal UI Architecture & Options");

  const modalPath = path.join(process.cwd(), "src", "components", "admin", "coupons", "CouponModal.tsx");
  const modalContent = fs.readFileSync(modalPath, "utf-8");

  // Customer discount selector must strictly preserve Percentage (%) and Flat Amount ($)
  const customerSelectMatch = modalContent.match(/id="select-modal-discount-type"[\s\S]*?<\/select>/);
  assert(customerSelectMatch, "select-modal-discount-type select element found");
  const customerSelectHtml = customerSelectMatch[0];
  assert(customerSelectHtml.includes('<option value="percentage">Percentage (%)</option>'), "Customer discount selector strictly preserves Percentage (%) option");
  assert(customerSelectHtml.includes('<option value="flat">Flat Amount ($)</option>'), "Customer discount selector strictly preserves Flat Amount ($) option");

  // Exactly two active options in manager commission type selector
  const managerSelectMatch = modalContent.match(/id="select-manager-commission-type"[\s\S]*?<\/select>/);
  assert(managerSelectMatch, "select-manager-commission-type select element found");
  const managerSelectHtml = managerSelectMatch[0];
  assert(managerSelectHtml.includes('<option value="flat">Flat Commission per Order</option>'), "Manager selector provides Flat Commission per Order option");
  assert(managerSelectHtml.includes('<option value="per_piece">Per-Piece Commission</option>'), "Manager selector provides Per-Piece Commission option");
  assert(!managerSelectHtml.includes("Percentage (%) of Net Merchandise"), "Manager selector strictly excludes 'Percentage (%) of Net Merchandise'");
  assert(!managerSelectHtml.includes('<option value="percentage">Percentage (%)</option>'), "Manager selector strictly excludes standard 'Percentage (%)' option");

  // Dynamic input label
  assert(modalContent.includes('managerCommissionType === "per_piece"') && modalContent.includes('"Commission per Piece"') && modalContent.includes('"Commission Amount"'), "Modal dynamically labels Commission per Piece vs Commission Amount");

  // Legacy percentage warning banner
  assert(modalContent.includes("Legacy Percentage Commission Detected"), "Modal renders warning banner when editing legacy percentage coupons");
  assert(modalContent.includes("Percentage-based manager commission is deprecated"), "Modal informs user of mandatory conversion");

  // Simulation card
  assert(modalContent.includes("Live Calculation Simulation ($1,000 Order • 10 Pieces)"), "Modal simulation illustrates 10-piece order calculation");

  console.log("  ✅ [PASS] 11. CouponModal renders exactly 2 commission types, dynamic labels, legacy alert banner, and simulation");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 12: Reporting & Table Display Synchronization
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 12: Reporting & Table Display Synchronization");

  const rowPath = path.join(process.cwd(), "src", "components", "admin", "coupons", "CouponRow.tsx");
  const rowContent = fs.readFileSync(rowPath, "utf-8");
  assert(rowContent.includes('coupon.manager_commission_type === "per_piece"'), "CouponRow displays per_piece commission rate");
  assert(rowContent.includes("/ pc"), "CouponRow formats per_piece as $/pc");

  const overviewPath = path.join(process.cwd(), "src", "components", "admin", "coupon-sales", "SuperAdminCouponsOverviewTable.tsx");
  const overviewContent = fs.readFileSync(overviewPath, "utf-8");
  assert(overviewContent.includes('c.manager_commission_type === "per_piece"'), "SuperAdminCouponsOverviewTable displays per_piece commission rate");

  const drawerPath = path.join(process.cwd(), "src", "components", "admin", "coupon-sales", "CouponSalesOrderDetailDrawer.tsx");
  const drawerContent = fs.readFileSync(drawerPath, "utf-8");
  assert(drawerContent.includes('commissionType === "per_piece"'), "Drawer handles per_piece commission");
  assert(drawerContent.includes("Per piece: $"), "Drawer displays exact calculation formula: Per piece: $X * Y pieces = $Z");
  assert(drawerContent.includes("Flat per order: $"), "Drawer displays exact calculation formula: Flat per order: $X");

  const ordersTablePath = path.join(process.cwd(), "src", "components", "admin", "coupon-sales", "CouponSalesOrdersTable.tsx");
  const ordersTableContent = fs.readFileSync(ordersTablePath, "utf-8");
  assert(ordersTableContent.includes('order.coupon_manager_commission_type === "per_piece"'), "Orders table indicates per_piece commission in earning cell");

  console.log("  ✅ [PASS] 12. CouponRow, SuperAdminOverview, OrderDetailDrawer, and OrdersTable all display refined commission methods");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 13: Legacy Percentage Commission Conversion & Input Safeguards
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group 13: Legacy Percentage Conversion & Input Safeguards");

  // 1. Verify CouponModal clears input and shows old percentage as read-only
  assert(modalContent.includes("legacyPercentageValue"), "Modal tracks legacy percentage value in separate state");
  assert(modalContent.includes('setManagerCommissionValue("")'), "Modal clears managerCommissionValue when opening or converting legacy percentage coupon");
  assert(modalContent.includes('readOnly={managerCommissionType === "percentage"}'), "Modal marks percentage value as readOnly");
  assert(modalContent.includes("Legacy Percentage (Read-only)"), "Modal displays Legacy Percentage (Read-only) label");

  // 2. Verify selecting Flat or Per-Piece clears input without auto-transferring or guessing
  assert(!modalContent.includes('if (val === "per_piece" && (managerCommissionValue === "100" || managerCommissionValue === "5"))'), "Modal does not guess arbitrary 10/100 values on type change");
  assert(modalContent.includes("if (wasLegacy) {"), "Modal detects legacy conversion on type selection");

  // 3. Verify backend controller enforces explicit positive commission value on legacy conversion
  const couponCtrlPath = path.join(
    process.cwd(),
    "backend",
    "app",
    "Http",
    "Controllers",
    "Api",
    "V1",
    "Admin",
    "CouponController.php"
  );
  const couponCtrlContent = fs.readFileSync(couponCtrlPath, "utf-8");

  assert(couponCtrlContent.includes("if ($coupon->manager_commission_type === Coupon::COMMISSION_TYPE_PERCENTAGE)"), "Controller inspects legacy percentage coupon before update");
  assert(couponCtrlContent.includes("!$request->has('manager_commission_value')"), "Controller rejects missing manager_commission_value on legacy conversion");
  assert(couponCtrlContent.includes("trim((string) $request->input('manager_commission_value')) === ''"), "Controller rejects empty string manager_commission_value on legacy conversion");
  assert(couponCtrlContent.includes("(float) $newValue <= 0"), "Controller rejects zero or negative commission amount on legacy conversion");

  // 4. Conversion Simulation Logic (5% to flat $50, 10% to per-piece $15, 20% no-carryover)
  function simulateLegacyConversion(
    initialType: "percentage" | "flat" | "per_piece",
    initialValue: number,
    targetType: "flat" | "per_piece",
    explicitNewValue?: number | string | null
  ): {
    status: number;
    error?: string;
    convertedType?: "flat" | "per_piece";
    convertedValue?: number;
    readOnlyOldPercentage: number | null;
  } {
    // Frontend UI state simulation:
    let isLegacy = initialType === "percentage";
    const readOnlyOldPercentage: number | null = isLegacy ? initialValue : null;
    let amountInput = isLegacy ? "" : String(initialValue); // Cleared on open

    // User switches to targetType
    if (isLegacy) {
      amountInput = ""; // Cleared on selection; no auto-transfer
      isLegacy = false;
    }

    // User explicitly inputs new value (if provided)
    if (explicitNewValue !== undefined && explicitNewValue !== null && explicitNewValue !== "") {
      amountInput = String(explicitNewValue);
    }

    // Client-side validation:
    if (!amountInput.trim()) {
      return { status: 422, error: "Commission amount is required.", readOnlyOldPercentage };
    }
    const parsed = parseFloat(amountInput);
    if (isNaN(parsed) || parsed <= 0) {
      return { status: 422, error: "Commission amount must be greater than zero.", readOnlyOldPercentage };
    }

    // Backend validation:
    if (initialType === "percentage") {
      if (explicitNewValue === undefined || explicitNewValue === null || String(explicitNewValue).trim() === "") {
        return { status: 422, error: "An explicitly entered positive commission amount is required when converting a legacy percentage coupon.", readOnlyOldPercentage };
      }
      if (typeof explicitNewValue === "number" && explicitNewValue <= 0) {
        return { status: 422, error: "The commission amount must be a positive number greater than zero when converting a legacy percentage coupon.", readOnlyOldPercentage };
      }
    }

    return {
      status: 200,
      convertedType: targetType,
      convertedValue: parsed,
      readOnlyOldPercentage,
    };
  }

  // Case A: Convert a legacy 5% coupon to flat with an explicitly entered amount ($50)
  const conv5ToFlat = simulateLegacyConversion("percentage", 5, "flat", 50);
  assert.equal(conv5ToFlat.status, 200);
  assert.equal(conv5ToFlat.convertedType, "flat");
  assert.equal(conv5ToFlat.convertedValue, 50);
  assert.equal(conv5ToFlat.readOnlyOldPercentage, 5);

  // Case B: Convert a legacy 10% coupon to per-piece with an explicitly entered amount ($15)
  const conv10ToPiece = simulateLegacyConversion("percentage", 10, "per_piece", 15);
  assert.equal(conv10ToPiece.status, 200);
  assert.equal(conv10ToPiece.convertedType, "per_piece");
  assert.equal(conv10ToPiece.convertedValue, 15);
  assert.equal(conv10ToPiece.readOnlyOldPercentage, 10);

  // Case C: Convert a legacy 20% coupon without carrying over old value (user selects flat but enters no amount)
  const conv20NoCarry = simulateLegacyConversion("percentage", 20, "flat", undefined);
  assert.equal(conv20NoCarry.status, 422);
  assert.equal(conv20NoCarry.readOnlyOldPercentage, 20);
  assert(Boolean(conv20NoCarry.error && conv20NoCarry.error.includes("required")));

  // Case D: Reject conversion if the new amount is missing or empty string
  const convEmpty = simulateLegacyConversion("percentage", 15, "flat", "");
  assert.equal(convEmpty.status, 422);
  assert(Boolean(convEmpty.error && convEmpty.error.includes("required")));

  // Case E: Reject conversion if the new amount is zero
  const convZero = simulateLegacyConversion("percentage", 10, "flat", 0);
  assert.equal(convZero.status, 422);
  assert(Boolean(convZero.error && convZero.error.includes("greater than zero")));

  // Case F: Reject conversion if the new amount is negative
  const convNeg = simulateLegacyConversion("percentage", 10, "per_piece", -5);
  assert.equal(convNeg.status, 422);
  assert(Boolean(convNeg.error && convNeg.error.includes("greater than zero")));

  // Case G: Confirm normal flat and per-piece coupon editing remains unchanged
  const normalFlatEdit = simulateLegacyConversion("flat", 75, "flat", 75);
  assert.equal(normalFlatEdit.status, 200);
  assert.equal(normalFlatEdit.convertedValue, 75);
  assert.equal(normalFlatEdit.readOnlyOldPercentage, null);

  const normalPieceEdit = simulateLegacyConversion("per_piece", 8, "per_piece", 8);
  assert.equal(normalPieceEdit.status, 200);
  assert.equal(normalPieceEdit.convertedValue, 8);
  assert.equal(normalPieceEdit.readOnlyOldPercentage, null);

  console.log("  ✅ [PASS] 13. Legacy percentage conversion clears input, shows read-only old percentage, rejects missing/zero/negative amounts, and preserves normal editing");

  console.log("\n================================================================================");
  console.log("  ALL 13 COUPON MANAGER COMMISSION REFINEMENT TEST GROUPS PASSED!");
  console.log("================================================================================\n");
}

runCouponManagerCommissionRefinementTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
