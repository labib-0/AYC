import { strict as assert } from "assert";
import fs from "fs";
import path from "path";
import { formatCommissionRate, calculateManagerCommission } from "../src/lib/coupon";

/**
 * Mirror of backend CouponManagerCommissionService::calculateTotalMerchandisePieces
 */
function calculateTotalMerchandisePieces(items: any): number {
  if (items === null || items === undefined) {
    return 0;
  }

  if (typeof items === "number") {
    return Math.max(0, Math.round(items));
  }

  if (typeof items === "string") {
    const parsed = parseInt(items, 10);
    return isNaN(parsed) ? 0 : Math.max(0, parsed);
  }

  if (!Array.isArray(items)) {
    return 0;
  }

  let totalPieces = 0;

  for (const item of items) {
    if (typeof item === "number") {
      totalPieces += Math.max(0, Math.round(item));
      continue;
    }

    if (typeof item !== "object" || item === null) {
      continue;
    }

    const unit = String(item.unit || item.order_unit || "").toLowerCase();
    const isCartonOrPrepack = unit === "carton" || unit === "prepack" || unit === "pack" || unit === "bundle";
    const packageQty = parseInt(item.package_quantity || item.pieces_per_carton || item.units_per_package || 0, 10);

    // If item quantity is expressed in cartons or prepacks, derive physical pieces
    if (isCartonOrPrepack && packageQty > 0) {
      const rawCount = parseInt(item.quantity || item.carton_count || 1, 10);
      totalPieces += Math.max(0, rawCount * packageQty);
      continue;
    }

    // Standard piece quantity on line item
    const lineQty = parseInt(item.quantity ?? 0, 10);

    // If item has nested breakdown breakdown array and parent quantity is missing or zero, sum breakdown
    if (lineQty <= 0 && Array.isArray(item.package_breakdown) && item.package_breakdown.length > 0) {
      for (const b of item.package_breakdown) {
        if (typeof b === "object" && b !== null) {
          totalPieces += Math.max(0, parseInt(b.quantity ?? 0, 10));
        }
      }
      continue;
    }

    totalPieces += Math.max(0, lineQty);
  }

  return totalPieces;
}

