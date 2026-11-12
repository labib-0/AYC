#!/usr/bin/env bash
# =============================================================================
# Proforma Invoice Blade-to-Dompdf Visual Regression CI Orchestrator
#
# Executes a genuine pixel-level visual regression between:
#   A. The PR base Blade template (from git show <BASE_SHA>:...)
#   B. The current feature branch Blade template
#
# Both are rendered through the actual Laravel + Dompdf stack, rasterized via
# pdftoppm (poppler-utils), and compared outside the permitted .totals-card
# region using a colour-marker detection approach.
#
# Usage (GitHub Actions context):
#   bash scripts/run-pi-visual-regression.sh <BASE_SHA> <PR_NUMBER> <FEATURE_SHA>
#
# Environment:
#   - Run from repository root (backend/ and scripts/ must exist)
#   - PHP 8.4 + Laravel deps must be installed in backend/
#   - poppler-utils must be available (installed by this script if apt is present)
#   - Python 3 + Pillow + numpy (installed here if missing)
#
# Outputs to: /tmp/pi-visual-regression/
# =============================================================================

set -euo pipefail

BASE_SHA="${1:-${GITHUB_BASE_SHA:-}}"
PR_NUMBER="${2:-${GITHUB_PR_NUMBER:-0}}"
FEATURE_SHA="${3:-$(git rev-parse HEAD 2>/dev/null || echo 'unknown')}"

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUTPUT_DIR="/tmp/pi-visual-regression"
BASELINE_BLADE="${OUTPUT_DIR}/pi-baseline.blade.php"
BASELINE_MARKER_BLADE="${OUTPUT_DIR}/pi-baseline-marker.blade.php"
CURRENT_MARKER_BLADE="/tmp/pi-current-marker.blade.php"
BACKEND_DIR="${REPO_ROOT}/backend"
CURRENT_BLADE="${BACKEND_DIR}/resources/views/pdf/proforma-invoice.blade.php"

echo "==================================================================="
echo " Proforma Invoice Blade-to-Dompdf Visual Regression"
echo "==================================================================="
echo " Base SHA:    ${BASE_SHA}"
echo " Feature SHA: ${FEATURE_SHA}"
echo " PR Number:   ${PR_NUMBER}"
echo " Repo Root:   ${REPO_ROOT}"
echo " Output Dir:  ${OUTPUT_DIR}"
echo ""

if [ -z "${BASE_SHA}" ]; then
  echo "ERROR: BASE_SHA is required as first argument or GITHUB_BASE_SHA env var."
  exit 1
fi

# ─── Create output directory ───────────────────────────────────────────────
mkdir -p "${OUTPUT_DIR}"

# ─── Install poppler-utils if missing ─────────────────────────────────────
if ! command -v pdftoppm &>/dev/null; then
  echo "▶ Installing poppler-utils..."
  if command -v apt-get &>/dev/null; then
    sudo apt-get update -qq
    sudo apt-get install -y -qq poppler-utils
  else
    echo "ERROR: pdftoppm not found and apt-get unavailable. Cannot rasterize PDFs."
    exit 1
  fi
else
  echo "✔ pdftoppm: $(pdftoppm -v 2>&1 | head -1)"
fi

# ─── Install Python image comparison deps ─────────────────────────────────
echo "▶ Ensuring Python Pillow and numpy are available..."
python3 -m pip install --quiet Pillow numpy 2>/dev/null || {
  pip3 install --quiet Pillow numpy 2>/dev/null || {
    echo "ERROR: Could not install Pillow/numpy."
    exit 1
  }
}
echo "✔ Python image comparison libraries ready."

# ─── STEP 1: Obtain the baseline Blade template ───────────────────────────
echo ""
echo "▶ Obtaining baseline Blade template from git show ${BASE_SHA}:..."
cd "${REPO_ROOT}"

# Ensure commit is available locally even in shallow checkout
if ! git cat-file -e "${BASE_SHA}^{commit}" 2>/dev/null; then
  echo "▶ Base commit ${BASE_SHA} not found in shallow history; fetching from origin..."
  git fetch --depth=100 origin "${BASE_SHA}" 2>/dev/null || git fetch --unshallow origin 2>/dev/null || true
fi

git show "${BASE_SHA}:backend/resources/views/pdf/proforma-invoice.blade.php" > "${BASELINE_BLADE}"
BASELINE_LINES=$(wc -l < "${BASELINE_BLADE}")
echo "✔ Baseline template saved: ${BASELINE_BLADE} (${BASELINE_LINES} lines)"

# ─── STEP 2: Inject totals-card marker into BOTH templates ────────────────
# We create test-only copies with a unique bright magenta (#FF0080) background and border
# on .totals-card. Dompdf renders border and background-color faithfully without affecting
# box dimensions, allowing the Python comparator to detect the exact pixel bounding box.

echo ""
echo "▶ Injecting totals-card colour marker into baseline copy..."
sed 's/<div class="totals-card">/<div class="totals-card" style="border: 1px solid #FF0080 !important; background-color: #FF0080 !important;">/' \
    "${BASELINE_BLADE}" > "${BASELINE_MARKER_BLADE}"
echo "✔ Baseline marker template: ${BASELINE_MARKER_BLADE}"

