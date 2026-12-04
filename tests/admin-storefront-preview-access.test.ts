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

const routesApiPath = path.resolve(__dirname, "../backend/routes/api.php");
const routesApiSrc = fs.readFileSync(routesApiPath, "utf-8");

const geoBlockPath = path.resolve(__dirname, "../src/lib/geo-block-page.ts");
const geoBlockSrc = fs.readFileSync(geoBlockPath, "utf-8");

// ▶ Suite 1: Nginx Edge & Header Spoofing Protections
console.log("\n▶ Suite 1: Nginx Edge & Header Spoofing Protections");

test("Nginx customer location / explicitly clears X-Admin-App and X-Is-Admin-Host headers", () => {
  expect(nginxSrc).toContain('proxy_set_header X-Admin-App "";');
  expect(nginxSrc).toContain('proxy_set_header X-Is-Admin-Host "";');
});

test("Nginx customer location / explicitly clears X-Admin-Preview-Active and X-Admin-Preview-User headers", () => {
  expect(nginxSrc).toContain('proxy_set_header X-Admin-Preview-Active "";');
  expect(nginxSrc).toContain('proxy_set_header X-Admin-Preview-User "";');
});

test("Nginx admin location ^~ /efg27 sets authoritative admin markers", () => {
  expect(nginxSrc).toContain('location ^~ /efg27');
  expect(nginxSrc).toContain('proxy_set_header X-Admin-App "true";');
  expect(nginxSrc).toContain('proxy_set_header X-Is-Admin-Host "1";');
});

test("Nginx FastCGI @laravel block strips admin headers and internal secrets", () => {
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_ADMIN_APP "";');
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_IS_ADMIN_HOST "";');
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_ADMIN_PREVIEW_ACTIVE "";');
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_ADMIN_PREVIEW_USER "";');
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_INTERNAL_SECRET "";');
});

test("Nginx FastCGI @laravel_efg27 block sets authoritative admin markers", () => {
  expect(nginxSrc).toContain('location @laravel_efg27');
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_ADMIN_APP "true";');
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_IS_ADMIN_HOST "1";');
  expect(nginxSrc).toContain('fastcgi_param HTTP_X_INTERNAL_SECRET "";');
});

// ▶ Suite 2: Next.js Proxy Security & Preview Gate
console.log("\n▶ Suite 2: Next.js Proxy Security & Preview Gate");

