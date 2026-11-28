import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductShippingPricingSection, {
  normalizeAndDeduplicateCountryRates,
  parseChannelDraft,
  upsertUnifiedCountryRow,
} from "../src/components/admin/products/form/ProductShippingPricingSection";

describe("Unified Admin Shipping Pricing Component & Validation", () => {
  it("1. Renders exactly one unified SHIPPING PRICING card without separate duplicated panels", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductShippingPricingSection, {
        doorToDoorDefaultUsd: 1.5,
        seaCargoDefaultUsd: 0.75,
        countryRates: [
          {
            country_code: "US",
            country_name: "United States",
            door_to_door_price_usd: 1.2,
            sea_cargo_price_usd: 0.8,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
          {
            country_code: "GB",
            country_name: "United Kingdom",
            door_to_door_price_usd: 1.5,
            sea_cargo_price_usd: null,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
          {
            country_code: "DE",
            country_name: "Germany",
            door_to_door_price_usd: null,
            sea_cargo_price_usd: 0.95,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
        ],
        onDoorToDoorDefaultChange: () => {},
        onSeaCargoDefaultChange: () => {},
        onCountryRatesChange: () => {},
      })
    );

    assert.equal(
      (html.match(/data-testid="admin-shipping-pricing-section"/g) || []).length,
      1,
      "Must render strictly one unified Shipping Pricing panel"
    );
    assert.ok(!html.includes("DOOR-TO-DOOR SHIPPING PRICING (USD / PIECE)"));
    assert.ok(!html.includes("SEA CARGO SHIPPING PRICING (USD / PIECE)"));
    assert.ok(!html.includes('id="add-sea-cargo-country-rate-btn"'));
    assert.equal(
      (html.match(/role="combobox"/g) || []).length,
      1,
      "Must expose exactly one country combobox selector"
    );

    assert.ok(html.includes("SHIPPING PRICING"));
    assert.ok(html.includes("FOB ALWAYS AVAILABLE"));
    assert.ok(html.includes('id="product-shipping-d2d-default"'));
    assert.ok(html.includes('id="product-shipping-sea-cargo-default"'));
    assert.ok(html.includes('id="new-shipping-country-d2d"'));
    assert.ok(html.includes('id="new-shipping-country-sea"'));
    assert.ok(html.includes('id="add-shipping-country-rate-btn"'));

    // Single row per country combining Courier & Sea Cargo columns cleanly
    assert.equal((html.match(/data-country-row="US"/g) || []).length, 1);
    assert.equal((html.match(/data-country-row="GB"/g) || []).length, 1);
    assert.equal((html.match(/data-country-row="DE"/g) || []).length, 1);
    assert.ok(html.includes("$1.20"));
    assert.ok(html.includes("$0.80"));
    assert.ok(html.includes("$0.95"));
    assert.ok(html.includes("Uses default"));
    assert.ok(html.includes("3 countries configured"));

    // Availability summary verifies independent states + FOB always available without price inputs
    assert.ok(html.includes('data-testid="shipping-availability-summary"'));
    assert.ok(html.includes("Always available"));
    assert.ok(!html.includes("product-shipping-fob-default"));
    assert.ok(!html.includes("new-shipping-country-fob"));
  });

  it("2. Renders fallback vs Unavailable correctly when defaults are missing or partially configured", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductShippingPricingSection, {
        doorToDoorDefaultUsd: null,
        seaCargoDefaultUsd: null,
        countryRates: [
          {
            country_code: "US",
            country_name: "United States",
            door_to_door_price_usd: 2.0,
            sea_cargo_price_usd: null,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
          {
            country_code: "JP",
            country_name: "Japan",
            door_to_door_price_usd: null,
            sea_cargo_price_usd: 1.15,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
        ],
        onDoorToDoorDefaultChange: () => {},
        onSeaCargoDefaultChange: () => {},
        onCountryRatesChange: () => {},
      })
    );

    assert.ok(html.includes("Not configured"));
    assert.ok(html.includes("Unavailable"));
    assert.ok(!html.includes("Uses default"));
    assert.ok(!html.includes("$0.00 / pc"));
  });

  it("3. Normalizes and merges split legacy rows for the same country without duplication or fake zeros", () => {
    const merged = normalizeAndDeduplicateCountryRates([
      {
        country_code: "us",
        door_to_door_price_usd: 1.4,
        sea_cargo_price_usd: null,
        fob_price_usd: null,
        currency: "USD",
        is_active: true,
      },
      {
        country_code: "US",
        door_to_door_price_usd: null,
        sea_cargo_price_usd: 0.75,
        fob_price_usd: null,
        currency: "USD",
        is_active: true,
      },
      {
        country_code: "BD",
        door_to_door_price_usd: null,
        sea_cargo_price_usd: 0,
        fob_price_usd: null,
        currency: "USD",
        is_active: true,
      },
      {
        country_code: "GB",
        door_to_door_price_usd: 0,
        sea_cargo_price_usd: null,
        fob_price_usd: null,
        currency: "USD",
        is_active: true,
      },
    ]);

    assert.equal(merged.length, 2, "Empty/invalid BD row omitted and lowercase/uppercase US merged");
    assert.equal(merged[0].country_code, "US");
    assert.equal(merged[0].door_to_door_price_usd, 1.4);
    assert.equal(merged[0].sea_cargo_price_usd, 0.75);
    assert.equal(merged[1].country_code, "GB");
    assert.equal(merged[1].door_to_door_price_usd, 0, "Courier preserves explicit $0.00");
    assert.equal(merged[1].sea_cargo_price_usd, null);
  });

  it("4. Validates independent Courier (>= 0) vs Sea Cargo (> 0) precision and rejects negative/text/zero Sea Cargo", () => {
    assert.deepEqual(parseChannelDraft("", "door_to_door", "Courier"), { value: null, error: null });
    assert.deepEqual(parseChannelDraft("0", "door_to_door", "Courier"), { value: 0, error: null });
    assert.deepEqual(parseChannelDraft("0.00000125", "door_to_door", "Courier"), { value: 0.00000125, error: null });
    assert.ok(parseChannelDraft("-1.5", "door_to_door", "Courier").error);
    assert.ok(parseChannelDraft("abc", "door_to_door", "Courier").error);

    assert.deepEqual(parseChannelDraft("", "sea_cargo", "Sea Cargo"), { value: null, error: null });
    assert.deepEqual(parseChannelDraft("0.00000125", "sea_cargo", "Sea Cargo"), { value: 0.00000125, error: null });
    assert.ok(parseChannelDraft("0", "sea_cargo", "Sea Cargo").error);
    assert.ok(parseChannelDraft("-0.5", "sea_cargo", "Sea Cargo").error);
    assert.ok(parseChannelDraft("not-a-number", "sea_cargo", "Sea Cargo").error);
  });

  it("5. Upserts and clears Courier or Sea Cargo per-country overrides independently without affecting the other", () => {
    const initial = [
      {
        country_code: "US",
        country_name: "United States",
        door_to_door_price_usd: 1.2,
        sea_cargo_price_usd: 0.8,
        fob_price_usd: null,
        currency: "USD",
        is_active: true,
      },
    ];

    // Clear Sea Cargo only -> preserves Courier
    const afterClearSea = upsertUnifiedCountryRow(initial, "US", 1.2, null);
    assert.equal(afterClearSea.length, 1);
    assert.equal(afterClearSea[0].door_to_door_price_usd, 1.2);
    assert.equal(afterClearSea[0].sea_cargo_price_usd, null);

    // Clear Courier while setting Sea Cargo -> preserves Sea Cargo
    const afterClearDoorSetSea = upsertUnifiedCountryRow(initial, "US", null, 0.9);
    assert.equal(afterClearDoorSetSea.length, 1);
    assert.equal(afterClearDoorSetSea[0].door_to_door_price_usd, null);
    assert.equal(afterClearDoorSetSea[0].sea_cargo_price_usd, 0.9);

    // Clear both -> removes country entry cleanly
    const afterClearBoth = upsertUnifiedCountryRow(initial, "US", null, null);
    assert.equal(afterClearBoth.length, 0);
  });
});
