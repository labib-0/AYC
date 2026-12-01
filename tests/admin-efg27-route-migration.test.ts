import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

import {
  ADMIN_API_BASE_PATH,
  ADMIN_BASE_PATH,
  ADMIN_STORAGE_BASE_PATH,
  DEFAULT_ADMIN_APP_URL,
  RETIRED_ADMIN_BASE_PATHS,
  adminRoute,
  getAdminAppUrl,
  isAdminRoutePath,
  isAnyAdminRoutePath,
  isRetiredAdminRoutePath,
} from "../src/config/site-urls";
import { sanitizeRedirectUrl } from "../src/lib/safe-redirect";
import { normalizeImageUrl, getCanonicalMediaKey } from "../src/lib/media";
import { getBrandLogoUrl } from "../src/lib/brand-logos";
import { apiClient } from "../src/services/api-client";
import { ADMIN_NAV_SECTIONS } from "../src/components/admin/layout/AdminSidebar";
import { getAdminBreadcrumbs } from "../src/components/admin/layout/AdminBreadcrumbs";
import { proxy } from "../src/proxy";
import robots from "../src/app/robots";
import { metadata as adminMetadata } from "../src/app/efg27/layout";

const ROOT_DIR = process.cwd();

function setMockWindow(overrides: {
  origin?: string;
  pathname?: string;
  port?: string;
  hostname?: string;
  protocol?: string;
}) {
  (globalThis as any).window = {
    location: {
      origin: overrides.origin ?? "https://ayaanclothing.com",
      pathname: overrides.pathname ?? "/",
      port: overrides.port ?? "",
      hostname: overrides.hostname ?? "ayaanclothing.com",
      protocol: overrides.protocol ?? "https:",
      search: "",
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
  };
}

describe("AYC Admin Portal Route Migration (/ayc -> /efg27)", () => {
  test("1. Centralized site-urls module exposes /efg27 constants and helpers", () => {
    assert.equal(ADMIN_BASE_PATH, "/efg27");
    assert.equal(ADMIN_API_BASE_PATH, "/efg27/api/v1");
    assert.equal(ADMIN_STORAGE_BASE_PATH, "/efg27/storage");
    assert.equal(DEFAULT_ADMIN_APP_URL, "https://ayaanclothing.com/efg27");
    assert.deepEqual([...RETIRED_ADMIN_BASE_PATHS], ["/ayc", "/admin"]);

    assert.equal(adminRoute(), "/efg27");
    assert.equal(adminRoute("/"), "/efg27");
    assert.equal(adminRoute("/dashboard"), "/efg27/dashboard");
    assert.equal(adminRoute("products/new"), "/efg27/products/new");

    assert.equal(isAdminRoutePath("/efg27"), true);
    assert.equal(isAdminRoutePath("/efg27/orders/42"), true);
    assert.equal(isAdminRoutePath("/efg270"), false);
    assert.equal(isAdminRoutePath("/ayc"), false);
    assert.equal(isAdminRoutePath("/admin"), false);
    assert.equal(isAdminRoutePath("/products"), false);

    assert.equal(isRetiredAdminRoutePath("/ayc"), true);
    assert.equal(isRetiredAdminRoutePath("/ayc/products"), true);
    assert.equal(isRetiredAdminRoutePath("/admin"), true);
    assert.equal(isRetiredAdminRoutePath("/admin/settings"), true);
    assert.equal(isRetiredAdminRoutePath("/efg27"), false);

    assert.equal(isAnyAdminRoutePath("/efg27/dashboard"), true);
    assert.equal(isAnyAdminRoutePath("/ayc/dashboard"), true);
    assert.equal(isAnyAdminRoutePath("/admin/set-password"), true);
    assert.equal(isAnyAdminRoutePath("/dashboard"), false);
  });

  test("2. getAdminAppUrl normalizes configured URLs and port 3000 -> 3001/efg27", () => {
    const prevEnv = process.env.NEXT_PUBLIC_ADMIN_APP_URL;
    try {
      process.env.NEXT_PUBLIC_ADMIN_APP_URL = "http://localhost:3001/ayc";
      assert.equal(getAdminAppUrl(), "http://localhost:3001/efg27");

      process.env.NEXT_PUBLIC_ADMIN_APP_URL = "https://ayaanclothing.com";
      assert.equal(getAdminAppUrl(), "https://ayaanclothing.com/efg27");

      delete process.env.NEXT_PUBLIC_ADMIN_APP_URL;
      setMockWindow({ protocol: "http:", hostname: "localhost", port: "3000", pathname: "/products" });
      assert.equal(getAdminAppUrl(), "http://localhost:3001/efg27");
    } finally {
      if (prevEnv === undefined) {
        delete process.env.NEXT_PUBLIC_ADMIN_APP_URL;
      } else {
        process.env.NEXT_PUBLIC_ADMIN_APP_URL = prevEnv;
      }
      delete (globalThis as any).window;
    }
  });

  test("3. Physical route directory migrated cleanly from src/app/ayc to src/app/efg27", () => {
    assert.equal(fs.existsSync(path.join(ROOT_DIR, "src/app/ayc")), false);
    const requiredPages = [
      "src/app/efg27/page.tsx",
      "src/app/efg27/layout.tsx",
      "src/app/efg27/AdminLayoutClient.tsx",
      "src/app/efg27/dashboard/page.tsx",
      "src/app/efg27/products/page.tsx",
      "src/app/efg27/products/new/page.tsx",
      "src/app/efg27/products/[id]/edit/page.tsx",
      "src/app/efg27/products/stock/page.tsx",
      "src/app/efg27/inventory/page.tsx",
      "src/app/efg27/orders/page.tsx",
      "src/app/efg27/orders/[id]/page.tsx",
      "src/app/efg27/rfq/page.tsx",
      "src/app/efg27/rfq/[id]/page.tsx",
      "src/app/efg27/pos/page.tsx",
      "src/app/efg27/customers/page.tsx",
      "src/app/efg27/customers/[id]/page.tsx",
      "src/app/efg27/documents/page.tsx",
      "src/app/efg27/documents/[type]/[id]/page.tsx",
      "src/app/efg27/roles/page.tsx",
      "src/app/efg27/permissions/page.tsx",
      "src/app/efg27/settings/page.tsx",
      "src/app/efg27/marketing/page.tsx",
      "src/app/efg27/homepage/page.tsx",
      "src/app/efg27/setup-account/page.tsx",
      "src/app/efg27/reset-password/page.tsx",
      "src/app/efg27/forgot-password/page.tsx",
    ];
    for (const rel of requiredPages) {
      assert.equal(fs.existsSync(path.join(ROOT_DIR, rel)), true, `Missing ${rel}`);
    }

    const legacySetPassword = fs.readFileSync(
      path.join(ROOT_DIR, "src/app/admin/set-password/page.tsx"),
      "utf8"
    );
    assert.ok(legacySetPassword.includes("@/app/efg27/setup-account/page"));
  });

  test("4. Next.js proxy retires /ayc and /admin with 404, avoids redirect leak, and protects /efg27", async () => {
    // 4a. Retired /ayc and /ayc/orders return 404 rewrite to /_not-found with zero Location header
    for (const retiredPath of ["/ayc", "/ayc/products", "/ayc/orders/12", "/admin", "/admin/dashboard"]) {
      const req = new NextRequest(`http://localhost:3000${retiredPath}`);
      const res = await proxy(req);
      assert.equal(res.status, 404, `${retiredPath} must return HTTP 404`);
      assert.equal(res.headers.get("location"), null, `${retiredPath} must never redirect`);
      assert.ok(
        res.headers.get("x-middleware-rewrite")?.endsWith("/_not-found"),
        `${retiredPath} must internally rewrite to /_not-found`
      );
    }

    // 4b. /admin/set-password & /admin/setup-account rewrite internally to /efg27/setup-account without Location redirect
    for (const setupAlias of ["/admin/set-password?token=abc", "/admin/setup-account?token=xyz"]) {
      const req = new NextRequest(`http://localhost:3000${setupAlias}`);
      const res = await proxy(req);
      assert.equal(res.status, 200, `${setupAlias} internal rewrite returns 200`);
      assert.equal(res.headers.get("location"), null, `${setupAlias} must not disclose /efg27 in Location header`);
      assert.ok(
        res.headers.get("x-middleware-rewrite")?.includes("/efg27/setup-account"),
        `${setupAlias} must rewrite internally to /efg27/setup-account`
      );
    }

    // 4c. /efg27 passes through with noindex headers and admin request markers
    for (const adminPath of ["/efg27", "/efg27/dashboard", "/efg27/products"]) {
      const req = new NextRequest(`http://localhost:3000${adminPath}`);
      const res = await proxy(req);
      assert.equal(res.status, 200, `${adminPath} must succeed`);
      assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow, noarchive");
    }

    // 4d. Port 3001 gateway rewrites unprefixed routes to /efg27/* with noindex headers
    const port3001Login = await proxy(new NextRequest("http://localhost:3001/login"));
    assert.ok(port3001Login.headers.get("x-middleware-rewrite")?.endsWith("/efg27"));
    assert.equal(port3001Login.headers.get("X-Robots-Tag"), "noindex, nofollow, noarchive");

    const port3001Root = await proxy(new NextRequest("http://localhost:3001/"));
    assert.ok(port3001Root.headers.get("x-middleware-rewrite")?.endsWith("/efg27/dashboard"));

    // 4e. Preserve bound 127.0.0.1 origin when __NEXT_NO_MIDDLEWARE_URL_NORMALIZE is enabled (HTTPS proxy safety)
    const prevNormalizeFlag = process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE;
    process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE = "true";
    try {
      const boundHttpsReq = new NextRequest("https://127.0.0.1:3000/admin/set-password?token=abc");
      const boundHttpsRes = await proxy(boundHttpsReq);
      assert.equal(boundHttpsRes.status, 200);
      assert.equal(
        boundHttpsRes.headers.get("x-middleware-rewrite"),
        "https://127.0.0.1:3000/efg27/setup-account?token=abc"
      );
    } finally {
      if (prevNormalizeFlag === undefined) {
        delete process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE;
      } else {
        process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE = prevNormalizeFlag;
      }
    }
  });

  test("5. ApiClient, media normalization, navigation, breadcrumbs, and open-redirect guard use /efg27", () => {
    try {
      setMockWindow({ origin: "https://ayaanclothing.com", pathname: "/efg27/orders" });
      assert.equal(apiClient.isAdminContext(), true);
      assert.equal(apiClient.getBaseUrl(), "https://ayaanclothing.com/efg27/api/v1");
      assert.equal(normalizeImageUrl("/storage/products/a.jpg"), "/efg27/storage/products/a.jpg");
      assert.equal(normalizeImageUrl("/ayc/storage/products/a.jpg"), "/efg27/storage/products/a.jpg");
      assert.equal(getBrandLogoUrl("Primark", "/ayc/storage/brands/primark.svg"), "/efg27/storage/brands/primark.svg");

      // Retired /ayc must NOT activate admin API or admin media context
      setMockWindow({ origin: "https://ayaanclothing.com", pathname: "/ayc/orders" });
      assert.equal(apiClient.isAdminContext(), false);
      assert.equal(normalizeImageUrl("/storage/products/a.jpg"), "/storage/products/a.jpg");
      assert.equal(normalizeImageUrl("/efg27/storage/products/a.jpg"), "/storage/products/a.jpg");
      assert.equal(getBrandLogoUrl("Primark", "/ayc/storage/brands/primark.svg"), "/storage/brands/primark.svg");
    } finally {
      delete (globalThis as any).window;
    }

    assert.equal(getCanonicalMediaKey("/efg27/storage/products/a.webp?v=1"), "products/a.webp");
    assert.equal(getCanonicalMediaKey("/ayc/storage/products/a.webp?v=1"), "products/a.webp");

    // Open-redirect guard blocks active & retired admin namespaces for customers
    assert.equal(sanitizeRedirectUrl("/efg27", "/dashboard", false), "/dashboard");
    assert.equal(sanitizeRedirectUrl("/efg27/orders", "/dashboard", false), "/dashboard");
    assert.equal(sanitizeRedirectUrl("/ayc/orders", "/dashboard", false), "/dashboard");
    assert.equal(sanitizeRedirectUrl("/admin/settings", "/dashboard", false), "/dashboard");

    // Sidebar hrefs & Breadcrumbs
    const navHrefs = ADMIN_NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.href));
    assert.ok(navHrefs.every((h) => h.startsWith("/efg27/")));
    const crumbs = getAdminBreadcrumbs("/efg27/orders/123");
    assert.equal(crumbs[0].href, "/efg27/dashboard");
    assert.equal(crumbs[2].href, "/efg27/orders");
  });

  test("6. Customer surfaces & public metadata avoid disclosing /efg27 while maintaining noindex", () => {
    const robotsConfig = robots();
    const rules = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules;
    const disallows = Array.isArray(rules.disallow) ? rules.disallow : [rules.disallow || ""];
    assert.ok(disallows.includes("/ayc") && disallows.includes("/admin"), "Retired paths remain disallowed");
    assert.ok(!disallows.some((d) => String(d).includes("/efg27")), "Public robots.txt must not expose secret /efg27 route");

    assert.equal((adminMetadata?.robots as any)?.index, false);
    assert.equal((adminMetadata?.robots as any)?.follow, false);

    const callbackSrc = fs.readFileSync(path.join(ROOT_DIR, "src/app/auth/callback/page.tsx"), "utf8");
    assert.ok(!callbackSrc.includes("/ayc") && !callbackSrc.includes("/efg27"));

    const customerQuoteSrc = fs.readFileSync(path.join(ROOT_DIR, "src/app/dashboard/quotes/[id]/page.tsx"), "utf8");
    assert.ok(!customerQuoteSrc.includes("/ayc") && !customerQuoteSrc.includes("/efg27"));

    const prefsSrc = fs.readFileSync(path.join(ROOT_DIR, "src/lib/PreferencesContext.tsx"), "utf8");
    assert.ok(!prefsSrc.includes("/ayc"));
    assert.ok(prefsSrc.includes('"/api/v1/geolocation/detect"'));
  });

  test("7. Backend, Next.js rewrites, Nginx virtual host, and CI workflows are aligned to /efg27", () => {
    const nextConfigSrc = fs.readFileSync(path.join(ROOT_DIR, "next.config.ts"), "utf8");
    assert.ok(nextConfigSrc.includes("skipProxyUrlNormalize: true"));
    assert.ok(nextConfigSrc.includes("`${ADMIN_BASE_PATH}/api/:path*`"));
    assert.ok(nextConfigSrc.includes("`${ADMIN_BASE_PATH}/storage/:path*`"));
    assert.ok(!nextConfigSrc.includes("/ayc/"));

    const bootstrapSrc = fs.readFileSync(path.join(ROOT_DIR, "backend/bootstrap/app.php"), "utf8");
    assert.ok(bootstrapSrc.includes("'efg27/api/*'"));
    assert.ok(!bootstrapSrc.includes("'ayc/api/*'"));

    const backendAppCfg = fs.readFileSync(path.join(ROOT_DIR, "backend/config/app.php"), "utf8");
    assert.ok(backendAppCfg.includes("admin_base_path"));
    assert.ok(backendAppCfg.includes("https://ayaanclothing.com/efg27"));
    assert.ok(!backendAppCfg.includes("/ayc"));

    const nginxSrc = fs.readFileSync(path.join(ROOT_DIR, "backend/security/nginx-virtual-host.conf"), "utf8");
    assert.ok(nginxSrc.includes("location ^~ /efg27/storage/rfq/"));
    assert.ok(nginxSrc.includes("location ^~ /efg27/storage/"));
    assert.ok(nginxSrc.includes("location ^~ /efg27/api"));
    assert.ok(nginxSrc.includes("location @laravel_efg27"));
    assert.ok(nginxSrc.includes("location ^~ /efg27 {"));
    assert.ok(nginxSrc.includes("location ^~ /ayc {\n        return 404;\n    }"));
    assert.ok(!nginxSrc.includes("/ayc/api") && !nginxSrc.includes("@laravel_ayc"));

    const googleAuthSrc = fs.readFileSync(
      path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/GoogleAuthController.php"),
      "utf8"
    );
    assert.ok(googleAuthSrc.includes("$adminBasePath"));
    assert.ok(googleAuthSrc.includes("'/ayc'"));

    const verifyCiSrc = fs.readFileSync(path.join(ROOT_DIR, ".github/workflows/verify-ci.yml"), "utf8");
    const deployProdSrc = fs.readFileSync(path.join(ROOT_DIR, ".github/workflows/deploy-production.yml"), "utf8");
    assert.ok(verifyCiSrc.includes("127.0.0.1:3001/efg27"));
    assert.ok(!verifyCiSrc.includes("127.0.0.1:3001/ayc"));
    assert.ok(deployProdSrc.includes("127.0.0.1:3001/efg27"));
    assert.ok(!deployProdSrc.includes("127.0.0.1:3001/ayc"));
  });

  test("8. Zero active /ayc navigation paths remain in admin routes or components", () => {
    const scanDirs = [
      path.join(ROOT_DIR, "src/app/efg27"),
      path.join(ROOT_DIR, "src/components/admin"),
    ];
    const offendingFiles: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const content = fs.readFileSync(fullPath, "utf8");
          if (/["'`]\/ayc(?:\/|["'`])/.test(content)) {
            offendingFiles.push(path.relative(ROOT_DIR, fullPath));
          }
        }
      }
    }

    scanDirs.forEach(walk);
    assert.deepEqual(offendingFiles, []);
  });
});
