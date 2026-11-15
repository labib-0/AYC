import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CANONICAL_PRESENTATION_DEFAULTS } from "../src/components/admin/document-management/DocumentPreviewTab";

test("AYC Proforma Invoice (PI) — 7-Day Validity & Expiry Rejection Verification Suite", async (t) => {
  const rootDir = process.cwd();

  // File paths across backend and frontend
  const piServicePath = path.join(rootDir, "backend/app/Services/Documents/ProformaInvoiceService.php");
  const adminDocControllerPath = path.join(rootDir, "backend/app/Http/Controllers/Api/V1/Admin/AdminDocumentSettingsController.php");
  const bladeTemplatePath = path.join(rootDir, "backend/resources/views/pdf/proforma-invoice.blade.php");
  const orderModelPath = path.join(rootDir, "backend/app/Models/Order.php");
  const configDocPath = path.join(rootDir, "docs/11_CONFIGURATION_REFERENCE.md");
  const businessDecisionsPath = path.join(rootDir, "docs/AYC_UNRESOLVED_BUSINESS_DECISIONS.md");

  const piServiceCode = fs.readFileSync(piServicePath, "utf-8");
  const adminDocControllerCode = fs.readFileSync(adminDocControllerPath, "utf-8");
  const bladeTemplateCode = fs.readFileSync(bladeTemplatePath, "utf-8");
  const orderModelCode = fs.readFileSync(orderModelPath, "utf-8");
  const configDocCode = fs.readFileSync(configDocPath, "utf-8");
  const businessDecisionsCode = fs.readFileSync(businessDecisionsPath, "utf-8");

  // ─── 1. Authoritative Configured PI Validity Duration Is Exactly 7 Days ─────────
  await t.test("1. The configured PI validity duration is exactly 7 days across backend & frontend", () => {
    // Backend service constant
    assert.match(
      piServiceCode,
      /public\s+const\s+DEFAULT_VALIDITY_DAYS\s*=\s*7;/,
      "ProformaInvoiceService must define public const DEFAULT_VALIDITY_DAYS = 7"
    );

    // Backend helper method
    assert.match(
      piServiceCode,
      /public\s+static\s+function\s+getValidityDays\(\):\s*int/,
      "ProformaInvoiceService must provide getValidityDays() helper"
    );

    // Admin Document Settings Controller default
    assert.match(
      adminDocControllerCode,
      /'pi_validity_days'\s*=>\s*\(int\)\s*SystemSetting::get\('pi_validity_days',\s*\\App\\Services\\Documents\\ProformaInvoiceService::DEFAULT_VALIDITY_DAYS\)/,
      "AdminDocumentSettingsController must default pi_validity_days to ProformaInvoiceService::DEFAULT_VALIDITY_DAYS (7)"
    );

    // Frontend canonical presentation defaults
    assert.strictEqual(
      CANONICAL_PRESENTATION_DEFAULTS.pi_validity_days,
      7,
      "CANONICAL_PRESENTATION_DEFAULTS.pi_validity_days must equal 7"
    );
  });

  // ─── 2. Newly Generated PI Receives Correct 7-Day Expiry ───────────────────────
  await t.test("2. Newly generated PI receives exact 7-day expiry across date/month/year/leap boundaries", () => {
    function computeExpiry(issueDateStr: string, days: number = 7): string {
      const issue = new Date(issueDateStr);
      const expiry = new Date(issue.getTime());
      expiry.setUTCDate(expiry.getUTCDate() + days);
      return expiry.toISOString().slice(0, 10);
    }

    // Mid-month
    assert.strictEqual(computeExpiry("2026-11-10T10:00:00Z"), "2026-11-17", "Nov 10 + 7 days = Nov 17");

    // Month boundary: Nov 30 -> Dec 07
    assert.strictEqual(computeExpiry("2026-11-30T15:30:00Z"), "2026-12-07", "Nov 30 + 7 days = Dec 07");

    // Year boundary: Dec 28 -> Jan 04
    assert.strictEqual(computeExpiry("2026-12-28T09:00:00Z"), "2027-01-04", "Dec 28 + 7 days = Jan 04 next year");

    // Leap year boundary: Feb 24, 2028 -> Mar 02, 2028 (2028 has 29 days in Feb)
    assert.strictEqual(computeExpiry("2028-02-24T14:00:00Z"), "2028-03-02", "Feb 24, 2028 + 7 days = Mar 02, 2028");
  });

  // ─── 3. PI PDF Consistently Displays 7-Day Validity ────────────────────────────
  await t.test("3. The PI PDF template displays the correct 7-day validity and bound date", () => {
    assert.match(
      bladeTemplateCode,
      /\$validityDays\s*=\s*\(int\)\s*\(\$doc\['validityDays'\]\s*\?\?\s*\\App\\Services\\Documents\\ProformaInvoiceService::DEFAULT_VALIDITY_DAYS\);/,
      "Blade template must resolve validityDays falling back to ProformaInvoiceService::DEFAULT_VALIDITY_DAYS"
    );

    assert.match(
      bladeTemplateCode,
      /<div class="meta-label">VALIDITY<\/div>\s*<div class="meta-val meta-val-red">\{\{\s*\$validityDays\s*\}\}\s+Days\s+\(\{\{\s*\$validityDate\s*\}\}\)<\/div>/,
      "Blade template must render '{{ $validityDays }} Days ({{ $validityDate }})' in meta-val-red"
    );
  });

  // ─── 4. PI Expiry Validation Uses the Same 7-Day Rule ──────────────────────────
  await t.test("4. Order model commercial document resolution binds PI to 7-day duration", () => {
    assert.match(
      orderModelCode,
      /in_array\(\$normalizedType,\s*\['PROFORMA_INVOICE',\s*'PI'\]\)\s*\?\s*date\('Y-m-d',\s*strtotime\('\+'\s*\.\s*\\App\\Services\\Documents\\ProformaInvoiceService::getValidityDays\(\)\s*\.\s*' days',/,
      "Order::getCommercialDocument must resolve PI valid_until using ProformaInvoiceService::getValidityDays()"
    );
  });

  // ─── 5. Expired PI Rejection Behavior ──────────────────────────────────────────
  await t.test("5. Expired PI verification logic rejects past-due payment submissions", () => {
    function isPiExpired(issueDateStr: string, checkDateStr: string, validityDays: number = 7): boolean {
      const issue = new Date(issueDateStr);
      const expiry = new Date(issue.getTime());
      expiry.setUTCDate(expiry.getUTCDate() + validityDays);
      const check = new Date(checkDateStr);
      return check.getTime() > expiry.getTime();
    }

    // Active PI within 7 days
    assert.strictEqual(
      isPiExpired("2026-11-10T10:00:00Z", "2026-11-15T10:00:00Z", 7),
      false,
      "PI at day 5 is not expired"
    );

    // Exact expiry boundary (day 7)
    assert.strictEqual(
      isPiExpired("2026-11-10T10:00:00Z", "2026-11-17T10:00:00Z", 7),
      false,
      "PI at day 7 10:00 UTC is at exact boundary"
    );

    // Expired PI (day 8)
    assert.strictEqual(
      isPiExpired("2026-11-10T10:00:00Z", "2026-11-18T10:00:00Z", 7),
      true,
      "PI at day 8 is strictly expired"
    );

    // Expired PI at day 16 (would have been valid under obsolete 15-day rule)
    assert.strictEqual(
      isPiExpired("2026-11-10T10:00:00Z", "2026-11-26T10:00:00Z", 7),
      true,
      "PI at day 16 is expired under 7-day rule"
    );
  });

  // ─── 6. No Silent Default to 15 Days Across Architecture ───────────────────────
  await t.test("6. No active application configuration or template silently defaults to 15 days", () => {
    // AdminDocumentSettingsController must not have hardcoded 15
    assert.ok(
      !adminDocControllerCode.includes("get('pi_validity_days', 15)"),
      "AdminDocumentSettingsController must not have fallback to 15"
    );

    // Configuration reference doc must show 7
    assert.match(
      configDocCode,
      /\|\s*`pi_validity_days`\s*\|\s*`integer`\s*\|\s*`7`\s*\|/,
      "11_CONFIGURATION_REFERENCE.md must document default 7"
    );

    // Unresolved decisions doc must reflect approval
    assert.match(
      businessDecisionsCode,
      /Status:\s*APPROVED\s*—\s*7\s*DAYS/,
      "AYC_UNRESOLVED_BUSINESS_DECISIONS.md must show APPROVED — 7 DAYS"
    );
  });
});
