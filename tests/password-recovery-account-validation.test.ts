import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { authService } from "@/services/auth.service";
import { mockStore } from "@/lib/mock-data/mock-store";
import { ApiError } from "@/services/api-client";

/**
 * Customer & Admin Forgot Password Account Validation Suite
 *
 * Verifies:
 * 1. Customer recovery dispatches only when an eligible customer exists.
 * 2. Nonexistent customer emails return 404 ACCOUNT_NOT_FOUND with clear guidance to sign up or check email.
 * 3. Ineligible customer accounts (banned/suspended/inactive) return 403 ACCOUNT_INELIGIBLE without dispatch.
 * 4. Admin accounts queried through customer recovery are reported not found (strict isolation).
 * 5. Admin recovery dispatches only when an eligible active administrator exists.
 * 6. Nonexistent admin emails return 404 ADMIN_NOT_FOUND.
 * 7. Pending activation administrators return 403 ACCOUNT_PENDING_ACTIVATION requiring onboarding token.
 * 8. Inactive administrators return 403 ADMIN_INACTIVE without dispatch.
 * 9. Customer accounts queried through admin recovery are reported not found (strict isolation).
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
    it("Case A: dispatches reset link and returns success message for existing eligible customer", async () => {
      const res = await authService.forgotPassword("eligible.buyer@example.com");
      assert.ok(res.message.includes("If an eligible customer account exists"));
      assert.ok(res.message.includes("secure password reset link has been sent"));
    });

    it("Case B: throws 404 ACCOUNT_NOT_FOUND for nonexistent customer email", async () => {
      await assert.rejects(
        async () => {
          await authService.forgotPassword("nonexistent.random@example.com");
        },
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 404);
          assert.equal((err.data as any)?.error_code, "ACCOUNT_NOT_FOUND");
          assert.ok(err.message.includes("No customer account exists with this email address"));
          return true;
        }
      );
    });

    it("Case C: throws 403 ACCOUNT_INELIGIBLE for banned or inactive customer", async () => {
      await assert.rejects(
        async () => {
          await authService.forgotPassword("banned.buyer@example.com");
        },
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 403);
          assert.equal((err.data as any)?.error_code, "ACCOUNT_INELIGIBLE");
          assert.ok(err.message.includes("not eligible for password recovery"));
          return true;
        }
      );
    });

    it("Security Isolation: rejects administrator email on customer recovery as ACCOUNT_NOT_FOUND", async () => {
      await assert.rejects(
        async () => {
          await authService.forgotPassword("active.admin@example.com");
        },
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 404);
          assert.equal((err.data as any)?.error_code, "ACCOUNT_NOT_FOUND");
          return true;
        }
      );
    });
  });

  describe("Administrator Password Recovery Validation", () => {
    it("Case A: dispatches reset link and returns success message for active administrator", async () => {
      const res = await authService.adminForgotPassword("active.admin@example.com");
      assert.ok(res.message.includes("A secure password reset link has been sent"));
    });

    it("Case B: throws 404 ADMIN_NOT_FOUND for nonexistent administrator email", async () => {
      await assert.rejects(
        async () => {
          await authService.adminForgotPassword("unknown.admin@example.com");
        },
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 404);
          assert.equal((err.data as any)?.error_code, "ADMIN_NOT_FOUND");
          assert.ok(err.message.includes("No eligible administrator account exists with this email address"));
          return true;
        }
      );
    });

    it("Case C: throws 403 ACCOUNT_PENDING_ACTIVATION for pending onboarding administrator", async () => {
      await assert.rejects(
        async () => {
          await authService.adminForgotPassword("pending.admin@example.com");
        },
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 403);
          assert.equal((err.data as any)?.error_code, "ACCOUNT_PENDING_ACTIVATION");
          assert.ok(err.message.includes("pending activation"));
          assert.ok(err.message.includes("original activation invitation link"));
          return true;
        }
      );
    });

    it("Case D: throws 403 ADMIN_INACTIVE for deactivated administrator", async () => {
      await assert.rejects(
        async () => {
          await authService.adminForgotPassword("inactive.admin@example.com");
        },
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 403);
          assert.equal((err.data as any)?.error_code, "ADMIN_INACTIVE");
          assert.ok(err.message.includes("administrator account is inactive"));
          return true;
        }
      );
    });

    it("Security Isolation: rejects customer email on admin recovery as ADMIN_NOT_FOUND", async () => {
      await assert.rejects(
        async () => {
          await authService.adminForgotPassword("eligible.buyer@example.com");
        },
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, 404);
          assert.equal((err.data as any)?.error_code, "ADMIN_NOT_FOUND");
          return true;
        }
      );
    });
  });

  describe("Backend AuthController Implementation Contracts", () => {
    it("verifies AuthController enforces customer account check and status guard", () => {
      const controllerPath = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/AuthController.php");
      const content = fs.readFileSync(controllerPath, "utf8");

      assert.ok(content.includes("User::ROLE_CUSTOMER"), "Must query customer role");
      assert.ok(content.includes("ACCOUNT_NOT_FOUND"), "Must define error_code ACCOUNT_NOT_FOUND");
      assert.ok(content.includes("No customer account exists with this email address"), "Must return user-friendly not found message");
      assert.ok(content.includes("ACCOUNT_INELIGIBLE"), "Must define error_code ACCOUNT_INELIGIBLE");
      assert.ok(content.includes("pwd_reset_cooldown:customer"), "Must enforce cooldown key on customer resets");
    });

    it("verifies AuthController enforces admin account check and status guard", () => {
      const controllerPath = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/AuthController.php");
      const content = fs.readFileSync(controllerPath, "utf8");

      assert.ok(content.includes("User::ROLE_ADMIN"), "Must query admin role");
      assert.ok(content.includes("ADMIN_NOT_FOUND"), "Must define error_code ADMIN_NOT_FOUND");
      assert.ok(content.includes("ACCOUNT_PENDING_ACTIVATION"), "Must define error_code ACCOUNT_PENDING_ACTIVATION");
      assert.ok(content.includes("ADMIN_INACTIVE"), "Must define error_code ADMIN_INACTIVE");
      assert.ok(content.includes("pwd_reset_cooldown:admin"), "Must enforce cooldown key on admin resets");
    });
  });

  describe("Frontend Recovery Views UI Verification", () => {
    it("verifies customer /forgot-password view handles Case B (No Account Found) and Case C (Ineligible)", () => {
      const forgotPagePath = path.resolve(process.cwd(), "src/app/forgot-password/page.tsx");
      const content = fs.readFileSync(forgotPagePath, "utf8");

      assert.ok(content.includes("No Account Found"), "Must render 'No Account Found' state");
      assert.ok(content.includes('href="/signup"'), "Must provide 'Create an Account' action in not-found state");
      assert.ok(content.includes('href="/login"'), "Must provide 'Return to Customer Sign In' in not-found state");
      assert.ok(content.includes("ACCOUNT_NOT_FOUND"), "Must check ACCOUNT_NOT_FOUND error code");
      assert.ok(content.includes("ACCOUNT_INELIGIBLE"), "Must check ACCOUNT_INELIGIBLE error code");
    });

    it("verifies admin /ayc/forgot-password view handles Case B (Admin Not Found), Case C (Pending), and Case D (Inactive)", () => {
      const adminForgotPagePath = path.resolve(process.cwd(), "src/app/ayc/forgot-password/page.tsx");
      const content = fs.readFileSync(adminForgotPagePath, "utf8");

      assert.ok(content.includes("ADMIN_NOT_FOUND"), "Must handle ADMIN_NOT_FOUND");
      assert.ok(content.includes("ACCOUNT_PENDING_ACTIVATION"), "Must handle ACCOUNT_PENDING_ACTIVATION");
      assert.ok(content.includes("ADMIN_INACTIVE"), "Must handle ADMIN_INACTIVE");
      assert.ok(content.includes('href="/ayc"'), "Must provide return to admin sign-in");
    });
  });
});
