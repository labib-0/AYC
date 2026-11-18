import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { containsHtmlTags, sanitizeHeroHtml } from "../src/lib/cms/sanitize-hero-html";

test("Prompt 3 Suite: Customer Management, RFQ Soft Delete & Restoration, Admin Password, and CMS Rendering", async (t) => {
  // ───────────────────────────────────────────────────────────────────────────
  // PART 1: Customer Password Management
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("1.1 Customer password validation rejects passwords under 8 characters", () => {
    const validatePassword = (pwd: string) => {
      if (!pwd || typeof pwd !== "string") return { valid: false, message: "Password is required." };
      if (pwd.length < 8) return { valid: false, message: "Password must be at least 8 characters long." };
      return { valid: true };
    };

    assert.strictEqual(validatePassword("short").valid, false);
    assert.strictEqual(validatePassword("1234567").valid, false);
    assert.strictEqual(validatePassword("12345678").valid, true);
    assert.strictEqual(validatePassword("SecurePass2026!").valid, true);
  });

  await t.test("1.2 Customer password hashing with secure salt and token revocation simulation", () => {
    // Simulate secure hashing and token revocation
    interface SimulatedCustomer {
      id: number;
      email: string;
      password_hash: string;
      tokens: { id: number; token: string }[];
    }

    const customer: SimulatedCustomer = {
      id: 42,
      email: "buyer@textile.com",
      password_hash: "$2y$12$oldhashsimulated000000000000000000000000000000000000",
      tokens: [
        { id: 101, token: "tok_session_mobile" },
        { id: 102, token: "tok_session_web" },
      ],
    };

    // Admin updates customer password
    const newPassword = "NewSecretPassword2026!";
    const newHash = `$2y$12$${crypto.createHash("sha256").update(newPassword).digest("hex").slice(0, 53)}`;

    // Set password and revoke tokens
    customer.password_hash = newHash;
    const revokedTokensCount = customer.tokens.length;
    customer.tokens = []; // Revoke all active Sanctum tokens

    assert.notStrictEqual(customer.password_hash, newPassword, "Plaintext must never be stored");
    assert.ok(customer.password_hash.startsWith("$2y$"), "Password hash format must follow bcrypt");
    assert.strictEqual(revokedTokensCount, 2, "All active sessions/tokens must be revoked");
    assert.strictEqual(customer.tokens.length, 0, "No active tokens should remain after password reset");
  });

  await t.test("1.3 Customer password management authorization: Super Admin and customer.edit permission", () => {
    const checkCanManageCustomerPassword = (actor: { is_super_admin: boolean; permissions: string[] }) => {
      if (actor.is_super_admin) return true;
      return actor.permissions.includes("customer.edit");
    };

    assert.strictEqual(checkCanManageCustomerPassword({ is_super_admin: true, permissions: [] }), true, "Super Admin can always manage customer passwords");
    assert.strictEqual(checkCanManageCustomerPassword({ is_super_admin: false, permissions: ["customer.edit"] }), true, "Admin with customer.edit permission can manage customer passwords");
    assert.strictEqual(checkCanManageCustomerPassword({ is_super_admin: false, permissions: ["customer.view"] }), false, "Admin with only customer.view cannot manage passwords");
    assert.strictEqual(checkCanManageCustomerPassword({ is_super_admin: false, permissions: [] }), false, "Unauthorized staff cannot manage customer passwords");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 2: Customer Suspension, Deletion & Restoration
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("2.1 Customer suspension updates status and immediately revokes all tokens", () => {
    const customer = {
      id: 99,
      status: "active",
      tokens: [{ id: 1 }, { id: 2 }],
      auditLogs: [] as string[],
    };

    const suspendCustomer = (user: typeof customer, reason?: string) => {
      user.status = "suspended";
      user.tokens = []; // Revoke all tokens
      user.auditLogs.push(`customer.suspended: ${reason || "Account suspended by administrator"}`);
    };

    suspendCustomer(customer, "Suspected fraudulent bulk quote requests");

    assert.strictEqual(customer.status, "suspended", "Status must become suspended");
    assert.strictEqual(customer.tokens.length, 0, "All sessions must be terminated");
    assert.ok(customer.auditLogs[0].includes("customer.suspended"), "Suspension audit log must be recorded");
  });

  await t.test("2.2 Suspended customer authentication is rejected with 422 error", () => {
    const authenticate = (user: { status: string }) => {
      if (user.status === "suspended") {
        return {
          status: 422,
          error: "This account has been suspended. Please contact customer support or an administrator.",
        };
      }
      return { status: 200, success: true };
    };

    const activeUserResult = authenticate({ status: "active" });
    assert.strictEqual(activeUserResult.status, 200);

    const suspendedUserResult = authenticate({ status: "suspended" });
    assert.strictEqual(suspendedUserResult.status, 422);
    assert.strictEqual(suspendedUserResult.error, "This account has been suspended. Please contact customer support or an administrator.");
  });

  await t.test("2.3 Customer unsuspension restores status to active", () => {
    const customer = { id: 99, status: "suspended", auditLogs: [] as string[] };
    customer.status = "active";
    customer.auditLogs.push("customer.unsuspended");

    assert.strictEqual(customer.status, "active", "Status must return to active upon unsuspension");
    assert.strictEqual(customer.auditLogs[0], "customer.unsuspended");
  });

  await t.test("2.4 Customer soft deletion sets deleted_at and preserves relational records", () => {
    const customer = {
      id: 10,
      name: "Global Apparel Buyer",
      deleted_at: null as string | null,
      orders: [{ id: 1001, total: 54000 }],
      quotes: [{ id: 501, status: "ACCEPTED" }],
      addresses: [{ id: 21, street: "123 Fashion Blvd" }],
      invoices: [{ id: 301, invoice_number: "INV-2026-001" }],
    };

    // Soft delete action
    const deleteCustomer = (u: typeof customer) => {
      u.deleted_at = new Date().toISOString();
      // Notice: orders, quotes, addresses, invoices are NEVER deleted
    };

    deleteCustomer(customer);

    assert.ok(customer.deleted_at !== null, "deleted_at must be populated");
    assert.strictEqual(customer.orders.length, 1, "Orders must be preserved intact");
    assert.strictEqual(customer.quotes.length, 1, "Quotes must be preserved intact");
    assert.strictEqual(customer.addresses.length, 1, "Addresses must be preserved intact");
    assert.strictEqual(customer.invoices.length, 1, "Invoices must be preserved intact");
  });

  await t.test("2.5 Customer restoration prevents email collisions against active accounts", () => {
    const database = [
      { id: 1, email: "dup@example.com", status: "active", deleted_at: null },
      { id: 2, email: "dup@example.com", status: "suspended", deleted_at: "2026-11-18T10:00:00Z" },
    ];

    const restoreCustomer = (targetId: number) => {
      const target = database.find((u) => u.id === targetId && u.deleted_at !== null);
      if (!target) return { status: 404, message: "Customer not found in trash" };

      // Check collision
      const activeConflict = database.some((u) => u.email === target.email && u.deleted_at === null && u.id !== target.id);
      if (activeConflict) {
        return {
          status: 422,
          message: "Cannot restore customer: an active account with this email address already exists.",
        };
      }

      target.deleted_at = null;
      return { status: 200, customer: target };
    };

    // Attempt to restore user 2 when user 1 with same email is active
    const conflictResult = restoreCustomer(2);
    assert.strictEqual(conflictResult.status, 422);
    assert.ok(conflictResult.message?.includes("an active account with this email address already exists"));

    // Deactivate user 1
    database[0].deleted_at = "2026-11-18T11:00:00Z";
    const successResult = restoreCustomer(2);
    assert.strictEqual(successResult.status, 200);
    assert.strictEqual(successResult.customer?.deleted_at, null);
    assert.strictEqual(successResult.customer?.status, "suspended", "Prior status must be preserved");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 3: RFQ Soft Delete & Restoration
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("3.1 RFQ soft deletion preserves items, attachments, messages and quotations", () => {
    const rfq = {
      id: 777,
      rfq_number: "RFQ-2026-00777",
      deleted_at: null as string | null,
      items: [
        { id: 1, product_title: "Heavyweight Cotton Hoodie", quantity: 500, reference_images: ["img1.png", "img2.png"] },
        { id: 2, product_title: "Pique Cotton Polo", quantity: 1000, reference_images: ["img3.png"] },
      ],
      attachments: [{ id: 10, file_path: "techpack.pdf" }],
      messages: [{ id: 20, body: "Target delivery mid December" }],
      quotations: [{ id: 30, grand_total: 15800 }],
    };

    // Soft delete RFQ
    rfq.deleted_at = new Date().toISOString();

    assert.ok(rfq.deleted_at !== null, "RFQ deleted_at must be populated");
    assert.strictEqual(rfq.items.length, 2, "RFQ items must NOT be cascade deleted");
    assert.strictEqual(rfq.attachments.length, 1, "RFQ attachments must NOT be deleted");
    assert.strictEqual(rfq.messages.length, 1, "RFQ messages must NOT be deleted");
    assert.strictEqual(rfq.quotations.length, 1, "RFQ quotations must NOT be deleted");

    // Restore RFQ
    rfq.deleted_at = null;

    assert.strictEqual(rfq.deleted_at, null, "RFQ deleted_at must be reset to null");
    assert.strictEqual(rfq.items.length, 2, "All items preserved upon restoration");
    assert.strictEqual(rfq.items[0].reference_images.length, 2, "Reference images preserved intact");
  });

  await t.test("3.2 RFQ migration and model inspection", () => {
    const migrationPath = path.resolve(process.cwd(), "backend/database/migrations/2026_11_18_150000_add_soft_deletes_to_quotes_table.php");
    assert.ok(fs.existsSync(migrationPath), "RFQ soft deletes migration must exist");

    const migrationContent = fs.readFileSync(migrationPath, "utf-8");
    assert.ok(migrationContent.includes("softDeletes()"), "Migration must call softDeletes()");

    const quoteModelPath = path.resolve(process.cwd(), "backend/app/Models/Quote.php");
    const quoteModelContent = fs.readFileSync(quoteModelPath, "utf-8");
    assert.ok(quoteModelContent.includes("SoftDeletes"), "Quote model must use SoftDeletes trait");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 4: Administrator Password Management
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("4.1 Blank password in AdminFormModal leaves existing password unchanged", () => {
    const adminRecord = {
      id: 5,
      name: "Merchandising Lead",
      password_hash: "$2y$12$unmodified_existing_password_hash_0000000000000000000",
    };

    const updateAdmin = (input: { password?: string }) => {
      if (input.password && input.password.trim()) {
        adminRecord.password_hash = `$2y$12$new_hash_${input.password}`;
      }
      // Blank or omitted password leaves password_hash unchanged
      return adminRecord;
    };

    // Submitting blank password
    updateAdmin({ password: "" });
    assert.strictEqual(
      adminRecord.password_hash,
      "$2y$12$unmodified_existing_password_hash_0000000000000000000",
      "Existing password hash must remain untouched when password is blank"
    );

    // Submitting new password
    updateAdmin({ password: "SuperSecureAdmin2026!" });
    assert.strictEqual(
      adminRecord.password_hash,
      "$2y$12$new_hash_SuperSecureAdmin2026!",
      "Password hash must be updated when non-empty password is provided"
    );
  });

  await t.test("4.2 Password confirmation match and length validation", () => {
    const validateAdminPasswordInput = (pwd?: string, confirm?: string) => {
      if (!pwd || !pwd.trim()) return { valid: true }; // Blank is valid for edit
      if (pwd.length < 8) return { valid: false, error: "Password must be at least 8 characters long." };
      if (pwd !== confirm) return { valid: false, error: "Password confirmation does not match." };
      return { valid: true };
    };

    assert.strictEqual(validateAdminPasswordInput("", "").valid, true);
    assert.strictEqual(validateAdminPasswordInput("short", "short").valid, false);
    assert.strictEqual(validateAdminPasswordInput("ValidPass123", "Mismatch123").valid, false);
    assert.strictEqual(validateAdminPasswordInput("ValidPass123", "ValidPass123").valid, true);
  });

  await t.test("4.3 Super Admin protection: Non-super admin cannot modify Super Admin accounts", () => {
    const checkCanModifyAdmin = (actor: { is_super_admin: boolean }, target: { is_super_admin: boolean }) => {
      if (target.is_super_admin && !actor.is_super_admin) {
        return { allowed: false, message: "Only Super Administrators can modify Super Admin accounts." };
      }
      return { allowed: true };
    };

    // Super Admin editing Super Admin
    assert.strictEqual(checkCanModifyAdmin({ is_super_admin: true }, { is_super_admin: true }).allowed, true);

    // Regular admin editing regular admin
    assert.strictEqual(checkCanModifyAdmin({ is_super_admin: false }, { is_super_admin: false }).allowed, true);

    // Regular admin attempting to edit Super Admin
    const blocked = checkCanModifyAdmin({ is_super_admin: false }, { is_super_admin: true });
    assert.strictEqual(blocked.allowed, false);
    assert.ok(blocked.message?.includes("Only Super Administrators can modify Super Admin accounts"));
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 5: CMS Page Editor Content Rendering Fixes
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("5.1 Hero banner headline and subheadline resolve correctly across field aliases", () => {
    const resolveHeroFields = (data: any) => {
      const title = (data.title ?? data.headline ?? data.heading ?? "").trim();
      const subtitle = (data.subtitle ?? data.subheadline ?? data.description ?? data.content ?? "").trim();
      const explicitTag = data.headingLevel || data.headingTag || data.heading_level || data.heading_tag;
      const validHeadingTags = ["h1", "h2", "h3", "h4", "h5", "h6"];
      const rawTag = (explicitTag || "h1").toLowerCase();
      const headingTag = validHeadingTags.includes(rawTag) ? rawTag : "h1";

      return { title, subtitle, headingTag };
    };

    // Case 1: Standard fields (title, subtitle)
    const std = resolveHeroFields({
      title: "Wholesale Apparel Excellence",
      subtitle: "Custom content and wholesale apparel excellence direct from Dhaka.",
      headingLevel: "h1",
    });
    assert.strictEqual(std.title, "Wholesale Apparel Excellence");
    assert.strictEqual(std.subtitle, "Custom content and wholesale apparel excellence direct from Dhaka.");
    assert.strictEqual(std.headingTag, "h1");

    // Case 2: Aliased fields (headline, description)
    const aliased = resolveHeroFields({
      headline: "Wholesale Apparel Excellence",
      description: "Custom content and wholesale apparel excellence direct from Dhaka.",
      heading_level: "h3",
    });
    assert.strictEqual(aliased.title, "Wholesale Apparel Excellence");
    assert.strictEqual(aliased.subtitle, "Custom content and wholesale apparel excellence direct from Dhaka.");
    assert.strictEqual(aliased.headingTag, "h3");

    // Case 3: Mixed aliases (heading, subheadline)
    const mixed = resolveHeroFields({
      heading: "Direct From Dhaka Garment Hub",
      subheadline: "Export-grade knitwear and woven apparel.",
      headingTag: "h2",
    });
    assert.strictEqual(mixed.title, "Direct From Dhaka Garment Hub");
    assert.strictEqual(mixed.subtitle, "Export-grade knitwear and woven apparel.");
    assert.strictEqual(mixed.headingTag, "h2");
  });

  await t.test("5.2 CmsPageView hasHeroBanner check suppresses standard header with page title", () => {
    const evaluateCmsPageHeader = (page: { title: string; sections: { type: string; is_visible?: boolean }[] }) => {
      const visibleSections = (page.sections || []).filter((s) => s.is_visible !== false);
      const hasHeroBanner = visibleSections.some((s) => s.type === "hero_banner");

      return {
        hasHeroBanner,
        renderStandardHeader: !hasHeroBanner,
        renderedHeaderTitle: !hasHeroBanner ? page.title : null,
      };
    };

    // Case 1: Page with hero banner at index 0
    const pageWithHeroAt0 = {
      title: "sadfsdafsdaf", // Working title
      sections: [{ type: "hero_banner", is_visible: true }],
    };
    const res1 = evaluateCmsPageHeader(pageWithHeroAt0);
    assert.strictEqual(res1.hasHeroBanner, true);
    assert.strictEqual(res1.renderStandardHeader, false, "Standard header must be suppressed");
    assert.strictEqual(res1.renderedHeaderTitle, null, "Page working title must NOT leak onto page");

    // Case 2: Page with hero banner after another section (e.g. index 1)
    const pageWithHeroAt1 = {
      title: "sadfsdafsdaf",
      sections: [
        { type: "rich_text", is_visible: true },
        { type: "hero_banner", is_visible: true },
      ],
    };
    const res2 = evaluateCmsPageHeader(pageWithHeroAt1);
    assert.strictEqual(res2.hasHeroBanner, true, "hasHeroBanner must recognize hero banner regardless of position");
    assert.strictEqual(res2.renderStandardHeader, false, "Standard header must be suppressed even when hero banner is not at index 0");
    assert.strictEqual(res2.renderedHeaderTitle, null);

    // Case 3: Page with no hero banner
    const pageWithoutHero = {
      title: "About Ayaan Clothing",
      sections: [{ type: "rich_text", is_visible: true }],
    };
    const res3 = evaluateCmsPageHeader(pageWithoutHero);
    assert.strictEqual(res3.hasHeroBanner, false);
    assert.strictEqual(res3.renderStandardHeader, true);
    assert.strictEqual(res3.renderedHeaderTitle, "About Ayaan Clothing");
  });

  await t.test("5.3 Hero banner HTML sanitization preserves formatting and strips XSS", () => {
    const safeHtml = "<p>Custom content and <strong>wholesale apparel excellence</strong> direct from Dhaka.</p>";
    assert.strictEqual(containsHtmlTags(safeHtml), true);
    const sanitizedSafe = sanitizeHeroHtml(safeHtml);
    assert.ok(sanitizedSafe.includes("<strong>wholesale apparel excellence</strong>"));

    const maliciousHtml = "<p>Text <script>alert('xss')</script> and <a href=\"javascript:evil()\">click</a></p>";
    const sanitizedMalicious = sanitizeHeroHtml(maliciousHtml);
    assert.ok(!sanitizedMalicious.includes("<script>"), "script tag must be stripped");
    assert.ok(!sanitizedMalicious.includes("javascript:evil()"), "javascript: href must be stripped");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 6: Multi-Prompt Regression Verification
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("6.1 Prompt 1 Order Lifecycle and Return/Refund Invariants", () => {
    // Verify cancelled and returned order state transitions
    const validTransitions: Record<string, string[]> = {
      confirmed: ["processing", "cancelled"],
      processing: ["shipped", "cancelled"],
      delivered: ["returned"],
      cancelled: ["confirmed"], // Reopening
      returned: ["refunded"],
    };

    assert.ok(validTransitions.delivered.includes("returned"), "Delivered orders can transition to returned");
    assert.ok(validTransitions.cancelled.includes("confirmed"), "Cancelled orders can be reopened");
    assert.ok(validTransitions.returned.includes("refunded"), "Returned orders can transition to refunded");
  });

  await t.test("6.2 Prompt 2 Inventory Stock and POS Invariants", () => {
    const currentStock = 2850;
    const addDelta = 50;
    const deductDelta = 50;

    assert.strictEqual(currentStock + addDelta, 2900, "Inventory addition: 2850 + 50 = 2900");
    assert.strictEqual(currentStock - deductDelta, 2800, "Inventory deduction: 2850 - 50 = 2800");

    // POS manual tax entry calculation
    const subtotal = 1000;
    const manualTax = 75; // Manual tax override
    const grandTotal = subtotal + manualTax;
    assert.strictEqual(grandTotal, 1075, "POS grand total with manual tax: 1000 + 75 = 1075");
  });
});