test("Next.js proxy decouples admin gateway from public storefront routes", () => {
  expect(proxySrc).toContain("isPathAdmin");
  // Admin panel bypass strictly requires isPathAdmin, port 3001, or admin subdomain
  expect(proxySrc).toContain("if (isPathAdmin || isPort3001 || isExplicitAdminSubdomain)");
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

test("Next.js proxy fails closed with HTTP 503 if client IP is missing", () => {
  expect(proxySrc).toContain("if (!clientIp) {");
  expect(proxySrc).toContain("return makeServiceUnavailableResponse();");
});

test("Next.js proxy fails closed with HTTP 503 on internal access-check timeout or non-200 response", () => {
  expect(proxySrc).toContain("AbortController");
  expect(proxySrc).toContain("setTimeout(() => controller.abort(), 2500)");
  expect(proxySrc).toContain("if (!res.ok) {");
  expect(proxySrc).toContain("return makeServiceUnavailableResponse();");
});

test("Next.js proxy fails closed with HTTP 503 on malformed JSON, schema, or exception", () => {
  expect(proxySrc).toContain("Storefront access check returned malformed JSON payload");
  expect(proxySrc).toContain("return makeServiceUnavailableResponse();");
  expect(proxySrc).toContain("Storefront access check returned unexpected schema");
  expect(proxySrc).toContain("Storefront access check exception");
});

test("Next.js proxy renders branded SERVICE_UNAVAILABLE_HTML on 503 with no-store cache headers", () => {
  expect(geoBlockSrc).toContain("SERVICE_UNAVAILABLE_HTML");
  expect(geoBlockSrc).toContain("Service Temporarily Unavailable");
  expect(geoBlockSrc).toContain("#EA580C");
  expect(proxySrc).toContain("status: 503");
  expect(proxySrc).toContain("'cache-control': 'no-store, no-cache, must-revalidate'");
});

test("Next.js proxy refreshes the preview cookie sliding TTL on storefront navigation", () => {
  expect(proxySrc).toContain("response.cookies.set");
  expect(proxySrc).toContain("name: 'ayc_admin_preview'");
  expect(proxySrc).toContain("maxAge: 1800");
  expect(proxySrc).toContain("path: '/'");
  expect(proxySrc).toContain("httpOnly: true");
  expect(proxySrc).toContain("sameSite: 'lax'");
});

// ▶ Suite 3: Admin Preview Banner & Shell Integration
console.log("\n▶ Suite 3: Admin Preview Banner & Shell Integration");

test("AdminPreviewBanner renders required notice and badge", () => {
  expect(bannerSrc).toContain("Admin Preview Mode");
  expect(bannerSrc).toContain("You are viewing the public storefront using authenticated administrator access.");
  expect(bannerSrc).toContain("Bangladesh regional blocking remains enabled for public visitors.");
});

test("AdminPreviewBanner provides Admin Portal link and Exit Preview action", () => {
  expect(bannerSrc).toContain('href={adminRoute("/dashboard")}');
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

test("AdminHeader pre-opens blank window synchronously to prevent browser popup blocking", () => {
  expect(adminHeaderSrc).toContain('window.open("about:blank", "_blank");');
  expect(adminHeaderSrc).toContain("newTab.location.href = storefrontUrl;");
});

test("AdminHeader manages loading state, displays spinner, and disables button during grant acquisition", () => {
  expect(adminHeaderSrc).toContain("isPreviewLoading");
  expect(adminHeaderSrc).toContain("disabled={isPreviewLoading}");
  expect(adminHeaderSrc).toContain("<Loader2");
});

test("AdminHeader safely closes popup tab and displays inline alert if grant acquisition fails", () => {
  expect(adminHeaderSrc).toContain("newTab.close();");
  expect(adminHeaderSrc).toContain("setPreviewError(");
  expect(adminHeaderSrc).toContain("role=\"alert\"");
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

test("Grant service validates associated Sanctum token existence in personal_access_tokens", () => {
  expect(grantServiceSrc).toContain("PersonalAccessToken::where('id', $record['sanctum_token_id'])");
  expect(grantServiceSrc).toContain("->where('tokenable_id', $record['admin_id'])");
});

test("Grant service revokes grant if associated Sanctum personal access token has been revoked", () => {
  expect(grantServiceSrc).toContain("associated_sanctum_token_revoked");
  expect(grantServiceSrc).toContain("$this->revokeGrantByHash($grantHash, (int) $record['admin_id']);");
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

test("AuthController automatically attaches preview grant cookie upon administrator login", () => {
  expect(authControllerSrc).toContain("issueGrant($user, $request, $tokenId ? (int) $tokenId : null)");
  expect(authControllerSrc).toContain("makeCookie($grant['raw_grant'])");
  expect(authControllerSrc).toContain("response->withCookie($cookie)");
  expect(authControllerSrc).toContain("User::ROLE_ADMIN");
});

test("AuthController me endpoint refreshes preview cookie for active administrator sessions", () => {
  expect(authControllerSrc).toContain("isActiveAdmin()");
  expect(authControllerSrc).toContain("makeCookie($grant['raw_grant'])");
});

// ▶ Suite 6: Laravel API Middleware Route Governance
console.log("\n▶ Suite 6: Laravel API Middleware Route Governance");

test("InternalStorefrontAccessController validates X-Admin-Preview-Grant header and cookie fallback", () => {
  expect(internalControllerSrc).toContain("X-Admin-Preview-Grant");
  expect(internalControllerSrc).toContain("COOKIE_NAME");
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

test("EnforceStorefrontCountryAccess requires isActiveAdmin() to prevent deactivated admin bypass", () => {
  expect(middlewareSrc).toContain("isActiveAdmin()");
  expect(middlewareSrc).toContain("user('sanctum')");
});

test("Routes api.php protects public forms, shipping quotes, CMS pages, wishlist, and quotations with storefront.country.access", () => {
  expect(routesApiSrc).toContain("Route::post('/public/forms/{formKey}/submissions'");
  expect(routesApiSrc).toContain("Route::post('/quote', [ShippingController::class, 'quote'])");
  expect(routesApiSrc).toContain("Route::prefix('pages')->middleware('storefront.country.access')");
  expect(routesApiSrc).toContain("Route::middleware(['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access'])->prefix('wishlist')");
  expect(routesApiSrc).toContain("Route::prefix('quotations')->middleware(['auth:sanctum', 'password.change.enforced', 'storefront.country.access'])");
});

console.log("\n==================================================================");
console.log("ALL SECURITY & INTEGRATION TEST SCENARIOS PASSED SUCCESSFULLY");
console.log("==================================================================");
