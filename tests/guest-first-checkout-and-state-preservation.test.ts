import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  saveCheckoutDraft,
  getCheckoutDraft,
  clearCheckoutDraft,
  hasValidCheckoutDraft,
  CHECKOUT_DRAFT_STORAGE_KEY,
  CHECKOUT_OPEN_STORAGE_KEY,
  CHECKOUT_DRAFT_TTL_MS,
  CheckoutDraftState,
} from "../src/lib/checkout/checkout-draft.js";
import { sanitizeRedirectUrl } from "../src/lib/safe-redirect.js";

const CHECKOUT_MODAL_PATH = path.resolve(process.cwd(), "src/components/cart/CheckoutModal.tsx");
const CART_PAGE_PATH = path.resolve(process.cwd(), "src/app/cart/page.tsx");
const MINI_CART_PATH = path.resolve(process.cwd(), "src/components/cart/MiniCart.tsx");
const AUTH_GATE_MODAL_PATH = path.resolve(process.cwd(), "src/components/cart/CheckoutAuthGateModal.tsx");
const DRAFT_MODULE_PATH = path.resolve(process.cwd(), "src/lib/checkout/checkout-draft.ts");
const API_ROUTES_PATH = path.resolve(process.cwd(), "backend/routes/api.php");
const ORDER_CONTROLLER_PATH = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/OrderController.php");

