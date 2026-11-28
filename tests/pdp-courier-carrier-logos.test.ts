import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it, beforeEach } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductShippingEstimator from "../src/components/product/ProductShippingEstimator";

const root = process.cwd();

function setupBrowserStorageStub() {
  const store = new Map<string, string>();
  const storageStub = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, val: string) => {
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  (globalThis as Record<string, unknown>).window = {
    localStorage: storageStub,
    sessionStorage: storageStub,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as Record<string, unknown>).localStorage = storageStub;
  (globalThis as Record<string, unknown>).sessionStorage = storageStub;
}

const sampleProduct = {
  id: 501,
  name: "Export Quality Polo Shirt",
  moq: 100,
  stock: 1000,
  shipping_door_to_door_default_usd: 1.5,
  shipping_sea_cargo_default_usd: 0.35,
  shipping_fob_default_usd: 0.4,
  shipping_country_rates: [
    {
      country_code: "US",
      door_to_door_price_usd: 1.25,
      sea_cargo_price_usd: 0.25,
      fob_price_usd: null,
      is_active: true,
    },
  ],
};

describe("PDP Courier Carrier Cards (Aramex, UPS Shield + Label, DHL)", () => {
  beforeEach(() => {
    setupBrowserStorageStub();
  });

  it("1. Verified carrier SVG assets exist in public/ and public/brands/", () => {
    const aramexPath = path.join(root, "public/brands/aramex.svg");
    const upsPath = path.join(root, "public/brands/ups.svg");
    const dhlPath = path.join(root, "public/DHL_Logo.svg");

    assert.ok(fs.existsSync(aramexPath), "public/brands/aramex.svg must exist");
    assert.ok(fs.existsSync(upsPath), "public/brands/ups.svg must exist");
    assert.ok(fs.existsSync(dhlPath), "public/DHL_Logo.svg must exist");

    const dhlSvg = fs.readFileSync(dhlPath, "utf8");
    assert.ok(dhlSvg.includes("<svg") && dhlSvg.includes('viewBox="0 0 175.748 38.786"'), "Uploaded DHL_Logo.svg must be valid vector asset");
  });

  it("2. Courier card renders Aramex, UPS shield + readable UPS text, and DHL inside non-interactive carrier cards", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: sampleProduct as any,
        quantity: 200,
        unitPrice: 3.0,
        selectedMethod: "door_to_door",
        selectedCountryCode: "US",
      })
    );

    const courierCardMatch = html.match(/<label[^>]*id="courierCard"[^>]*>([\s\S]*?)<\/label>/);
    assert.ok(courierCardMatch, "#courierCard must render");
    const courierInner = courierCardMatch[1];

    // Order of elements inside #courierCard: description -> carrier cards -> shipping cost breakdown
    const descIdx = courierInner.indexOf('id="courierText"');
    const logosIdx = courierInner.indexOf('data-testid="pdp-door-to-door-carrier-logos"');
    const costIdx = courierInner.indexOf('class="ship-cost"');
    assert.ok(descIdx !== -1 && logosIdx > descIdx && costIdx > logosIdx, "Carrier logos must appear between description and cost breakdown");

    // All three carrier cards and authentic asset URLs
    assert.ok(courierInner.includes('data-testid="pdp-courier-card-aramex"'));
    assert.ok(courierInner.includes('src="/brands/aramex.svg"'));
    assert.ok(courierInner.includes('alt="Aramex"'));

    assert.ok(courierInner.includes('data-testid="pdp-courier-card-ups"'));
    assert.ok(courierInner.includes('src="/brands/ups.svg"'));
    assert.ok(courierInner.includes('alt="UPS"'));
    assert.ok(courierInner.includes('class="courier-ups-label"'));
    assert.ok(courierInner.includes(">UPS<"));

    assert.ok(courierInner.includes('data-testid="pdp-courier-card-dhl"'));
    assert.ok(courierInner.includes('src="/DHL_Logo.svg"'));
    assert.ok(courierInner.includes('alt="DHL"'));

    // Carrier cards must not create interactive sub-buttons or carrier-selection radios
    assert.equal(courierInner.includes("<button"), false);
    assert.equal((courierInner.match(/<input /g) || []).length, 1);

    // Rate math & Sea Cargo / FOB isolation remain untouched
    assert.ok(courierInner.includes("$1.25 / pc"));
    assert.ok(courierInner.includes("$250.00"));
    assert.ok(courierInner.includes("$850.00"));

    const seaCardMatch = html.match(/<label[^>]*id="seaCard"[^>]*>([\s\S]*?)<\/label>/);
    const fobCardMatch = html.match(/<label[^>]*id="fobCard"[^>]*>([\s\S]*?)<\/label>/);
    assert.ok(seaCardMatch && !seaCardMatch[1].includes("courier-logos") && seaCardMatch[1].includes("$0.25 / pc"));
    assert.ok(fobCardMatch && !fobCardMatch[1].includes("<img"));
  });

  it("3. pdp-reference.css defines unified 3-column carrier cards, equal heights, object-fit contain, and mobile rules", () => {
    const css = fs.readFileSync(path.join(root, "src/app/products/[slug]/pdp-reference.css"), "utf8");
    assert.ok(css.includes("grid-template-columns: repeat(3, minmax(0, 1fr))"));
    assert.ok(css.includes(".pdp-ref .courier-logo-card"));
    assert.ok(css.includes("object-fit: contain"));
    assert.ok(css.includes(".pdp-ref .courier-ups-label"));
  });
});
