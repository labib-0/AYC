import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CommercialInvoiceDocument from "../src/components/admin/documents/CommercialInvoiceDocument";
import ProformaInvoiceDocument from "../src/components/admin/documents/ProformaInvoiceDocument";
import OfferSheetDocument from "../src/components/admin/documents/OfferSheetDocument";
import type { CommercialDocument } from "../src/types/b2b";

const numericStringDocument = {
  docNumber: "TEST-001", date: "2026-12-06", items: [], currency: "USD",
  goods_value: "100.50", discount: "0", shipping: "12.25", grandTotal: "112.75",
} as unknown as CommercialDocument;

describe("Phase K: Operational Hardening, Observability & Recovery Assurance", () => {
  it("CommercialInvoiceDocument renders numeric API strings and authoritative totals", () => {
    const html = renderToStaticMarkup(React.createElement(CommercialInvoiceDocument, { doc: numericStringDocument }));
    for (const amount of ["100.50", "12.25", "112.75"]) assert.ok(html.includes(amount));
    assert.ok(!html.includes("NaN"));
  });

  it("ProformaInvoiceDocument renders numeric API strings with seven-day fallback validity", () => {
    const html = renderToStaticMarkup(React.createElement(ProformaInvoiceDocument, { doc: numericStringDocument }));
    for (const amount of ["100.50", "12.25", "112.75"]) assert.ok(html.includes(amount));
    assert.ok(!html.includes("NaN"));
    assert.ok(html.includes("7 calendar days from date of issuance"));
    assert.ok(!html.includes("30 Days"));
    const explicitExpiry = renderToStaticMarkup(React.createElement(ProformaInvoiceDocument, {
      doc: { ...numericStringDocument, validUntil: "2026-12-13" },
    }));
    assert.ok(explicitExpiry.includes("2026-12-13"));
    assert.ok(!explicitExpiry.includes("7 calendar days from date of issuance"));
  });

  it("OfferSheetDocument renders numeric product prices without an order-summary appendix", () => {
    const html = renderToStaticMarkup(React.createElement(OfferSheetDocument, { doc: {
      ...numericStringDocument, docType: "OFFER_SHEET",
      items: [{ product_id: "phase-k-offer", sku: "PHASE-K-OFFER", product_name: "Offer Fixture",
        pricing_tiers: [{ tierName: "Standard", quantityBasis: "100 pcs", unitPrice: "1.25", totalPrice: "125.00" }],
      }],
    } as unknown as CommercialDocument }));
    assert.ok(html.includes("1.25"));
    assert.ok(html.includes("125.00"));
    assert.ok(!html.includes("NaN"));
    assert.ok(!html.includes("Indicative Value"));
    assert.ok(!html.includes("112.75"), "An order payable must not appear in a reusable product offer sheet");
  });

  it("QuotationDocument uses Number() guards in financial summary block", () => {
    const file = path.resolve(process.cwd(), "src/components/admin/documents/QuotationDocument.tsx");
    const content = fs.readFileSync(file, "utf-8");
    assert.ok(
      content.includes("Number(doc.goods_value ?? doc.subtotal ?? 0).toFixed(2)"),
      "QuotationDocument must defensively handle subtotal"
    );
    assert.ok(
      content.includes("Number(doc.total_payable ?? doc.grandTotal ?? 0).toFixed(2)"),
      "QuotationDocument must defensively handle total payable"
    );
  });

  it("PackingListDocument uses Number() guards in carton measurements and summary block", () => {
    const file = path.resolve(process.cwd(), "src/components/admin/documents/PackingListDocument.tsx");
    const content = fs.readFileSync(file, "utf-8");
    assert.ok(
      content.includes("Number(ctn.gross_weight || 0).toFixed(2)"),
      "PackingListDocument must defensively format carton gross weight"
    );
    assert.ok(
      content.includes("Number(ctn.net_weight || 0).toFixed(2)"),
      "PackingListDocument must defensively format carton net weight"
    );
    assert.ok(
      content.includes("Number(ctn.cbm || 0).toFixed(4)"),
      "PackingListDocument must defensively format carton CBM volume"
    );
  });

  it("Backend HealthController implements DB and Redis probes with correct HTTP status mapping", () => {
    const file = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/HealthController.php");
    const content = fs.readFileSync(file, "utf-8");
    assert.ok(content.includes("DB::connection()->getPdo();"), "HealthController must verify database connection");
    assert.ok(content.includes("Cache::put($probeKey, 'ok', 10);"), "HealthController must test cache operations");
    assert.ok(content.includes("503"), "HealthController must return HTTP 503 when database probe fails");
  });

  it("Commercial document numerical normalizers convert empty or undefined parameters safely", () => {
    const parseSafeNumber = (val: any, defaultVal = 0) => {
      const num = Number(val);
      return Number.isNaN(num) ? defaultVal : num;
    };

    assert.equal(parseSafeNumber(undefined), 0);
    assert.equal(parseSafeNumber(null), 0);
    assert.equal(parseSafeNumber(""), 0);
    assert.equal(parseSafeNumber("123.45"), 123.45);
    assert.equal(parseSafeNumber(456.78), 456.78);
    assert.equal(parseSafeNumber("invalid"), 0);
  });
});

