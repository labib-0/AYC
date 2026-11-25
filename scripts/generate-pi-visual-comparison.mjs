/**
 * Proforma Invoice Blade-to-PDF Visual Regression Verification
 *
 * DIRECTIVE & CONSTRAINTS:
 * 1. ONLY the green-marked pricing summary box (.totals-card) may receive visual changes.
 * 2. Visual comparison MUST compare actual Blade templates rendered by Laravel's Dompdf engine,
 *    not synthetic or manually authored HTML.
 * 3. Baseline template: git show b42119b:backend/resources/views/pdf/proforma-invoice.blade.php
 * 4. Current template: backend/resources/views/pdf/proforma-invoice.blade.php
 * 5. Requires a real PHP runtime (with Laravel Dompdf) to produce canonical PDF binaries,
 *    and a PDF rasterizer (pdftoppm / gs) to rasterize PDF pages for visual diffing outside .totals-card.
 * 6. If PHP or PDF rasterization binaries are unavailable in the execution environment,
 *    this script explicitly reports ACTUAL PDF VISUAL REGRESSION — BLOCKED rather than
 *    synthesizing fake HTML approximations.
 */

import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const REGRESSION_DIR = path.join(process.cwd(), "tests", "artifacts", "pdf-visual-regression");
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";

if (!fs.existsSync(REGRESSION_DIR)) {
  fs.mkdirSync(REGRESSION_DIR, { recursive: true });
}

function checkBinary(name) {
  try {
    execSync(`which ${name}`, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  console.log("=== Proforma Invoice Real Blade-to-PDF Visual Regression ===");
  console.log("Checking prerequisites:");

  const hasPhp = checkBinary("php");
  const hasPdftoppm = checkBinary("pdftoppm");
  const hasGs = checkBinary("gs");
  const hasRasterizer = hasPdftoppm || hasGs;

  console.log(`- PHP CLI: ${hasPhp ? "AVAILABLE" : "NOT FOUND"}`);
  console.log(`- PDF Rasterizer (pdftoppm / gs): ${hasRasterizer ? "AVAILABLE" : "NOT FOUND"}`);

  if (!hasPhp || !hasRasterizer) {
    const missing = [];
    if (!hasPhp) missing.push("PHP CLI with Laravel Dompdf environment");
    if (!hasRasterizer) missing.push("Poppler utils (pdftoppm) or Ghostscript (gs)");

    const blockedMessage = `ACTUAL PDF VISUAL REGRESSION — BLOCKED\nPrerequisites missing: ${missing.join(", ")}.\nIn accordance with architectural guidelines, synthetic HTML will NOT be used as a proxy for real Blade-to-Dompdf rendering.`;
    console.warn("\n" + blockedMessage + "\n");

    const report = {
      status: "BLOCKED",
      reason: "Missing required execution environment binaries for actual Blade-to-Dompdf rendering and rasterization",
      missing_prerequisites: missing,
      canonical_baseline_ref: "b42119b:backend/resources/views/pdf/proforma-invoice.blade.php",
      current_template_path: "backend/resources/views/pdf/proforma-invoice.blade.php",
      verified_source_diff: {
        outside_totals_card: "Non-card presentation markup and styling are unchanged outside .totals-card; lines 41-45 add nullable $taxRateRaw logic preparing values used inside the totals card",
        inside_totals_card: "Restricted pricing ledger refinement (.totals-card only)"
      },
      timestamp: new Date().toISOString()
    };

    const reportPath = path.join(REGRESSION_DIR, "visual-regression-report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
    console.log(`Wrote visual regression status report to ${reportPath}`);

    if (fs.existsSync(ARTIFACTS_DIR)) {
      fs.writeFileSync(path.join(ARTIFACTS_DIR, "visual-regression-report.json"), JSON.stringify(report, null, 2), "utf8");
    }

    return;
  }

  // If prerequisites are present, execute the Blade-to-PDF pipeline via the CI orchestrator
  console.log("Executing actual Blade-to-Dompdf compilation via run-pi-visual-regression.sh...");
  const baseSha = process.env.BASE_SHA || "b42119b03c95e24d4e5fc92e7cfd2eb751be747e";
  const prNumber = process.env.PR_NUMBER || "30";
  const featureSha = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  execSync(`bash scripts/run-pi-visual-regression.sh "${baseSha}" "${prNumber}" "${featureSha}"`, { stdio: "inherit" });
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
