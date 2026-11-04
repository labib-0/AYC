import fs from "fs";
import path from "path";

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ [PASS] ${name}`);
  } catch (error: any) {
    console.error(`❌ [FAIL] ${name}\n       Error: ${error.message}`);
    process.exit(1);
  }
}

function expect(actual: any) {
  return {
    toBe(expected: any) {
      if (actual !== expected) {
        throw new Error(`Expected ${JSON.stringify(actual)} to be ${JSON.stringify(expected)}`);
      }
    },
    toContain(expected: string) {
      if (!actual.includes(expected)) {
        throw new Error(`Expected content to contain ${JSON.stringify(expected)}`);
      }
    },
    notToContain(expected: string) {
      if (actual.includes(expected)) {
        throw new Error(`Expected content NOT to contain ${JSON.stringify(expected)}`);
      }
    },
  };
}

console.log("==================================================================");
console.log("ADMIN STOREFRONT PREVIEW ACCESS — SECURITY & INTEGRATION TESTS");
console.log("==================================================================");

const proxyPath = path.resolve(__dirname, "../src/proxy.ts");
const proxySrc = fs.readFileSync(proxyPath, "utf-8");

const bannerPath = path.resolve(__dirname, "../src/components/layout/AdminPreviewBanner.tsx");
const bannerSrc = fs.readFileSync(bannerPath, "utf-8");

const shellPath = path.resolve(__dirname, "../src/components/layout/StorefrontShell.tsx");
const shellSrc = fs.readFileSync(shellPath, "utf-8");

const layoutPath = path.resolve(__dirname, "../src/app/layout.tsx");
const layoutSrc = fs.readFileSync(layoutPath, "utf-8");

const nginxPath = path.resolve(__dirname, "../backend/security/nginx-virtual-host.conf");
const nginxSrc = fs.readFileSync(nginxPath, "utf-8");

const adminAuthServicePath = path.resolve(__dirname, "../src/services/admin/admin-auth.service.ts");
const adminAuthServiceSrc = fs.readFileSync(adminAuthServicePath, "utf-8");

const adminAuthContextPath = path.resolve(__dirname, "../src/lib/AdminAuthContext.tsx");
const adminAuthContextSrc = fs.readFileSync(adminAuthContextPath, "utf-8");

const adminHeaderPath = path.resolve(__dirname, "../src/components/admin/layout/AdminHeader.tsx");
const adminHeaderSrc = fs.readFileSync(adminHeaderPath, "utf-8");

const grantServicePath = path.resolve(__dirname, "../backend/app/Services/Security/AdminStorefrontPreviewGrantService.php");
const grantServiceSrc = fs.readFileSync(grantServicePath, "utf-8");

const grantControllerPath = path.resolve(__dirname, "../backend/app/Http/Controllers/Api/V1/Admin/AdminStorefrontPreviewGrantController.php");
const grantControllerSrc = fs.readFileSync(grantControllerPath, "utf-8");

const middlewarePath = path.resolve(__dirname, "../backend/app/Http/Middleware/EnforceStorefrontCountryAccess.php");
const middlewareSrc = fs.readFileSync(middlewarePath, "utf-8");

const internalControllerPath = path.resolve(__dirname, "../backend/app/Http/Controllers/Api/V1/Internal/InternalStorefrontAccessController.php");
const internalControllerSrc = fs.readFileSync(internalControllerPath, "utf-8");

const authControllerPath = path.resolve(__dirname, "../backend/app/Http/Controllers/Api/V1/AuthController.php");
const authControllerSrc = fs.readFileSync(authControllerPath, "utf-8");

const apiClientPath = path.resolve(__dirname, "../src/services/api-client.ts");
const apiClientSrc = fs.readFileSync(apiClientPath, "utf-8");

// ▶ Suite 1: Nginx Edge & Header Spoofing Protections
console.log("\n▶ Suite 1: Nginx Edge & Header Spoofing Protections");

test("Nginx customer location / explicitly clears X-Admin-App and X-Is-Admin-Host headers", () => {
  expect(nginxSrc).toContain('proxy_set_header X-Admin-App "";');
  expect(nginxSrc).toContain('proxy_set_header X-Is-Admin-Host "";');
});

test("Nginx admin location ^~ /ayc sets authoritative admin markers", () => {
  expect(nginxSrc).toContain('proxy_set_header X-Admin-App "true";');
  expect(nginxSrc).toContain('proxy_set_header X-Is-Admin-Host "1";');
});

// ▶ Suite 2: Next.js Proxy Security & Preview Gate
console.log("\n▶ Suite 2: Next.js Proxy Security & Preview Gate");

test("Next.js proxy decouples admin gateway from public storefront routes", () => {
  expect(proxySrc).toContain("isPathAyc");
  // Admin panel bypass strictly requires isPathAyc, port 3001, or admin subdomain
  expect(proxySrc).toContain("if (isPathAyc || isPort3001 || isExplicitAdminSubdomain)");
});

test("Next.js proxy strips spoofed admin and preview headers from client requests", () => {
  expect(proxySrc).toContain("finalHeaders.delete('x-admin-app');");
  expect(proxySrc).toContain("finalHeaders.delete('x-is-admin-host');");
  expect(proxySrc).toContain("finalHeaders.delete('x-admin-preview-active');");
  expect(proxySrc).toContain("finalHeaders.delete('x-admin-preview-user');");
});

test("Next.js proxy reads ayc_admin_preview cookie and forwards as X-Admin-Preview-Grant", () => {
  expect(proxySrc).toContain("request.cookies.get('ayc_admin_preview')");
  expect(proxySrc).toContain("checkHeaders['x-admin-preview-grant'] = previewGrant;");
});

test("Next.js proxy injects trusted preview headers and sets private cache headers when preview is active", () => {
  expect(proxySrc).toContain("finalHeaders.set('x-admin-preview-active', '1');");
  expect(proxySrc).toContain("finalHeaders.set('x-admin-preview-user',");
  expect(proxySrc).toContain("response.headers.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');");
  expect(proxySrc).toContain("response.headers.set('Vary', 'Cookie, Accept-Encoding');");
});

test("Next.js proxy requires INTERNAL_API_SECRET in production and fails closed if unset", () => {
  expect(proxySrc).toContain("INTERNAL_API_SECRET is unset in production. Failing closed.");
  // Must NOT contain old hardcoded fallback secret
  expect(proxySrc).notToContain("c0ce71ca5f5ba4f9fdb2e60b3deaa277b503e4d83ce5f217c10e20c3c4327513");
});

// ▶ Suite 3: Admin Preview Banner & Shell Integration
console.log("\n▶ Suite 3: Admin Preview Banner & Shell Integration");

test("AdminPreviewBanner renders required notice and badge", () => {
  expect(bannerSrc).toContain("Admin Preview Mode");
  expect(bannerSrc).toContain("You are viewing the public storefront using authenticated administrator access.");
  expect(bannerSrc).toContain("Bangladesh regional blocking remains enabled for public visitors.");
});

test("AdminPreviewBanner provides Admin Portal link and Exit Preview action", () => {
  expect(bannerSrc).toContain('href="/ayc/dashboard"');
  expect(bannerSrc).toContain("Exit Preview");
  expect(bannerSrc).toContain("revokePreviewGrant");
});

test("StorefrontShell mounts AdminPreviewBanner when isPreviewMode is true", () => {
  expect(shellSrc).toContain("isPreviewMode && <AdminPreviewBanner");
});

test("RootLayout reads trusted x-admin-preview-active header and passes to StorefrontShell", () => {
  expect(layoutSrc).toContain('headersList.get("x-admin-preview-active") === "1"');
  expect(layoutSrc).toContain("isPreviewMode={isPreviewMode}");
  expect(layoutSrc).toContain("previewUser={previewUser}");
});

// ▶ Suite 4: Frontend Admin Auth & Automatic Grant Acquisition
console.log("\n▶ Suite 4: Frontend Admin Auth & Automatic Grant Acquisition");

test("AdminAuthService implements requestPreviewGrant and revokePreviewGrant", () => {
  expect(adminAuthServiceSrc).toContain("async requestPreviewGrant(): Promise<boolean>");
  expect(adminAuthServiceSrc).toContain("async revokePreviewGrant(): Promise<boolean>");
  expect(adminAuthServiceSrc).toContain('apiClient.post("/admin/preview-grant"');
  expect(adminAuthServiceSrc).toContain('apiClient.delete("/admin/preview-grant"');
});

test("AdminAuthService automatically acquires preview grant upon admin login", () => {
  expect(adminAuthServiceSrc).toContain("this.requestPreviewGrant().catch(() => {});");
});

test("AdminAuthService revokes preview grant upon admin logout", () => {
  expect(adminAuthServiceSrc).toContain("await this.revokePreviewGrant();");
});

test("AdminAuthContext exposes preview grant helpers", () => {
  expect(adminAuthContextSrc).toContain("requestPreviewGrant: () => Promise<boolean>;");
  expect(adminAuthContextSrc).toContain("revokePreviewGrant: () => Promise<boolean>;");
});

test("AdminHeader includes Preview Store action button with prefetch handler", () => {
  expect(adminHeaderSrc).toContain('id="btn-admin-preview-storefront"');
  expect(adminHeaderSrc).toContain("Preview Store");
  expect(adminHeaderSrc).toContain("handlePreviewStorefrontClick");
  expect(adminHeaderSrc).toContain("requestPreviewGrant");
});

test("ApiClient uses credentials: include for same-origin preview cookie transmission", () => {
  expect(apiClientSrc).toContain('credentials: "include"');
});

test("ApiClient never attaches admin token to customer storefront requests", () => {
  // In customer storefront, getToken() strictly returns customerToken
  expect(apiClientSrc).toContain("if (isAdmin) {");
  expect(apiClientSrc).toContain("return sanitizeToken(adminToken);");
  expect(apiClientSrc).toContain("return sanitizeToken(customerToken);");
});

// ▶ Suite 5: Backend Cryptographic Grant Service & Controller
console.log("\n▶ Suite 5: Backend Cryptographic Grant Service & Controller");

test("Grant service generates 256-bit random bytes and stores SHA-256 hash", () => {
  expect(grantServiceSrc).toContain("random_bytes(32)");
  expect(grantServiceSrc).toContain("hash('sha256', $rawGrant)");
  expect(grantServiceSrc).toContain("ayc:admin_preview:grant:");
  expect(grantServiceSrc).toContain("ayc:admin_preview:user_grants:");
});

test("Grant service enforces 30m sliding TTL and 4h absolute maximum ceiling", () => {
  expect(grantServiceSrc).toContain("GRANT_TTL_SECONDS = 1800");
  expect(grantServiceSrc).toContain("MAX_LIFETIME_SECONDS = 14400");
  expect(grantServiceSrc).toContain("absolute_max_lifetime_exceeded");
});

test("Grant service validates active administrator status in real-time", () => {
  expect(grantServiceSrc).toContain("isActiveAdmin");
  expect(grantServiceSrc).toContain("admin_account_inactive_or_deactivated");
});

test("Grant service sets HttpOnly, SameSite=Lax, Secure cookie", () => {
  expect(grantServiceSrc).toContain("httpOnly: true");
  expect(grantServiceSrc).toContain("sameSite: 'lax'");
  expect(grantServiceSrc).toContain("ayc_admin_preview");
});

test("AdminStorefrontPreviewGrantController never returns raw grant in JSON response", () => {
  expect(grantControllerSrc).notToContain("'raw_grant' =>");
  expect(grantControllerSrc).notToContain('"raw_grant" =>');
  expect(grantControllerSrc).toContain("withCookie($cookie)");
});

test("AuthController automatically revokes preview grants upon administrator logout", () => {
  expect(authControllerSrc).toContain("AdminStorefrontPreviewGrantService::class");
  expect(authControllerSrc).toContain("revokeAllGrantsForUser");
  expect(authControllerSrc).toContain("makeExpiredCookie");
  expect(authControllerSrc).toContain("withCookie($expiredCookie)");
});

// ▶ Suite 6: Laravel API Middleware Route Governance
console.log("\n▶ Suite 6: Laravel API Middleware Route Governance");

test("InternalStorefrontAccessController validates X-Admin-Preview-Grant header", () => {
  expect(internalControllerSrc).toContain("X-Admin-Preview-Grant");
  expect(internalControllerSrc).toContain("validateGrant($previewGrant)");
  expect(internalControllerSrc).toContain("'preview' => true");
});

test("EnforceStorefrontCountryAccess enforces strict Read-Only Allowlist", () => {
  expect(middlewareSrc).toContain("isApprovedReadOnlyStorefrontRoute");
  expect(middlewareSrc).toContain("!$request->isMethod('GET') && !$request->isMethod('HEAD')");
  expect(middlewareSrc).toContain("products");
  expect(middlewareSrc).toContain("categories");
  expect(middlewareSrc).toContain("brands");
  expect(middlewareSrc).toContain("homepage");
});

test("EnforceStorefrontCountryAccess strictly excludes cart, checkout, orders, rfq, and mutations", () => {
  // Ensure allowlist regex does not permit cart or order mutations
  expect(middlewareSrc).notToContain("^cart");
  expect(middlewareSrc).notToContain("^orders");
  expect(middlewareSrc).notToContain("^checkout");
  expect(middlewareSrc).notToContain("^rfq");
});

console.log("\n==================================================================");
console.log("ALL 25 SECURITY & INTEGRATION TEST SCENARIOS PASSED SUCCESSFULLY");
console.log("==================================================================");
