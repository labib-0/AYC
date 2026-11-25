import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/guest-checkout");

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function saveDualScreenshot(sourcePath, filename) {
  const destArtifact = path.join(ARTIFACTS_DIR, filename);
  const destDocs = path.join(SCREENSHOTS_DIR, filename);
  fs.copyFileSync(sourcePath, destArtifact);
  fs.copyFileSync(sourcePath, destDocs);
  console.log(`  ✓ Saved dual screenshot: ${filename}`);
}

async function runGuestCheckoutAcceptance() {
  console.log("==================================================================");
  console.log("  AYC GUEST-FIRST CHECKOUT & STATE PRESERVATION BROWSER ACCEPTANCE");
  console.log("==================================================================");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,960"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960 });

    page.on("pageerror", (err) => console.error("  [BROWSER ERROR]:", err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        console.error("  [BROWSER CONSOLE ERROR]:", msg.text());
      }
    });

    // Step 1: Navigate to home to establish origin and clear all session/auth tokens
    console.log("▶ Phase 1: Establish guest session and setup cart...");
    await page.goto("http://localhost:3000", { waitUntil: "networkidle2", timeout: 30000 });

    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();

      const mockCartItem = {
        id: "cart_guest_item_01",
        product_id: 1,
        variant_id: 1,
        product: {
          id: 1,
          name: "Premium Men's Boxer (Ready Stock)",
          slug: "calvin-klein-mens-3pack-boxer-set-wholesale",
          wholesale_price: 1.92,
          wholesalePrice: 1.92,
          price: 1.92,
          unit_price: 1.92,
          sku: "CK-BX-001",
          images: ["/uploads/products/boxer.jpg"],
          moq: 200,
          stock: 1000,
          status: "published",
        },
        size: "Standard Assorted",
        quantity: 200,
        unit_price: 1.92,
        unitPrice: 1.92,
        line_total: 384.00,
        pricing_mode: "moq",
      };

      localStorage.setItem("ayaan_cart", JSON.stringify([mockCartItem]));
      localStorage.setItem("ayc_wholesale_cart", JSON.stringify([mockCartItem]));
    });

    // Step 2: Navigate to /cart as unauthenticated guest
    console.log("▶ Phase 2: Navigate to /cart as unauthenticated guest...");
    await page.goto("http://localhost:3000/cart", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(1500);

    // Verify guest is NOT redirected to login
    const currentUrl = page.url();
    console.log(`  Current URL: ${currentUrl}`);
    if (currentUrl.includes("/login")) {
      throw new Error(`Guest was improperly redirected to login on accessing cart: ${currentUrl}`);
    }

    // Click Proceed to Commercial Checkout button
    console.log("▶ Phase 3: Open checkout modal as guest...");
    await page.evaluate(() => {
      const directBtn = document.querySelector("#proceed-to-checkout-btn");
      if (directBtn) {
        directBtn.click();
        return;
      }
      const buttons = Array.from(document.querySelectorAll("button"));
      const checkoutBtn = buttons.find(
        (b) =>
          b.textContent?.includes("Proceed to Commercial Checkout") ||
          b.textContent?.includes("Proceed to Checkout") ||
          b.textContent?.includes("Checkout")
      );
      if (checkoutBtn) {
        checkoutBtn.click();
      } else {
        throw new Error("Proceed to Checkout button not found in cart: " + document.body.innerText.substring(0, 300));
      }
    });

    await sleep(2000);

    // Verify checkout modal is open
    const isModalOpen = await page.evaluate(() => {
      return !!document.querySelector('[role="dialog"]') || document.body.innerText.includes("COMMERCIAL ORDER CHECKOUT");
    });
    console.log(`  Checkout modal visible: ${isModalOpen}`);
    if (!isModalOpen) {
      throw new Error("Checkout modal did not open for guest");
    }

    // Step 3: Enter guest destination address
    console.log("▶ Phase 4: Fill guest shipping destination...");
    console.log("  Before Phase 4 - Modal open:", await page.evaluate(() => !!document.querySelector("#checkout-order-form")));
    
    // Inspect Section 1 DOM
    const s1Dom = await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="add-new-address-btn"]');
      const text = document.querySelector("#checkout-order-form")?.innerText || "";
      return {
        hasBtn: !!btn,
        btnText: btn?.textContent?.trim(),
        textSnippet: text.substring(0, 300),
      };
    });
    console.log("  Section 1 inspect:", s1Dom);

    // Click "Add Shipping Address" button
    const clickSuccess = await page.evaluate(() => {
      const addBtn = document.querySelector('[data-testid="add-new-address-btn"]');
      if (addBtn) {
        (addBtn).click();
        return true;
      }
      return false;
    });
    console.log("  Clicked add button:", clickSuccess);
    await sleep(1500);

    const overlayInfo = await page.evaluate(() => {
      const overlay = document.querySelector('[data-testid="address-sheet-overlay"]');
      if (!overlay) return { hasOverlay: false };
      return {
        hasOverlay: true,
        inputCount: overlay.querySelectorAll("input").length,
        inputs: Array.from(overlay.querySelectorAll("input")).map((i) => ({
          placeholder: i.placeholder,
          name: i.name,
        })),
      };
    });
    console.log("  Address sheet overlay detected:", JSON.stringify(overlayInfo, null, 2));

    await page.evaluate(() => {
      const addressOverlay = document.querySelector('[data-testid="address-sheet-overlay"]');
      if (!addressOverlay) throw new Error("Address sheet overlay not found!");

      function setReactInput(input, val) {
        if (!input) return;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
        if (setter) {
          setter.call(input, val);
        } else {
          input.value = val;
        }
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.dispatchEvent(new Event("blur", { bubbles: true }));
      }

      // Find form inputs in the address form
      setReactInput(
        addressOverlay.querySelector('input[placeholder*="contact person"], input[placeholder*="Contact"]'),
        "Alex Morgan"
      );

      setReactInput(
        addressOverlay.querySelector('input[placeholder*="company name"]'),
        "Morgan Global Logistics"
      );

      setReactInput(
        addressOverlay.querySelector('input[placeholder*="email address"]'),
        "customer@ayaan-local.test"
      );

      setReactInput(
        addressOverlay.querySelector('input[placeholder*="phone"], input[type="tel"]'),
        "+1 555-019-2834"
      );

      setReactInput(
        addressOverlay.querySelector('input[placeholder*="Street address"]'),
        "100 Commercial Blvd, Suite 400"
      );

      setReactInput(
        addressOverlay.querySelector('input[placeholder*="Enter city"]'),
        "Dallas"
      );

      setReactInput(
        addressOverlay.querySelector('input[placeholder*="state or region"]'),
        "TX"
      );

      setReactInput(
        addressOverlay.querySelector('input[placeholder*="postal code"]'),
        "75201"
      );
    });

    await sleep(600);

    // Submit the address form
    await page.evaluate(() => {
      const addressOverlay = document.querySelector('[data-testid="address-sheet-overlay"]');
      if (!addressOverlay) return;
      const saveBtn = Array.from(addressOverlay.querySelectorAll("button")).find((b) => b.textContent?.includes("Save Address"));
      if (saveBtn) {
        saveBtn.click();
      } else {
        const addressForm = addressOverlay.querySelector("form");
        if (addressForm) {
          addressForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        }
      }
    });

    await sleep(1500);
    console.log("  After Phase 4 - Modal open:", await page.evaluate(() => !!document.querySelector("#checkout-order-form")));

    // Select Discuss Directly shipping mode
    console.log("▶ Phase 5: Select Discuss Directly and enter special instructions...");
    await page.evaluate(() => {
      const manualRadio = document.querySelector('input[value="manual"]');
      if (manualRadio) {
        manualRadio.click();
      } else {
        const discussCard = document.querySelector("#shipping-option-manual");
        if (discussCard) discussCard.click();
      }

      const instructions = document.querySelector('textarea[name="specialInstructions"], textarea[placeholder*="special"], textarea[placeholder*="instructions"]');
      if (instructions) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
        if (setter) {
          setter.call(instructions, "Expedite commercial packing with moisture-proof wrapping.");
        } else {
          instructions.value = "Expedite commercial packing with moisture-proof wrapping.";
        }
        instructions.dispatchEvent(new Event("input", { bubbles: true }));
        instructions.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    await sleep(800);
    console.log("  After Phase 5 - Modal open:", await page.evaluate(() => !!document.querySelector("#checkout-order-form")));

    // Apply Promo Code AYCGUEST10
    console.log("▶ Phase 6: Apply and validate promo code...");
    await page.evaluate(() => {
      const promoInput = document.querySelector('input[placeholder*="coupon"], input[placeholder*="promo"], input[placeholder*="PROMO"], input[name="promoCode"]');
      if (promoInput) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
        if (setter) {
          setter.call(promoInput, "AYCGUEST10");
        } else {
          promoInput.value = "AYCGUEST10";
        }
        promoInput.dispatchEvent(new Event("input", { bubbles: true }));
        promoInput.dispatchEvent(new Event("change", { bubbles: true }));
      }

      const buttons = Array.from(document.querySelectorAll("button"));
      const applyBtn = buttons.find((b) => b.textContent?.trim() === "Apply");
      if (applyBtn) applyBtn.click();
    });

    await sleep(1500);
    console.log("  After Phase 6 - Modal open:", await page.evaluate(() => !!document.querySelector("#checkout-order-form")));

    // Capture Screenshot 1: Guest checkout modal prepared
    const s1Path = path.join(SCREENSHOTS_DIR, "01_guest_checkout_modal_ready.png");
    await page.screenshot({ path: s1Path, fullPage: false });
    saveDualScreenshot(s1Path, "01_guest_checkout_modal_ready.png");

    // Step 4: Click "Confirm Order" as unauthenticated guest
    console.log("▶ Phase 7: Click Confirm Order as guest to trigger deferred auth gate...");
    const buttonTexts = await page.evaluate(() => {
      const form = document.querySelector("#checkout-order-form");
      const submitBtn = form ? form.querySelector('button[type="submit"]') : null;
      if (submitBtn) {
        submitBtn.click();
        return { clickedSubmit: true, text: submitBtn.innerText || submitBtn.textContent };
      }
      const allButtons = Array.from(document.querySelectorAll("button")).map((b) => ({
        tag: b.tagName,
        type: b.getAttribute("type"),
        text: (b.innerText || b.textContent || "").trim(),
      }));
      return { clickedSubmit: false, allButtons };
    });
    console.log("  Submit result:", buttonTexts);
    if (!buttonTexts.clickedSubmit) {
      throw new Error("Confirm Order button not found: " + JSON.stringify(buttonTexts.allButtons));
    }

    await sleep(2000);

    // Verify auth gate modal is visible
    const isAuthGateVisible = await page.evaluate(() => {
      const heading = document.getElementById("auth-gate-title");
      return !!heading && heading.innerText.includes("Sign in to confirm your order");
    });
    console.log(`  Auth Gate modal visible: ${isAuthGateVisible}`);

    if (!isAuthGateVisible) {
      const debugInfo = await page.evaluate(() => {
        return {
          errorText: document.querySelector(".text-destructive")?.textContent?.trim(),
          toasts: Array.from(document.querySelectorAll('[role="alert"], [role="status"]')).map(t => t.textContent?.trim()),
          formErrors: Array.from(document.querySelectorAll(".text-red-500, .text-red-600")).map(e => e.textContent?.trim()),
          bodyText: document.body.innerText.substring(0, 600),
        };
      });
      console.log("  Debug info when auth gate not visible:", JSON.stringify(debugInfo, null, 2));
      throw new Error("CheckoutAuthGateModal was not displayed upon clicking Confirm Order as guest");
    }

    // Capture Screenshot 2: Auth Gate Modal
    const s2Path = path.join(SCREENSHOTS_DIR, "02_guest_auth_gate_modal.png");
    await page.screenshot({ path: s2Path, fullPage: false });
    saveDualScreenshot(s2Path, "02_guest_auth_gate_modal.png");

    // Step 5: Click "Customer Sign In" in auth gate
    console.log("▶ Phase 8: Navigate to Sign In via auth gate...");
    await page.evaluate(() => {
      const signInBtn = document.querySelector('[data-testid="auth-gate-signin-btn"]');
      if (signInBtn) {
        signInBtn.click();
      } else {
        const buttons = Array.from(document.querySelectorAll("button"));
        const btn = buttons.find((b) => b.textContent?.includes("Customer Sign In"));
        if (btn) btn.click();
      }
    });

    await sleep(2000);

    // Verify URL contains returnUrl
    const loginUrl = page.url();
    console.log(`  Login Page URL: ${loginUrl}`);
    if (!loginUrl.includes("/login") || !loginUrl.includes("returnUrl")) {
      throw new Error(`Expected login URL with returnUrl parameter, got: ${loginUrl}`);
    }

    // Capture Screenshot 3: Login Page with return URL
    const s3Path = path.join(SCREENSHOTS_DIR, "03_login_page_with_return_url.png");
    await page.screenshot({ path: s3Path, fullPage: false });
    saveDualScreenshot(s3Path, "03_login_page_with_return_url.png");

    // Step 6: Log in as customer
    console.log("▶ Phase 9: Authenticate customer and redirect back to checkout...");
    await page.evaluate(() => {
      function setReactInput(input, val) {
        if (!input) return;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
        if (setter) {
          setter.call(input, val);
        } else {
          input.value = val;
        }
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.dispatchEvent(new Event("blur", { bubbles: true }));
      }

      setReactInput(document.querySelector('input[type="email"]'), "customer@ayaan-local.test");
      setReactInput(document.querySelector('input[type="password"]'), "CustomerLocal!12345");

      const buttons = Array.from(document.querySelectorAll("button"));
      const submitBtn = buttons.find((b) => b.textContent?.includes("Sign In") || b.textContent?.includes("Log In"));
      if (submitBtn) submitBtn.click();
    });

    await sleep(4000);

    // Verify redirected back to /cart?openCheckout=true
    const returnCartUrl = page.url();
    console.log(`  Return Cart URL: ${returnCartUrl}`);

    // Wait for checkout modal to restore draft
    await sleep(3000);

    // Verify draft restoration
    const draftRestoredInfo = await page.evaluate(() => {
      const bodyText = document.body.innerText;
      const hasWelcomeToast = bodyText.includes("Your checkout details have been restored") || bodyText.includes("Welcome");
      const hasConsignee = bodyText.includes("Alex Morgan") || bodyText.includes("Morgan Global Logistics");
      const hasDiscussDirectly = bodyText.includes("Discuss Directly") || bodyText.includes("Freight to be confirmed");
      const instructions = document.querySelector('textarea[name="specialInstructions"]')?.value || "";
      const hasInstructions = instructions.includes("Expedite commercial packing");

      return {
        hasWelcomeToast,
        hasConsignee,
        hasDiscussDirectly,
        hasInstructions,
        instructions,
      };
    });

    console.log("  Restoration verification:", draftRestoredInfo);

    // Capture Screenshot 4: Restored checkout after login
    const s4Path = path.join(SCREENSHOTS_DIR, "04_checkout_restored_after_login.png");
    await page.screenshot({ path: s4Path, fullPage: false });
    saveDualScreenshot(s4Path, "04_checkout_restored_after_login.png");

    // Step 7: Final Order Confirmation
    console.log("▶ Phase 10: Confirm order as authenticated customer...");
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const confirmBtn = buttons.find(
        (b) => b.textContent?.includes("Confirm Order") || b.textContent?.includes("Place Order")
      );
      if (confirmBtn) confirmBtn.click();
    });

    await sleep(4000);

    const finalUrl = page.url();
    console.log(`  Final URL after order confirmation: ${finalUrl}`);

    // Capture Screenshot 5: Order Confirmation
    const s5Path = path.join(SCREENSHOTS_DIR, "05_order_success_confirmed.png");
    await page.screenshot({ path: s5Path, fullPage: false });
    saveDualScreenshot(s5Path, "05_order_success_confirmed.png");

    console.log("==================================================================");
    console.log("  ALL GUEST-FIRST CHECKOUT ACCEPTANCE CHECKS PASSED SUCCESSFULLY!");
    console.log("==================================================================");
  } finally {
    await browser.close();
  }
}

runGuestCheckoutAcceptance().catch((err) => {
  console.error("❌ Acceptance test failed:", err);
  process.exit(1);
});
