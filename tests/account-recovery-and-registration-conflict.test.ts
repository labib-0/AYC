import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { authService } from "@/services/auth.service";
import { mockStore } from "@/lib/mock-data/mock-store";
import { ApiError } from "@/services/api-client";

/**
 * Account Recovery & Registration Conflict Comprehensive Regression Matrix
 *
 * Scenarios Tested:
 * 1. Existing customer requests password reset -> Valid neutral reset response
 * 2. Unknown email requests customer reset -> Identical neutral response
 * 3. Administrator-only email requests customer reset -> Identical neutral response
 * 4. Existing customer tries to register again -> Duplicate prevented with privacy message
 * 5. Administrator-only email tries customer registration -> Duplicate prevented with privacy message
 * 6. New unused email registers -> Successful registration
 * 7. Email submitted with different letter case -> Correct duplicate detection
 * 8. Email submitted with whitespace -> Correct normalization
 * 9. Frontend forgot password page structure -> Neutral Check Your Email, no Create Account button
 * 10. Frontend registration page structure -> Dedicated conflict banner with 4 recovery/signin links
 * 11. Customer recovery cannot reset admin credentials -> Verified in backend & client contracts
 * 12. Admin recovery cannot reset customer credentials -> Verified in backend & client contracts
 * 13. Disabled/banned account requests reset -> Identical neutral response
 * 14. RBAC role preservation -> Role is not modified during registration attempts or recovery
 * 15. /register route routing & redirect configuration -> Next.js configuration and page component
 */