describe("AYAAN CLOTHING — Guest-First Checkout & Deferred Authentication Architecture", () => {
  const checkoutModalContent = fs.readFileSync(CHECKOUT_MODAL_PATH, "utf-8");
  const cartPageContent = fs.readFileSync(CART_PAGE_PATH, "utf-8");
  const miniCartContent = fs.readFileSync(MINI_CART_PATH, "utf-8");
  const authGateModalContent = fs.readFileSync(AUTH_GATE_MODAL_PATH, "utf-8");
  const apiRoutesContent = fs.readFileSync(API_ROUTES_PATH, "utf-8");
  const orderControllerContent = fs.readFileSync(ORDER_CONTROLLER_PATH, "utf-8");

  describe("Suite 1: Unauthenticated Checkout Accessibility (Cart & MiniCart)", () => {
    it("1.1: CartPage allows proceeding to checkout without redirecting guests to login", () => {
      const match = cartPageContent.match(/const\s+handleProceedToCheckout\s*=\s*\(\)\s*=>\s*\{([\s\S]*?)\};/);
      assert.ok(match, "handleProceedToCheckout function must exist");
      const fnBody = match[1];
      assert.ok(fnBody.includes("setIsCheckoutOpen(true)"), "handleProceedToCheckout must open checkout");
      assert.ok(!fnBody.includes("router.push"), "handleProceedToCheckout must not redirect to login");
      assert.ok(!fnBody.includes("!user"), "handleProceedToCheckout must not check for user authentication");
    });

    it("1.2: MiniCart allows proceeding to checkout without redirecting guests to login", () => {
      assert.match(
        miniCartContent,
        /const\s+handleProceedToCheckout\s*=\s*\(\)\s*=>\s*\{[\s\S]*?setIsCartOpen\(false\);[\s\S]*?setIsCheckoutOpen\(true\);/,
        "MiniCart must open checkout modal without redirecting guests to login"
      );
    });

    it("1.3: CheckoutModal does NOT redirect guests on mount when user is unauthenticated", () => {
      assert.doesNotMatch(
        checkoutModalContent,
        /if\s*\(\s*!user\s*\|\|\s*user\.role\s*!==\s*["']customer["']\s*\)\s*\{[\s\S]*?router\.push\([^)]*login/,
        "CheckoutModal must not redirect unauthenticated visitors to login upon opening"
      );
      assert.match(
        checkoutModalContent,
        /if\s*\(\s*user\s*&&\s*user\.role\s*!==\s*["']customer["']\s*\)\s*\{/,
        "CheckoutModal strictly guards against non-customer administrative accounts"
      );
    });
  });

  describe("Suite 2: Guest Address Entry & In-Memory Draft Preservation", () => {
    it("2.1: Address submission creates local destination for guests without backend API calls", () => {
      assert.match(
        checkoutModalContent,
        /if\s*\(\s*!user\s*\|\|\s*user\.role\s*!==\s*["']customer["']\s*\)\s*\{[\s\S]*?guest_dest_[\s\S]*?saveCheckoutDraft/,
        "Guest address submission must create local in-memory address and call saveCheckoutDraft"
      );
      assert.match(
        checkoutModalContent,
        /applyAddressToState\(guestAddr\)/,
        "Guest address must be applied directly to checkout state"
      );
    });

    it("2.2: AddressForm receives preserved draft values as initialData for guests", () => {
      assert.match(
        checkoutModalContent,
        /name:\s*shippingName\s*\|\|\s*user\?\.name/,
        "AddressForm initialData must fall back to current shippingName state"
      );
      assert.match(
        checkoutModalContent,
        /address_line_1:\s*address/,
        "AddressForm initialData must fall back to current address state"
      );
    });
  });

  describe("Suite 3: Deferred Authentication Gate at Confirm Order", () => {
    it("3.1: Confirm Order triggers CheckoutAuthGateModal when user is unauthenticated", () => {
      assert.match(
        checkoutModalContent,
        /if\s*\(\s*!user\s*\|\|\s*user\.role\s*!==\s*["']customer["']\s*\)\s*\{[\s\S]*?saveCheckoutDraft\([\s\S]*?setIsAuthGateOpen\(true\);/,
        "Confirm Order must persist draft and open auth gate when unauthenticated"
      );
    });

    it("3.2: CheckoutAuthGateModal provides Sign In, Create Account, and Return to Checkout", () => {
      assert.match(
        authGateModalContent,
        /Sign in to confirm your order/,
        "Auth gate must display 'Sign in to confirm your order' heading"
      );
      assert.match(
        authGateModalContent,
        /Your checkout details are ready\. Sign in or create an account to complete your order\./,
        "Auth gate must explain that checkout details are ready"
      );
      assert.match(
        authGateModalContent,
        /data-testid="auth-gate-signin-btn"/,
        "Auth gate must provide Customer Sign In button"
      );
      assert.match(
        authGateModalContent,
        /data-testid="auth-gate-signup-btn"/,
        "Auth gate must provide Create an Account button"
      );
      assert.match(
        authGateModalContent,
        /data-testid="auth-gate-return-btn"/,
        "Auth gate must provide Return to Checkout button"
      );
    });

    it("3.3: Auth gate passes safe return URL (/cart?openCheckout=true)", () => {
      assert.match(
        authGateModalContent,
        /returnUrl\s*=\s*encodeURIComponent\(["']\/cart\?openCheckout=true["']\)/,
        "Auth gate must configure returnUrl to /cart?openCheckout=true"
      );
    });
  });

  describe("Suite 4: Tab-Scoped Versioned Checkout Draft Persistence", () => {
    // Mock sessionStorage environment for Node.js test runner
    const storage: Record<string, string> = {};
    const mockSessionStorage = {
      getItem: (key: string) => storage[key] || null,
      setItem: (key: string, val: string) => { storage[key] = val; },
      removeItem: (key: string) => { delete storage[key]; },
      clear: () => { for (const k in storage) delete storage[k]; },
    };

    (global as any).window = {};
    (global as any).sessionStorage = mockSessionStorage;

    it("4.1: saveCheckoutDraft persists versioned draft with 2-hour TTL", () => {
      const saved = saveCheckoutDraft({
        destination: {
          name: "Alice Wholesale",
          email: "alice@example.com",
          phone: "+15551234567",
          address: "789 Garment Way",
          city: "Chicago",
          postalCode: "60601",
          country: "US",
        },
        shippingMode: "fob",
        appliedCouponCode: "SAVE10",
        lastCalculatedSubtotal: 800,
        lastCalculatedTotal: 720,
      });

      assert.ok(saved !== null, "Draft must be successfully created");
      assert.equal(saved.version, 1, "Draft version must be 1");
      assert.equal(saved.destination?.name, "Alice Wholesale");
      assert.equal(saved.appliedCouponCode, "SAVE10");
      assert.ok(saved.expiresAt > Date.now(), "Draft expiry must be in the future");
    });

    it("4.2: getCheckoutDraft restores valid unexpired draft", () => {
      const restored = getCheckoutDraft();
      assert.ok(restored !== null, "Must retrieve active draft");
      assert.equal(restored.destination?.city, "Chicago");
      assert.equal(restored.shippingMode, "fob");
      assert.equal(hasValidCheckoutDraft(), true);
    });

    it("4.3: clearCheckoutDraft cleans up session keys", () => {
      clearCheckoutDraft();
      assert.equal(getCheckoutDraft(), null);
      assert.equal(hasValidCheckoutDraft(), false);
    });
  });

  describe("Suite 5: Safe Internal Return Redirection", () => {
    it("5.1: sanitizeRedirectUrl approves valid internal return targets", () => {
      assert.equal(
        sanitizeRedirectUrl("/cart?openCheckout=true", "/dashboard", false),
        "/cart?openCheckout=true"
      );
    });

    it("5.2: sanitizeRedirectUrl blocks malicious external and admin URLs", () => {
      assert.equal(
        sanitizeRedirectUrl("https://evil.com/hack", "/dashboard", false),
        "/dashboard"
      );
      assert.equal(
        sanitizeRedirectUrl("//evil.com", "/dashboard", false),
        "/dashboard"
      );
      assert.equal(
        sanitizeRedirectUrl("/ayc/orders", "/dashboard", false),
        "/dashboard"
      );
      assert.equal(
        sanitizeRedirectUrl("/efg27/orders", "/dashboard", false),
        "/dashboard"
      );
    });
  });

  describe("Suite 6: Backend Route & Security Partitioning", () => {
    it("6.1: /checkout/validate route is accessible without auth:sanctum", () => {
      assert.match(
        apiRoutesContent,
        /Route::post\(['"]\/checkout\/validate['"],\s*\[OrderController::class,\s*['"]validateCheckout['"]\]\)/,
        "Route /checkout/validate must be accessible publicly with rate throttling"
      );
    });

    it("6.2: Final order creation /orders strictly requires auth:sanctum and role:customer", () => {
      assert.match(
        apiRoutesContent,
        /Route::middleware\(\[['"]auth:sanctum['"],\s*['"]role:customer['"][\s\S]*?Route::post\(['"]\/['"],\s*\[OrderController::class,\s*['"]store['"]\]\)/,
        "Order creation POST /orders must strictly enforce auth:sanctum and role:customer"
      );
    });

    it("6.3: OrderController::store verifies authenticated customer before processing", () => {
      assert.match(
        orderControllerContent,
        /\$user\s*=\s*\$request->user\(\)\s*\?:.*?auth\('sanctum'\)->user\(\);[\s\S]*?if\s*\(!\$user\)\s*\{[\s\S]*?return \$this->unauthorized/,
        "OrderController store method must strictly reject unauthenticated calls"
      );
    });
  });
});
