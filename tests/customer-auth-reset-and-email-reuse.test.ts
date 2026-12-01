import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relPath: string): string {
  return fs.readFileSync(path.join(root, relPath), "utf8");
}

describe("Customer Account Reset, Email Reuse & Auth UI Guarantees", () => {
  it("eliminates the obsolete deleted/deactivated account restriction string across frontend and backend", () => {
    const targets = [
      "src/app/login/page.tsx",
      "src/app/signup/page.tsx",
      "src/services/auth.service.ts",
      "src/lib/AuthContext.tsx",
      "backend/app/Http/Controllers/Api/V1/AuthController.php",
      "backend/app/Http/Controllers/Api/V1/GoogleAuthController.php",
      "backend/app/Http/Controllers/Api/V1/Admin/CustomerController.php",
    ];

    for (const file of targets) {
      const content = read(file);
      assert.equal(
        content.includes("previously deactivated or deleted"),
        false,
        `${file} must not contain the obsolete 'previously deactivated or deleted' error message`
      );
      assert.equal(
        content.includes("contact support or an administrator to restore your account"),
        false,
        `${file} must not instruct customers to restore deleted accounts`
      );
    }
  });

  it("keeps customer signup strictly isolated to customer role without public admin escalation", () => {
    const signup = read("src/app/signup/page.tsx");
    const authService = read("src/services/auth.service.ts");

    assert.match(signup, /email\.trim\(\)\.toLowerCase\(\)/);
    assert.doesNotMatch(signup, /is_super_admin|role:\s*["']admin["']/);
    assert.match(signup, /Create Account/);

    // Non-mock signup posts directly to /auth/register; backend hardcodes ROLE_CUSTOMER
    assert.match(authService, /\/auth\/register/);
  });

  it("preserves Create Account link and safe query email prefill on customer login page", () => {
    const login = read("src/app/login/page.tsx");

    assert.match(login, /Create Account/);
    assert.match(login, /params\.get\("email"\)/);
    assert.match(login, /params\.get\("error"\)/);
    assert.doesNotMatch(login, /previously deactivated or deleted/);
  });

  it("preserves protected administrator provisioning in AdminFormModal & administrators page", () => {
    const modal = read("src/components/admin/administrators/AdminFormModal.tsx");
    const page = read("src/app/efg27/administrators/page.tsx");

    assert.match(modal, /email:\s*email\.trim\(\)\.toLowerCase\(\)/);
    assert.match(modal, /send_invitation/);
    assert.match(page, /administrators/);
  });
});
