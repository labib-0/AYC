/**
 * AYAAN CLOTHING — DYNAMIC PRODUCTION SMOKE CERTIFICATION
 * Hardened verification for Releases: Catalog, Storefront, Marketing, RBAC, SEO, Exact SHA & Queue Health
 * Supports dynamic EXPECTED_COMMIT_SHA, EXPECTED_RELEASE_ID, and custom base URL.
 */

import https from "node:https";
import http from "node:http";
import assert from "node:assert";
import { fileURLToPath } from "node:url";

// CLI Arguments and Environment parsing
const args = process.argv.slice(2);
function getArg(flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
}

export const BASE_URL = getArg("--url") || process.env.PRODUCTION_URL || process.env.BASE_URL || "https://ayaanclothing.com";
export const EXPECTED_COMMIT_SHA = getArg("--commit") || process.env.EXPECTED_COMMIT_SHA || null;
export const EXPECTED_RELEASE_ID = getArg("--release-id") || process.env.EXPECTED_RELEASE_ID || null;

export function fetchUrl(path, options = {}, baseUrl = BASE_URL) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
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

/**
 * Validates exact release identity according to Section 4 specifications:
 * - When expectedCommitSha is provided: exactly 40 hex chars, runtime SHA exactly 40 hex chars, exact case-normalized match. No prefix matching!
 * - When expectedReleaseId is provided: exact string match.
 * - If expectedCommitSha is omitted: validates 40-char hex runtime SHA and reports dynamic mode.
 * 
 * @param {Record<string, any>} healthData
 * @param {string | null} [expectedCommitSha]
 * @param {string | null} [expectedReleaseId]
 */
export function verifyReleaseIdentity(healthData, expectedCommitSha = null, expectedReleaseId = null) {
  assert.ok(healthData && typeof healthData === "object", "Health data must be an object");
  const runtimeSha = healthData?.commit_sha;

  assert.ok(typeof runtimeSha === "string", "Runtime commit_sha must be a string");
  assert.match(runtimeSha, /^[0-9a-fA-F]{40}$/, "Runtime commit_sha must be exactly 40 hexadecimal characters");

  if (expectedCommitSha) {
    assert.match(expectedCommitSha, /^[0-9a-fA-F]{40}$/, "Expected commit SHA must be exactly 40 hexadecimal characters");
    assert.strictEqual(
      runtimeSha.toLowerCase(),
      expectedCommitSha.toLowerCase(),
      `Runtime SHA (${runtimeSha}) does not exactly match expected SHA (${expectedCommitSha})`
    );
  }

  if (expectedReleaseId) {
    const runtimeReleaseId = healthData?.release_id;
    assert.ok(typeof runtimeReleaseId === "string" && runtimeReleaseId.length > 0, "Runtime release_id must be present");
    assert.strictEqual(
      runtimeReleaseId,
      expectedReleaseId,
      `Runtime release_id (${runtimeReleaseId}) does not match expected release_id (${expectedReleaseId})`
    );
  }

  return {
    exactShaVerified: Boolean(expectedCommitSha),
    exactReleaseIdVerified: Boolean(expectedReleaseId),
    runtimeSha: runtimeSha.toLowerCase(),
    runtimeReleaseId: healthData?.release_id || null,
  };
}

/**
 * Validates application and service health according to Section 5:
 * - Application status: ok
 * - Database connection: ok
 * - Redis/Cache connection: ok
 * - Queue connection: ok
 * 
 * @param {Record<string, any>} healthData
 */
export function verifyHealthServices(healthData) {
  assert.ok(healthData && typeof healthData === "object", "Health data must be an object");
  assert.strictEqual(healthData.status, "ok", "Application status must be 'ok'");

  const dbStatus = healthData.database || healthData.services?.database;
  assert.strictEqual(dbStatus, "ok", "Database connection must be 'ok'");

  const redisStatus = healthData.redis || healthData.services?.cache;
  assert.strictEqual(redisStatus, "ok", "Redis/cache connection must be 'ok'");

  const queueStatus = healthData.services?.queue;
  assert.strictEqual(queueStatus, "ok", "Queue service connection must be 'ok'");
}

/**
 * Validates queue worker liveness according to Section 5:
 * - Queue worker list or queue worker object is present
 * - At least one worker has active: true
 * - Worker status is idle or processing (idle is healthy)
 * - Worker commit SHA and release ID match if specified
 * 
 * @param {Record<string, any>} healthData
 * @param {string | null} [expectedCommitSha]
 * @param {string | null} [expectedReleaseId]
 */
