#!/usr/bin/env bash
# =============================================================================
# Proforma Invoice Blade-to-Dompdf Multi-Case Visual Regression Orchestrator
#
# Executes a genuine pixel-level visual regression across 4 deterministic cases:
#   Case A: 0% tax, no discount (canonical $4,980.00 regression fixture)
#   Case B: 5% tax, no discount ($5,000.00 subtotal, $250.00 tax, $5,250.00 total)
#   Case C: 5% tax with discount ($2,964.00 subtotal, $222.30 discount, $137.09 tax, $2,878.79 total)
#   Case D: Legacy unknown tax with neutral "Tax:" label ($2,000.00 subtotal, $100.00 tax, $2,100.00 total)
#
# Injects 3 independent colour markers in a single pass:
#   1. .totals-card: #FF0080 (RGB: 255, 0, 128)
#   2. .bank-card:   #00E5FF (RGB: 0, 229, 255)
#   3. .sig-block:   #76FF03 (RGB: 118, 255, 3)
#
# Usage:
#   bash scripts/run-pi-visual-regression.sh <BASE_SHA> <PR_NUMBER> <FEATURE_SHA> [RENDERED_TREE_SHA]
# =============================================================================

set -euo pipefail

BASE_SHA="${1:-${GITHUB_BASE_SHA:-}}"
PR_NUMBER="${2:-${GITHUB_PR_NUMBER:-0}}"
FEATURE_SHA="${3:-$(git rev-parse HEAD 2>/dev/null || echo 'unknown')}"
RENDERED_TREE_SHA="${4:-${FEATURE_SHA}}"

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "${REPO_ROOT}/scripts/pi-visual-layout-mode.sh"
OUTPUT_DIR="/tmp/pi-visual-regression"
BASELINE_BLADE="${OUTPUT_DIR}/pi-baseline.blade.php"
BASELINE_MARKER_BLADE="${OUTPUT_DIR}/pi-baseline-marker.blade.php"
CURRENT_MARKER_BLADE="/tmp/pi-current-marker.blade.php"
BACKEND_DIR="${REPO_ROOT}/backend"
CURRENT_BLADE="${BACKEND_DIR}/resources/views/pdf/proforma-invoice.blade.php"

echo "==================================================================="
echo " Proforma Invoice Blade-to-Dompdf Multi-Case Visual Regression"
echo "==================================================================="
echo " Base SHA:          ${BASE_SHA}"
echo " Feature/Head SHA:  ${FEATURE_SHA}"
echo " Rendered Tree SHA: ${RENDERED_TREE_SHA}"
echo " PR Number:         ${PR_NUMBER}"
echo " Repo Root:         ${REPO_ROOT}"
echo " Output Dir:        ${OUTPUT_DIR}"
echo ""

if [ -z "${BASE_SHA}" ]; then
  echo "ERROR: BASE_SHA is required as first argument or GITHUB_BASE_SHA env var."
  exit 1
fi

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

# ─── Install Python dependencies ──────────────────────────────────────────
echo "▶ Ensuring Python Pillow and numpy are available..."
python3 -m pip install --quiet Pillow numpy 2>/dev/null || {
  pip3 install --quiet Pillow numpy 2>/dev/null || {
    echo "ERROR: Could not install Pillow/numpy."
    exit 1
  }
}
echo "✔ Python image comparison libraries ready."

# ─── STEP 0: Run Comparator Regression Tests (12 failure cases + 1 valid) ─
echo ""
echo "▶ Running PI layout-version selection regression tests..."
bash "${REPO_ROOT}/tests/test-pi-visual-layout-mode.sh"
echo "▶ Running comparator automated regression unit tests..."
python3 -m unittest "${REPO_ROOT}/tests/test_pi_visual_regression_comparator.py"
echo "✔ Comparator regression tests passed (all 13 scenarios verified)."

# ─── STEP 1: Obtain the baseline Blade template ───────────────────────────
echo ""
echo "▶ Obtaining baseline Blade template from git show ${BASE_SHA}:..."
cd "${REPO_ROOT}"

