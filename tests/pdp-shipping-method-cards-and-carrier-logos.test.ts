import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it, beforeEach } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductShippingEstimator from "../src/components/product/ProductShippingEstimator";
import { setPreferredShippingMode } from "../src/lib/checkout/checkout-draft";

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

describe("PDP Shipping Method Cards & Carrier SVG Logos", () => {
  beforeEach(() => {
    setupBrowserStorageStub();
  });

  const baseProductBoth = {
    id: "801",
    name: "Premium Combed Cotton Hoodie",
    moq: 20,
    stock: 400,
    shipping_door_to_door_default_usd: 2.1,
    shipping_fob_default_usd: 0.85,
    shipping_country_rates: [
      {
        country_code: "GB",
        door_to_door_price_usd: 1.75,
        fob_price_usd: 0.65,
        is_active: true,
      },
      {
        country_code: "DE",
        door_to_door_price_usd: 0.00032,
        fob_price_usd: null,
        is_active: true,
      },
    ],
    shipping_package_profiles: [
      {
        is_active: true,
        package_quantity: 20,
        carton_count: 2,
        gross_weight: 12.5,
        weight_unit: "kg",
        carton_length: 60,
        carton_width: 40,
        carton_height: 30,
        dimension_unit: "cm",
      },
    ],
  };

  it("1. Supplied SVG carrier logos exist at /brands/aramex.svg and /brands/ups.svg with authentic proportions", () => {
    const aramexPath = path.join(root, "public/brands/aramex.svg");
    const upsPath = path.join(root, "public/brands/ups.svg");

    assert.ok(fs.existsSync(aramexPath), "public/brands/aramex.svg must exist");
    assert.ok(fs.existsSync(upsPath), "public/brands/ups.svg must exist");

    const aramexSvg = fs.readFileSync(aramexPath, "utf8");
    const upsSvg = fs.readFileSync(upsPath, "utf8");

    assert.ok(aramexSvg.includes("<svg") && aramexSvg.includes('fill:#E12626'), "Aramex SVG must preserve original mark");
    assert.ok(aramexSvg.includes('viewBox="0 0 79.374825 12.914946"'), "Aramex SVG viewBox must preserve wide aspect ratio");

    assert.ok(upsSvg.includes("<svg") && upsSvg.includes('fill="#fab80a"') && upsSvg.includes('fill="#301506"'), "UPS SVG must preserve original shield colors");
    assert.ok(upsSvg.includes('viewBox="0 0 52.242191 61.978519"'), "UPS SVG viewBox must preserve vertical shield aspect ratio");
  });

  it("2. Renders two equal-height prominent cards when both Door-to-Door and FOB are configured", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: baseProductBoth as any,
        quantity: 200,
        unitPrice: 1.5,
      })
    );

    assert.ok(html.includes('role="radiogroup"'));
    assert.ok(html.includes("sm:grid-cols-2"));
    assert.ok(html.includes("items-stretch"));

    // Door-to-Door card with title, description, and both logos
    assert.ok(html.includes('data-testid="pdp-shipping-mode-door-to-door"'));
    assert.ok(html.includes("DOOR TO DOOR"));
    assert.ok(html.includes("Delivered to your destination by Aramex or UPS."));
    assert.ok(html.includes('src="/brands/aramex.svg"'));
    assert.ok(html.includes('alt="Aramex"'));
    assert.ok(html.includes('src="/brands/ups.svg"'));
    assert.ok(html.includes('alt="UPS"'));
    assert.ok(html.includes("object-contain"));

    // Selected state styling (Door-to-Door selected by default)
    const d2dMatch = html.match(/<button[^>]*data-testid="pdp-shipping-mode-door-to-door"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(d2dMatch, "Door-to-Door button markup must exist");
    assert.ok(d2dMatch[0].includes('aria-checked="true"'));
    assert.ok(d2dMatch[0].includes("bg-white"));
    assert.ok(d2dMatch[0].includes("border-2 border-[#0F172A]"));
    assert.ok(d2dMatch[0].includes("text-[#0F172A]"));
    assert.ok(d2dMatch[1].includes("font-bold"));

    // FOB card with title, description, unselected neutral styling, and NO courier logos
    const fobMatch = html.match(/<button[^>]*data-testid="pdp-shipping-mode-fob"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(fobMatch, "FOB button markup must exist");
    assert.ok(fobMatch[0].includes('aria-checked="false"'));
    assert.ok(fobMatch[0].includes("FOB — DISCUSS DIRECTLY"));
    assert.ok(
      fobMatch[0].includes(
        "International shipping is arranged by the buyer. Our export team can discuss the arrangements with you."
      )
    );
    assert.ok(fobMatch[0].includes("bg-secondary/85"));
    assert.ok(!fobMatch[1].includes("aramex"));
    assert.ok(!fobMatch[1].includes("ups"));
    assert.ok(!fobMatch[1].includes("<img"));

    // Searchable country selector remains directly below cards
    const fobEndIdx = html.indexOf('data-testid="pdp-shipping-mode-fob"');
    const countryIdx = html.indexOf('id="pdp-shipping-country"');
    assert.ok(fobEndIdx !== -1 && countryIdx > fobEndIdx, "Searchable country combobox must sit below shipping cards");
  });

  it("3. Switches selected-state white styling strictly to FOB when FOB preference is active without FOB fee", () => {
    setPreferredShippingMode("fob");

    const html = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: baseProductBoth as any,
        quantity: 200,
        unitPrice: 1.5,
      })
    );

    const d2dMatch = html.match(/<button[^>]*data-testid="pdp-shipping-mode-door-to-door"[^>]*>([\s\S]*?)<\/button>/);
    const fobMatch = html.match(/<button[^>]*data-testid="pdp-shipping-mode-fob"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(d2dMatch && fobMatch);

    assert.ok(d2dMatch[0].includes('aria-checked="false"'));
    assert.ok(d2dMatch[0].includes("bg-secondary/85"));
    assert.ok(fobMatch[0].includes('aria-checked="true"'));
    assert.ok(fobMatch[0].includes("bg-white"));
    assert.ok(fobMatch[0].includes("border-2 border-[#0F172A]"));
    assert.ok(html.includes("ESTIMATED FOB TOTAL"));
    assert.ok(html.includes("$300.00"));
    assert.ok(!html.includes("$0.85"));
    assert.ok(!html.includes("$170.00"));
  });

  it("4. Renders both cards always, placing unavailable Door-to-Door into disabled grey state with explanation", () => {
    const d2dOnlyHtml = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: {
          ...baseProductBoth,
          shipping_fob_default_usd: null,
          shipping_country_rates: [],
        } as any,
        quantity: 100,
        unitPrice: 2.0,
      })
    );
    assert.ok(d2dOnlyHtml.includes("sm:grid-cols-2"));
    assert.ok(d2dOnlyHtml.includes('data-testid="pdp-shipping-mode-door-to-door"'));
    assert.ok(d2dOnlyHtml.includes('data-testid="pdp-shipping-mode-fob"'));
    assert.ok(d2dOnlyHtml.includes('src="/brands/aramex.svg"'));
    assert.ok(d2dOnlyHtml.includes('src="/brands/ups.svg"'));

    const fobOnlyHtml = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: {
          ...baseProductBoth,
          shipping_door_to_door_default_usd: null,
          shipping_country_rates: [],
        } as any,
        quantity: 100,
        unitPrice: 2.0,
      })
    );
    assert.ok(fobOnlyHtml.includes("sm:grid-cols-2"));
    assert.ok(fobOnlyHtml.includes('data-testid="pdp-shipping-mode-door-to-door"'));
    assert.ok(fobOnlyHtml.includes('aria-disabled="true"'));
    assert.ok(fobOnlyHtml.includes('data-testid="pdp-shipping-mode-fob"'));
    assert.ok(fobOnlyHtml.includes('aria-checked="true"'));
    assert.ok(
      fobOnlyHtml.includes(
        "Door-to-Door delivery is not currently available for this product. Choose FOB to discuss shipping arrangements with our export team."
      )
    );
    const fobButtonInDisabledD2d = fobOnlyHtml.match(
      /<button[^>]*data-testid="pdp-shipping-mode-fob"[^>]*>([\s\S]*?)<\/button>/
    );
    assert.ok(fobButtonInDisabledD2d);
    assert.ok(fobOnlyHtml.includes("$200.00"));
    assert.ok(!fobButtonInDisabledD2d[0].includes("/brands/aramex.svg"));
    assert.ok(!fobButtonInDisabledD2d[0].includes("/brands/ups.svg"));
  });

  it("5. Accessibility semantics and keyboard navigation are implemented cleanly", () => {
    const src = fs.readFileSync(
      path.join(root, "src/components/product/ProductShippingEstimator.tsx"),
      "utf8"
    );
    assert.ok(src.includes('role="radiogroup"'));
    assert.ok(src.includes('role="radio"'));
    assert.ok(src.includes("aria-checked="));
    assert.ok(src.includes("aria-label="));
    assert.ok(src.includes("focus-visible:ring-2"));
    assert.ok(src.includes("ArrowRight"));
    assert.ok(src.includes("ArrowLeft"));
    assert.ok(src.includes("ArrowDown"));
    assert.ok(src.includes("ArrowUp"));
  });
});
