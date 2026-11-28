import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ISO_COUNTRIES, searchCountries } from "../src/lib/data/countries";
import SearchableCountryCombobox from "../src/components/common/SearchableCountryCombobox";
import ProductShippingPricingSection from "../src/components/admin/products/form/ProductShippingPricingSection";

function read(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

describe("Admin Product Shipping Pricing — Searchable Country Combobox", () => {
  it("1. Supports full names, partial names, ISO codes, aliases, case-insensitivity, whitespace, and empty results", () => {
    assert.ok(ISO_COUNTRIES.length >= 240);

    // Partial: "united" matches both United Kingdom and United States
    const united = searchCountries("united").map((c) => c.code);
    assert.ok(united.includes("GB"));
    assert.ok(united.includes("US"));

    // Exact & case-insensitive name
    assert.equal(searchCountries("australia")[0]?.code, "AU");
    assert.equal(searchCountries("AUSTRALIA")[0]?.code, "AU");

    // ISO-2 uppercase & lowercase
    assert.equal(searchCountries("AU")[0]?.code, "AU");
    assert.equal(searchCountries("gb")[0]?.code, "GB");

    // Partial name prefix
    assert.equal(searchCountries("bang")[0]?.code, "BD");

    // Common alias
    assert.equal(searchCountries("usa")[0]?.code, "US");
    assert.equal(searchCountries("uk")[0]?.code, "GB");

    // Leading/trailing whitespace & formatted Name (ISO) label
    assert.equal(searchCountries("  gb  ")[0]?.code, "GB");
    assert.equal(searchCountries("  United Kingdom (GB)  ")[0]?.code, "GB");

    // Non-matching query yields empty array cleanly
    assert.deepEqual(searchCountries("nonexistent-country-query"), []);
  });

  it("2. Uses single SearchableCountryCombobox under unified Country-Specific Shipping Rates without duplicating selectors", () => {
    const pricingSecSrc = read(
      "src/components/admin/products/form/ProductShippingPricingSection.tsx"
    );
    const comboboxSrc = read("src/components/common/SearchableCountryCombobox.tsx");

    // Must not use native <select> in ProductShippingPricingSection
    assert.ok(!pricingSecSrc.includes("<select"));
    assert.ok(pricingSecSrc.includes("SearchableCountryCombobox"));
    assert.ok(pricingSecSrc.includes('placeholder="Select country..."'));
    assert.ok(
      pricingSecSrc.includes('searchPlaceholder="Search country or country code..."')
    );
    assert.ok(pricingSecSrc.includes('testIdPrefix="admin-shipping-country"'));
    assert.ok(pricingSecSrc.includes("countries={availableCountries}"));
    assert.ok(!pricingSecSrc.includes('testIdPrefix="admin-sea-cargo-country"'));
    assert.ok(!pricingSecSrc.includes("add-sea-cargo-country-rate-btn"));

    // Combobox accessibility, scroll container, checkmark, and keyboard navigation semantics
    assert.ok(comboboxSrc.includes('role="combobox"'));
    assert.ok(comboboxSrc.includes('role="listbox"'));
    assert.ok(comboboxSrc.includes('role="option"'));
    assert.ok(comboboxSrc.includes('aria-live="polite"'));
    assert.ok(comboboxSrc.includes("aria-selected={isSelected}"));
    assert.ok(comboboxSrc.includes("ArrowDown"));
    assert.ok(comboboxSrc.includes("ArrowUp"));
    assert.ok(comboboxSrc.includes('"Enter"'));
    assert.ok(comboboxSrc.includes('"Escape"'));
    assert.ok(comboboxSrc.includes('"Tab"'));
    assert.ok(comboboxSrc.includes("No countries found"));
    assert.ok(comboboxSrc.includes("max-h-60 overflow-y-auto"));
    assert.ok(comboboxSrc.includes("setSearchQuery(\"\")"));
    assert.ok(comboboxSrc.includes("focus:ring-2"));

    // Unrelated checkout modal / form country inputs remain untouched
    const checkoutSrc = read("src/components/cart/CheckoutModal.tsx");
    assert.ok(!checkoutSrc.includes("SearchableCountryCombobox"));
  });

  it("3. Renders unified Admin country trigger, excludes already configured overrides, and displays merged Courier and Sea Cargo columns without FOB column", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductShippingPricingSection, {
        doorToDoorDefaultUsd: 2.5,
        countryRates: [
          {
            country_code: "GB",
            country_name: "United Kingdom",
            door_to_door_price_usd: 2.1,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
          {
            country_code: "AU",
            country_name: "Australia",
            door_to_door_price_usd: 3.25,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
        ],
        onDoorToDoorDefaultChange: () => {},
        onCountryRatesChange: () => {},
      })
    );

    // Trigger displays default prompt and combobox attributes
    assert.ok(html.includes('id="new-shipping-country-code"'));
    assert.ok(html.includes('data-testid="admin-shipping-country-select"'));
    assert.ok(html.includes('role="combobox"'));
    assert.ok(html.includes("Select country..."));
    assert.ok(!html.includes("<select"));

    // Existing Door-to-Door overrides display intact and FOB input column is absent
    assert.ok(html.includes("United Kingdom"));
    assert.ok(html.includes("(GB)"));
    assert.ok(html.includes("$2.10"));
    assert.ok(html.includes("Australia"));
    assert.ok(html.includes("(AU)"));
    assert.ok(html.includes("$3.25"));
    assert.ok(html.includes("2 countries configured"));
    assert.ok(!html.includes("product-shipping-fob-default"));
    assert.ok(!html.includes("FOB (USD/pc)"));
  });

  it("4. Renders selected country label with ISO code in controlled combobox trigger", () => {
    const selectedHtml = renderToStaticMarkup(
      React.createElement(SearchableCountryCombobox, {
        id: "new-shipping-country-code",
        value: "GB",
        onChange: () => {},
        placeholder: "Select country...",
        searchPlaceholder: "Search country or country code...",
        variant: "admin",
        testIdPrefix: "admin-shipping-country",
      })
    );
    assert.ok(selectedHtml.includes("United Kingdom (GB)"));
    assert.ok(!selectedHtml.includes("Select country..."));
  });
});
