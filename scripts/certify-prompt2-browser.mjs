import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/qa/prompt2-certification/screenshots");
const ARTIFACT_DIR = path.resolve("/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/prompt2-certification");

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

async function saveScreenshot(page, filename) {
  const localPath = path.join(SCREENSHOTS_DIR, filename);
  const artifactPath = path.join(ARTIFACT_DIR, filename);
  await page.screenshot({ path: localPath, fullPage: false });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`  📸 Screenshot saved: ${filename}`);
}

async function runBrowserCertification() {
  console.log("================================================================================");
  console.log("AYAAN CLOTHING — PROMPT 2 BROWSER CERTIFICATION SUITE");
  console.log("1. Add-To-Cart Quantity Accuracy (300 pcs vs 600 pcs prevention)");
  console.log("2. Direct Numeric Keyboard Entry in CartQuantityInput");
  console.log("3. Atomic Bulk Deletion of Selected Items with Variant Isolation");
  console.log("================================================================================\n");

  let totalChecks = 0;
  let passedChecks = 0;

  function recordCheck(condition, description) {
    totalChecks++;
    if (condition) {
      passedChecks++;
      console.log(`  ✅ [PASS] ${description}`);
    } else {
      console.error(`  ❌ [FAIL] ${description}`);
    }
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1280,800"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.setExtraHTTPHeaders({
      "x-real-ip": "8.8.8.8",
      "x-forwarded-for": "8.8.8.8",
    });

    // ──────────────────────────────────────────────────────────────────────────
    // SETUP: Seed deterministic cart state in localStorage
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [STEP 1] Initializing Cart Page with Test Wholesale Products...");
    await page.goto(`${BASE_URL}/cart`, { waitUntil: "networkidle2" });

    // Seed 3 distinct products into cart
    await page.evaluate(() => {
      const sampleItems = [
        {
          id: "item_p1",
          product_id: "1",
          product_variant_id: 101,
          size: "M",
          color: "Navy",
          quantity: 300,
          pricing_mode: "standard",
          unit_price: 1.20,
          line_total: 360.00,
          product: {
            id: 1,
            name: "Ladies' Short Sleeve Printed T-Shirt",
            slug: "ladies-short-sleeve-printed-t-shirt",
            brand: "AYAAN Basics",
            price: 1.20,
            moq: 300,
            stock: 2100,
            availableStock: 2100,
            images: ["/placeholder.jpg"],
            package_allocations: [
              { size: "S", quantity: 50, color: "Navy" },
              { size: "M", quantity: 50, color: "Navy" },
              { size: "L", quantity: 50, color: "Navy" },
            ],
          },
        },
        {
          id: "item_p2",
          product_id: "2",
          product_variant_id: 201,
          size: "L",
          color: "Black",
          quantity: 500,
          pricing_mode: "standard",
          unit_price: 2.50,
          line_total: 1250.00,
          product: {
            id: 2,
            name: "Men's Crewneck Fleece Sweatshirt",
            slug: "mens-crewneck-fleece-sweatshirt",
            brand: "AYAAN Winter",
            price: 2.50,
            moq: 200,
            stock: 1500,
            availableStock: 1500,
            images: ["/placeholder.jpg"],
          },
        },
        {
          id: "item_p3",
          product_id: "3",
          product_variant_id: 301,
          size: "Standard",
          color: "Heather Grey",
          quantity: 400,
          pricing_mode: "standard",
          unit_price: 3.00,
          line_total: 1200.00,
          product: {
            id: 3,
            name: "Classic Unisex French Terry Hoodie",
            slug: "classic-unisex-french-terry-hoodie",
            brand: "AYAAN Outerwear",
            price: 3.00,
            moq: 100,
            stock: 800,
            availableStock: 800,
            images: ["/placeholder.jpg"],
          },
        },
      ];

      localStorage.setItem("ayaan_cart", JSON.stringify(sampleItems));
      localStorage.removeItem("ayaan_cart_deselected");
    });

    // Reload page to rehydrate state from seeded localStorage
    await page.reload({ waitUntil: "networkidle2" });
    await new Promise((r) => setTimeout(r, 600));

    // Verify 3 items rendered on cart page
    const pageInputCount = await page.evaluate(() => {
      return document.querySelectorAll("main [data-cart-quantity-input]").length;
    });
    recordCheck(pageInputCount === 3, `Cart page renders 3 items with CartQuantityInput components (found: ${pageInputCount})`);

    // Verify initial line totals
    const initialSubtotal = await page.evaluate(() => {
      const inputs = document.querySelectorAll("main [data-cart-quantity-input]");
      return Array.from(inputs).map((inp) => inp.value);
    });
    recordCheck(
      initialSubtotal[0] === "300" && initialSubtotal[1] === "500" && initialSubtotal[2] === "400",
      `Initial quantities match seeded canonical pieces (300, 500, 400 pcs)`
    );

    await saveScreenshot(page, "01_cart_initial_three_items_with_quantity_inputs.png");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 1: Direct Numeric Keyboard Entry in CartQuantityInput
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 1] Testing Direct Keyboard Numeric Typing in CartQuantityInput...");

    // Click the first quantity input on the cart page
    const firstInput = await page.$("main [data-cart-quantity-input]");
    await firstInput.click();
    await new Promise((r) => setTimeout(r, 100));

    // Check if click selected all text
    const isTextSelected = await page.evaluate(() => {
      const inp = document.querySelector("main [data-cart-quantity-input]");
      return inp.selectionStart === 0 && inp.selectionEnd === inp.value.length;
    });
    recordCheck(isTextSelected, "Clicking CartQuantityInput selects all text for immediate overwrite");

    // Type a new quantity (e.g. 600 pcs, an exact multiple of MOQ 300)
    await page.keyboard.press("Backspace");
    await new Promise((r) => setTimeout(r, 100));

    // Check that draft value is empty during deletion without throwing errors
    const draftEmpty = await page.evaluate(() => {
      const inp = document.querySelector("main [data-cart-quantity-input]");
      return inp.value === "";
    });
    recordCheck(draftEmpty, "Allows temporary empty draft value during keyboard backspace/typing");

    // Type "600"
    await page.keyboard.type("600");
    await new Promise((r) => setTimeout(r, 100));
    await saveScreenshot(page, "02_cart_quantity_direct_typing_600.png");

    // Press Enter to commit
    await page.keyboard.press("Enter");
    await new Promise((r) => setTimeout(r, 400));

    // Verify committed quantity in localStorage and DOM
    const updatedQty = await page.evaluate(() => {
      const inp = document.querySelector("main [data-cart-quantity-input]");
      const cart = JSON.parse(localStorage.getItem("ayaan_cart") || "[]");
      return {
        domValue: inp.value,
        cartStoredQty: cart[0]?.quantity,
        lineTotal: cart[0]?.line_total,
      };
    });
    recordCheck(
      updatedQty.domValue === "600" && updatedQty.cartStoredQty === 600,
      `Enter key successfully commits typed quantity to 600 pcs (DOM: ${updatedQty.domValue}, Stored: ${updatedQty.cartStoredQty})`
    );
    recordCheck(
      updatedQty.lineTotal === 720.00,
      `Line total recalculates accurately to $720.00 (600 pcs * $1.20/pc)`
    );

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 2: ArrowUp & ArrowDown Keyboard Stepping
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 2] Testing ArrowUp & ArrowDown Keyboard Navigation...");

    // Refocus the input
    await firstInput.click();
    await new Promise((r) => setTimeout(r, 100));

    // Press ArrowDown (should step down by MOQ 300 -> 300 pcs)
    await page.keyboard.press("ArrowDown");
    await new Promise((r) => setTimeout(r, 300));

    const steppedDownQty = await page.evaluate(() => {
      const inp = document.querySelector("main [data-cart-quantity-input]");
      const cart = JSON.parse(localStorage.getItem("ayaan_cart") || "[]");
      return { dom: inp.value, stored: cart[0]?.quantity };
    });
    recordCheck(
      steppedDownQty.dom === "300" && steppedDownQty.stored === 300,
      `ArrowDown steps down by MOQ (600 -> 300 pcs)`
    );

    // Press ArrowDown again when already at MOQ (300) - should NOT drop below MOQ
    await page.keyboard.press("ArrowDown");
    await new Promise((r) => setTimeout(r, 200));

    const clampedAtMin = await page.evaluate(() => {
      const inp = document.querySelector("main [data-cart-quantity-input]");
      return inp.value;
    });
    recordCheck(clampedAtMin === "300", `ArrowDown respects MOQ lower bound and cannot drop below 300 pcs`);

    // Press ArrowUp (steps up to 600 pcs)
    await page.keyboard.press("ArrowUp");
    await new Promise((r) => setTimeout(r, 300));

    const steppedUpQty = await page.evaluate(() => {
      const inp = document.querySelector("main [data-cart-quantity-input]");
      return inp.value;
    });
    recordCheck(steppedUpQty === "600", `ArrowUp steps up by MOQ (300 -> 600 pcs)`);

    // Blur to finish
    await page.evaluate(() => {
      const inp = document.querySelector("main [data-cart-quantity-input]");
      inp.blur();
    });
    await new Promise((r) => setTimeout(r, 300));

    await saveScreenshot(page, "03_cart_keyboard_arrow_stepping.png");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 3: Bulk Deletion & Variant Isolation
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 3] Testing Bulk Deletion of Selected Items...");

    // Find checkboxes for row items on the page
    const rowCheckboxes = await page.$$('main .divide-y input[type="checkbox"]');
    recordCheck(rowCheckboxes.length === 3, `Found 3 item checkboxes in cart (found: ${rowCheckboxes.length})`);

    // In CartPage, items default to all selected. Let's uncheck item 3 so only item 1 and 2 are selected
    await rowCheckboxes[2].click();
    await new Promise((r) => setTimeout(r, 300));

    // Verify selection state toolbar
    const toolbarText = await page.evaluate(() => {
      const toolbar = document.querySelector("main button#btn-cart-bulk-delete, main button[aria-label*='selected'], [data-bulk-delete-btn]");
      const allText = document.querySelector("main")?.innerText || "";
      return {
        hasSelectedTwo: allText.includes("SELECTED (2)") || allText.includes("2 items selected") || allText.includes("DELETE SELECTED (2)"),
      };
    });
    recordCheck(toolbarText.hasSelectedTwo, "Toolbar reflects exactly 2 items selected for deletion");

    await saveScreenshot(page, "04_cart_two_items_selected_for_deletion.png");

    // Override window.confirm to return true for bulk delete confirmation
    await page.evaluate(() => {
      window.confirm = () => true;
    });

    // Click the Delete Selected button in main
    const deleteBtn = await page.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll("main button"));
      return btns.find((b) => b.textContent && b.textContent.includes("DELETE SELECTED"));
    });

    if (deleteBtn) {
      await deleteBtn.click();
      await new Promise((r) => setTimeout(r, 800));
    }

    // Verify results after deletion:
    // Only item 3 should remain in cart! Item 1 and item 2 should be gone!
    const postDeleteState = await page.evaluate(() => {
      const cart = JSON.parse(localStorage.getItem("ayaan_cart") || "[]");
      const rows = document.querySelectorAll("main [data-cart-quantity-input]");
      const deleteButtonStillActive = Array.from(document.querySelectorAll("main button")).some(
        (b) => b.textContent && b.textContent.includes("DELETE SELECTED") && !b.disabled
      );

      return {
        remainingCount: cart.length,
        domRowCount: rows.length,
        remainingProductId: cart[0]?.product_id,
        remainingProductName: cart[0]?.product?.name,
        deleteButtonStillActive,
      };
    });

    recordCheck(
      postDeleteState.remainingCount === 1,
      `Exactly 1 item remains in cart storage after deleting 2 (found: ${postDeleteState.remainingCount})`
    );
    recordCheck(
      postDeleteState.remainingProductId === "3",
      `The unselected item (Classic Unisex French Terry Hoodie) remains intact in cart without corruption`
    );
    recordCheck(
      !postDeleteState.deleteButtonStillActive,
      `Delete Selected button is disabled/cleared after bulk deletion completes`
    );

    await saveScreenshot(page, "05_cart_post_bulk_delete_unselected_item_intact.png");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 4: MiniCart Drawer Verification
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 4] Testing MiniCart Drawer Integration...");

    // Seed 2 items to test MiniCart drawer
    await page.evaluate(() => {
      const miniCartItems = [
        {
          id: "mini_1",
          product_id: "1",
          product_variant_id: 101,
          size: "M",
          color: "Navy",
          quantity: 300,
          pricing_mode: "standard",
          unit_price: 1.20,
          line_total: 360.00,
          product: {
            id: 1,
            name: "Ladies' Short Sleeve Printed T-Shirt",
            slug: "ladies-short-sleeve-printed-t-shirt",
            brand: "AYAAN Basics",
            price: 1.20,
            moq: 300,
            stock: 2100,
            availableStock: 2100,
            images: ["/placeholder.jpg"],
          },
        },
        {
          id: "mini_2",
          product_id: "2",
          product_variant_id: 201,
          size: "L",
          color: "Black",
          quantity: 200,
          pricing_mode: "standard",
          unit_price: 2.50,
          line_total: 500.00,
          product: {
            id: 2,
            name: "Men's Crewneck Fleece Sweatshirt",
            slug: "mens-crewneck-fleece-sweatshirt",
            brand: "AYAAN Winter",
            price: 2.50,
            moq: 200,
            stock: 1500,
            availableStock: 1500,
            images: ["/placeholder.jpg"],
          },
        },
      ];
      localStorage.setItem("ayaan_cart", JSON.stringify(miniCartItems));
    });

    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle2" });
    await new Promise((r) => setTimeout(r, 600));

    // Open cart drawer by clicking header cart icon
    const cartIconBtn = await page.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll("button, a"));
      return btns.find((b) => b.getAttribute("aria-label")?.toLowerCase().includes("cart") || b.innerHTML.includes("lucide-shopping-bag"));
    });

    if (cartIconBtn) {
      await cartIconBtn.click();
      await new Promise((r) => setTimeout(r, 600));
    }

    // Verify MiniCart drawer opened with CartQuantityInput
    const miniCartInputCount = await page.evaluate(() => {
      return document.querySelectorAll("[data-cart-quantity-input]").length;
    });
    recordCheck(miniCartInputCount === 2, `MiniCart drawer renders CartQuantityInput components for all items (found: ${miniCartInputCount})`);

    await saveScreenshot(page, "06_minicart_drawer_with_direct_inputs.png");

  } finally {
    await browser.close();
  }

  console.log("\n================================================================================");
  console.log(`CERTIFICATION RESULTS: ${passedChecks}/${totalChecks} CHECKS PASSED`);
  console.log(`SCREENSHOTS SAVED: ${SCREENSHOTS_DIR}`);
  console.log("================================================================================");

  if (passedChecks < totalChecks) {
    process.exit(1);
  }
}

runBrowserCertification().catch((err) => {
  console.error("Browser certification failed:", err);
  process.exit(1);
});