echo "▶ Injecting totals-card colour marker into current feature copy..."
sed 's/<div class="totals-card">/<div class="totals-card" style="border: 1px solid #FF0080 !important; background-color: #FF0080 !important;">/' \
    "${CURRENT_BLADE}" > "${CURRENT_MARKER_BLADE}"
echo "✔ Current marker template: ${CURRENT_MARKER_BLADE}"

# ─── STEP 3: Render all four PDFs via the PHP harness ─────────────────────
echo ""
echo "▶ Rendering BASELINE PDF (actual Blade template + Laravel Dompdf)..."
php "${REPO_ROOT}/scripts/pi-visual-regression-render.php" \
    --baseline-template="${BASELINE_BLADE}" \
    --output-dir="${OUTPUT_DIR}"

BASELINE_PDF="${OUTPUT_DIR}/baseline-proforma-invoice.pdf"
CURRENT_PDF="${OUTPUT_DIR}/current-proforma-invoice.pdf"

echo ""
echo "▶ Rendering BASELINE MARKER PDF (for totals-card bbox detection)..."
php "${REPO_ROOT}/scripts/pi-visual-regression-render-single.php" \
    --template="${BASELINE_MARKER_BLADE}" \
    --output="${OUTPUT_DIR}/baseline-marker.pdf" \
    --backend-dir="${BACKEND_DIR}"

echo ""
echo "▶ Rendering CURRENT MARKER PDF (for totals-card bbox detection)..."
php "${REPO_ROOT}/scripts/pi-visual-regression-render-single.php" \
    --template="${CURRENT_MARKER_BLADE}" \
    --output="${OUTPUT_DIR}/current-marker.pdf" \
    --backend-dir="${BACKEND_DIR}"

# ─── STEP 4: Rasterize all PDFs at 150 DPI ───────────────────────────────
echo ""
echo "▶ Rasterizing PDFs at 150 DPI..."

rasterize_pdf() {
  local pdf_path="$1"
  local out_prefix="$2"
  pdftoppm -r 150 -png "${pdf_path}" "${out_prefix}-raw"
  # Rename pages to consistent pattern: out_prefix-page-01.png etc.
  for f in "${out_prefix}-raw-"*.png; do
    if [ -f "$f" ]; then
      local num="${f##*-raw-}"
      local pnum="${num%.png}"
      pnum=$((10#$pnum))
      local padded
      padded="$(printf '%02d' "${pnum}")"
      mv "$f" "${out_prefix}-page-${padded}.png" 2>/dev/null || true
    fi
  done
  local page_count
  page_count=$(ls "${out_prefix}-page-"*.png 2>/dev/null | wc -l)
  echo "  ✔ ${pdf_path} → ${page_count} page(s)"
}

rasterize_pdf "${BASELINE_PDF}"                   "${OUTPUT_DIR}/baseline"
rasterize_pdf "${CURRENT_PDF}"                    "${OUTPUT_DIR}/current"
rasterize_pdf "${OUTPUT_DIR}/baseline-marker.pdf" "${OUTPUT_DIR}/baseline-marker"
rasterize_pdf "${OUTPUT_DIR}/current-marker.pdf"  "${OUTPUT_DIR}/current-marker"

# ─── STEP 5: Run pixel comparison ────────────────────────────────────────
echo ""
echo "▶ Running pixel-level comparison (tolerance=10, max_changed_pixels=0.1%)..."
python3 "${REPO_ROOT}/scripts/pi-visual-regression-compare.py" \
    --output-dir="${OUTPUT_DIR}" \
    --pr-number="${PR_NUMBER}" \
    --base-sha="${BASE_SHA}" \
    --feature-sha="${FEATURE_SHA}" \
    --dpi=150 \
    --tolerance=10 \
    --max-changed-pixels-pct=0.1

COMPARE_EXIT=$?

# ─── STEP 6: Write fixture summary ────────────────────────────────────────
echo ""
cat > "${OUTPUT_DIR}/fixture-summary.json" << FIXTURE_JSON
{
  "fixture": "canonical-4980-regression",
  "pi_number": "PI-2026-TEST01",
  "order_number": "ORD-TEST-4980",
  "buyer": "AYC Visual Regression Corp",
  "items": [
    {"sku": "JAC-JAC-MEN-1363-01", "qty": 100, "unit_price": 4.30, "line_total": 430.00},
    {"sku": "OLD-JAC-MEN-8087-01", "qty": 50,  "unit_price": 7.00, "line_total": 350.00},
    {"sku": "HER-PAN-MEN-1125-01", "qty": 1000, "unit_price": 4.20, "line_total": 4200.00}
  ],
  "subtotal": 4980.00,
  "discount": 0.00,
  "net_merchandise_value": 4980.00,
  "tax_rate": 0.00,
  "tax_amount": 0.00,
  "total_payable": 4980.00,
  "shipping": "Excluded",
  "currency": "USD",
  "bank": "Pubali Bank Limited | PUBABDDH210",
  "note": "All values deterministic — no random IDs, no current system date in financials"
}
FIXTURE_JSON

echo "✔ Fixture summary: ${OUTPUT_DIR}/fixture-summary.json"
echo ""
echo "Generated artifacts:"
ls -lh "${OUTPUT_DIR}/" 2>/dev/null || true

exit ${COMPARE_EXIT}