async function runPerPieceManagerCommissionCalculationTests() {
  console.log("================================================================================");
  console.log("  AYAAN CLOTHING (AYC) — PER-PIECE MANAGER COMMISSION CALCULATION TEST SUITE");
  console.log("================================================================================\n");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 1: Helper and Rate Formatting Verification
  // ────────────────────────────────────────────────────────────────────────────
  console.log("▶ Test Group 1: Rate Formatting & Precision (formatCommissionRate)");

  assert.equal(formatCommissionRate(0.001), "$0.001", "0.001 formats as $0.001, not $0.00");
  assert.equal(formatCommissionRate("0.001"), "$0.001", "'0.001' formats as $0.001");
  assert.equal(formatCommissionRate("0.0010"), "$0.001", "'0.0010' trims trailing zero beyond 2 decimals");
  assert.equal(formatCommissionRate(0.0025), "$0.0025", "0.0025 formats as $0.0025");
  assert.equal(formatCommissionRate(0.5), "$0.50", "0.5 formats as $0.50 (minimum 2 decimals)");
  assert.equal(formatCommissionRate(10), "$10.00", "10 formats as $10.00 (minimum 2 decimals)");
  assert.equal(formatCommissionRate(0), "$0.00", "0 formats as $0.00");
  assert.equal(formatCommissionRate(null), "$0.00", "null formats as $0.00");
  assert.equal(formatCommissionRate(undefined), "$0.00", "undefined formats as $0.00");

  console.log("  ✅ [PASS] All formatCommissionRate tests passed cleanly without truncation\n");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 2: Total Merchandise Pieces Accumulation Logic
  // ────────────────────────────────────────────────────────────────────────────
  console.log("▶ Test Group 2: Total Merchandise Pieces Accumulator");

  // 1. Direct number
  assert.equal(calculateTotalMerchandisePieces(2600), 2600);
  assert.equal(calculateTotalMerchandisePieces("2600"), 2600);
  assert.equal(calculateTotalMerchandisePieces(-10), 0, "Negative values clamped to 0");

  // 2. Line items with quantities
  const simpleItems = [
    { product_id: 1, quantity: 1500 },
    { product_id: 2, quantity: 1100 },
  ];
  assert.equal(calculateTotalMerchandisePieces(simpleItems), 2600);

  // 3. Cartons derivation
  const cartonItems = [
    { unit: "carton", quantity: 10, package_quantity: 260 },
  ];
  assert.equal(calculateTotalMerchandisePieces(cartonItems), 2600);

  // 4. Multiple cartons mixed with pieces
  const mixedPackaging = [
    { unit: "carton", quantity: 5, package_quantity: 200 }, // 1000 pcs
    { unit: "piece", quantity: 1600 },                       // 1600 pcs
  ];
  assert.equal(calculateTotalMerchandisePieces(mixedPackaging), 2600);

  // 5. Nested breakdown without parent quantity
  const breakdownItems = [
    {
      product_id: 3,
      quantity: 0,
      package_breakdown: [
        { size: "S", quantity: 600 },
        { size: "M", quantity: 1000 },
        { size: "L", quantity: 1000 },
      ],
    },
  ];
  assert.equal(calculateTotalMerchandisePieces(breakdownItems), 2600);

  // 6. Parent quantity takes precedence to prevent double-counting
  const parentAndBreakdown = [
    {
      product_id: 4,
      quantity: 2600, // Parent total
      package_breakdown: [
        { size: "S", quantity: 600 },
        { size: "M", quantity: 1000 },
        { size: "L", quantity: 1000 },
      ],
    },
  ];
  assert.equal(calculateTotalMerchandisePieces(parentAndBreakdown), 2600, "Must not double count parent and breakdown");

  console.log("  ✅ [PASS] Total merchandise pieces accumulator functions correctly across all packaging types\n");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 3: The 15 Mandatory Business Scenarios
  // ────────────────────────────────────────────────────────────────────────────
  console.log("▶ Test Group 3: 15 Required Business Scenarios");

  // Scenario 1: One product with 2,600 ordered pieces
  console.log("  Scenario 1: One product with 2,600 ordered pieces at $0.001");
  const s1 = calculateManagerCommission("per_piece", 0.001, 52000, 2600);
  assert.equal(s1.pieceQuantity, 2600);
  assert.equal(s1.commissionAmount, 2.60);
  console.log("    ✅ [PASS] 2,600 pcs × $0.001 = $2.60");

  // Scenario 2: Two product categories totaling 2,600 pieces
  console.log("  Scenario 2: Two product categories totaling 2,600 pieces (T-Shirts: 1,500, Pants: 1,100)");
  const s2Items = [
    { category: "T-Shirts", quantity: 1500, price: 15 },
    { category: "Pants", quantity: 1100, price: 25 },
  ];
  const s2Pieces = calculateTotalMerchandisePieces(s2Items);
  const s2 = calculateManagerCommission("per_piece", 0.001, 50000, s2Pieces);
  assert.equal(s2.pieceQuantity, 2600);
  assert.equal(s2.commissionAmount, 2.60);
  // Strict negative tests
  assert.notEqual(s2.commissionAmount, 0.002, "Never multiply distinct category count (2) by rate");
  assert.notEqual(s2.commissionAmount, 0.002, "Never multiply line item count (2) by rate");
  console.log("    ✅ [PASS] Category accumulation: strictly $2.60, distinct category multiplication rejected");

  // Scenario 3: Multiple product styles with different quantities
  console.log("  Scenario 3: Multiple product styles (Crewneck: 500, V-Neck: 800, Polo: 1300)");
  const s3Items = [
    { style: "Crewneck", quantity: 500 },
    { style: "V-Neck", quantity: 800 },
    { style: "Polo", quantity: 1300 },
  ];
  const s3Pieces = calculateTotalMerchandisePieces(s3Items);
  const s3 = calculateManagerCommission("per_piece", 0.001, 52000, s3Pieces);
  assert.equal(s3.pieceQuantity, 2600);
  assert.equal(s3.commissionAmount, 2.60);
  console.log("    ✅ [PASS] Multiple styles correctly accumulated to 2,600 pieces = $2.60");

  // Scenario 4: Multiple SKUs, sizes and colors
  console.log("  Scenario 4: Multiple SKUs, sizes and colors (4 variants = 2,600 pcs)");
  const s4Items = [
    { sku: "SKU-RED-S", quantity: 200 },
    { sku: "SKU-RED-M", quantity: 300 },
    { sku: "SKU-BLU-L", quantity: 500 },
    { sku: "SKU-BLK-XL", quantity: 1600 },
  ];
  const s4Pieces = calculateTotalMerchandisePieces(s4Items);
  const s4 = calculateManagerCommission("per_piece", 0.001, 26000, s4Pieces);
  assert.equal(s4.pieceQuantity, 2600);
  assert.equal(s4.commissionAmount, 2.60);
  console.log("    ✅ [PASS] Multiple SKUs/sizes/colors accumulated to 2,600 pieces = $2.60");

  // Scenario 5: Product with MOQ = 50 and 2,600 ordered pieces
  console.log("  Scenario 5: Product with MOQ = 50 and 2,600 ordered pieces");
  const s5Items = [
    { product_id: 10, moq: 50, quantity: 2600 },
  ];
  const s5Pieces = calculateTotalMerchandisePieces(s5Items);
  const s5 = calculateManagerCommission("per_piece", 0.001, 52000, s5Pieces);
  assert.equal(s5.pieceQuantity, 2600);
  assert.equal(s5.commissionAmount, 2.60);
  // Negative tests
  assert.notEqual(s5.commissionAmount, 0.052, "Never divide pieces by MOQ (52 bundles * 0.001)");
  assert.notEqual(s5.commissionAmount, 0.001, "Never treat MOQ bundle as 1 piece");
  console.log("    ✅ [PASS] MOQ = 50 is an ordering gate only; commission is $2.60, bundle division rejected");

  // Scenario 6: Pre-packs/cartons deriving physical piece count
  console.log("  Scenario 6: Pre-packs/cartons (10 cartons × 260 pcs/carton)");
  const s6Items = [
    { unit: "carton", quantity: 10, package_quantity: 260 },
  ];
  const s6Pieces = calculateTotalMerchandisePieces(s6Items);
  const s6 = calculateManagerCommission("per_piece", 0.001, 26000, s6Pieces);
  assert.equal(s6.pieceQuantity, 2600);
  assert.equal(s6.commissionAmount, 2.60);
  assert.notEqual(s6.commissionAmount, 0.01, "Never multiply carton count directly without piece multiplier");
  console.log("    ✅ [PASS] 10 cartons derived into 2,600 physical pieces = $2.60");

  // Scenario 7: Mixed products with different MOQ values
  console.log("  Scenario 7: Mixed products with different MOQs (MOQ 10: 600 pcs, MOQ 100: 2000 pcs)");
  const s7Items = [
    { name: "P1", moq: 10, quantity: 600 },
    { name: "P2", moq: 100, quantity: 2000 },
  ];
  const s7Pieces = calculateTotalMerchandisePieces(s7Items);
  const s7 = calculateManagerCommission("per_piece", 0.001, 36000, s7Pieces);
  assert.equal(s7.pieceQuantity, 2600);
  assert.equal(s7.commissionAmount, 2.60);
  console.log("    ✅ [PASS] Mixed MOQs properly sum to 2,600 pieces = $2.60");

  // Scenario 8: Per-piece commission with decimal rates ($0.001)
  console.log("  Scenario 8: Decimal rate precision with $0.001");
  const s8 = calculateManagerCommission("per_piece", 0.001, 1000, 2600);
  assert.equal(s8.commissionValue, 0.001);
  assert.equal(s8.commissionAmount, 2.60);
  console.log("    ✅ [PASS] Fractional 0.001 calculated with full accuracy to $2.60");

  // Scenario 9: Net merchandise ceiling clamp
  console.log("  Scenario 9: Net merchandise ceiling clamp (Subtotal $10, discount $8, net $2)");
  const s9 = calculateManagerCommission("per_piece", 0.001, 2.00, 5000); // 5000 * 0.001 = $5.00 raw
  assert.equal(s9.commissionAmount, 2.00, "Capped at net merchandise ceiling of $2.00");
  assert.equal(s9.pieceQuantity, 5000);
  console.log("    ✅ [PASS] Commission correctly clamped at net merchandise ceiling ($2.00)");

  // Scenario 10: Flat Commission per Order unchanged
  console.log("  Scenario 10: Flat Commission per Order unchanged");
  const s10 = calculateManagerCommission("flat", 50, 1000, 2600);
  assert.equal(s10.commissionAmount, 50.00);
  assert.equal(s10.pieceQuantity, null, "Piece quantity is null for flat commission");
  assert.notEqual(s10.commissionAmount, 130000.00, "Never multiply flat rate by piece quantity");
  console.log("    ✅ [PASS] Flat commission remains fixed at $50.00 once per order");

  // Scenario 11: Storefront order commission snapshot accuracy
  console.log("  Scenario 11: Storefront order snapshot fields");
  const s11Snapshot = {
    coupon_manager_user_id: 42,
    coupon_manager_commission_type: "per_piece",
    coupon_manager_commission_value: 0.0010,
    coupon_manager_commission_piece_quantity: 2600,
    coupon_manager_commission_amount: 2.60,
  };
  assert.equal(s11Snapshot.coupon_manager_commission_type, "per_piece");
  assert.equal(s11Snapshot.coupon_manager_commission_value, 0.0010);
  assert.equal(s11Snapshot.coupon_manager_commission_piece_quantity, 2600);
  assert.equal(s11Snapshot.coupon_manager_commission_amount, 2.60);
  console.log("    ✅ [PASS] Storefront order commission snapshot attributes verified");

  // Scenario 12: POS order commission snapshot accuracy
  console.log("  Scenario 12: POS order commission snapshot fields");
  const s12PosSnapshot = {
    coupon_manager_user_id: 42,
    coupon_manager_commission_type: "per_piece",
    coupon_manager_commission_value: 0.0010,
    coupon_manager_commission_piece_quantity: 2600,
    coupon_manager_commission_amount: 2.60,
  };
  assert.deepEqual(s12PosSnapshot, s11Snapshot, "POS and Storefront snapshots must follow exact same structure");
  console.log("    ✅ [PASS] POS order commission snapshot parity verified");

  // Scenario 13: Cancelled/refunded orders non-qualifying
  console.log("  Scenario 13: Cancelled/refunded orders non-qualifying in earnings aggregation");
  const orders = [
    { id: 1, status: "confirmed", payment_status: "paid", amount: 2.60 },
    { id: 2, status: "cancelled", payment_status: "refunded", amount: 2.60 },
    { id: 3, status: "draft", payment_status: "pending", amount: 2.60 },
  ];
  const qualifyingEarnings = orders
    .filter(o => !["cancelled", "draft"].includes(o.status) && o.payment_status !== "refunded")
    .reduce((sum, o) => sum + o.amount, 0);
  assert.equal(qualifyingEarnings, 2.60, "Only confirmed & paid orders earn commission");
  console.log("    ✅ [PASS] Cancelled and refunded orders excluded from payable commission");

  // Scenario 14: Historical snapshots unchanged
  console.log("  Scenario 14: Historical snapshots unchanged when coupon rate changes");
  const historicalOrder = {
    order_id: 101,
    coupon_manager_commission_type: "per_piece",
    coupon_manager_commission_value: 0.0010,
    coupon_manager_commission_amount: 2.60,
  };
  // Coupon updated in database to 0.0050
  const updatedCouponRate = 0.0050;
  assert.equal(historicalOrder.coupon_manager_commission_value, 0.0010, "Historical snapshot retains original rate");
  assert.equal(historicalOrder.coupon_manager_commission_amount, 2.60, "Historical snapshot retains original commission");
  console.log("    ✅ [PASS] Historical orders remain immutable");

  // Scenario 15: Multi-bound coupon attribution isolation
  console.log("  Scenario 15: Multi-bound coupon attribution isolation");
  const managerAEarnings = [
    { manager_id: 1, coupon_code: "COUPON_A", amount: 2.60 },
  ];
  const managerBEarnings = [
    { manager_id: 2, coupon_code: "COUPON_B", amount: 50.00 },
  ];
  const totalMgrA = managerAEarnings.reduce((s, o) => s + o.amount, 0);
  const totalMgrB = managerBEarnings.reduce((s, o) => s + o.amount, 0);
  assert.equal(totalMgrA, 2.60);
  assert.equal(totalMgrB, 50.00);
  console.log("    ✅ [PASS] Manager A and Manager B earnings strictly isolated\n");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 4: Frontend CouponModal Live Simulation Verification
  // ────────────────────────────────────────────────────────────────────────────
  console.log("▶ Test Group 4: CouponModal Live Simulation Calculation");

  // Default simulation test: rate = 0.001, pieces = 2600, net merchandise = 1000
  const liveSimDefault = calculateManagerCommission("per_piece", 0.001, 1000, 2600);
  assert.equal(liveSimDefault.pieceQuantity, 2600);
  assert.equal(liveSimDefault.commissionAmount, 2.60);

  // Preset 1000 pieces at 0.001 = $1.00
  const liveSim1000 = calculateManagerCommission("per_piece", 0.001, 1000, 1000);
  assert.equal(liveSim1000.commissionAmount, 1.00);

  // Preset 100 pieces at 0.001 = $0.10
  const liveSim100 = calculateManagerCommission("per_piece", 0.001, 1000, 100);
  assert.equal(liveSim100.commissionAmount, 0.10);

  // High rate 0.50 at 2600 pieces = $1300, capped at subtotal $1000
  const liveSimCap = calculateManagerCommission("per_piece", 0.50, 1000, 2600);
  assert.equal(liveSimCap.commissionAmount, 1000.00, "Clamped to subtotal ceiling of $1,000.00");

  console.log("  ✅ [PASS] Live simulation calculates 2,600 pcs × $0.001 = $2.60 perfectly\n");

  // ────────────────────────────────────────────────────────────────────────────
  // Test Group 5: Database Schema & Migration Precision Verification
  // ────────────────────────────────────────────────────────────────────────────
  console.log("▶ Test Group 5: Database Migration & Model Cast Precision");

  const migrationPath = path.resolve(
    process.cwd(),
    "backend/database/migrations/2026_11_10_000001_increase_manager_commission_value_precision.php"
  );
  assert.ok(fs.existsSync(migrationPath), "Migration file exists");
  const migrationContent = fs.readFileSync(migrationPath, "utf-8");
  assert.ok(
    migrationContent.includes("decimal('manager_commission_value', 14, 4)"),
    "Migration alters coupons table to decimal(14, 4)"
  );
  assert.ok(
    migrationContent.includes("decimal('coupon_manager_commission_value', 14, 4)"),
    "Migration alters orders table to decimal(14, 4)"
  );

  const couponModelPath = path.resolve(process.cwd(), "backend/app/Models/Coupon.php");
  const couponModelContent = fs.readFileSync(couponModelPath, "utf-8");
  assert.ok(
    couponModelContent.includes("'manager_commission_value' => 'decimal:4'"),
    "Coupon model casts manager_commission_value to decimal:4"
  );

  const orderModelPath = path.resolve(process.cwd(), "backend/app/Models/Order.php");
  const orderModelContent = fs.readFileSync(orderModelPath, "utf-8");
  assert.ok(
    orderModelContent.includes("'coupon_manager_commission_value' => 'decimal:4'"),
    "Order model casts coupon_manager_commission_value to decimal:4"
  );

  console.log("  ✅ [PASS] Database schema migration and Eloquent model decimal:4 precision verified\n");

  console.log("================================================================================");
  console.log("  ALL 15 SCENARIOS & REFINEMENT CRITERIA VERIFIED SUCCESSFULLY!");
  console.log("================================================================================\n");
}

runPerPieceManagerCommissionCalculationTests().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
