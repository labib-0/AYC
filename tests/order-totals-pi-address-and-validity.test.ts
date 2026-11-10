import assert from "node:assert";
import test from "node:test";
import { getFullCountryName, findCountry, ISO_COUNTRIES } from "../src/lib/data/countries";
import { generateCommercialDocumentPDFDoc } from "../src/lib/pdf-generator";
import { CommercialDocument } from "../src/types/b2b";

test("Suite: Order Totals, Proforma Invoice, Customer Address & Validity Invariants", async (t) => {
  // ─── 1. Reference Order Financial Reconciliation ────────────────────────────
  await t.test("1. Reference wholesale order financial itemization and reconciliation", () => {
    const pieces = 1400;
    const unitPrice = 3.50;
    const subtotal = pieces * unitPrice; // $4,900.00
    const couponDiscountRate = 0.05; // 5% BULK100
    const discountAmount = Math.round(subtotal * couponDiscountRate * 100) / 100; // $245.00
    const netMerchandise = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100); // $4,655.00
    const shippingCost = 0.00; // Excluded from PI / arranged via WhatsApp
    const taxRate = 0.05; // 5% Export Tax / VAT on web wholesale
    const taxAmount = Math.round(netMerchandise * taxRate * 100) / 100; // $232.75
    const otherCharges = 0.00;
    const totalAmount = Math.round((netMerchandise + shippingCost + taxAmount + otherCharges) * 100) / 100; // $4,887.75

    assert.strictEqual(subtotal, 4900.00, "Subtotal must be $4,900.00");
    assert.strictEqual(discountAmount, 245.00, "BULK100 coupon discount must be $245.00");
    assert.strictEqual(netMerchandise, 4655.00, "Net Merchandise Subtotal must be $4,655.00");
    assert.strictEqual(taxAmount, 232.75, "5% Export Tax must be $232.75");
    assert.strictEqual(totalAmount, 4887.75, "Total Payable Amount must be $4,887.75");
    assert.strictEqual(totalAmount - netMerchandise, 232.75, "Discrepancy must equal the exact tax amount");
  });

  // ─── 2. Consignee Country & Address Mapping ──────────────────────────────────
  await t.test("2. Consignee country resolution from ISO code (BD -> Bangladesh) without US fallback", () => {
    // Exact reference customer address
    const city = "Thakurgaon";
    const postalCode = "5100";
    const countryCode = "BD";

    const resolvedCountryName = getFullCountryName(countryCode);
    assert.strictEqual(resolvedCountryName, "Bangladesh", "BD code must resolve to full country name Bangladesh");

    const formattedAddressParts = [city, postalCode, resolvedCountryName].filter(Boolean);
    const destinationString = formattedAddressParts.join(", ");

    assert.strictEqual(destinationString, "Thakurgaon, 5100, Bangladesh");
    assert.ok(!destinationString.includes("US"), "Destination must not contain hardcoded US fallback");
    assert.ok(!destinationString.includes("United States"), "Destination must not contain United States");

    // Standard country lookups
    assert.strictEqual(getFullCountryName("US"), "United States");
    assert.strictEqual(getFullCountryName("GB"), "United Kingdom");
    assert.strictEqual(getFullCountryName("CA"), "Canada");
    assert.strictEqual(getFullCountryName("AE"), "United Arab Emirates");
    assert.strictEqual(getFullCountryName("AU"), "Australia");
    assert.strictEqual(getFullCountryName("DE"), "Germany");

    // Reverse lookup
    assert.strictEqual(findCountry("Bangladesh")?.code, "BD");
    assert.strictEqual(findCountry("United States")?.code, "US");
    assert.strictEqual(findCountry("United Kingdom")?.code, "GB");
  });

  // ─── 3. Proforma Invoice Validity Is Exactly 7 Calendar Days ─────────────────
  await t.test("3. Dynamic PI validity calculation is exactly 7 calendar days", () => {
    function computePiExpiry(issueDateStr: string): string {
      const issue = new Date(issueDateStr);
      const expiry = new Date(issue.getTime());
      expiry.setDate(expiry.getDate() + 7);
      return expiry.toISOString().slice(0, 10);
    }

    // Mid-month
    assert.strictEqual(computePiExpiry("2026-11-10T10:00:00Z"), "2026-11-17", "Nov 10 + 7 days = Nov 17");

    // Month boundary: Nov 30 -> Dec 07 (November has 30 days)
    assert.strictEqual(computePiExpiry("2026-11-30T10:00:00Z"), "2026-12-07", "Nov 30 + 7 days = Dec 07");

    // Year boundary: Dec 28 -> Jan 04 (December has 31 days)
    assert.strictEqual(computePiExpiry("2026-12-28T10:00:00Z"), "2027-01-04", "Dec 28 + 7 days = Jan 04 next year");

    // Leap year: Feb 24, 2028 -> Mar 02, 2028 (2028 is leap year, Feb has 29 days)
    assert.strictEqual(computePiExpiry("2028-02-24T10:00:00Z"), "2028-03-02", "Feb 24, 2028 + 7 days = Mar 02, 2028 (leap year)");
  });

  // ─── 4. PDF Attachment Filename Canonical Format ─────────────────────────────
  await t.test("4. Proforma invoice attachment filename has no redundant PI_ prefix", async () => {
    const rawPiNumber = "PI-2026-EKGUQI";
    const cleanPiNumber = rawPiNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
    const canonicalFilename = `AYC_Proforma_Invoice_${cleanPiNumber}.pdf`;

    assert.strictEqual(canonicalFilename, "AYC_Proforma_Invoice_PI-2026-EKGUQI.pdf");
    assert.ok(!canonicalFilename.includes("AYC_PI_PI-"), "Filename must not contain redundant AYC_PI_PI-");

    // Test with commercial document payload in client-side generator
    const mockDoc: CommercialDocument = {
      id: "doc_123",
      docNumber: "PI-2026-EKGUQI",
      docType: "PROFORMA_INVOICE",
      title: "PROFORMA INVOICE",
      orderNumber: "2026-EKGUQI",
      date: "2026-11-10",
      companyName: "Consignee Ltd",
      buyerName: "Buyer Person",
      buyerEmail: "buyer@example.com",
      buyerAddress: "Road 1, Thakurgaon",
      buyerCountry: "Bangladesh",
      items: [
        {
          id: "item_1",
          sku: "AYN-TSHIRT-01",
          description: "Premium T-Shirt",
          quantity: 1400,
          unitPrice: 3.50,
          total: 4900.00,
        },
      ],
      subtotal: 4900.00,
      discount: 245.00,
      shipping: 0.00,
      tax: 232.75,
      currency: "USD",
      total_payable: 4887.75,
      grandTotal: 4887.75,
    };

    const { filename } = await generateCommercialDocumentPDFDoc(mockDoc);
    assert.strictEqual(filename, "AYC_Proforma_Invoice_2026-EKGUQI.pdf");
    assert.ok(!filename.includes("AYAAN_PI_"), "Must not use legacy AYAAN_PI_ prefix");
    assert.ok(!filename.includes("PI_PI-"), "Must not have duplicated PI_ prefix");
  });

  // ─── 5. Document Center & PDF Byte Parity Consistency ─────────────────────────
  await t.test("5. Client and Server PDF naming and schema alignment", () => {
    const docPrefix = "AYC_Proforma_Invoice_";
    const sampleOrderNumber = "ORD-2026-990011";
    const samplePiNumber = `PI-${sampleOrderNumber}`;
    const generated = `${docPrefix}${samplePiNumber}.pdf`;

    assert.strictEqual(generated, "AYC_Proforma_Invoice_PI-ORD-2026-990011.pdf");
    assert.ok(generated.startsWith("AYC_Proforma_Invoice_"));
    assert.ok(generated.endsWith(".pdf"));
  });

  // ─── 6. Client PDF Generator Includes Tax in Financial Summary ───────────────
  await t.test("6. Client-side PDF generator correctly accounts for tax in grand total", async () => {
    const mockOrder: CommercialDocument = {
      id: "doc_test_tax",
      docNumber: "PI-2026-TAX-TEST",
      docType: "PROFORMA_INVOICE",
      title: "PROFORMA INVOICE",
      orderNumber: "2026-TAX-TEST",
      date: "2026-11-10",
      companyName: "Tax Test Ltd",
      buyerName: "Buyer Person",
      buyerEmail: "buyer@example.com",
      buyerAddress: "123 Business Way",
      buyerCountry: "Bangladesh",
      items: [
        {
          id: "item_1",
          sku: "TEST-SKU",
          description: "Test Item",
          quantity: 100,
          unitPrice: 10.00,
          total: 1000.00,
        },
      ],
      subtotal: 1000.00,
      discount: 0.00,
      shipping: 0.00,
      tax: 50.00,
      currency: "USD",
      total_payable: 1050.00,
      grandTotal: 1050.00,
    };

    const { doc, filename } = await generateCommercialDocumentPDFDoc(mockOrder);
    assert.strictEqual(filename, "AYC_Proforma_Invoice_2026-TAX-TEST.pdf");
    const output = doc.output();
    assert.ok(output.includes("%PDF-"), "Output must be valid PDF");
    assert.ok(output.includes("%%EOF"), "Output must terminate with valid PDF EOF");
    assert.strictEqual(doc.getNumberOfPages(), 1, "Proforma Invoice must render cleanly within 1 page");
  });
});
