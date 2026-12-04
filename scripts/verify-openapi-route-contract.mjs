#!/usr/bin/env node
/**
 * AYAAN CLOTHING (AYC) — OpenAPI 3.1 & Laravel Route Contract Verification
 *
 * Verifies contracts/openapi.yaml against Redocly CLI, validates operationId uniqueness,
 * and enforces strict bi-directional parity against Laravel's runtime route inventory
 * (`php artisan route:list --json`).
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync, execSync } from "node:child_process";

const require = createRequire(import.meta.url);
const openapiPath = path.resolve(process.cwd(), "contracts/openapi.yaml");
const routesJsonPath = process.env.LARAVEL_ROUTES_JSON || "/tmp/laravel-routes.json";
const backendDir = path.resolve(process.cwd(), "backend");
const EXCLUDED_RUNTIME_PATHS = new Set(["/", "/up", "/sanctum/csrf-cookie", "/storage/{path}"]);
const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "options", "head"]);

function parseYamlFile(filePath) {
  try {
    const yaml = require("js-yaml");
    return yaml.load(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    if (err?.code !== "MODULE_NOT_FOUND") {
      throw err;
    }
  }

  // Zero-node_modules CI fallback (e.g. validate-backend without npm install)
  try {
    const jsonOut = execFileSync(
      "ruby",
      ["-ryaml", "-rjson", "-e", "puts JSON.generate(YAML.safe_load(File.read(ARGV[0])))", filePath],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
    );
    return JSON.parse(jsonOut);
  } catch {
    const jsonOut = execFileSync(
      "python3",
      ["-c", "import sys, yaml, json; print(json.dumps(yaml.safe_load(open(sys.argv[1]))))", filePath],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
    );
    return JSON.parse(jsonOut);
  }
}

function normParams(p) {
  return p.replace(/\{[^}]+\}/g, "{id}");
}

function loadLaravelRoutes() {
  if (fs.existsSync(routesJsonPath)) {
    const data = JSON.parse(fs.readFileSync(routesJsonPath, "utf8"));
    console.log(`  Loaded ${data.length} route entries from ${routesJsonPath}`);
    return data;
  }

  const artisanPath = path.join(backendDir, "artisan");
  if (fs.existsSync(artisanPath)) {
    console.log(`  ${routesJsonPath} not found; executing php artisan route:list --json in backend/...`);
    const out = execFileSync("php", ["artisan", "route:list", "--json"], {
      cwd: backendDir,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    const data = JSON.parse(out);
    console.log(`  Loaded ${data.length} route entries directly from php artisan route:list --json`);
    return data;
  }

  throw new Error(`No route inventory found (${routesJsonPath} missing and backend/artisan absent).`);
}

console.log("=".repeat(75));
console.log("AYC OPENAPI 3.1 & RUNTIME ROUTE CONTRACT VERIFICATION");
console.log("=".repeat(75));

// ── Stage 1: Redocly CLI Validation ──────────────────────────────────────────
console.log("\n▶ [Stage 1] Validating contracts/openapi.yaml via Redocly CLI...");
try {
  execSync("npx --yes @redocly/cli lint contracts/openapi.yaml --extends minimal", {
    encoding: "utf8",
    stdio: "pipe",
  });
  console.log("  ✔ Redocly CLI: 0 errors detected. OpenAPI 3.1.0 specification is valid.");
} catch (err) {
  console.error("  ✖ Redocly CLI validation failed:", err.stdout || err.stderr || err.message);
  process.exit(1);
}

// ── Stage 2: Parse OpenAPI Structure & Operation IDs ─────────────────────────
console.log("\n▶ [Stage 2] Parsing OpenAPI Specification Structure...");
const doc = parseYamlFile(openapiPath);
const topLevelServer = Array.isArray(doc.servers) && doc.servers[0]?.url ? doc.servers[0].url : "/api/v1";
const defaultPrefix = topLevelServer.endsWith("/api/v1") ? "/api/v1" : "";

const pathKeys = Object.keys(doc.paths || {});
let totalOperations = 0;
const operationIds = new Map();
const openApiOpsByMethodNormPath = new Map();

for (const p of pathKeys) {
  const pathObj = doc.paths[p];
  const pathServerUrl = Array.isArray(pathObj.servers) && pathObj.servers[0]?.url ? pathObj.servers[0].url : null;
  const effectivePrefix = pathServerUrl !== null ? (pathServerUrl.endsWith("/api/v1") ? "/api/v1" : "") : defaultPrefix;
  const fullRuntimePath = (effectivePrefix + (p.startsWith("/") ? p : "/" + p)).replace(/\/+/g, "/");
  const fullNormKey = normParams(fullRuntimePath);

  for (const [method, op] of Object.entries(pathObj)) {
    const mLower = method.toLowerCase();
    if (!HTTP_METHODS.has(mLower)) continue;
    totalOperations++;
    const opId = op?.operationId;
    if (!opId) {
      console.error(`  ✖ Missing operationId on ${method.toUpperCase()} ${p}`);
      process.exit(1);
    }
    operationIds.set(opId, (operationIds.get(opId) || 0) + 1);
    const key = `${method.toUpperCase()} ${fullNormKey}`;
    openApiOpsByMethodNormPath.set(key, `${method.toUpperCase()} ${p}`);
  }
}

console.log(`  Total Paths:             ${pathKeys.length}`);
console.log(`  Total HTTP Operations:   ${totalOperations}`);
console.log(`  Reusable Schemas:        ${Object.keys(doc.components?.schemas || {}).length}`);
console.log(`  Security Schemes:        ${Object.keys(doc.components?.securitySchemes || {}).length}`);

const duplicates = [...operationIds.entries()].filter(([, count]) => count > 1);
if (duplicates.length > 0) {
  console.error("  ✖ Found duplicate operationIds:", duplicates.map(([id, c]) => `${id} (${c}x)`));
  process.exit(1);
}
console.log(`  ✔ Operation ID Uniqueness: 100% unique (0 collisions across ${totalOperations} operations).`);

// ── Stage 3: Bi-directional Runtime Route Contract Verification ──────────────
console.log("\n▶ [Stage 3] Bi-directional Parity: Laravel Runtime Routes <-> OpenAPI 3.1...");
let laravelRawRoutes;
try {
  laravelRawRoutes = loadLaravelRoutes();
} catch (err) {
  console.error(`  ✖ Failed to load Laravel routes: ${err.message}`);
  process.exit(1);
}

const runtimeOpsByMethodNormPath = new Map();
for (const lr of laravelRawRoutes) {
  const rawUri = "/" + String(lr.uri || "").replace(/^\/+/, "");
  const normUri = rawUri === "/" ? "/" : rawUri.replace(/\/+$/, "");
  if (EXCLUDED_RUNTIME_PATHS.has(normUri)) continue;

  const methods = String(lr.method || "")
    .split("|")
    .map((m) => m.trim().toUpperCase())
    .filter((m) => m && m !== "HEAD" && m !== "OPTIONS");

  const normKeyPath = normParams(normUri);
  for (const method of methods) {
    const key = `${method} ${normKeyPath}`;
    if (!runtimeOpsByMethodNormPath.has(key)) {
      runtimeOpsByMethodNormPath.set(key, `${method} ${normUri}`);
    }
  }
}

const missingInOpenApi = [];
for (const [key, display] of runtimeOpsByMethodNormPath.entries()) {
  if (!openApiOpsByMethodNormPath.has(key)) {
    missingInOpenApi.push(display);
  }
}

const staleInOpenApi = [];
for (const [key, display] of openApiOpsByMethodNormPath.entries()) {
  if (!runtimeOpsByMethodNormPath.has(key)) {
    staleInOpenApi.push(display);
  }
}

console.log(`  Laravel Active Operations: ${runtimeOpsByMethodNormPath.size}`);
console.log(`  OpenAPI Unique Keys:       ${openApiOpsByMethodNormPath.size}`);

if (missingInOpenApi.length > 0 || staleInOpenApi.length > 0) {
  if (missingInOpenApi.length > 0) {
    console.error(`\n  ✖ Missing from OpenAPI specification (${missingInOpenApi.length}):`);
    for (const item of missingInOpenApi.slice(0, 30)) console.error(`    - ${item}`);
  }
  if (staleInOpenApi.length > 0) {
    console.error(`\n  ✖ Stale operations in OpenAPI absent from Laravel runtime (${staleInOpenApi.length}):`);
    for (const item of staleInOpenApi.slice(0, 30)) console.error(`    + ${item}`);
  }
  process.exit(1);
}

console.log("  ✔ Bi-directional Route Contract Parity: 100% matched (0 missing, 0 stale).");
console.log("\n" + "=".repeat(75));
console.log("OPENAPI 3.1 & ROUTE CONTRACT FULLY CERTIFIED!");
console.log("=".repeat(75));
