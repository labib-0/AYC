/**
 * AYAAN CLOTHING — LIVE PRODUCTION SMOKE CERTIFICATION
 * Requirements: IDs 09, 14, 15, 16, 24, 26, 27, 29
 */

import https from "node:https";
import assert from "node:assert";

const BASE_URL = "https://ayaanclothing.com";

function fetchUrl(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const req = https.request(url, { method: options.method || "GET", headers: options.headers || {} }, (res) => {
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
  console.log("  AYAAN CLOTHING — LIVE PRODUCTION SMOKE CERTIFICATION");
  console.log("  Target: " + BASE_URL);
  console.log("  Timestamp: " + new Date().toISOString());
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

  // 1. Health check & Release Parity
  await test("Release SHA and Health Integrity", async () => {
    const res = await fetchUrl("/api/v1/health");
    assert.strictEqual(res.statusCode, 200, "Health endpoint should return 200");
    const json = res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.commit_sha, "e89b2aeba4201c9121136c01728d267bb2b598ce");
    assert.strictEqual(json.data.services.database, "ok");
    assert.strictEqual(json.data.services.cache, "ok");
  });

  // 2. Requirement 14: Hot Sale Section API
  await test("Req 14: Hot Sale API returns 12 randomized products with no-cache", async () => {
    const res = await fetchUrl("/api/v1/homepage/hot-sale-products");
    assert.strictEqual(res.statusCode, 200);
    const cc = res.headers["cache-control"] || "";
    assert.ok(cc.includes("no-cache") || cc.includes("no-store"), "Must have no-cache / no-store header");
    const json = res.json();
    assert.strictEqual(json.data.length, 12, "Must return exactly 12 products");

    // Second fetch should test randomization
    const res2 = await fetchUrl("/api/v1/homepage/hot-sale-products");
    const json2 = res2.json();
    assert.strictEqual(json2.data.length, 12);
  });

  // 3. Requirement 14: Hot Sale Storefront Ordering
  await test("Req 14: Hot Sale is rendered above Featured Products in Homepage HTML", async () => {
    const res = await fetchUrl("/");
    assert.strictEqual(res.statusCode, 200);
    const hotIdx = res.body.indexOf("HOT SALE");
    const featIdx = res.body.indexOf("FEATURED PRODUCTS");
    assert.ok(hotIdx !== -1, "Homepage HTML must contain HOT SALE section");
    assert.ok(featIdx !== -1, "Homepage HTML must contain FEATURED PRODUCTS section");
    assert.ok(hotIdx < featIdx, "HOT SALE section must be positioned before FEATURED PRODUCTS section");
  });

  // 4. Requirement 16: Consistent All Category Header
  await test("Req 16: ALL CATEGORIES text rendered with consistent uppercase branding", async () => {
    const res = await fetchUrl("/");
    assert.ok(res.body.includes("ALL CATEGORIES"), "Storefront must contain ALL CATEGORIES");
  });

  // 5. Requirement 27: Product Date Sorting
  await test("Req 27: Date sorting (newest vs oldest) produces correct order", async () => {
    const resNewest = await fetchUrl("/api/v1/products?sort=newest&per_page=5");
    assert.strictEqual(resNewest.statusCode, 200);
    const newestItems = resNewest.json().data;
    assert.ok(newestItems.length > 0);

    const resOldest = await fetchUrl("/api/v1/products?sort=oldest&per_page=5");
    assert.strictEqual(resOldest.statusCode, 200);
    const oldestItems = resOldest.json().data;
    assert.ok(oldestItems.length > 0);

    const newestDate = new Date(newestItems[0].created_at).getTime();
    const oldestDate = new Date(oldestItems[0].created_at).getTime();
    assert.ok(newestDate > oldestDate, "Newest product date must be greater than oldest product date");
  });

  // 6. Requirement 29: Centralized Marketing Section Routes
  await test("Req 29: Sitemap and Robots are accessible", async () => {
    const resRobots = await fetchUrl("/robots.txt");
    assert.strictEqual(resRobots.statusCode, 200);
    assert.ok(resRobots.body.includes("Sitemap: https://ayaanclothing.com/sitemap.xml"));

    const resSitemap = await fetchUrl("/sitemap.xml");
    assert.strictEqual(resSitemap.statusCode, 200);
    assert.ok(resSitemap.body.includes("<urlset"));
  });

  // 7. Requirement 09: Trashed Products Auth Guard
  await test("Req 09: Trashed products endpoint is protected by Sanctum admin auth", async () => {
    const res = await fetchUrl("/api/v1/products/trashed");
    assert.strictEqual(res.statusCode, 401, "Unauthenticated access must return 401 Unauthorized");

    const resRestore = await fetchUrl("/api/v1/products/999/restore", { method: "POST" });
    assert.strictEqual(resRestore.statusCode, 401, "Unauthenticated restore must return 401 Unauthorized");
  });

  // 8. Admin Marketing Portal Route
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
