import fs from "fs";
import path from "path";

const PROD_URL = "https://ayaanclothing.com";
const EXPECTED_COMMIT = "c484552756d77562047b22ac6b891e28112ccde2";
const EXPECTED_RELEASE = "release_20261114_190810_c484552";

async function main() {
  console.log("================================================================================");
  console.log("  AYC POST-PR #40 HARDENING — LIVE PRODUCTION CERTIFICATION");
  console.log("  Target Host: 200.97.169.230 | Domain: https://ayaanclothing.com");
  console.log("================================================================================\n");

  const results = {
    healthCheck: false,
    commitShaParity: false,
    releaseIdParity: false,
    databaseHealthy: false,
    redisHealthy: false,
    queueHealthy: false,
    storefrontHtml200: false,
    adminPortal200: false,
  };

  // 1. Health check
  console.log("▶ Step 1: Querying Production Health Endpoint (/api/v1/health)...");
  const healthRes = await fetch(`${PROD_URL}/api/v1/health`);
  const healthData = await healthRes.json();
  console.log("  HTTP Status:", healthRes.status);
  console.log("  Health Payload:", JSON.stringify(healthData, null, 2));

  if (healthRes.status === 200 && healthData.success && healthData.data?.status === "ok") {
    results.healthCheck = true;
  }
  if (healthData.data?.commit_sha === EXPECTED_COMMIT) {
    results.commitShaParity = true;
    console.log(`  ✔ Commit SHA parity verified: ${healthData.data.commit_sha}`);
  } else {
    console.error(`  ✖ Commit SHA mismatch: expected ${EXPECTED_COMMIT}, got ${healthData.data?.commit_sha}`);
  }

  if (healthData.data?.release_id === EXPECTED_RELEASE) {
    results.releaseIdParity = true;
    console.log(`  ✔ Release ID parity verified: ${healthData.data.release_id}`);
  } else {
    console.error(`  ✖ Release ID mismatch: expected ${EXPECTED_RELEASE}, got ${healthData.data?.release_id}`);
  }

  if (healthData.data?.services?.database === "ok") results.databaseHealthy = true;
  if (healthData.data?.services?.cache === "ok") results.redisHealthy = true;
  if (healthData.data?.services?.queue === "ok") results.queueHealthy = true;

  // 2. Storefront check
  console.log("\n▶ Step 2: Querying Production Storefront (GET /)...");
  const storefrontRes = await fetch(`${PROD_URL}/`);
  console.log("  HTTP Status:", storefrontRes.status);
  if (storefrontRes.status === 200) {
    results.storefrontHtml200 = true;
    console.log("  ✔ Storefront HTML 200 OK");
  }

  // 3. Admin portal check
  console.log("\n▶ Step 3: Querying Admin Portal Gateway (GET /ayc)...");
  const adminRes = await fetch(`${PROD_URL}/ayc`);
  console.log("  HTTP Status:", adminRes.status);
  if (adminRes.status === 200) {
    results.adminPortal200 = true;
    console.log("  ✔ Admin Portal HTML 200 OK");
  }

  console.log("\n================================================================================");
  console.log("  LIVE PRODUCTION CERTIFICATION SUMMARY");
  console.log("================================================================================");
  for (const [key, val] of Object.entries(results)) {
    console.log(`  ${val ? "✔ [PASS]" : "✖ [FAIL]"} ${key}`);
  }

  const allPassed = Object.values(results).every(Boolean);
  if (!allPassed) {
    console.error("\n✖ Live production certification encountered failures!");
    process.exit(1);
  }

  console.log("\n🎉 ALL LIVE PRODUCTION HEALTH AND RUNTIME PARITY CHECKS PASSED 100% OK!");
}

main().catch((err) => {
  console.error("Fatal error during certification:", err);
  process.exit(1);
});
