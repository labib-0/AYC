import fs from "fs";
import path from "path";
import zlib from "zlib";
import { generateCommercialInvoiceDoc, generateProformaInvoiceDoc } from "../src/lib/pdf-generator";
import { OrderRecord } from "../src/services/order.service";

/**
 * Visual & Financial Verification Test Suite
 * Validates Case A (Shipping Excluded) and Case B (Shipping Confirmed)
 * for both Commercial Invoice (CI) and Proforma Invoice (PI).
 */
function extractPdfText(pdfBuffer: Buffer): string {
  const binary = pdfBuffer.toString("binary");
  const streamMatches = binary.match(/stream\r?\n([\s\S]*?)\r?\nendstream/g) || [];
  let extracted = "";

  for (const streamBlock of streamMatches) {
    const rawContent = streamBlock.replace(/^stream\r?\n/, "").replace(/\r?\nendstream$/, "");
    try {
      const decompressed = zlib.inflateSync(Buffer.from(rawContent, "binary")).toString("utf-8");
      extracted += " " + decompressed;
    } catch {
      extracted += " " + rawContent;
    }
  }

  return extracted;
}

export function runDocumentsVerification() {
  console.log("===============================================================================");
  console.log(" AYAAN CLOTHING — COMMERCIAL & PROFORMA DOCUMENTS VISUAL & FINANCIAL TEST");
  console.log("===============================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}`);
      if (detail) console.error(`       Detail: ${detail}`);
      failed++;
    }
  }

  const outputDir = path.join(process.cwd(), "tests", "fixtures", "documents-output");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // ─── Case A: Shipping Excluded ─────────────────────────────────────────────
  // Subtotal: 2,025.00 | Discount: 151.88 | Net Merchandise: 1,873.12 | Shipping: Excluded | Total: 1,873.12
  const orderCaseA: OrderRecord = {
    id: "ord_case_a_001",
    order_number: "ORD-CASE-A",
    user_id: "usr_101",
    shipping_name: "John Doe",
    shipping_company: "Global Apparel Imports LLC",
    shipping_address1: "123 Fashion Blvd",
    shipping_city: "New York",
    shipping_region: "NY",
    shipping_postal_code: "10001",
    shipping_country_code: "US",
    email: "john@globalapparel.com",
    status: "confirmed",
    payment_status: "paid",
    fulfillment_status: "unfulfilled",
    currency: "USD",
    payment_method: "Direct Bank Wire (TT)",
    subtotal: 2025.0,
    subtotal_cents: 202500,
    discount_amount: 151.88,
    discount_cents: 15188,
    shipping_cost: 0.0,
    shipping_cents: 0,
    tax_amount: 0.0,
    tax_cents: 0,
    total_amount: 1873.12,
    total_cents: 187312,
    paid_amount: 1873.12,
    balance_due: 0.0,
    placed_at: "2026-11-14T10:00:00Z",
    created_at: "2026-11-14T10:00:00Z",
    updated_at: "2026-11-14T10:00:00Z",
    payment_confirmed_at: "2026-11-14T10:00:00Z",
    payment_proof_url: "https://example.com/receipts/proof-a.jpg",
    items: [
      {
        id: "item_a1",
        order_id: "ord_case_a_001",
        product_id: "prod_1",
        product_name: "Premium Linen Shirt",
        sku: "AYN-SHI-001",
        quantity: 450,
        unit_price: 4.5,
        unit_price_cents: 450,
        line_total: 2025.0,
        line_total_cents: 202500,
      },
    ],
  };

  // ─── Case B: Shipping Confirmed ───────────────────────────────────────────
  // Subtotal: 2,025.00 | Discount: 151.88 | Net Merchandise: 1,873.12 | Shipping: 125.00 | Total: 1,998.12
  const orderCaseB: OrderRecord = {
    ...orderCaseA,
    id: "ord_case_b_002",
    order_number: "ORD-CASE-B",
    shipping_cost: 125.0,
    shipping_cents: 12500,
    total_amount: 1998.12,
    total_cents: 199812,
    paid_amount: 1998.12,
    balance_due: 0.0,
  };

  console.log("▶ 1. Generating Case A Documents (Shipping Excluded)");
  const piDocA = generateProformaInvoiceDoc(orderCaseA);
  const ciDocA = generateCommercialInvoiceDoc(orderCaseA);

  const piPdfPathA = path.join(outputDir, "PI-Case-A-Shipping-Excluded.pdf");
  const ciPdfPathA = path.join(outputDir, "CI-Case-A-Shipping-Excluded.pdf");

  const piBufferA = Buffer.from(piDocA.output("arraybuffer"));
  const ciBufferA = Buffer.from(ciDocA.output("arraybuffer"));

  fs.writeFileSync(piPdfPathA, piBufferA);
  fs.writeFileSync(ciPdfPathA, ciBufferA);

  assert(fs.existsSync(piPdfPathA) && fs.statSync(piPdfPathA).size > 2000, "PI Case A PDF generated successfully (> 2 KB)");
  assert(fs.existsSync(ciPdfPathA) && fs.statSync(ciPdfPathA).size > 2000, "CI Case A PDF generated successfully (> 2 KB)");

  const ciTextA = extractPdfText(ciBufferA);
  assert(ciTextA.includes("Shipping Fee:"), "CI Case A output includes 'Shipping Fee:' label");
  assert(ciTextA.includes("Excluded"), "CI Case A output displays 'Excluded' for zero shipping fee");
  assert(!ciTextA.includes("Shipping Fee: $0.00"), "CI Case A output does not include 'Shipping Fee: $0.00'");

  const piTextA = extractPdfText(piBufferA);
  assert(piTextA.includes("FINANCIAL SUMMARY"), "PI Case A output includes 'FINANCIAL SUMMARY' heading");
  assert(piTextA.includes("Shipping Charge:"), "PI Case A output includes 'Shipping Charge:' label");
  assert(piTextA.includes("Excluded"), "PI Case A output displays 'Excluded' for shipping charge");
  assert(piTextA.includes("$1,873.12"), "PI Case A total equals $1,873.12 USD ($2,025.00 - $151.88)");

  console.log("\n▶ 2. Generating Case B Documents (Shipping Confirmed: $125.00)");
  const piDocB = generateProformaInvoiceDoc(orderCaseB);
  const ciDocB = generateCommercialInvoiceDoc(orderCaseB);

  const piPdfPathB = path.join(outputDir, "PI-Case-B-Shipping-Confirmed.pdf");
  const ciPdfPathB = path.join(outputDir, "CI-Case-B-Shipping-Confirmed.pdf");

  const piBufferB = Buffer.from(piDocB.output("arraybuffer"));
  const ciBufferB = Buffer.from(ciDocB.output("arraybuffer"));

  fs.writeFileSync(piPdfPathB, piBufferB);
  fs.writeFileSync(ciPdfPathB, ciBufferB);

  assert(fs.existsSync(piPdfPathB) && fs.statSync(piPdfPathB).size > 2000, "PI Case B PDF generated successfully (> 2 KB)");
  assert(fs.existsSync(ciPdfPathB) && fs.statSync(ciPdfPathB).size > 2000, "CI Case B PDF generated successfully (> 2 KB)");

  const ciTextB = extractPdfText(ciBufferB);
  assert(ciTextB.includes("$125.00"), "CI Case B output displays formatted '$125.00' for confirmed shipping fee");
  assert(ciTextB.includes("$1,998.12"), "CI Case B total payable equals $1,998.12 USD ($1,873.12 + $125.00)");

  // PI always excludes shipping from merchandise payable
  const piTextB = extractPdfText(piBufferB);
  assert(piTextB.includes("Excluded"), "PI Case B continues to display 'Excluded' for shipping charge");
  assert(piTextB.includes("$1,873.12"), "PI Case B merchandise total remains $1,873.12 (shipping excluded)");

  console.log("\n===============================================================================");
  console.log(` DOCUMENT TESTS SUMMARY: ${passed} PASSED / ${failed} FAILED`);
  console.log("===============================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runDocumentsVerification();