export function verifyQueueWorker(healthData, expectedCommitSha = null, expectedReleaseId = null) {
  assert.ok(healthData && typeof healthData === "object", "Health data must be an object");

  const workers = Array.isArray(healthData.queue_workers)
    ? healthData.queue_workers
    : healthData.queue_worker
      ? [healthData.queue_worker]
      : [];

  assert.ok(workers.length > 0, "At least one queue worker must be registered in health response");

  const activeWorker = workers.find((w) => w.active === true);
  assert.ok(activeWorker, "At least one queue worker must have active: true");

  assert.ok(
    ["idle", "processing", "busy"].includes(activeWorker.status),
    `Active worker status must be valid ('idle', 'processing', 'busy'), found '${activeWorker.status}'`
  );

  assert.ok(typeof activeWorker.pid === "number" && activeWorker.pid > 0, "Worker PID must be a valid positive integer");

  if (expectedCommitSha) {
    assert.strictEqual(
      activeWorker.commit_sha?.toLowerCase(),
      expectedCommitSha.toLowerCase(),
      `Active queue worker commit_sha (${activeWorker.commit_sha}) does not match expected (${expectedCommitSha})`
    );
  }

  if (expectedReleaseId) {
    assert.strictEqual(
      activeWorker.release_id,
      expectedReleaseId,
      `Active queue worker release_id (${activeWorker.release_id}) does not match expected (${expectedReleaseId})`
    );
  }

  return activeWorker;
}