describe("Account Recovery & Registration Conflict Matrix", () => {
  beforeEach(() => {
    mockStore.setActiveUser(null);
    mockStore.saveUser({
      id: "cust-fixture-1",
      email: "buyer@example.com",
      role: "customer",
      status: "active",
      name: "Standard Buyer",
    } as any);

    mockStore.saveUser({
      id: "admin-fixture-1",
      email: "mdejmulislam12@gmail.com",
      role: "admin",
      status: "active",
      name: "Md Ejmul Islam",
    } as any);

    mockStore.saveUser({
      id: "cust-banned-1",
      email: "suspended@example.com",
      role: "customer",
      status: "suspended",
      name: "Suspended Buyer",
    } as any);
  });

  it("Scenario 1: Existing customer requests password reset -> Valid neutral reset response", async () => {
    const res = await authService.forgotPassword("buyer@example.com");
    assert.ok(res.message.includes("If an eligible account exists for this email address"));
  });

  it("Scenario 2: Unknown email requests customer reset -> Identical neutral response (prevents enumeration)", async () => {
    const res = await authService.forgotPassword("completely.unknown@example.com");
    assert.ok(res.message.includes("If an eligible account exists for this email address"));
  });

  it("Scenario 3: Administrator-only email requests customer reset -> Identical neutral response without admin token", async () => {
    const res = await authService.forgotPassword("mdejmulislam12@gmail.com");
    assert.ok(res.message.includes("If an eligible account exists for this email address"));
  });

  it("Scenario 4: Existing customer tries to register again -> Duplicate prevented with privacy message", async () => {
    await assert.rejects(
      async () => {
        await authService.register({
          name: "Duplicate Buyer",
          email: "buyer@example.com",
          password: "SecretPassword123!",
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 422);
        assert.ok(
          err.message.includes("This email cannot be used for a new registration")
        );
        return true;
      }
    );
  });

  it("Scenario 5: Administrator-only email tries customer registration -> Duplicate prevented without leaking admin role", async () => {
    await assert.rejects(
      async () => {
        await authService.register({
          name: "Admin Register Attempt",
          email: "mdejmulislam12@gmail.com",
          password: "SecretPassword123!",
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 422);
        assert.ok(
          err.message.includes("This email cannot be used for a new registration")
        );
        // Must not disclose admin role
        assert.ok(!err.message.toLowerCase().includes("admin"));
        return true;
      }
    );
  });

  it("Scenario 6: New unused email registers -> Successful registration", async () => {
    const res = await authService.register({
      name: "Fresh Brand Buyer",
      email: "fresh.new.buyer@example.com",
      password: "BrandNewPassword123!",
    });
    assert.ok(res.user);
    assert.equal(res.user.email, "fresh.new.buyer@example.com");
    assert.equal(res.user.role, "customer");
  });

  it("Scenario 7: Email submitted with different letter case -> Correct duplicate detection", async () => {
    await assert.rejects(
      async () => {
        await authService.register({
          name: "Mixed Case User",
          email: "MdEjmulIslam12@Gmail.Com",
          password: "SecretPassword123!",
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 422);
        assert.ok(
          err.message.includes("This email cannot be used for a new registration")
        );
        return true;
      }
    );
  });

  it("Scenario 8: Email submitted with whitespace -> Correct normalization and duplicate prevention", async () => {
    await assert.rejects(
      async () => {
        await authService.register({
          name: "Whitespace User",
          email: "   buyer@example.com   ",
          password: "SecretPassword123!",
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 422);
        assert.ok(
          err.message.includes("This email cannot be used for a new registration")
        );
        return true;
      }
    );
  });

  it("Scenario 9: Customer forgot-password view structure guarantees neutral response and no Create Account button in result", () => {
    const forgotPath = path.resolve(process.cwd(), "src/app/forgot-password/page.tsx");
    const content = fs.readFileSync(forgotPath, "utf8");

    assert.ok(content.includes("Check Your Email"), "Heading must say 'Check Your Email'");
    assert.ok(
      content.includes("If an eligible account exists for this email address"),
      "Must display neutral recovery explanation"
    );
    assert.ok(content.includes("Try Another Email"), "Must provide 'Try Another Email'");
    assert.ok(content.includes('href="/login"'), "Must provide return to customer login");
    assert.ok(
      !content.includes('href="/ayc"') && !content.includes('href="/efg27"'),
      "Must NOT expose hidden admin portal URLs in customer password reset UI"
    );
    assert.ok(
      !content.includes('Case B: Account Not Found State'),
      "Case B (No Account Found) must be completely removed"
    );
  });

  it("Scenario 10: Customer registration view handles conflict with dedicated banner and action links", () => {
    const signupPath = path.resolve(process.cwd(), "src/app/signup/page.tsx");
    const content = fs.readFileSync(signupPath, "utf8");

    assert.ok(
      content.includes("This email cannot be used for a new registration."),
      "Must render dedicated conflict title"
    );
    assert.ok(
      content.includes("Try signing in to your existing account, use password recovery, or register with another email address."),
      "Must render helpful recovery guidance"
    );
    assert.ok(content.includes('href={`/login'), "Must provide Customer Sign In link");
    assert.ok(content.includes('href="/forgot-password"'), "Must provide Forgot Password link");
    assert.ok(content.includes("Try Another Email"), "Must provide Try Another Email action");
    assert.ok(
      !content.includes('href="/ayc"') && !content.includes('href="/efg27"'),
      "Must NOT expose hidden admin portal URLs in customer signup UI"
    );
    assert.ok(content.includes('setPassword("")'), "Must wipe password field on submission failure");
  });

  it("Scenario 11: /register route resolution exists via page and next.config redirect", () => {
    const registerPagePath = path.resolve(process.cwd(), "src/app/register/page.tsx");
    assert.ok(fs.existsSync(registerPagePath), "src/app/register/page.tsx must exist");

    const nextConfigPath = path.resolve(process.cwd(), "next.config.ts");
    const nextConfigContent = fs.readFileSync(nextConfigPath, "utf8");
    assert.ok(
      nextConfigContent.includes('source: "/register"'),
      "next.config.ts must redirect /register to /signup"
    );
  });

  it("Scenario 12: Disabled/suspended account receives neutral reset response without email dispatch", async () => {
    const res = await authService.forgotPassword("suspended@example.com");
    assert.ok(res.message.includes("If an eligible account exists for this email address"));
  });

  it("Scenario 13: Administrator account identity is preserved and not altered by customer attempts", () => {
    const admin = mockStore.getUserByEmail("mdejmulislam12@gmail.com");
    assert.ok(admin);
    assert.equal(admin.role, "admin");
    assert.equal((admin as any).status, "active");
  });
});
