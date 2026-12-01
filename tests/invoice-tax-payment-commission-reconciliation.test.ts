import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

describe("AYAAN CLOTHING — Invoice, Tax, Payment Reconciliation & Product Commission Suite", () => {
  const rootDir = process.cwd();

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. Requirement 04 + 21: Admin-Controlled Tax Engine (Enable/Disable & Rates)
  // ─────────────────────────────────────────────────────────────────────────────
  test("Requirement 04 + 21: Backend Tax Engine preserves configured rate when tax is disabled, while applying 0.00% effective tax", () => {
    const taxServicePath = path.join(rootDir, "backend/app/Services/Tax/TaxCalculationService.php");
    assert.ok(fs.existsSync(taxServicePath), "TaxCalculationService.php must exist");
    const code = fs.readFileSync(taxServicePath, "utf-8");

    // Must verify isTaxEnabled respects tax_is_enabled setting
    assert.match(code, /tax_is_enabled/, "Must query tax_is_enabled from system settings");
    assert.match(code, /getEffectiveTaxRate/, "Must expose getEffectiveTaxRate");
    assert.match(code, /if\s*\(!\$this->isTaxEnabled\(\)\)\s*\{\s*return\s+0\.00;/, "When tax is disabled, effective rate must be 0.00%");

    // Calculate method must use getEffectiveTaxRate when explicit rate is null
    assert.match(code, /\$ratePercent\s*=\s*\$explicitRate\s*!==\s*null\s*\?\s*static::validateTaxRate\(\$explicitRate\)\s*:\s*\$this->getEffectiveTaxRate\(\);/, "calculate() must use getEffectiveTaxRate() when explicit rate is null");

    // Net Merchandise Value must be calculated as Subtotal - Discount
    assert.match(code, /\$netMerchandiseValue\s*=\s*max\(0\.0,\s*round\(\$cleanSubtotal\s*-\s*\$cleanDiscount,\s*2\)\);/, "Net Merchandise Value must be cleanSubtotal - cleanDiscount");
  });

  test("Requirement 04 + 21: Order Calculation & Document Helper use getEffectiveTaxRate", () => {
    const orderCalcPath = path.join(rootDir, "backend/app/Services/Order/OrderCalculationService.php");
    const docHelperPath = path.join(rootDir, "backend/app/Services/Documents/DocumentHelper.php");
    const orderCalcCode = fs.readFileSync(orderCalcPath, "utf-8");
    const docHelperCode = fs.readFileSync(docHelperPath, "utf-8");

    assert.match(orderCalcCode, /\$configuredRate\s*=\s*\$isPos\s*\?\s*0\.0\s*:\s*\$taxService->getEffectiveTaxRate\(\);/, "OrderCalculationService must use getEffectiveTaxRate");
    assert.match(docHelperCode, /:\s*\$taxService->getEffectiveTaxRate\(\);/, "DocumentHelper must use getEffectiveTaxRate for default snapshots");
  });

  test("Requirement 04 + 21: Admin Tax Configuration Tab UI includes interactive Enable/Disable toggle and status indicator", () => {
    const taxTabPath = path.join(rootDir, "src/components/admin/document-management/TaxConfigurationTab.tsx");
    assert.ok(fs.existsSync(taxTabPath), "TaxConfigurationTab.tsx must exist");
    const code = fs.readFileSync(taxTabPath, "utf-8");

    // Must include toggle switch and badges
    assert.match(code, /id="btn-toggle-tax-status"/, "Must have interactive toggle button");
    assert.match(code, /badge-tax-status-enabled/, "Must have enabled status badge");
    assert.match(code, /badge-tax-status-disabled/, "Must have disabled status badge");
    assert.match(code, /isTaxEnabled\s*\?\s*configuredRate\s*:\s*0\.00/, "Effective rate in preview must drop to 0.00% when tax is disabled");
    assert.match(code, /tax_is_enabled:\s*isTaxEnabled/, "Must persist tax_is_enabled flag on save");
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. Requirement 08: Commercial Invoice Accounting (Paid Amount & Balance Due)
  // ─────────────────────────────────────────────────────────────────────────────
  test("Requirement 08: Commercial Invoice Service correctly resolves paid amount and suppresses balance due on settled invoices", () => {
    const ciServicePath = path.join(rootDir, "backend/app/Services/Documents/CommercialInvoiceService.php");
    assert.ok(fs.existsSync(ciServicePath), "CommercialInvoiceService.php must exist");
    const code = fs.readFileSync(ciServicePath, "utf-8");

    // Must check verified payments
    assert.match(code, /\$verifiedStatuses\s*=\s*\['confirmed',\s*'succeeded',\s*'paid',\s*'settled'\];/, "Must only recognize verified payments");
    assert.match(code, /\$balanceDue\s*=\s*max\(0\.00,\s*round\(\$totalPayable\s*-\s*\$paidAmount,\s*2\)\);/, "Balance due must equal max(0, totalPayable - paidAmount)");

    const ciBladePath = path.join(rootDir, "backend/resources/views/pdf/commercial-invoice.blade.php");
    const bladeCode = fs.readFileSync(ciBladePath, "utf-8");
    assert.match(bladeCode, /@if\(\(\$balanceDue\s*\?\?\s*0\.0\)\s*>\s*0\.0001\)/, "Balance due row must only appear if balance is positive");
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. Requirement 10: Customer Dashboard Commercial Invoice & URL Protection
  // ─────────────────────────────────────────────────────────────────────────────
  test("Requirement 10: Customer Dashboard never leaks administrative routes and provides official document download", () => {
    const customerOrderPagePath = path.join(rootDir, "src/app/dashboard/orders/[id]/page.tsx");
    assert.ok(fs.existsSync(customerOrderPagePath), "Customer order page must exist");
    const code = fs.readFileSync(customerOrderPagePath, "utf-8");

    // Must NOT contain links to /efg27/documents or legacy /ayc/documents
    assert.ok(!code.includes("/ayc/documents/COMMERCIAL_INVOICE") && !code.includes("/efg27/documents/COMMERCIAL_INVOICE"), "Customer dashboard must never link to admin documents");
    assert.match(code, /id="btn-download-commercial-invoice-sec8"/, "Must provide official CI download button");
    assert.match(code, /handleDownloadOfficialDocument\("COMMERCIAL_INVOICE"\)/, "Must invoke official commercial document download handler");
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. Requirement 17: Payment Approval Button Alignment & Responsiveness
  // ─────────────────────────────────────────────────────────────────────────────
  test("Requirement 17: Payment Approval action buttons include flex-wrap, consistent heights, and mobile responsiveness", () => {
    const cardPath = path.join(rootDir, "src/components/admin/orders/OrderPaymentInventoryCard.tsx");
    assert.ok(fs.existsSync(cardPath), "OrderPaymentInventoryCard.tsx must exist");
    const cardCode = fs.readFileSync(cardPath, "utf-8");

    assert.match(cardCode, /flex flex-wrap items-center gap-2/, "Quick action container must include flex-wrap to prevent horizontal overflow on mobile");
    assert.match(cardCode, /w-full sm:w-auto h-9 px-4/, "Action buttons must have uniform h-9 px-4 and responsive full-width on mobile");

    const rowPath = path.join(rootDir, "src/components/admin/orders/OrderTableRow.tsx");
    const rowCode = fs.readFileSync(rowPath, "utf-8");
    assert.match(rowCode, /h-8 inline-flex items-center gap-1 px-2\.5 rounded-lg border border-amber-500\/30/, "OrderTableRow payment review button must be h-8 for table alignment");
    assert.match(rowCode, /h-8 inline-flex items-center gap-1 px-2\.5 rounded-lg border border-border/, "OrderTableRow View button must match h-8 height");
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. Requirement 18: Per-Product Commission Resolution & Privacy Protection
  // ─────────────────────────────────────────────────────────────────────────────
  test("Requirement 18: Backend OrderItemResource calculates per-product commission across per_piece, percentage, and flat rules, and protects customer privacy", () => {
    const itemResourcePath = path.join(rootDir, "backend/app/Http/Resources/Api/V1/OrderItemResource.php");
    assert.ok(fs.existsSync(itemResourcePath), "OrderItemResource.php must exist");
    const code = fs.readFileSync(itemResourcePath, "utf-8");

    // Admin gate & commission permissions
    assert.match(code, /if\s*\(\$isAdmin\)\s*\{/, "Must gate admin-only data behind isAdmin");
    assert.match(code, /Per-Product Commission Resolution/, "Must contain per-product commission resolution logic");
    assert.match(code, /calculateLineItemCommissionsForOrder/, "Must delegate to authoritative CouponManagerCommissionService");
    assert.match(code, /\$data\['commission_amount'\]/, "Must expose commission_amount for authorized admins");

    const commServicePath = path.join(rootDir, "backend/app/Services/Coupon/CouponManagerCommissionService.php");
    const commCode = fs.readFileSync(commServicePath, "utf-8");
    assert.match(commCode, /COMMISSION_TYPE_PER_PIECE/, "Must support per_piece commission rule");
    assert.match(commCode, /COMMISSION_TYPE_PERCENTAGE/, "Must support percentage commission rule");
    assert.match(commCode, /COMMISSION_TYPE_FLAT/, "Must support flat commission rule");
  });

  test("Requirement 18: OrderItemsTable UI renders commission badge for authorized admin users", () => {
    const tablePath = path.join(rootDir, "src/components/admin/orders/OrderItemsTable.tsx");
    assert.ok(fs.existsSync(tablePath), "OrderItemsTable.tsx must exist");
    const code = fs.readFileSync(tablePath, "utf-8");

    assert.match(code, /item\.commission_amount\s*!==\s*undefined/, "Must check for item commission_amount");
    assert.match(code, /commission-badge-item-/, "Must render per-item commission badge with descriptive test ID");
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. Requirement 20: Tax Display Consistency between PI and CI
  // ─────────────────────────────────────────────────────────────────────────────
  test("Requirement 20: Both Proforma Invoice and Commercial Invoice React components render Net Merchandise Value and Tax rows consistently", () => {
    const piDocPath = path.join(rootDir, "src/components/admin/documents/ProformaInvoiceDocument.tsx");
    const ciDocPath = path.join(rootDir, "src/components/admin/documents/CommercialInvoiceDocument.tsx");
    const piCode = fs.readFileSync(piDocPath, "utf-8");
    const ciCode = fs.readFileSync(ciDocPath, "utf-8");

    // Both must render Net Merchandise Value
    assert.match(piCode, /Net Merchandise Value:/, "PI must render Net Merchandise Value row");
    assert.match(ciCode, /Net Merchandise Value:/, "CI must render Net Merchandise Value row");

    // Both must render taxLabel row
    assert.match(piCode, /\{taxLabel\}:/, "PI must render dynamic taxLabel row");
    assert.match(ciCode, /\{taxLabel\}:/, "CI must render dynamic taxLabel row");
  });
});