export async function runCertification(options = {}) {
  const targetUrl = options.url || BASE_URL;
  const targetCommit = options.commit || EXPECTED_COMMIT_SHA;
  const targetReleaseId = options.releaseId || EXPECTED_RELEASE_ID;

  console.log("==================================================================");
  console.log("  AYAAN CLOTHING — DYNAMIC PRODUCTION RELEASE CERTIFICATION");
  console.log("  Target URL:           " + targetUrl);
  console.log("  Expected Commit SHA:  " + (targetCommit || "(Dynamic 40-hex mode — not externally pinned)"));
  console.log("  Expected Release ID:  " + (targetReleaseId || "(Dynamic release ID mode)"));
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

  // 1. Exact Release Identity & Full Health Verification
  await test("Exact Release SHA, Service Health & Queue Worker Integrity", async () => {
    const res = await fetchUrl("/api/v1/health", {}, targetUrl);
    assert.strictEqual(res.statusCode, 200, "Health endpoint should return HTTP 200");
    const json = res.json();
    assert.strictEqual(json?.success, true, "Health endpoint success should be true");

    const healthData = json?.data;
    assert.ok(healthData, "Health response must contain 'data' object");

    // Exact release identity (fail-closed if mismatch or prefix only)
    verifyReleaseIdentity(healthData, targetCommit, targetReleaseId);

    // Database, Redis, and Queue status verification
    verifyHealthServices(healthData);

    // Queue worker liveness and heartbeat verification (internal worker diagnostics)
    if (healthData.queue_workers || healthData.queue_worker) {
      verifyQueueWorker(healthData, targetCommit, targetReleaseId);
    } else {
      assert.strictEqual(healthData.services?.queue, "ok", "Queue service must report 'ok' in public health envelope");
    }
  });

  // 2. Requirement 14: Hot Sale Section API
  await test("Req 14: Hot Sale API returns eligible products with no-cache headers", async () => {
    const res = await fetchUrl("/api/v1/homepage/hot-sale-products", {}, targetUrl);
    assert.strictEqual(res.statusCode, 200, "Hot sale endpoint must return HTTP 200");
    const cc = res.headers["cache-control"] || "";
    assert.ok(cc.includes("no-cache") || cc.includes("no-store"), "Must have no-cache or no-store header");

    const json = res.json();
    assert.ok(Array.isArray(json?.data), "Hot sale response data must be an array");
    assert.ok(json.data.length >= 0 && json.data.length <= 12, "Hot sale must return between 0 and 12 products");

    // Validate no duplicates
    const ids = json.data.map((p) => p.id);
    const uniqueIds = new Set(ids);
    assert.strictEqual(uniqueIds.size, ids.length, "Hot sale products must contain no duplicate IDs");

    // Validate eligibility
    for (const item of json.data) {
      assert.strictEqual(item.status, "published", `Product #${item.id} must be published`);
      assert.ok(item.id, "Product must have an id");
      assert.ok(item.name, "Product must have a name");
    }
  });

  // 3. Requirement 14: Hot Sale Storefront Ordering
  await test("Req 14: Hot Sale is rendered above Featured Products in Homepage HTML", async () => {
    const res = await fetchUrl("/", {}, targetUrl);
    assert.strictEqual(res.statusCode, 200, "Homepage must return HTTP 200");
    const hotIdx = res.body.indexOf("HOT SALE");
    const featIdx = res.body.indexOf("FEATURED PRODUCTS");
    assert.ok(hotIdx !== -1, "Homepage HTML must contain HOT SALE section");
    assert.ok(featIdx !== -1, "Homepage HTML must contain FEATURED PRODUCTS section");
    assert.ok(hotIdx < featIdx, "HOT SALE section must be positioned before FEATURED PRODUCTS section");
  });

  // 4. Requirement 16: Consistent All Category Header
  await test("Req 16: ALL CATEGORIES text rendered with consistent uppercase branding", async () => {
    const res = await fetchUrl("/", {}, targetUrl);
    assert.ok(res.body.includes("ALL CATEGORIES"), "Storefront HTML must contain uppercase 'ALL CATEGORIES'");
  });

  // 5. Requirement 27: Product Date Sorting
  await test("Req 27: Date sorting (newest vs oldest) produces deterministic order", async () => {
    const resNewest = await fetchUrl("/api/v1/products?sort=newest&per_page=5", {}, targetUrl);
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

    const resOldest = await fetchUrl("/api/v1/products?sort=oldest&per_page=5", {}, targetUrl);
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

  // 6. Requirement 29: Sitemap and Robots XML Verification
  await test("Req 29: Sitemap and Robots are accessible with valid structure", async () => {
    const resRobots = await fetchUrl("/robots.txt", {}, targetUrl);
    assert.strictEqual(resRobots.statusCode, 200);
    assert.ok(resRobots.body.includes("Sitemap: https://ayaanclothing.com/sitemap.xml"));

    const resSitemap = await fetchUrl("/sitemap.xml", {}, targetUrl);
    assert.strictEqual(resSitemap.statusCode, 200);
    assert.ok(resSitemap.body.includes("<urlset"), "Sitemap must contain valid <urlset XML tag");
    assert.ok(resSitemap.body.includes("xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\""), "Sitemap must contain standard urlset namespace");
    assert.ok(!resSitemap.body.includes("/ayc/"), "Sitemap must not expose admin routes (/ayc/)");
    assert.ok(!resSitemap.body.includes("/dashboard/"), "Sitemap must not expose customer dashboard routes");
  });

  // 7. Requirement 09: Trashed Products Auth Guard
  await test("Req 09: Trashed products endpoint is protected by Sanctum admin auth", async () => {
    const res = await fetchUrl("/api/v1/products/trashed", {}, targetUrl);
    assert.strictEqual(res.statusCode, 401, "Unauthenticated access to /products/trashed must return HTTP 401");

    const resRestore = await fetchUrl("/api/v1/products/999/restore", { method: "POST" }, targetUrl);
    assert.strictEqual(resRestore.statusCode, 401, "Unauthenticated access to /products/{id}/restore must return HTTP 401");
  });

  // 8. Requirement 29: Marketing RBAC Auth Guard
  await test("Req 29: Marketing API endpoints are protected by Sanctum admin auth", async () => {
    const resOverview = await fetchUrl("/api/v1/admin/marketing/overview", {}, targetUrl);
    assert.strictEqual(resOverview.statusCode, 401, "Unauthenticated access to /admin/marketing/overview must return HTTP 401");

    const resSeoGet = await fetchUrl("/api/v1/admin/marketing/seo", {}, targetUrl);
    assert.strictEqual(resSeoGet.statusCode, 401, "Unauthenticated access to /admin/marketing/seo must return HTTP 401");

    const resSeoPut = await fetchUrl("/api/v1/admin/marketing/seo", { method: "PUT" }, targetUrl);
    assert.strictEqual(resSeoPut.statusCode, 401, "Unauthenticated access to PUT /admin/marketing/seo must return HTTP 401");
  });

  // 9. Admin Marketing Portal Route
  await test("Req 29: Admin Marketing portal route /ayc/marketing loads HTTP 200", async () => {
    const res = await fetchUrl("/ayc/marketing", {}, targetUrl);
    assert.strictEqual(res.statusCode, 200);
  });

  console.log("\n==================================================================");
  console.log(`  RESULT: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }

  return { passed, failed };
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  runCertification();
}
