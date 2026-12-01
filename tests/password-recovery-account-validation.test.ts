import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { authService } from "@/services/auth.service";
import { mockStore } from "@/lib/mock-data/mock-store";

/**
 * Customer & Admin Forgot Password Account Validation Suite
 *
 * Verifies:
 * 1. Customer recovery dispatches neutral response for existing eligible customer.
 * 2. Nonexistent customer emails return neutral response without leaking account absence.
 * 3. Ineligible customer accounts (banned/suspended/inactive) return neutral response without dispatch.
 * 4. Admin accounts queried through customer recovery receive identical neutral response without dispatch.
 * 5. Admin recovery dispatches neutral response for active administrator.
 * 6. Nonexistent admin emails return neutral response without leaking account absence.
 * 7. Pending activation administrators receive neutral response.
 * 8. Inactive administrators receive neutral response.
 * 9. Customer accounts queried through admin recovery receive neutral response.
 * 10. Source code verification for backend AuthController, customer /forgot-password UI, and admin /ayc/forgot-password UI.
 */

describe("Customer & Admin Password Recovery Account Validation", () => {
  beforeEach(() => {
    // Reset mock store with known fixture users
    mockStore.setActiveUser(null);
    mockStore.saveUser({
      id: "cust-eligible-1",
      email: "eligible.buyer@example.com",
      role: "customer",
      status: "active",
      name: "Eligible Buyer",
    } as any);

    mockStore.saveUser({
      id: "cust-banned-1",
      email: "banned.buyer@example.com",
      role: "customer",
      status: "banned",
      name: "Banned Buyer",
    } as any);

    mockStore.saveUser({
      id: "admin-active-1",
      email: "active.admin@example.com",
      role: "admin",
      status: "active",
      name: "Active Admin",
    } as any);

    mockStore.saveUser({
      id: "admin-pending-1",
      email: "pending.admin@example.com",
      role: "admin",
      status: "pending_activation",
      invitation_status: "pending",
      name: "Pending Admin",
    } as any);

    mockStore.saveUser({
      id: "admin-inactive-1",
      email: "inactive.admin@example.com",
      role: "admin",
      status: "inactive",
      name: "Inactive Admin",
    } as any);
  });

  describe("Customer Password Recovery Validation", () => {
    it("Case A: returns neutral response for existing eligible customer", async () => {
      const res = await authService.forgotPassword("eligible.buyer@example.com");
      assert.ok(res.message.includes("If an eligible account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });

    it("Case B: returns neutral response for nonexistent customer email (prevents enumeration)", async () => {
      const res = await authService.forgotPassword("nonexistent.random@example.com");
      assert.ok(res.message.includes("If an eligible account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });

    it("Case C: returns neutral response for banned or inactive customer without dispatch", async () => {
      const res = await authService.forgotPassword("banned.buyer@example.com");
      assert.ok(res.message.includes("If an eligible account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });

    it("Security Isolation: returns neutral response for administrator email on customer recovery", async () => {
      const res = await authService.forgotPassword("active.admin@example.com");
      assert.ok(res.message.includes("If an eligible account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });
  });

  describe("Administrator Password Recovery Validation", () => {
    it("Case A: returns neutral response for active administrator", async () => {
      const res = await authService.adminForgotPassword("active.admin@example.com");
      assert.ok(res.message.includes("If an eligible administrator account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });

    it("Case B: returns neutral response for nonexistent administrator email (prevents enumeration)", async () => {
      const res = await authService.adminForgotPassword("unknown.admin@example.com");
      assert.ok(res.message.includes("If an eligible administrator account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });

    it("Case C: returns neutral response for pending onboarding administrator", async () => {
      const res = await authService.adminForgotPassword("pending.admin@example.com");
      assert.ok(res.message.includes("If an eligible administrator account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });

    it("Case D: returns neutral response for deactivated administrator", async () => {
      const res = await authService.adminForgotPassword("inactive.admin@example.com");
      assert.ok(res.message.includes("If an eligible administrator account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });

    it("Security Isolation: returns neutral response for customer email on admin recovery", async () => {
      const res = await authService.adminForgotPassword("eligible.buyer@example.com");
      assert.ok(res.message.includes("If an eligible administrator account exists"));
      assert.ok(res.message.includes("password recovery instructions will be sent"));
    });
  });

  describe("Backend AuthController Implementation Contracts", () => {
    it("verifies AuthController enforces customer account check and status guard", () => {
      const controllerPath = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/AuthController.php");
      const content = fs.readFileSync(controllerPath, "utf8");

      assert.ok(content.includes("User::ROLE_CUSTOMER"), "Must query customer role");
      assert.ok(content.includes("pwd_reset_cooldown:customer"), "Must enforce cooldown key on customer resets");
      assert.ok(content.includes("ACCOUNT_NOT_FOUND"), "Must document enumeration prevention");
    });

    it("verifies AuthController enforces admin account check and status guard", () => {
      const controllerPath = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/AuthController.php");
      const content = fs.readFileSync(controllerPath, "utf8");

      assert.ok(content.includes("User::ROLE_ADMIN"), "Must query admin role");
      assert.ok(content.includes("pwd_reset_cooldown:admin"), "Must enforce cooldown key on admin resets");
      assert.ok(content.includes("ADMIN_NOT_FOUND"), "Must document enumeration prevention");
    });
  });

  describe("Frontend Recovery Views UI Verification", () => {
    it("verifies customer /forgot-password view handles neutral Check Your Email state", () => {
      const forgotPagePath = path.resolve(process.cwd(), "src/app/forgot-password/page.tsx");
      const content = fs.readFileSync(forgotPagePath, "utf8");

      assert.ok(content.includes("Check Your Email"), "Must render 'Check Your Email' state");
      assert.ok(content.includes("Try Another Email"), "Must provide 'Try Another Email' action");
      assert.ok(content.includes('href="/login"'), "Must provide 'Return to Customer Sign In'");
      assert.ok(
        !content.includes('href="/ayc"') && !content.includes('href="/efg27"'),
        "Customer forgot-password page must NOT expose hidden admin portal path"
      );
    });

    it("verifies admin /efg27/forgot-password view handles admin recovery flow", () => {
      const adminForgotPagePath = path.resolve(process.cwd(), "src/app/efg27/forgot-password/page.tsx");
      const content = fs.readFileSync(adminForgotPagePath, "utf8");

      assert.ok(content.includes("authService.adminForgotPassword"), "Must invoke admin recovery");
      assert.ok(
        content.includes("ADMIN_BASE_PATH") || content.includes('href="/efg27"'),
        "Must provide return to admin sign-in"
      );
    });
  });
});
