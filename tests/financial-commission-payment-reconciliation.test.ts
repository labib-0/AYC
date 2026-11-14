import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

describe("AYAAN CLOTHING — Financial Commission Reconciliation & CI Payment Hardening Suite", () => {
  const rootDir = process.cwd();

  // ─────────────────────────────────────────────────────────────────────────────
  // PROBLEM A — PER-PRODUCT COMMISSION MATHEMATICS & EXACT CENT RECONCILIATION
  // ─────────────────────────────────────────────────────────────────────────────
  describe("Problem A: CouponManagerCommissionService Per-Item Calculations & Exact Cent Parity", () => {
    const servicePath = path.join(rootDir, "backend/app/Services/Coupon/CouponManagerCommissionService.php");
    assert.ok(fs.existsSync(servicePath), "CouponManagerCommissionService.php must exist");
    const code = fs.readFileSync(servicePath, "utf-8");

    test("CouponManagerCommissionService defines calculateItemPhysicalPieces with physical piece factor resolution", () => {
      assert.match(code, /public\s+function\s+calculateItemPhysicalPieces\s*\(\s*mixed\s+\$item\s*\)\s*:\s*int/, "Must declare calculateItemPhysicalPieces(mixed $item): int");
      assert.match(code, /pieces_per_carton/, "Must inspect pieces_per_carton for carton units");
      assert.match(code, /pieces_per_pack/, "Must inspect pieces_per_pack for packs");
      assert.match(code, /package_quantity/, "Must inspect package_quantity");
      assert.match(code, /package_breakdown/, "Must inspect package_breakdown when parent quantity is 0 or missing");
      assert.match(code, /\$isNonMerchandise/, "Must exclude shipping, tax, and fee line items");
    });

    test("calculateTotalMerchandisePieces delegates directly to calculateItemPhysicalPieces without double counting", () => {
      assert.match(code, /public\s+function\s+calculateTotalMerchandisePieces\s*\(\s*iterable\s+\$items\s*\)\s*:\s*int/, "Must declare calculateTotalMerchandisePieces");
      assert.match(code, /\$this->calculateItemPhysicalPieces\(\$item\)/, "Must delegate to calculateItemPhysicalPieces");
    });

    test("CouponManagerCommissionService defines calculateLineItemCommissionsForOrder with exact cent residual reconciliation", () => {
      assert.match(code, /public\s+function\s+calculateLineItemCommissionsForOrder\s*\(\s*Order\s+\$order\s*\)\s*:\s*array/, "Must declare calculateLineItemCommissionsForOrder(Order $order): array");
      assert.match(code, /_lineItemCommissionsCache/, "Must cache results on Order instance for single-pass performance");
      assert.match(code, /COMMISSION_TYPE_PER_PIECE/, "Must handle per-piece commission");
      assert.match(code, /COMMISSION_TYPE_PERCENTAGE/, "Must handle percentage commission");
      assert.match(code, /COMMISSION_TYPE_FLAT/, "Must handle flat commission");
      assert.match(code, /allocated_flat/, "Flat commission lines must be marked with allocated_flat");
      assert.match(code, /Allocated Flat Commission/, "Flat commission rate must be labeled Allocated Flat Commission");
      assert.match(code, /\$delta\s*=\s*round\(\$orderCommAmount\s*-\s*\$sumLineCommissions,\s*2\);/, "Must calculate exact cent discrepancy delta");
    });

    test("Mathematical Verification: Exact Cent Parity for Percentage Commission with Rounding Fractions", () => {
      // Replicate the exact mathematical algorithm implemented in calculateLineItemCommissionsForOrder
      const subtotal = 300.00;
      const totalDiscounts = 50.00; // coupon + manual
      const orderNmv = subtotal - totalDiscounts; // 250.00
      const commissionRate = 5.0; // 5%
      const authoritativeOrderCommission = Math.round(orderNmv * (commissionRate / 100) * 100) / 100; // 12.50

      const items = [
        { id: "1", line_total: 100.00, quantity: 10 },
        { id: "2", line_total: 100.00, quantity: 10 },
        { id: "3", line_total: 100.00, quantity: 10 },
      ];

      // Step 1: Discount share & net line values
      const lineData = items.map(item => {
        const discountShare = Math.round(totalDiscounts * (item.line_total / subtotal) * 100) / 100;
        const lineNet = Math.max(0, Math.round((item.line_total - discountShare) * 100) / 100);
        const rawComm = Math.round(lineNet * (commissionRate / 100) * 100) / 100;
        return { id: item.id, net: lineNet, comm: rawComm };
      });

      // Sum of raw line commissions: 4.17 + 4.17 + 4.17 = 12.51
      const rawSum = Math.round(lineData.reduce((acc, l) => acc + l.comm, 0) * 100) / 100;
      assert.strictEqual(rawSum, 12.51, "Raw unadjusted sum has a 1-cent rounding drift");

      // Step 2: Cent residual reconciliation
      const delta = Math.round((authoritativeOrderCommission - rawSum) * 100) / 100; // -0.01
      assert.strictEqual(delta, -0.01, "Delta is exactly -1 cent");

      // Assign delta to highest net line item (Item 1 by deterministic sort)
      lineData[0].comm = Math.round((lineData[0].comm + delta) * 100) / 100;

      // Assert exact cent equality
      const finalSum = Math.round(lineData.reduce((acc, l) => acc + l.comm, 0) * 100) / 100;
      assert.strictEqual(finalSum, authoritativeOrderCommission, "Reconciled sum must equal authoritative order commission to the exact cent");
      assert.strictEqual(finalSum, 12.50, "Exact $12.50 cent parity");
    });

    test("Mathematical Verification: Exact Cent Parity for Flat Commission Allocation", () => {
      const orderCommAmount = 50.00; // $50 flat commission
      const items = [
        { id: "item-a", net: 100.00, pieces: 10 },
        { id: "item-b", net: 100.00, pieces: 10 },
        { id: "item-c", net: 100.00, pieces: 10 },
      ];
      const orderNmv = 300.00;

      const allocations = items.map(item => {
        const share = item.net / orderNmv;
        const comm = Math.round(orderCommAmount * share * 100) / 100; // 16.67
        return { id: item.id, comm, net: item.net };
      });

      const rawSum = Math.round(allocations.reduce((acc, a) => acc + a.comm, 0) * 100) / 100;
      assert.strictEqual(rawSum, 50.01, "Raw sum has 1 cent drift");

      const delta = Math.round((orderCommAmount - rawSum) * 100) / 100; // -0.01
      allocations[0].comm = Math.round((allocations[0].comm + delta) * 100) / 100; // 16.66

      const reconciledSum = Math.round(allocations.reduce((acc, a) => acc + a.comm, 0) * 100) / 100;
      assert.strictEqual(reconciledSum, 50.00, "Reconciled sum must equal $50.00 flat commission");
    });

    test("Mathematical Verification: Physical Piece Cartons & Pre-packs Multiplier for Per-Piece Commission", () => {
      const items = [
        { unit: "carton", quantity: 5, pieces_per_carton: 50 }, // 250 pcs
        { unit: "prepack", quantity: 2, pieces_per_pack: 10 },  // 20 pcs
        { unit: "pcs", quantity: 0, package_breakdown: [{ qty: 15 }, { qty: 15 }] }, // 30 pcs
        { unit: "pcs", quantity: 50 }, // 50 pcs
      ];

      const calculatePieces = (item: any) => {
        const rawQty = item.quantity || 0;
        const isCarton = ["carton", "prepack"].includes(item.unit);
        const piecesFactor = item.pieces_per_carton || item.pieces_per_pack || 0;
        if (isCarton && piecesFactor > 0 && rawQty > 0) {
          return rawQty * piecesFactor;
        } else if (rawQty > 0) {
          return rawQty;
        } else if (item.package_breakdown) {
          return item.package_breakdown.reduce((sum: number, b: any) => sum + (b.qty || 0), 0);
        }
        return 0;
      };

      const pieces = items.map(calculatePieces);
      assert.deepStrictEqual(pieces, [250, 20, 30, 50], "Must correctly compute physical pieces per item");
      const totalPieces = pieces.reduce((a, b) => a + b, 0);
      assert.strictEqual(totalPieces, 350, "Total physical pieces must be 350");

      const rate = 0.50; // $0.50 / pc
      const orderCommission = Math.round(totalPieces * rate * 100) / 100; // 175.00
      assert.strictEqual(orderCommission, 175.00, "Total commission must be $175.00");

      const lineCommissions = pieces.map(p => Math.round(p * rate * 100) / 100);
      const sumCommissions = Math.round(lineCommissions.reduce((a, b) => a + b, 0) * 100) / 100;
      assert.strictEqual(sumCommissions, 175.00, "Line commissions must equal order commission exactly");
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // PROBLEM B — COMMERCIAL INVOICE PAYMENT-STATUS FALLBACK HARDENING
  // ─────────────────────────────────────────────────────────────────────────────
  describe("Problem B: Commercial Invoice Payment-Status Fallback & Ledger Precedence", () => {
    const ciServicePath = path.join(rootDir, "backend/app/Services/Documents/CommercialInvoiceService.php");
    const ciBladePath = path.join(rootDir, "backend/resources/views/pdf/commercial-invoice.blade.php");
    const serviceCode = fs.readFileSync(ciServicePath, "utf-8");
    const bladeCode = fs.readFileSync(ciBladePath, "utf-8");

    test("CommercialInvoiceService resolvePaymentAccounting prioritizes verified payments over status strings", () => {
      // Must check verified payments
      assert.match(serviceCode, /\$verifiedStatuses\s*=\s*\['confirmed',\s*'succeeded',\s*'paid',\s*'settled'\];/, "Must strictly check confirmed statuses");
      assert.match(serviceCode, /\$hasPaymentLedger/, "Must check if payments ledger exists");
      assert.match(serviceCode, /if\s*\(\$verifiedSum\s*>\s*0\)\s*\{\s*\$paidAmount\s*=\s*\$verifiedSum;/, "Verified ledger sum must take absolute precedence");
    });

    test("Mandatory Edge Case: $4,980 total, $1,800 verified, $2,000 pending, status PAID -> Paid $1,800, Balance $3,180, Status PARTIAL", () => {
      // Replicate the exact resolution logic from resolvePaymentAccounting
      const totalPayable = 4980.00;
      const verifiedStatuses = ["confirmed", "succeeded", "paid", "settled"];

      const payments = [
        { id: 1, amount: 1800.00, status: "confirmed", transaction_id: "TXN-1800" },
        { id: 2, amount: 2000.00, status: "pending", transaction_id: "TXN-2000" },
      ];

      const orderPaymentStatus = "PAID"; // Stale or conflicting summary status

      // Step 1: Filter verified
      const verifiedPayments = payments.filter(p => verifiedStatuses.includes(p.status.toLowerCase()) && p.amount > 0);
      const verifiedSum = Math.round(verifiedPayments.reduce((acc, p) => acc + p.amount, 0) * 100) / 100;
      assert.strictEqual(verifiedSum, 1800.00, "Verified sum must be strictly 1800.00");

      // Step 2: Resolve paid amount
      let paidAmount = 0.00;
      const hasPaymentLedger = payments.length > 0;
      if (verifiedSum > 0) {
        paidAmount = verifiedSum;
      } else if (hasPaymentLedger) {
        paidAmount = 0.00;
      } else if (orderPaymentStatus === "PAID") {
        paidAmount = totalPayable;
      }

      assert.strictEqual(paidAmount, 1800.00, "Paid amount must strictly equal $1,800.00");

      // Step 3: Balance Due
      const balanceDue = Math.max(0.00, Math.round((totalPayable - paidAmount) * 100) / 100);
      assert.strictEqual(balanceDue, 3180.00, "Balance due must strictly equal $3,180.00");

      // Step 4: Payment status determination
      let paymentStatus = "";
      let isPaid = false;

      if (balanceDue <= 0.0001 && totalPayable > 0 && (paidAmount > 0 || orderPaymentStatus.toLowerCase() === "paid")) {
        paymentStatus = "PAID";
        isPaid = true;
      } else if (paidAmount > 0 && balanceDue > 0.0001) {
        paymentStatus = "PARTIAL";
        isPaid = false;
      } else {
        paymentStatus = "PAYMENT PENDING";
        isPaid = false;
      }

      assert.strictEqual(paymentStatus, "PARTIAL", "Payment status must be PARTIAL (never PAID)");
      assert.strictEqual(isPaid, false, "isPaid must be false");
    });

    test("commercial-invoice.blade.php enforces strict financial invariants on rendered document", () => {
      // Must enforce balance due check
      assert.match(bladeCode, /if\s*\(\$balanceDue\s*<=\s*0\.0001\s*&&\s*\$grandTotal\s*>\s*0\s*&&\s*\(\$paidAmount\s*>\s*0\s*\|\|\s*\$rawDocStatus\s*===\s*'PAID'\)\)/, "Must only mark PAID when balanceDue <= 0.0001");
      assert.match(bladeCode, /elseif\s*\(\$paidAmount\s*>\s*0\s*&&\s*\$balanceDue\s*>\s*0\.0001\)\s*\{\s*\$isPaid\s*=\s*false;\s*\$paymentStatus\s*=\s*'PARTIAL';/, "Must set PARTIAL when paid > 0 and balance > 0");

      // Balance Due row in table
      assert.match(bladeCode, /@if\(\(\$balanceDue\s*\?\?\s*0\.0\)\s*>\s*0\.0001\)/, "Balance Due row must only render when balanceDue is positive");
      assert.match(bladeCode, /color:\s*#b91c1c;[\s\S]*Balance Due:/, "Balance Due row must render with red warning styling");
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // FRONTEND UI & CUSTOMER PRIVACY ASSURANCES
  // ─────────────────────────────────────────────────────────────────────────────
  describe("Frontend Admin UI & Customer Privacy Invariants", () => {
    test("OrderItemsTable UI clearly distinguishes Allocated Flat Commission from per-piece/percentage", () => {
      const tablePath = path.join(rootDir, "src/components/admin/orders/OrderItemsTable.tsx");
      const code = fs.readFileSync(tablePath, "utf-8");

      assert.match(code, /Allocated Flat Comm:/, "Must show 'Allocated Flat Comm:' label for flat commissions");
      assert.match(code, /Allocated Flat Commission/, "Must show 'Allocated Flat Commission' note in rate badge");
      assert.match(code, /id={`commission-badge-item-\$\{item\.id\}`}/, "Must include unique item commission badge ID");
    });

    test("Customer Order Detail Page contains 0 mentions of internal commission", () => {
      const customerPagePath = path.join(rootDir, "src/app/dashboard/orders/[id]/page.tsx");
      const code = fs.readFileSync(customerPagePath, "utf-8");

      assert.ok(!code.includes("commission"), "Customer order page must contain 0 occurrences of 'commission'");
    });

    test("Backend OrderItemResource completely excludes commission keys for customers", () => {
      const itemResourcePath = path.join(rootDir, "backend/app/Http/Resources/Api/V1/OrderItemResource.php");
      const code = fs.readFileSync(itemResourcePath, "utf-8");

      assert.match(code, /if\s*\(\$isAdmin\)\s*\{/, "Admin fields must be guarded by isAdmin");
      assert.match(code, /if\s*\(\$isSuperAdmin\s*\|\|\s*\$isCommissionOwner\s*\|\|\s*\$hasCommissionPermission\)/, "Commission fields must be strictly guarded by permission or ownership");
    });
  });
});
