/**
 * AYAAN CLOTHING — DYNAMIC PRODUCTION SMOKE CERTIFICATION
 * Hardened verification for Releases: Catalog, Storefront, Marketing, RBAC & SEO
 * Supports dynamic EXPECTED_COMMIT_SHA, EXPECTED_RELEASE_ID, and custom base URL.
 */

import https from "node:https";
import http from "node:http";
import assert from "node:assert";

// CLI Arguments and Environment parsing
const args = process.argv.slice(2);
function getArg(flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
}

const BASE_URL = getArg("--url") || process.env.PRODUCTION_URL || process.env.BASE_URL || "https://ayaanclothing.com";
const EXPECTED_COMMIT_SHA = getArg("--commit") || process.env.EXPECTED_COMMIT_SHA || null;
const EXPECTED_RELEASE_ID = getArg("--release-id") || process.env.EXPECTED_RELEASE_ID || null;

function fetchUrl(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(url, { method: options.method || "GET", headers: options.headers || {} }, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data,
          json: () => {
            try {
              return JSON.parse(data);
            } catch (e) {
              return null;
            }
          },
        });
      });
    });
    req.on("error", reject);
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

async function runCertification() {
  console.log("==================================================================");
  console.log("  AYAAN CLOTHING — DYNAMIC PRODUCTION RELEASE CERTIFICATION");
  console.log("  Target URL:           " + BASE_URL);
  console.log("  Expected Commit SHA:  " + (EXPECTED_COMMIT_SHA || "(Dynamic — will verify format and parity)"));
  console.log("  Expected Release ID:  " + (EXPECTED_RELEASE_ID || "(Dynamic — will verify format and parity)"));
  console.log("  Execution Timestamp:  " + new Date().toISOString());
  console.log("==================================================================\n");

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      process.stdout.write(`▶ Testing: ${name}... `);
      await fn();
      console.log("✔ [PASS]");
      passed++;
    } catch (err) {
      console.log(`✖ [FAIL]: ${err.message}`);
      failed++;
    }
  }

  // 1. Dynamic Health Check & Release Identity
  await test("Dynamic Release SHA and Health Integrity", async () => {
    const res = await fetchUrl("/api/v1/health");
    assert.strictEqual(res.statusCode, 200, "Health endpoint should return HTTP 200");
    const json = res.json();
    assert.strictEqual(json?.success, true, "Health endpoint success should be true");

    const runtimeSha = json?.data?.commit_sha;
    assert.ok(typeof runtimeSha === "string" && runtimeSha.length >= 7, "Runtime commit_sha must be present");
    assert.match(runtimeSha, /^[0-9a-fA-F]+$/, "Runtime commit_sha must be a valid hex string");

    if (EXPECTED_COMMIT_SHA) {
      assert.ok(
        runtimeSha.toLowerCase().startsWith(EXPECTED_COMMIT_SHA.toLowerCase()) ||
        EXPECTED_COMMIT_SHA.toLowerCase().startsWith(runtimeSha.toLowerCase()),
        `Runtime SHA (${runtimeSha}) must match expected SHA (${EXPECTED_COMMIT_SHA})`
      );
    }

    if (EXPECTED_RELEASE_ID) {
      assert.strictEqual(
        json?.data?.release_id,
        EXPECTED_RELEASE_ID,
        `Runtime release_id (${json?.data?.release_id}) must match expected release_id (${EXPECTED_RELEASE_ID})`
      );
    }

    assert.strictEqual(json?.data?.services?.database, "ok", "Database status must be ok");
    assert.strictEqual(json?.data?.services?.cache, "ok", "Cache status must be ok");
  });

  // 2. Requirement 14: Hot Sale Section API
  await test("Req 14: Hot Sale API returns eligible products with no-cache headers", async () => {
    const res = await fetchUrl("/api/v1/homepage/hot-sale-products");
    assert.strictEqual(res.statusCode, 200, "Hot sale endpoint must return HTTP 200");
    const cc = res.headers["cache-control"] || "";
    assert.ok(cc.includes("no-cache") || cc.includes("no-store"), "Must have no-cache or no-store header");

    const json = res.json();
    assert.ok(Array.isArray(json?.data), "Hot sale response data must be an array");
    assert.ok(json.data.length > 0 && json.data.length <= 12, "Hot sale must return at most 12 products");

    // Validate no duplicates
    const ids = json.data.map((p) => p.id);
    const uniqueIds = new Set(ids);
    assert.strictEqual(uniqueIds.size, ids.length, "Hot sale products must contain no duplicate IDs");

    // Validate eligibility
    for (const item of json.data) {
      assert.strictEqual(item.status, "published", `Product #${item.id} must be published`);
      assert.strictEqual(item.is_storefront_visible !== false, true, `Product #${item.id} must be storefront visible`);
    }
  });

  // 3. Requirement 14: Hot Sale Storefront Ordering
  await test("Req 14: Hot Sale is rendered above Featured Products in Homepage HTML", async () => {
    const res = await fetchUrl("/");
    assert.strictEqual(res.statusCode, 200, "Homepage must return HTTP 200");
    const hotIdx = res.body.indexOf("HOT SALE");
    const featIdx = res.body.indexOf("FEATURED PRODUCTS");
    assert.ok(hotIdx !== -1, "Homepage HTML must contain HOT SALE section");
    assert.ok(featIdx !== -1, "Homepage HTML must contain FEATURED PRODUCTS section");
    assert.ok(hotIdx < featIdx, "HOT SALE section must be positioned before FEATURED PRODUCTS section");
  });

  // 4. Requirement 16: Consistent All Category Header
  await test("Req 16: ALL CATEGORIES text rendered with consistent uppercase branding", async () => {
    const res = await fetchUrl("/");
    assert.ok(res.body.includes("ALL CATEGORIES"), "Storefront HTML must contain uppercase 'ALL CATEGORIES'");
  });

  // 5. Requirement 27: Product Date Sorting
  await test("Req 27: Date sorting (newest vs oldest) produces deterministic order", async () => {
    const resNewest = await fetchUrl("/api/v1/products?sort=newest&per_page=5");
    assert.strictEqual(resNewest.statusCode, 200);
    const newestItems = resNewest.json()?.data || [];
    assert.ok(newestItems.length > 0);

    for (let i = 1; i < newestItems.length; i++) {
      const prevDate = new Date(newestItems[i - 1].created_at).getTime();
      const currDate = new Date(newestItems[i].created_at).getTime();
      assert.ok(prevDate >= currDate, `Newest items must be sorted descending: ${prevDate} >= ${currDate}`);
      if (prevDate === currDate) {
        assert.ok(newestItems[i - 1].id >= newestItems[i].id, `Tie-breaker id must be descending: ${newestItems[i - 1].id} >= ${newestItems[i].id}`);
      }
    }

    const resOldest = await fetchUrl("/api/v1/products?sort=oldest&per_page=5");
    assert.strictEqual(resOldest.statusCode, 200);
    const oldestItems = resOldest.json()?.data || [];
    assert.ok(oldestItems.length > 0);

    for (let i = 1; i < oldestItems.length; i++) {
      const prevDate = new Date(oldestItems[i - 1].created_at).getTime();
      const currDate = new Date(oldestItems[i].created_at).getTime();
      assert.ok(prevDate <= currDate, `Oldest items must be sorted ascending: ${prevDate} <= ${currDate}`);
      if (prevDate === currDate) {
        assert.ok(oldestItems[i - 1].id <= oldestItems[i].id, `Tie-breaker id must be ascending: ${oldestItems[i - 1].id} <= ${oldestItems[i].id}`);
      }
    }
  });

  // 6. Requirement 29: Sitemap and Robots Verification
  await test("Req 29: Sitemap and Robots are accessible with valid structure", async () => {
    const resRobots = await fetchUrl("/robots.txt");
    assert.strictEqual(resRobots.statusCode, 200);
    assert.ok(resRobots.body.includes("Sitemap: https://ayaanclothing.com/sitemap.xml"));

    const resSitemap = await fetchUrl("/sitemap.xml");
    assert.strictEqual(resSitemap.statusCode, 200);
    assert.ok(resSitemap.body.includes("<urlset"), "Sitemap must contain valid <urlset XML tag");
  });

  // 7. Requirement 09: Trashed Products Auth Guard
  await test("Req 09: Trashed products endpoint is protected by Sanctum admin auth", async () => {
    const res = await fetchUrl("/api/v1/products/trashed");
    assert.strictEqual(res.statusCode, 401, "Unauthenticated access to /products/trashed must return HTTP 401");

    const resRestore = await fetchUrl("/api/v1/products/999/restore", { method: "POST" });
    assert.strictEqual(resRestore.statusCode, 401, "Unauthenticated access to /products/{id}/restore must return HTTP 401");
  });

  // 8. Requirement 29: Marketing RBAC Auth Guard
  await test("Req 29: Marketing API endpoints are protected by Sanctum admin auth", async () => {
    const resOverview = await fetchUrl("/api/v1/admin/marketing/overview");
    assert.strictEqual(resOverview.statusCode, 401, "Unauthenticated access to /admin/marketing/overview must return HTTP 401");

    const resSeoGet = await fetchUrl("/api/v1/admin/marketing/seo");
    assert.strictEqual(resSeoGet.statusCode, 401, "Unauthenticated access to /admin/marketing/seo must return HTTP 401");

    const resSeoPut = await fetchUrl("/api/v1/admin/marketing/seo", { method: "PUT" });
    assert.strictEqual(resSeoPut.statusCode, 401, "Unauthenticated access to PUT /admin/marketing/seo must return HTTP 401");
  });

  // 9. Admin Marketing Portal Route
  await test("Req 29: Admin Marketing portal route /ayc/marketing loads HTTP 200", async () => {
    const res = await fetchUrl("/ayc/marketing");
    assert.strictEqual(res.statusCode, 200);
  });

  console.log("\n==================================================================");
  console.log(`  RESULT: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runCertification();
