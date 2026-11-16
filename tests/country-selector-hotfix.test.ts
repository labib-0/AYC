import assert from "assert";
import fs from "fs";
import path from "path";
import {
  ISO_COUNTRIES,
  findCountry,
  getFullCountryName,
  getCountryFlag,
  searchCountries,
  CountryItem,
} from "../src/lib/data/countries";

let passed = 0;
let failed = 0;

function it(description: string, fn: () => void | Promise<void>) {
  try {
    const result = fn();
    if (result instanceof Promise) {
      return result
        .then(() => {
          console.log(`  ✅ [PASS] ${description}`);
          passed++;
        })
        .catch((err) => {
          console.error(`  ❌ [FAIL] ${description}`);
          console.error(err);
          failed++;
        });
    } else {
      console.log(`  ✅ [PASS] ${description}`);
      passed++;
      return Promise.resolve();
    }
  } catch (err) {
    console.error(`  ❌ [FAIL] ${description}`);
    console.error(err);
    failed++;
    return Promise.resolve();
  }
}

async function runAllTests() {
  console.log("================================================================================");
  console.log("AYC STOREFRONT COUNTRY SELECTOR HOTFIX ACCEPTANCE SUITE");
  console.log("================================================================================");

  // 1. DATASET COMPLETENESS
  console.log("\n▶ Group 1: ISO 3166-1 Complete Country Dataset Verification");

  await it("Complete country dataset contains exactly 249 officially assigned ISO 3166-1 entries", () => {
    assert.strictEqual(
      ISO_COUNTRIES.length,
      249,
      `Expected 249 ISO 3166-1 entries, found ${ISO_COUNTRIES.length}`
    );
  });

  await it("All 249 entries have valid non-empty alpha-2 code, name, alpha-3 code, and dial calling code", () => {
    for (const c of ISO_COUNTRIES) {
      assert.ok(c.code && /^[A-Z]{2}$/.test(c.code), `Invalid code: ${JSON.stringify(c)}`);
      assert.ok(c.name && c.name.trim().length > 0, `Invalid name: ${JSON.stringify(c)}`);
      assert.ok(c.alpha3 && /^[A-Z]{3}$/.test(c.alpha3), `Invalid alpha3: ${JSON.stringify(c)}`);
      assert.ok(c.dial && /^\+[0-9]/.test(c.dial), `Invalid dial code: ${JSON.stringify(c)}`);
    }
  });

  await it("No duplicate country codes exist (all 249 alpha-2 and alpha-3 codes are unique)", () => {
    const alpha2Set = new Set(ISO_COUNTRIES.map((c) => c.code));
    const alpha3Set = new Set(ISO_COUNTRIES.map((c) => c.alpha3));
    assert.strictEqual(alpha2Set.size, 249, "Duplicate alpha-2 code detected");
    assert.strictEqual(alpha3Set.size, 249, "Duplicate alpha-3 code detected");
  });

  await it("India (IN) exists with full ISO metadata", () => {
    const india = findCountry("IN");
    assert.ok(india, "India not found by alpha-2 code IN");
    assert.strictEqual(india?.code, "IN");
    assert.strictEqual(india?.name, "India");
    assert.strictEqual(india?.alpha3, "IND");
    assert.strictEqual(india?.dial, "+91");
  });

  await it("Bangladesh (BD) exists with full ISO metadata", () => {
    const bd = findCountry("BD");
    assert.ok(bd, "Bangladesh not found by alpha-2 code BD");
    assert.strictEqual(bd?.code, "BD");
    assert.strictEqual(bd?.name, "Bangladesh");
    assert.strictEqual(bd?.alpha3, "BGD");
    assert.strictEqual(bd?.dial, "+880");
  });

  await it("Bonaire, Sint Eustatius and Saba (BQ) exists with full ISO metadata", () => {
    const bq = findCountry("BQ");
    assert.ok(bq, "BQ not found in country dataset");
    assert.strictEqual(bq?.code, "BQ");
    assert.strictEqual(bq?.alpha3, "BES");
    assert.strictEqual(bq?.dial, "+599");
  });

  // 2. SEARCH CAPABILITIES
  console.log("\n▶ Group 2: Country Search & Lookup Capabilities");

  await it("India lookup by exact country name 'India' returns India as top result", () => {
    const results = searchCountries("India");
    assert.ok(results.length >= 1, "No results for 'India'");
    assert.strictEqual(results[0].code, "IN");
    assert.strictEqual(results[0].name, "India");
  });

  await it("India lookup by ISO alpha-2 code 'IN' returns India as top result", () => {
    const results = searchCountries("IN");
    assert.ok(results.length >= 1, "No results for 'IN'");
    assert.strictEqual(results[0].code, "IN", `Expected top result to be IN, got ${results[0]?.code}`);
  });

  await it("India lookup by lowercase alpha-2 code 'in' returns India as top result", () => {
    const results = searchCountries("in");
    assert.ok(results.length >= 1, "No results for 'in'");
    assert.strictEqual(results[0].code, "IN", `Expected top result to be IN, got ${results[0]?.code}`);
  });

  await it("India lookup by ISO alpha-3 code 'IND' returns India as top result", () => {
    const results = searchCountries("IND");
    assert.ok(results.length >= 1, "No results for 'IND'");
    assert.strictEqual(results[0].code, "IN", `Expected top result to be IN, got ${results[0]?.code}`);
  });

  await it("India lookup by calling code '+91' returns India as top result", () => {
    const results = searchCountries("+91");
    assert.ok(results.length >= 1, "No results for '+91'");
    assert.strictEqual(results[0].code, "IN", `Expected top result to be IN, got ${results[0]?.code}`);
  });

  await it("India lookup by dial digits '91' returns India as top result", () => {
    const results = searchCountries("91");
    assert.ok(results.length >= 1, "No results for '91'");
    assert.strictEqual(results[0].code, "IN", `Expected top result to be IN, got ${results[0]?.code}`);
  });

  await it("Bangladesh lookup by 'Bangladesh', 'BD', 'BGD', and '+880' works seamlessly", () => {
    assert.strictEqual(searchCountries("Bangladesh")[0]?.code, "BD");
    assert.strictEqual(searchCountries("BD")[0]?.code, "BD");
    assert.strictEqual(searchCountries("bd")[0]?.code, "BD");
    assert.strictEqual(searchCountries("BGD")[0]?.code, "BD");
    assert.strictEqual(searchCountries("+880")[0]?.code, "BD");
    assert.strictEqual(searchCountries("880")[0]?.code, "BD");
  });

  await it("findCountry helper resolves by alpha-2, alpha-3, or name", () => {
    assert.strictEqual(findCountry("IN")?.name, "India");
    assert.strictEqual(findCountry("IND")?.name, "India");
    assert.strictEqual(findCountry("India")?.code, "IN");
    assert.strictEqual(findCountry("BD")?.name, "Bangladesh");
    assert.strictEqual(findCountry("BGD")?.name, "Bangladesh");
    assert.strictEqual(findCountry("Bangladesh")?.code, "BD");
  });

  await it("Flag generator returns regional indicator flag emoji or globe fallback", () => {
    const indiaFlag = getCountryFlag("IN");
    const bdFlag = getCountryFlag("BD");
    assert.ok(indiaFlag && indiaFlag !== "🌐", "India flag generation failed");
    assert.ok(bdFlag && bdFlag !== "🌐", "Bangladesh flag generation failed");
    assert.strictEqual(getCountryFlag("INVALID"), "🌐");
    assert.strictEqual(getCountryFlag(null), "🌐");
  });

  // 3. DROPDOWN POSITIONING & VIEWPORT INTEGRITY
  console.log("\n▶ Group 3: Viewport-Aware Dropdown Positioning & Modal Overflow Guard");

  // Mirror the positioning calculation function from LocationModal
  function calculateDropdownPosition(params: {
    triggerRect: { top: number; bottom: number; left: number; right: number; width: number };
    viewportWidth: number;
    viewportHeight: number;
  }) {
    const { triggerRect, viewportWidth, viewportHeight } = params;
    const spaceBelow = viewportHeight - triggerRect.bottom - 12;
    const spaceAbove = triggerRect.top - 12;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.min(320, Math.max(160, availableSpace));

    const padding = 12;
    const width = Math.min(triggerRect.width, viewportWidth - padding * 2);
    const left = Math.max(padding, Math.min(triggerRect.left, viewportWidth - width - padding));

    return {
      left,
      width,
      maxHeight,
      openUpward,
      ...(openUpward
        ? { bottom: viewportHeight - triggerRect.top + 6 }
        : { top: triggerRect.bottom + 6 }),
    };
  }

  await it("Opens downward when ample space exists below trigger (> 240px)", () => {
    const pos = calculateDropdownPosition({
      triggerRect: { top: 200, bottom: 250, left: 100, right: 400, width: 300 },
      viewportWidth: 1280,
      viewportHeight: 800,
    });
    assert.strictEqual(pos.openUpward, false);
    if ('top' in pos) {
      assert.strictEqual(pos.top, 256);
    } else {
      assert.fail("Expected top property on downward dropdown coords");
    }
    assert.strictEqual(pos.maxHeight, 320);
  });

  await it("Flips upward automatically when modal is near viewport bottom (spaceBelow < 240px)", () => {
    const pos = calculateDropdownPosition({
      triggerRect: { top: 600, bottom: 650, left: 100, right: 400, width: 300 },
      viewportWidth: 1280,
      viewportHeight: 700,
    });
    // spaceBelow = 700 - 650 - 12 = 38px (< 240px)
    // spaceAbove = 600 - 12 = 588px (> spaceBelow)
    assert.strictEqual(pos.openUpward, true);
    if ('bottom' in pos) {
      assert.strictEqual(pos.bottom, 700 - 600 + 6); // 106
    } else {
      assert.fail("Expected bottom property on upward dropdown coords");
    }
    assert.strictEqual(pos.maxHeight, 320);
  });

  await it("Camps maxHeight to available viewport space when viewport is restricted", () => {
    const pos = calculateDropdownPosition({
      triggerRect: { top: 150, bottom: 200, left: 50, right: 350, width: 300 },
      viewportWidth: 375,
      viewportHeight: 400, // Small mobile in landscape or with virtual keyboard
    });
    // spaceBelow = 400 - 200 - 12 = 188px
    // spaceAbove = 150 - 12 = 138px
    // spaceBelow is larger than spaceAbove, so openUpward is false
    assert.strictEqual(pos.openUpward, false);
    assert.ok(pos.maxHeight <= 188, `Max height ${pos.maxHeight} must be <= 188`);
  });

  await it("Horizontally clamps dropdown to viewport across all target widths", () => {
    const viewports = [320, 375, 390, 430, 768, 1024, 1440];
    for (const vw of viewports) {
      const pos = calculateDropdownPosition({
        triggerRect: { top: 100, bottom: 150, left: 20, right: 380, width: 360 },
        viewportWidth: vw,
        viewportHeight: 800,
      });
      assert.ok(pos.left >= 12, `Left margin violation on ${vw}px: ${pos.left}`);
      assert.ok(pos.left + pos.width <= vw - 12, `Right margin violation on ${vw}px: ${pos.left + pos.width} > ${vw - 12}`);
    }
  });

  // 4. COMPONENT STATIC ARCHITECTURE VERIFICATION
  console.log("\n▶ Group 4: Component Static Code & Accessibility Inspection");

  await it("LocationModal uses createPortal to mount dropdown outside modal container", () => {
    const modalCode = fs.readFileSync(path.join(__dirname, "../src/components/layout/LocationModal.tsx"), "utf8");
    assert.ok(modalCode.includes("createPortal"), "LocationModal must import and use createPortal");
    assert.ok(modalCode.includes("document.body"), "createPortal must mount directly into document.body");
  });

  await it("LocationModal implements complete keyboard navigation (ArrowDown, ArrowUp, Enter, Escape)", () => {
    const modalCode = fs.readFileSync(path.join(__dirname, "../src/components/layout/LocationModal.tsx"), "utf8");
    assert.ok(modalCode.includes('e.key === "ArrowDown"'), "ArrowDown handling missing");
    assert.ok(modalCode.includes('e.key === "ArrowUp"'), "ArrowUp handling missing");
    assert.ok(modalCode.includes('e.key === "Enter"'), "Enter handling missing");
    assert.ok(modalCode.includes('e.key === "Escape"'), "Escape handling missing");
  });

  await it("LocationModal defaults country cleanly to Bangladesh (BD)", () => {
    const modalCode = fs.readFileSync(path.join(__dirname, "../src/components/layout/LocationModal.tsx"), "utf8");
    assert.ok(modalCode.includes('"BD"'), "Default country code 'BD' missing in LocationModal");
    assert.ok(modalCode.includes('"Bangladesh"'), "Default country name 'Bangladesh' missing in LocationModal");
  });

  await it("CountrySelect in address management incorporates searchCountries", () => {
    const addressSelectCode = fs.readFileSync(
      path.join(__dirname, "../src/components/account/address/CountrySelect.tsx"),
      "utf8"
    );
    assert.ok(addressSelectCode.includes("searchCountries"), "CountrySelect must use searchCountries");
  });

  console.log("================================================================================");
  console.log(`ACCEPTANCE SUMMARY: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("================================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Unhandled error running tests:", err);
  process.exit(1);
});
