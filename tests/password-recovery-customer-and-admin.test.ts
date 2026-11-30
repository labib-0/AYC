import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Customer & Admin Password Recovery Contract & Interface Tests
 *
 * Verifies:
 *  1. Customer login page contains visible "Forgot Password?" link to /forgot-password.
 *  2. Customer forgot password page (/forgot-password) structure and actions.
 *  3. Customer reset password page (/reset-password) structure and actions.
 *  4. Admin login page contains visible "Forgot Password?" link to /ayc/forgot-password.
 *  5. Admin forgot password page (/ayc/forgot-password) structure and actions.
 *  6. Admin reset password page (/ayc/reset-password) structure and actions.
 *  7. Password length (min 8 chars) and password confirmation matching.
 *  8. Client service methods calling isolated endpoints.
 */

describe("Customer & Admin Password Recovery Frontend Interface", () => {
  it("verifies customer login page provides a visible Forgot Password link", () => {
    const customerLoginPath = path.resolve(process.cwd(), "src/app/login/page.tsx");
    const content = fs.readFileSync(customerLoginPath, "utf8");

    assert.ok(
      content.includes('href="/forgot-password"'),
      "Customer login page must have link pointing to /forgot-password"
    );
    assert.ok(
      content.includes("Forgot Password?"),
      "Customer login page must display 'Forgot Password?' text"
    );
    assert.ok(
      content.includes('id="link-customer-forgot-password"'),
      "Customer login page must have id link-customer-forgot-password"
    );
  });

  it("verifies admin login page provides a visible Forgot Password link", () => {
    const adminLoginPath = path.resolve(process.cwd(), "src/app/efg27/page.tsx");
    const content = fs.readFileSync(adminLoginPath, "utf8");

    assert.ok(
      content.includes('adminRoute("/forgot-password")') || content.includes('href="/efg27/forgot-password"'),
      "Admin login page must have link pointing to forgot-password"
    );
    assert.ok(
      content.includes("Forgot Password?"),
      "Admin login page must display 'Forgot Password?' text"
    );
    assert.ok(
      content.includes('id="link-admin-forgot-password"'),
      "Admin login page must have id link-admin-forgot-password"
    );
  });

  it("verifies customer forgot password page (/forgot-password) structure and handlers", () => {
    const forgotPath = path.resolve(process.cwd(), "src/app/forgot-password/page.tsx");
    assert.ok(fs.existsSync(forgotPath), "Customer /forgot-password page must exist");
    const content = fs.readFileSync(forgotPath, "utf8");

    assert.ok(content.includes("authService.forgotPassword"), "Must invoke authService.forgotPassword");
    assert.ok(content.includes("HoneypotField"), "Must include HoneypotField protection");
    assert.ok(content.includes('securityService.getFormToken("forgot-password")'), "Must acquire formToken");
    assert.ok(content.includes('href="/login"'), "Must provide link back to customer login");
    assert.ok(content.includes("Reset Link Dispatched"), "Must have success state after submission");
  });

  it("verifies customer reset password page (/reset-password) structure and handlers", () => {
    const resetPath = path.resolve(process.cwd(), "src/app/reset-password/page.tsx");
    assert.ok(fs.existsSync(resetPath), "Customer /reset-password page must exist");
    const content = fs.readFileSync(resetPath, "utf8");

    assert.ok(content.includes("authService.resetPassword"), "Must invoke authService.resetPassword");
    assert.ok(content.includes("password.length < 8"), "Must enforce minimum 8 characters");
    assert.ok(content.includes("password !== confirmPassword"), "Must enforce password match confirmation");
    assert.ok(content.includes('href="/login"'), "Must provide link to /login on success");
    assert.ok(content.includes("Suspense"), "Must wrap form in Suspense boundary for useSearchParams");
  });

  it("verifies admin forgot password page (/efg27/forgot-password) structure and handlers", () => {
    const adminForgotPath = path.resolve(process.cwd(), "src/app/efg27/forgot-password/page.tsx");
    assert.ok(fs.existsSync(adminForgotPath), "Admin /efg27/forgot-password page must exist");
    const content = fs.readFileSync(adminForgotPath, "utf8");

    assert.ok(content.includes("authService.adminForgotPassword"), "Must invoke authService.adminForgotPassword");
    assert.ok(content.includes("HoneypotField"), "Must include HoneypotField protection");
    assert.ok(
      content.includes("ADMIN_BASE_PATH") || content.includes('href="/efg27"'),
      "Must provide link back to admin portal"
    );
    assert.ok(content.includes("Recovery Link Dispatched"), "Must have success state after submission");
  });

  it("verifies admin reset password page (/efg27/reset-password) calls admin reset endpoint", () => {
    const adminResetPath = path.resolve(process.cwd(), "src/app/efg27/reset-password/page.tsx");
    assert.ok(fs.existsSync(adminResetPath), "Admin /efg27/reset-password page must exist");
    const content = fs.readFileSync(adminResetPath, "utf8");

    assert.ok(content.includes("authService.adminResetPassword"), "Must invoke authService.adminResetPassword");
    assert.ok(content.includes("password.length < 8"), "Must enforce minimum 8 characters");
    assert.ok(content.includes("password !== confirmPassword"), "Must enforce password match confirmation");
    assert.ok(
      content.includes("ADMIN_BASE_PATH") || content.includes('href="/efg27"'),
      "Must provide link back to admin portal"
    );
  });

  it("verifies authService provides dedicated isolated customer and admin recovery methods", () => {
    const authServicePath = path.resolve(process.cwd(), "src/services/auth.service.ts");
    const content = fs.readFileSync(authServicePath, "utf8");

    assert.ok(content.includes('apiClient.post<any>("/auth/forgot-password"'), "Customer forgot password calls /auth/forgot-password");
    assert.ok(content.includes('apiClient.post<any>("/auth/reset-password"'), "Customer reset password calls /auth/reset-password");
    assert.ok(content.includes('apiClient.post<any>("/auth/admin/forgot-password"'), "Admin forgot password calls /auth/admin/forgot-password");
    assert.ok(content.includes('apiClient.post<any>("/auth/admin/reset-password"'), "Admin reset password calls /auth/admin/reset-password");
  });
});