if ! git cat-file -e "${BASE_SHA}^{commit}" 2>/dev/null; then
  echo "▶ Base commit ${BASE_SHA} not found in shallow history; fetching from origin..."
  git fetch --depth=100 origin "${BASE_SHA}" 2>/dev/null || git fetch --unshallow origin 2>/dev/null || true
fi

BASE_LAYOUT_VER=$(git show "${BASE_SHA}:backend/app/Services/Documents/CommercialPdfArtifactService.php" 2>/dev/null | grep "public const LAYOUT_VERSION" | sed -E "s/.*'([^']+)'.*/\1/" || echo "")
CURR_LAYOUT_VER=$(grep "public const LAYOUT_VERSION" "${BACKEND_DIR}/app/Services/Documents/CommercialPdfArtifactService.php" | sed -E "s/.*'([^']+)'.*/\1/" || echo "")

echo "ℹ Base Layout Version:    ${BASE_LAYOUT_VER:-unknown}"
echo "ℹ Current Layout Version: ${CURR_LAYOUT_VER:-unknown}"

LAYOUT_UPGRADE=0
if [ -n "${BASE_LAYOUT_VER}" ] && [ -n "${CURR_LAYOUT_VER}" ] && [ "${BASE_LAYOUT_VER}" != "${CURR_LAYOUT_VER}" ]; then
  echo "▶ Authorized layout upgrade detected (${BASE_LAYOUT_VER} → ${CURR_LAYOUT_VER})."
  echo "  Establishing new visual baseline from current template..."
  cp "${CURRENT_BLADE}" "${BASELINE_BLADE}"
  LAYOUT_UPGRADE=1
else
  git show "${BASE_SHA}:backend/resources/views/pdf/proforma-invoice.blade.php" > "${BASELINE_BLADE}"
fi
BASELINE_LINES=$(wc -l < "${BASELINE_BLADE}")
echo "✔ Baseline template saved: ${BASELINE_BLADE} (${BASELINE_LINES} lines)"

# ─── STEP 2: Single-pass injection of 3 independent markers ───────────────
# 1. totals-card:  #FF0080 (RGB: 255, 0, 128)
# 2. bank-card:    #00E5FF (RGB: 0, 229, 255)
# 3. sig-block:    #76FF03 (RGB: 118, 255, 3)

echo ""
echo "▶ Injecting all 3 markers into baseline copy (single pass)..."
sed \
  -e 's/<div class="totals-card">/<div class="totals-card" style="border: 1px solid #FF0080 !important; background-color: #FF0080 !important;">/' \
  -e 's/<div class="bank-card">/<div class="bank-card" style="border: 1px solid #00E5FF !important; background-color: #00E5FF !important;">/' \
  -e 's/<div class="sig-block">/<div class="sig-block" style="border: 1px solid #76FF03 !important; background-color: #76FF03 !important;">/' \
  "${BASELINE_BLADE}" > "${BASELINE_MARKER_BLADE}"
echo "✔ Baseline marker template created."

echo "▶ Injecting all 3 markers into current feature copy (single pass)..."
sed \
  -e 's/<div class="totals-card">/<div class="totals-card" style="border: 1px solid #FF0080 !important; background-color: #FF0080 !important;">/' \
  -e 's/<div class="bank-card">/<div class="bank-card" style="border: 1px solid #00E5FF !important; background-color: #00E5FF !important;">/' \
  -e 's/<div class="sig-block">/<div class="sig-block" style="border: 1px solid #76FF03 !important; background-color: #76FF03 !important;">/' \
  "${CURRENT_BLADE}" > "${CURRENT_MARKER_BLADE}"
echo "✔ Current marker template created."

# ─── STEP 3: Render all PDFs via multi-case PHP harness ───────────────────
echo ""
echo "▶ Rendering all cases (standard and marker PDFs) via Laravel Blade + Dompdf..."
RENDER_EXTRA_ARGS=()
if pi_uses_dynamic_layout "${CURR_LAYOUT_VER}" "${LAYOUT_UPGRADE}"; then
  RENDER_EXTRA_ARGS+=("--preserve-case-financials")
fi

