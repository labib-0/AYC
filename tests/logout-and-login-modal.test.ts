import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sanitizeRedirectUrl } from "../src/lib/safe-redirect";

describe("LOGOUT FLOW, LOGIN MODAL DISMISSAL & REDIRECT LOOP PREVENTION SUITE", () => {
  // Simulates handleClose() in LoginPage, SignUpPage, and ForgotPasswordPage
  function simulateHandleClose(rawTarget: string | null | undefined): { destination: string; cleanedSession: boolean } {
    let destination = "/";
    const cleanedSession = true;

    if (rawTarget) {
      const safe = sanitizeRedirectUrl(rawTarget, "/", false);
      // Protected routes (dashboard, efg27, ayc, admin, login, signup) MUST NOT be targeted when closing unauthenticated login
      if (
        !safe.startsWith("/dashboard") &&
        !safe.startsWith("/efg27") &&
        !safe.startsWith("/ayc") &&
        !safe.startsWith("/admin") &&
        safe !== "/login" &&
        safe !== "/signup"
      ) {
        destination = safe;
      }
    }

    return { destination, cleanedSession };
  }

  // Simulates DashboardLayoutClient redirect decision
  function simulateDashboardGuard(
    user: { id: string; role: string } | null,
    loading: boolean,
    pathname: string,
    hasLoggedOutFlag: boolean
  ): { action: "render" | "loading" | "redirect_home" | "redirect_login"; targetUrl?: string } {
    if (loading) return { action: "loading" };
    if (!user || user.role !== "customer") {
      if (hasLoggedOutFlag) {
        return { action: "redirect_home", targetUrl: "/" };
      }
      return {
        action: "redirect_login",
        targetUrl: `/login?returnUrl=${encodeURIComponent(pathname)}&notice=${encodeURIComponent("Please log in with a customer account to continue.")}`,
      };
    }
    return { action: "render" };
  }

  describe("1. Logout Flow & Modal Opening Prevention", () => {
    it("Explicit customer logout directs to public home '/' without bouncing through /login", () => {
      // User logs out while on /dashboard/settings
      const user = null; // after signOut() setUser(null)
      const pathname = "/dashboard/settings";
      const hasLoggedOutFlag = true; // set by signOut()

      const guard = simulateDashboardGuard(user, false, pathname, hasLoggedOutFlag);
      assert.equal(guard.action, "redirect_home");
      assert.equal(guard.targetUrl, "/");
    });

    it("Unauthenticated visitor directly accessing /dashboard gets redirected to login with notice", () => {
      // Direct unauthorized deep-link visit
      const user = null;
      const pathname = "/dashboard/orders";
      const hasLoggedOutFlag = false;

      const guard = simulateDashboardGuard(user, false, pathname, hasLoggedOutFlag);
      assert.equal(guard.action, "redirect_login");
      assert.ok(guard.targetUrl?.includes("/login?returnUrl="));
    });
  });

  describe("2. Close (X) Dismissal & Infinite Redirect Loop Prevention", () => {
    it("Dismissing login modal when returnUrl is '/dashboard' safely navigates to public '/'", () => {
      // User was sent to /login?returnUrl=/dashboard
      const result = simulateHandleClose("/dashboard");
      assert.equal(result.destination, "/", "Must NOT redirect to /dashboard which would loop back to login");
      assert.equal(result.cleanedSession, true);
    });

    it("Dismissing login modal when returnUrl is nested '/dashboard/orders/123' safely navigates to public '/'", () => {
      const result = simulateHandleClose("/dashboard/orders/123");
      assert.equal(result.destination, "/");
    });

    it("Dismissing login modal from a public referer like '/cart?openCheckout=true' returns to the public page", () => {
      const result = simulateHandleClose("/cart?openCheckout=true");
      assert.equal(result.destination, "/cart?openCheckout=true");
    });

    it("Dismissing login modal from a product page '/products/linen-shirt' returns to the product page", () => {
      const result = simulateHandleClose("/products/linen-shirt");
      assert.equal(result.destination, "/products/linen-shirt");
    });
  });

  describe("3. Open Redirect & Security Boundary Enforcement", () => {
    it("sanitizeRedirectUrl rejects external domain phishing URLs", () => {
      const evil1 = sanitizeRedirectUrl("https://evil.com/phish", "/", false);
      assert.equal(evil1, "/");

      const evil2 = sanitizeRedirectUrl("//evil.com/phish", "/", false);
      assert.equal(evil2, "/");

      const evil3 = sanitizeRedirectUrl("/\\evil.com", "/", false);
      assert.equal(evil3, "/");
    });

    it("sanitizeRedirectUrl rejects javascript: scheme injection", () => {
      const jsInjection = sanitizeRedirectUrl("javascript:alert(document.cookie)", "/", false);
      assert.equal(jsInjection, "/");
    });

    it("sanitizeRedirectUrl prevents customer redirect into admin portal /efg27, /ayc, or /admin", () => {
      const activeAdminTarget = sanitizeRedirectUrl("/efg27/products", "/dashboard", false);
      assert.equal(activeAdminTarget, "/dashboard");

      const retiredAdminTarget1 = sanitizeRedirectUrl("/ayc/products", "/dashboard", false);
      assert.equal(retiredAdminTarget1, "/dashboard");

      const retiredAdminTarget2 = sanitizeRedirectUrl("/admin/settings", "/dashboard", false);
      assert.equal(retiredAdminTarget2, "/dashboard");
    });
  });

  describe("4. Role-Specific Access Restrictions Intact", () => {
    it("Customer session renders dashboard normally", () => {
      const customerUser = { id: "cust-1", role: "customer" };
      const guard = simulateDashboardGuard(customerUser, false, "/dashboard", false);
      assert.equal(guard.action, "render");
    });

    it("Non-customer user (e.g. admin trying to use customer dashboard) is blocked", () => {
      const adminUser = { id: "admin-1", role: "admin" };
      const guard = simulateDashboardGuard(adminUser, false, "/dashboard", false);
      assert.equal(guard.action, "redirect_login");
    });
  });
});
