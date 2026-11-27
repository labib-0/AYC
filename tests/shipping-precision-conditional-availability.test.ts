import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatPrice, formatRateInputValue } from "../src/lib/formatters";
import {
  calculatePerPieceOrderShipping,
  evaluateProductShippingMethodAvailability,
  parseExplicitShippingRate,
  resolveProductPerPieceShippingRate,
} from "../src/lib/shipping-calculator";
import ProductShippingEstimator from "../src/components/product/ProductShippingEstimator";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

describe("Shipping Price Precision, Country Persistence & Conditional Method Availability", () => {
  it("1. Preserves 8-decimal precision without truncating small amounts to $0.00", () => {
    assert.equal(formatPrice(1.5), "$1.50");
    assert.equal(formatPrice(0.35), "$0.35");
    assert.equal(formatPrice(12), "$12.00");
    assert.equal(formatPrice(0), "$0.00");
    assert.equal(formatPrice(0.00032), "$0.00032");
    assert.equal(formatPrice(0.00001), "$0.00001");
    assert.equal(formatPrice(0.00000125), "$0.00000125");

    assert.equal(formatRateInputValue(0.00032), "0.00032");
    assert.equal(formatRateInputValue(0.00000125), "0.00000125");
    assert.equal(formatRateInputValue("0.00032000"), "0.00032");
    assert.equal(formatRateInputValue(0), "0");
    assert.equal(formatRateInputValue(null), "");
    assert.equal(formatRateInputValue(undefined), "");

    assert.equal(parseExplicitShippingRate("0.00032"), 0.00032);
    assert.equal(parseExplicitShippingRate("0.00001"), 0.00001);
    assert.equal(parseExplicitShippingRate("0.00000125"), 0.00000125);
    assert.equal(parseExplicitShippingRate("0.00"), 0);
    assert.equal(parseExplicitShippingRate(""), null);
    assert.equal(parseExplicitShippingRate(null), null);
  });

  it("2. Matches Part 1.4 decimal calculation example ($1.50 + $0.00032/pc x 200 pcs -> $300.06)", () => {
    const product = {
      id: 501,
      name: "Precision Tee",
      shipping_door_to_door_default_usd: 0.00032,
      shipping_fob_default_usd: null,
    };

    const res = calculatePerPieceOrderShipping(
      [{ product, quantity: 200, unitPrice: 1.5 }],
      "door_to_door",
      "US",
      { requireCountry: true }
    );

    assert.equal(res.available, true);
    assert.equal(res.merchandiseSubtotal, 300.0);
    assert.equal(res.lineItems[0].ratePerPieceUsd, 0.00032);
    assert.equal(res.lineItems[0].lineShippingTotalUsd, 0.064);
    assert.equal(res.shippingCost, 0.06);
    assert.equal(res.totalPayable, 300.06);
  });

  it("3. Evaluates conditional Door-to-Door availability while keeping FOB always available without legacy rate inheritance", () => {
    // A: Door default only -> both Door-to-Door and FOB available
    const d2dOnly = { shipping_door_to_door_default_usd: 1.7, shipping_fob_default_usd: null };
    assert.deepEqual(
      evaluateProductShippingMethodAvailability(d2dOnly, "US").availableMethodsForCountry,
      ["door_to_door", "fob"]
    );

    // B: No Door rate -> FOB always available
    const fobOnly = { shipping_door_to_door_default_usd: null, shipping_fob_default_usd: 0.85 };
    assert.deepEqual(
      evaluateProductShippingMethodAvailability(fobOnly, "US").availableMethodsForCountry,
      ["fob"]
    );

    // C: Country override on GB only -> GB has Door-to-Door + FOB; IN and US have FOB only
    const countryOnly = {
      shipping_door_to_door_default_usd: null,
      shipping_fob_default_usd: null,
      shipping_country_rates: [
        { country_code: "GB", door_to_door_price_usd: 0.00032, fob_price_usd: null, is_active: true },
        { country_code: "IN", door_to_door_price_usd: null, fob_price_usd: 0.45, is_active: true },
      ],
    };

    assert.deepEqual(
      evaluateProductShippingMethodAvailability(countryOnly, "GB").availableMethodsForCountry,
      ["door_to_door", "fob"]
    );
    const gbFob = resolveProductPerPieceShippingRate(countryOnly, "fob", "GB");
    assert.equal(gbFob.available, true);
    assert.equal(gbFob.rateUsd, null);
    assert.deepEqual(
      evaluateProductShippingMethodAvailability(countryOnly, "IN").availableMethodsForCountry,
      ["fob"]
    );
    assert.deepEqual(
      evaluateProductShippingMethodAvailability(countryOnly, "US").availableMethodsForCountry,
      ["fob"]
    );
    assert.equal(
      resolveProductPerPieceShippingRate(countryOnly, "door_to_door", "US").available,
      false
    );
  });

  it("4. Storefront estimator shows enabled/disabled Door-to-Door + always-active FOB & exact $0.00032 charge", () => {
    const htmlD2d = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: {
          id: "501",
          name: "Precision Tee",
          shipping_door_to_door_default_usd: 0.00032,
          shipping_fob_default_usd: null,
        } as any,
        quantity: 200,
        unitPrice: 1.5,
      })
    );

    assert.ok(htmlD2d.includes('data-testid="pdp-shipping-mode-door-to-door"'));
    assert.ok(htmlD2d.includes('data-testid="pdp-shipping-mode-fob"'));
    assert.ok(htmlD2d.includes(">FOB<"));
    assert.ok(!htmlD2d.toLowerCase().includes("discuss directly"));
    assert.ok(htmlD2d.includes("$0.00032"));
    assert.ok(htmlD2d.includes("$300.06"));
    assert.ok(!htmlD2d.includes("GLOBAL DEFAULT"));

    const htmlNoD2d = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: {
          id: "502",
          name: "Unconfigured Door Item",
          shipping_door_to_door_default_usd: null,
          shipping_fob_default_usd: null,
        } as any,
        quantity: 100,
        unitPrice: 5.0,
      })
    );
    assert.ok(htmlNoD2d.includes('data-testid="pdp-shipping-mode-door-to-door"'));
    assert.ok(htmlNoD2d.includes('aria-disabled="true"'));
    assert.ok(htmlNoD2d.includes('data-testid="pdp-shipping-mode-fob"'));
    assert.ok(htmlNoD2d.includes('data-testid="pdp-shipping-unavailable-notice"'));
    assert.ok(
      htmlNoD2d.includes(
        "Door-to-Door delivery is not currently available for this product. Choose FOB (international shipping arranged by buyer)."
      )
    );
    assert.ok(htmlNoD2d.includes("$500.00"));
  });

  it("5. Admin inputs support 8-decimal step and do not block publishing without shipping rates", () => {
    const pricingSec = read("src/components/admin/products/form/ProductShippingPricingSection.tsx");
    const formSrc = read("src/components/admin/products/form/ProductForm.tsx");
    assert.ok(pricingSec.includes('step="0.00000001"'));
    assert.ok(!pricingSec.includes("Math.round((parsed + Number.EPSILON) * 100) / 100"));
    assert.ok(!formSrc.includes("At Least One Method Required"));
    assert.ok(!formSrc.includes("shippingFobDefaultUsd"));
    assert.ok(
      pricingSec.includes(
        "Door-to-Door delivery will be unavailable until a rate is configured. FOB remains available."
      )
    );
  });
});