php "${REPO_ROOT}/scripts/pi-visual-regression-render.php" \
    --baseline-template="${BASELINE_BLADE}" \
    --current-template="${CURRENT_BLADE}" \
    --baseline-marker-template="${BASELINE_MARKER_BLADE}" \
    --current-marker-template="${CURRENT_MARKER_BLADE}" \
    --output-dir="${OUTPUT_DIR}" \
    --case=all \
    "${RENDER_EXTRA_ARGS[@]}"

# ─── STEP 4: Rasterize all PDFs at 150 DPI ───────────────────────────────
echo ""
echo "▶ Rasterizing all PDFs at 150 DPI..."

rasterize_pdf() {
  local pdf_path="$1"
  local out_prefix="$2"
  if [ ! -f "${pdf_path}" ]; then
    return 0
  fi
  pdftoppm -r 150 -png "${pdf_path}" "${out_prefix}-raw"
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

# Rasterize root-level files (Case A canonical)
rasterize_pdf "${OUTPUT_DIR}/baseline-proforma-invoice.pdf" "${OUTPUT_DIR}/baseline"
rasterize_pdf "${OUTPUT_DIR}/current-proforma-invoice.pdf"  "${OUTPUT_DIR}/current"
rasterize_pdf "${OUTPUT_DIR}/baseline-marker.pdf"           "${OUTPUT_DIR}/baseline-marker"
rasterize_pdf "${OUTPUT_DIR}/current-marker.pdf"            "${OUTPUT_DIR}/current-marker"

# Rasterize each sub-case directory
for case_dir in "${OUTPUT_DIR}"/case_*; do
  if [ -d "${case_dir}" ]; then
    case_name="$(basename "${case_dir}")"
    echo "  Rasterizing ${case_name}..."
    rasterize_pdf "${case_dir}/baseline-proforma-invoice.pdf" "${case_dir}/baseline"
    rasterize_pdf "${case_dir}/current-proforma-invoice.pdf"  "${case_dir}/current"
    rasterize_pdf "${case_dir}/baseline-marker.pdf"           "${case_dir}/baseline-marker"
    rasterize_pdf "${case_dir}/current-marker.pdf"            "${case_dir}/current-marker"
  fi
done

# ─── STEP 5: Run Multi-Case Pixel & Multi-Marker Comparison ──────────────
echo ""
echo "▶ Running pixel & multi-marker comparison across all cases..."
COMPARE_EXIT=0
EXTRA_COMPARE_ARGS=()
if pi_uses_dynamic_layout "${CURR_LAYOUT_VER}" "${LAYOUT_UPGRADE}"; then
  EXTRA_COMPARE_ARGS+=(
    "--canonical-card-height=262"
    "--dynamic-card-height"
  )
fi

python3 "${REPO_ROOT}/scripts/pi-visual-regression-compare.py" \
    --output-dir="${OUTPUT_DIR}" \
    --pr-number="${PR_NUMBER}" \
    --base-sha="${BASE_SHA}" \
    --feature-sha="${FEATURE_SHA}" \
    --pr-head-sha="${FEATURE_SHA}" \
    --rendered-tree-sha="${RENDERED_TREE_SHA}" \
    --dpi=150 \
    --tolerance=10 \
    --max-changed-pixels-pct=0.1 \
    "${EXTRA_COMPARE_ARGS[@]}" || COMPARE_EXIT=$?

if [ ${COMPARE_EXIT} -ne 0 ]; then
  echo "✖ Visual regression comparator reported failure (exit code ${COMPARE_EXIT})."
  if [ ! -f "${OUTPUT_DIR}/visual-regression-report.json" ]; then
    cat <<EOF > "${OUTPUT_DIR}/visual-regression-report.json"
{
  "result": "FAIL",
  "classification": "PI-VISUAL-REGRESSION-FAILED",
  "error": "Comparator terminated with non-zero exit code ${COMPARE_EXIT} before generating full report."
}
EOF
  fi
fi

echo ""
echo "Visual regression artifacts generated:"
ls -lh "${OUTPUT_DIR}/" 2>/dev/null || true

exit ${COMPARE_EXIT}
