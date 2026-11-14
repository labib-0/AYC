#!/usr/bin/env python3
"""
Proforma Invoice PDF Multi-Case & Multi-Marker Visual Regression Comparator

Performs pixel-level comparison between baseline and current renders across 4 cases.
Uses 3 independent colour markers to measure layout coordinates and verify downstream stability:
  1. .totals-card:  #FF0080 (RGB: 255, 0, 128) - Permitted change region
  2. .bank-card:    #00E5FF (RGB: 0, 229, 255) - Downstream anchor (tolerance ±2 px)
  3. .sig-block:    #76FF03 (RGB: 118, 255, 3) - Signatory anchor (tolerance ±2 px)

Requirements:
  - Exactly one baseline PDF, one current PDF, one baseline PNG, one current PNG, and marker PNGs per case
  - Page dimensions must match exactly (1241x1754 px at 150 DPI) without resizing
  - All 6 required markers (baseline/current for totals, bank, signatory) must be detected
  - Bank card top Y shift <= 2 px from canonical baseline
  - Bank card left X shift <= 2 px from canonical baseline
  - Signatory top Y shift <= 2 px from canonical baseline
  - Signatory left X shift <= 2 px from canonical baseline
  - Total card height <= 144 ± 2 px across all cases
  - Outside totals-card changed pixels <= 0.1% across ALL four cases
  - Zero downstream displacement across all cases

Returns:
    Exit code 0: ALL cases passed
    Exit code 1: ANY case failed
"""

import os
import sys
import json
import argparse
import glob
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageDraw
    import numpy as np
except ImportError:
    print("ERROR: Pillow and numpy are required. Install: pip install Pillow numpy")
    sys.exit(1)


MARKER_TOTALS    = (255, 0, 128)  # #FF0080
MARKER_BANK      = (0, 229, 255)  # #00E5FF
MARKER_SIGNATORY = (118, 255, 3)  # #76FF03

CANONICAL_CARD_HEIGHT = 144
CANONICAL_PAGE_WIDTH  = 1241
CANONICAL_PAGE_HEIGHT = 1754


def parse_args(args_list=None):
    p = argparse.ArgumentParser()
    p.add_argument("--output-dir", required=True)
    p.add_argument("--pr-number", default="unknown")
    p.add_argument("--base-sha", default="unknown")
    p.add_argument("--feature-sha", default="unknown")
    p.add_argument("--pr-head-sha", default="unknown")
    p.add_argument("--rendered-tree-sha", default="unknown")
    p.add_argument("--dpi", type=int, default=150)
    p.add_argument("--tolerance", type=int, default=10,
                   help="Max pixel channel difference for anti-aliasing (default 10)")
    p.add_argument("--max-changed-pixels-pct", type=float, default=0.1,
                   help="Maximum allowed changed pixel percentage outside totals-card (default 0.1%%)")
    p.add_argument("--canonical-card-height", type=int, default=None,
                   help="Canonical totals-card height in pixels (e.g. 262 for v13.0)")
    p.add_argument("--dynamic-card-height", action="store_true", default=False,
                   help="Allow dynamic card height across sub-cases without fixed 144px constraint")
    if args_list is not None:
        return p.parse_args(args_list)
    return p.parse_args()


def load_pngs(directory, prefix):
    """Load all pages for a render prefix as sorted PNG paths."""
    pattern1 = os.path.join(directory, f"{prefix}-page-*.png")
    pages = sorted(glob.glob(pattern1))
    if not pages:
        pattern2 = os.path.join(directory, f"{prefix}*.png")
        pages = sorted([p for p in glob.glob(pattern2) if not "-raw" in p and not "-card-" in p])
    return pages


def find_marker_bbox(img_array, marker_color, tolerance=40, pad=4):
    """
    Locate the bounding box of an injected colour marker.
    Returns (x1, y1, x2, y2) in pixel coordinates, or None if not found.
    """
    r, g, b = marker_color
    mask = (
        (np.abs(img_array[:, :, 0].astype(int) - r) <= tolerance) &
        (np.abs(img_array[:, :, 1].astype(int) - g) <= tolerance) &
        (np.abs(img_array[:, :, 2].astype(int) - b) <= tolerance)
    )
    rows = np.any(mask, axis=1)
    cols = np.any(mask, axis=0)
    if not rows.any():
        return None
    y1, y2 = np.where(rows)[0][[0, -1]]
    x1, x2 = np.where(cols)[0][[0, -1]]
    return (max(0, int(x1) - pad), max(0, int(y1) - pad),
            int(x2) + pad, int(y2) + pad)


def compare_case(case_dir, case_name, tolerance, max_pct, canonical_baseline=None,
                 canonical_card_height=None, dynamic_card_height=False):
    """
    Evaluate a case directory with strict multi-marker, dimension, and pixel-difference validation.
    If canonical_baseline is provided, compares layout against canonical baseline coordinates.
    All cases independently enforce the outside-card pixel threshold <= max_pct.
    """
    baseline_marker_pages = load_pngs(case_dir, "baseline-marker")
    current_marker_pages  = load_pngs(case_dir, "current-marker")
    baseline_pages        = load_pngs(case_dir, "baseline")
    current_pages         = load_pngs(case_dir, "current")

    # Step 5: Strengthen image and PDF validation
    # Exactly one baseline PNG and one current PNG required
    if len(current_pages) != 1:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Invalid current page count in {case_dir}: expected 1, found {len(current_pages)}",
        }
    if len(baseline_pages) != 1:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Invalid baseline page count in {case_dir}: expected 1, found {len(baseline_pages)}",
        }
    if len(current_marker_pages) != 1:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Invalid current marker page count in {case_dir}: expected 1, found {len(current_marker_pages)}",
        }
    if len(baseline_marker_pages) != 1:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Invalid baseline marker page count in {case_dir}: expected 1, found {len(baseline_marker_pages)}",
        }

    # Verify PDFs exist
    base_pdf = os.path.join(case_dir, "baseline-proforma-invoice.pdf")
    curr_pdf = os.path.join(case_dir, "current-proforma-invoice.pdf")
    if not os.path.exists(curr_pdf):
        return {
            "case": case_name,
            "passed": False,
            "error": f"Missing current PDF in {case_dir}: {curr_pdf}",
        }
    if not os.path.exists(base_pdf):
        return {
            "case": case_name,
            "passed": False,
            "error": f"Missing baseline PDF in {case_dir}: {base_pdf}",
        }

    current_img = Image.open(current_pages[0]).convert("RGB")
    cw, ch = current_img.size

    baseline_img = Image.open(baseline_pages[0]).convert("RGB")
    bw, bh = baseline_img.size

    # Direct dimension equality check without resizing
    if bw != cw or bh != ch:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Baseline/current page dimension mismatch: baseline={bw}x{bh}, current={cw}x{ch}",
            "dimensions": f"{cw}x{ch}",
            "dimensions_match": False,
        }

    # Verify standard DPI dimensions
    if cw != CANONICAL_PAGE_WIDTH or ch != CANONICAL_PAGE_HEIGHT:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Page dimensions {cw}x{ch} do not match canonical A4 at 150 DPI ({CANONICAL_PAGE_WIDTH}x{CANONICAL_PAGE_HEIGHT})",
            "dimensions": f"{cw}x{ch}",
            "dimensions_match": False,
        }

    # Verify marker renders have exact same dimensions as unmarked renders
    cm_img = Image.open(current_marker_pages[0]).convert("RGB")
    cmw, cmh = cm_img.size
    bm_img = Image.open(baseline_marker_pages[0]).convert("RGB")
    bmw, bmh = bm_img.size
    if cmw != cw or cmh != ch or bmw != bw or bmh != bh:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Marker render dimension mismatch with document renders: current_marker={cmw}x{cmh}, baseline_marker={bmw}x{bmh}, document={cw}x{ch}",
            "dimensions": f"{cw}x{ch}",
            "dimensions_match": False,
        }

    current_arr = np.array(current_img, dtype=np.int16)
    cm_arr      = np.array(cm_img, dtype=np.uint8)
    baseline_arr = np.array(baseline_img, dtype=np.int16)
    bm_arr       = np.array(bm_img, dtype=np.uint8)

    # Step 3: Multi-marker detection on current & baseline
    curr_totals_bbox = find_marker_bbox(cm_arr, MARKER_TOTALS, pad=4)
    curr_bank_bbox   = find_marker_bbox(cm_arr, MARKER_BANK, pad=2)
    curr_sig_bbox    = find_marker_bbox(cm_arr, MARKER_SIGNATORY, pad=2)

    base_totals_bbox = find_marker_bbox(bm_arr, MARKER_TOTALS, pad=4)
    base_bank_bbox   = find_marker_bbox(bm_arr, MARKER_BANK, pad=2)
    base_sig_bbox    = find_marker_bbox(bm_arr, MARKER_SIGNATORY, pad=2)

    # Mandatory marker validation: fail if ANY of the 6 markers is missing or malformed
    marker_checks = [
        ("current_totals_marker", curr_totals_bbox),
        ("baseline_totals_marker", base_totals_bbox),
        ("current_bank_marker", curr_bank_bbox),
        ("baseline_bank_marker", base_bank_bbox),
        ("current_signatory_marker", curr_sig_bbox),
        ("baseline_signatory_marker", base_sig_bbox),
    ]
    for mname, mbbox in marker_checks:
        if mbbox is None:
            return {
                "case": case_name,
                "passed": False,
                "error": f"Missing required marker: {mname}",
                "markers": {
                    "current_totals_bbox":  list(curr_totals_bbox) if curr_totals_bbox else None,
                    "baseline_totals_bbox": list(base_totals_bbox) if base_totals_bbox else None,
                    "current_bank_bbox":    list(curr_bank_bbox) if curr_bank_bbox else None,
                    "baseline_bank_bbox":   list(base_bank_bbox) if base_bank_bbox else None,
                    "reference_bank_bbox":  None,
                    "current_sig_bbox":     list(curr_sig_bbox) if curr_sig_bbox else None,
                    "baseline_sig_bbox":    list(base_sig_bbox) if base_sig_bbox else None,
                    "reference_sig_bbox":   None,
                },
            }
        x1, y1, x2, y2 = mbbox
        if not (0 <= x1 < x2 <= cw and 0 <= y1 < y2 <= ch):
            return {
                "case": case_name,
                "passed": False,
                "error": f"Malformed marker bounds for {mname}: {mbbox} outside page (0, 0, {cw}, {ch})",
            }

    # Step 2 & 4: Downstream layout stability against both fixture baseline and canonical reference
    if canonical_baseline is not None:
        canon_bank_bbox = canonical_baseline.get("bank_bbox")
        canon_sig_bbox  = canonical_baseline.get("sig_bbox")
        if canon_bank_bbox is None or len(canon_bank_bbox) != 4:
            return {
                "case": case_name,
                "passed": False,
                "error": f"Invalid or missing canonical reference bank_bbox: {canon_bank_bbox}",
            }
        if canon_sig_bbox is None or len(canon_sig_bbox) != 4:
            return {
                "case": case_name,
                "passed": False,
                "error": f"Invalid or missing canonical reference sig_bbox: {canon_sig_bbox}",
            }
    else:
        # Canonical root baseline: reference coordinates are its own baseline coordinates
        canon_bank_bbox = base_bank_bbox
        canon_sig_bbox  = base_sig_bbox

    ref_card_h = canonical_card_height if canonical_card_height is not None else CANONICAL_CARD_HEIGHT

    # Measure shift against the fixture's OWN baseline (Part A1 requirement)
    fixture_bank_top_y_shift  = int(curr_bank_bbox[1] - base_bank_bbox[1])
    fixture_bank_left_x_shift = int(curr_bank_bbox[0] - base_bank_bbox[0])
    fixture_sig_top_y_shift   = int(curr_sig_bbox[1] - base_sig_bbox[1])
    fixture_sig_left_x_shift  = int(curr_sig_bbox[0] - base_sig_bbox[0])

    # Measure shift against canonical Case A baseline
    canon_bank_top_y_shift  = int(curr_bank_bbox[1] - canon_bank_bbox[1])
    canon_bank_left_x_shift = int(curr_bank_bbox[0] - canon_bank_bbox[0])
    canon_sig_top_y_shift   = int(curr_sig_bbox[1] - canon_sig_bbox[1])
    canon_sig_left_x_shift  = int(curr_sig_bbox[0] - canon_sig_bbox[0])

    curr_card_height  = int(curr_totals_bbox[3] - curr_totals_bbox[1])
    base_card_height  = int(base_totals_bbox[3] - base_totals_bbox[1])
    card_height_delta = int(curr_card_height - base_card_height)

    if dynamic_card_height:
        # In dynamic card height mode (v13+ without fixed 58.1pt):
        # 1. Shifts against fixture's OWN baseline must be <= 2 px
        bank_shift_passed = bool(abs(fixture_bank_top_y_shift) <= 2 and abs(fixture_bank_left_x_shift) <= 2)
        sig_shift_passed  = bool(abs(fixture_sig_top_y_shift) <= 2 and abs(fixture_sig_left_x_shift) <= 2)
        # 2. Card height must match its own baseline
        if canonical_baseline is None:
            canon_card_height_delta = int(curr_card_height - ref_card_h)
            card_height_passed = bool(abs(card_height_delta) <= 2 and abs(canon_card_height_delta) <= 4)
        else:
            canon_card_height_delta = 0
            card_height_passed = bool(abs(card_height_delta) <= 2)
        # 3. Ensure signatory block does not push onto page 2
        page_overflow_passed = bool(curr_sig_bbox[3] < ch - 30)
    else:
        # Both fixture-relative and canonical-relative shifts must be within ±2 px
        bank_shift_passed = bool(
            abs(fixture_bank_top_y_shift) <= 2 and abs(fixture_bank_left_x_shift) <= 2 and
            abs(canon_bank_top_y_shift) <= 2 and abs(canon_bank_left_x_shift) <= 2
        )
        sig_shift_passed = bool(
            abs(fixture_sig_top_y_shift) <= 2 and abs(fixture_sig_left_x_shift) <= 2 and
            abs(canon_sig_top_y_shift) <= 2 and abs(canon_sig_left_x_shift) <= 2
        )
        canon_card_height_delta = int(curr_card_height - ref_card_h)
        card_height_passed      = bool(
            abs(card_height_delta) <= 2 and
            abs(canon_card_height_delta) <= 2 and
            (ref_card_h - 2) <= curr_card_height <= (ref_card_h + 2)
        )
        page_overflow_passed = True

    # Step 6: Outside-card pixel comparison (enforced across all four cases)
    mask = np.zeros((ch, cw), dtype=bool)
    bx1, by1, bx2, by2 = base_totals_bbox
    mask[by1:by2+1, bx1:bx2+1] = True
    cx1, cy1, cx2, cy2 = curr_totals_bbox
    mask[cy1:cy2+1, cx1:cx2+1] = True

    diff_arr = np.abs(baseline_arr - current_arr)
    pixel_changed = np.max(diff_arr, axis=2) > tolerance
    outside_mask_changed = pixel_changed & ~mask

    total_pixels        = cw * ch
    masked_pixels       = int(np.sum(mask))
    outside_total       = total_pixels - masked_pixels
    outside_changed     = int(np.sum(outside_mask_changed))
    outside_changed_pct = float(outside_changed / outside_total * 100.0) if outside_total > 0 else 0.0

    card_top_y = min(base_totals_bbox[1], curr_totals_bbox[1])
    above_mask = np.zeros((ch, cw), dtype=bool)
    above_mask[:card_top_y, :] = True
    above_changed = int(np.sum(outside_mask_changed & above_mask))
    below_changed = int(np.sum(outside_mask_changed & ~above_mask))

    # All cases must independently pass the changed-pixel threshold
    pixel_pct_passed = bool(outside_changed_pct <= max_pct)

    # Diff image
    diff_rgb = np.zeros((ch, cw, 3), dtype=np.uint8)
    diff_rgb[:, :] = [240, 240, 240]
    diff_rgb[outside_mask_changed] = [255, 0, 0]
    diff_rgb[mask & (np.max(diff_arr, axis=2) > tolerance)] = [100, 100, 255]

    diff_img = Image.fromarray(diff_rgb)
    draw = ImageDraw.Draw(diff_img)
    draw.rectangle(base_totals_bbox, outline=(0, 0, 255), width=2)
    draw.rectangle(curr_totals_bbox, outline=(255, 0, 128), width=2)
    draw.rectangle(canon_bank_bbox, outline=(0, 229, 255), width=2)
    draw.rectangle(canon_sig_bbox, outline=(118, 255, 3), width=2)

    diff_path = os.path.join(case_dir, "diff-page-01.png")
    diff_img.save(diff_path)

    # Save crops
    crop_c = current_img.crop(curr_totals_bbox)
    crop_c.save(os.path.join(case_dir, "current-totals-card-p01.png"))
    crop_b = baseline_img.crop(base_totals_bbox)
    crop_b.save(os.path.join(case_dir, "baseline-totals-card-p01.png"))

    overall_passed = bool(bank_shift_passed and sig_shift_passed and card_height_passed and pixel_pct_passed and page_overflow_passed)

    return {
        "case": case_name,
        "passed": bool(overall_passed),
        "dimensions_match": True,
        "dimensions": f"{cw}x{ch}",
        "markers": {
            "current_totals_bbox":  list(curr_totals_bbox),
            "baseline_totals_bbox": list(base_totals_bbox),
            "current_bank_bbox":    list(curr_bank_bbox),
            "baseline_bank_bbox":   list(base_bank_bbox),
            "reference_bank_bbox":  list(canon_bank_bbox),
            "current_sig_bbox":     list(curr_sig_bbox),
            "baseline_sig_bbox":    list(base_sig_bbox),
            "reference_sig_bbox":   list(canon_sig_bbox),
        },
        "metrics": {
            "current_card_height_px":   int(curr_card_height),
            "baseline_card_height_px":  int(base_card_height),
            "reference_card_height_px": int(ref_card_h),
            "card_height_delta_px":     int(card_height_delta),
            "card_height_stable":       bool(card_height_passed),
            "bank_top_y_shift_px":      int(fixture_bank_top_y_shift),
            "bank_left_x_shift_px":     int(fixture_bank_left_x_shift),
            "bank_position_stable":     bool(bank_shift_passed),
            "signatory_top_y_shift_px":  int(fixture_sig_top_y_shift),
            "signatory_left_x_shift_px": int(fixture_sig_left_x_shift),
            "signatory_position_stable": bool(sig_shift_passed),
            "canonical_bank_shift_y_px": int(canon_bank_top_y_shift),
            "canonical_sig_shift_y_px":  int(canon_sig_top_y_shift),
            "outside_changed_pixels":   int(outside_changed),
            "outside_changed_pct":      round(outside_changed_pct, 6),
            "above_card_changed_pixels": int(above_changed),
            "below_card_changed_pixels": int(below_changed),
            "threshold_pct":            float(max_pct),
        },
        "diff_image": diff_path,
    }


def main():
    args = parse_args()
    output_dir = args.output_dir

    print("=" * 65)
    print(" Proforma Invoice Multi-Case Visual Regression Comparator")
    print("=" * 65)
    print(f" Output Dir:       {output_dir}")
    print(f" PR Base SHA:      {args.base_sha}")
    print(f" PR Head SHA:      {args.pr_head_sha if args.pr_head_sha != 'unknown' else args.feature_sha}")
    print(f" Rendered SHA:     {args.rendered_tree_sha}")
    print(f" DPI:              {args.dpi}")
    print(f" Tolerance:        {args.tolerance}")
    print(f" Max Changed %:    {args.max_changed_pixels_pct}%")
    print()

    # First, evaluate Canonical Case A (root level) to establish reference baseline coordinates
    print("▶ Evaluating Canonical Case A (root level)...")
    root_res = compare_case(
        output_dir, "canonical_case_a", args.tolerance, args.max_changed_pixels_pct,
        canonical_card_height=args.canonical_card_height,
        dynamic_card_height=args.dynamic_card_height,
    )
    root_status = "PASS" if root_res.get("passed") else "FAIL"
    rm = root_res.get("metrics", {})
    print(f"  Result: {root_status}")
    if root_res.get("error"):
        print(f"  Error: {root_res.get('error')}")
    print(f"  Totals Card Height:         {rm.get('current_card_height_px', 'N/A')} px (delta: {rm.get('card_height_delta_px', 'N/A')} px, stable: {rm.get('card_height_stable')})")
    print(f"  Bank Card Top Y Shift:      {rm.get('bank_top_y_shift_px', 'N/A')} px (stable: {rm.get('bank_position_stable')})")
    print(f"  Signatory Top Y Shift:      {rm.get('signatory_top_y_shift_px', 'N/A')} px (stable: {rm.get('signatory_position_stable')})")
    print(f"  Outside Changed Pixels:     {rm.get('outside_changed_pixels', 'N/A')} ({rm.get('outside_changed_pct', 'N/A')}%)")
    print()

    # Step 2: Canonical baseline coordinates resolution with explicit assertions
    base_bank = root_res.get("markers", {}).get("baseline_bank_bbox") or root_res.get("markers", {}).get("reference_bank_bbox")
    base_sig  = root_res.get("markers", {}).get("baseline_sig_bbox") or root_res.get("markers", {}).get("reference_sig_bbox")

    if not base_bank or len(base_bank) != 4:
        print(f"❌ FATAL: Canonical baseline bank bbox missing or invalid: {base_bank}")
        sys.exit(1)
    if not base_sig or len(base_sig) != 4:
        print(f"❌ FATAL: Canonical baseline sig bbox missing or invalid: {base_sig}")
        sys.exit(1)

    canonical_ref = {
        "bank_bbox": list(base_bank),
        "sig_bbox":  list(base_sig),
    }

    all_cases_passed = bool(root_res.get("passed"))
    case_results = []

    # Discover and evaluate sub-cases (case_a, case_b, case_c, case_d)
    case_dirs = sorted(glob.glob(os.path.join(output_dir, "case_*")))
    for cdir in case_dirs:
        cname = os.path.basename(cdir)
        print(f"▶ Evaluating {cname}...")
        res = compare_case(
            cdir, cname, args.tolerance, args.max_changed_pixels_pct,
            canonical_baseline=canonical_ref,
            canonical_card_height=args.canonical_card_height,
            dynamic_card_height=args.dynamic_card_height,
        )
        case_results.append(res)
        status = "PASS" if res.get("passed") else "FAIL"
        m = res.get("metrics", {})
        print(f"  Result: {status}")
        if res.get("error"):
            print(f"  Error: {res.get('error')}")
        print(f"  Totals Card Height:         {m.get('current_card_height_px', 'N/A')} px (delta: {m.get('card_height_delta_px', 'N/A')} px, stable: {m.get('card_height_stable')})")
        print(f"  Bank Card Top Y Shift:      {m.get('bank_top_y_shift_px', 'N/A')} px (stable: {m.get('bank_position_stable')})")
        print(f"  Signatory Top Y Shift:      {m.get('signatory_top_y_shift_px', 'N/A')} px (stable: {m.get('signatory_position_stable')})")
        print(f"  Outside Changed Pixels:     {m.get('outside_changed_pixels', 'N/A')} ({m.get('outside_changed_pct', 'N/A')}%)")
        print()
        if not res.get("passed"):
            all_cases_passed = False

    overall_result = "PASS" if all_cases_passed else "FAIL"
    classification = "PI-VISUAL-REGRESSION-VERIFIED" if all_cases_passed else "PI-VISUAL-REGRESSION-FAILED"

    report = {
        "result":                  overall_result,
        "classification":          classification,
        "pr_number":               args.pr_number,
        "pr_base_sha":             args.base_sha,
        "pr_head_sha":             args.pr_head_sha if args.pr_head_sha != "unknown" else args.feature_sha,
        "rendered_tree_sha":       args.rendered_tree_sha,
        "feature_sha":             args.feature_sha,
        "dpi":                     args.dpi,
        "tolerance":               args.tolerance,
        "threshold_pct":           args.max_changed_pixels_pct,
        "canonical_root_result":   root_res,
        "cases":                   case_results,
    }

    def json_default(obj):
        if isinstance(obj, (np.bool_, bool)):
            return bool(obj)
        if isinstance(obj, (np.integer, int)):
            return int(obj)
        if isinstance(obj, (np.floating, float)):
            return float(obj)
        if isinstance(obj, np.ndarray):
            return obj.tolist()
        return str(obj)

    report_path = os.path.join(output_dir, "visual-regression-report.json")
    with open(report_path, "w") as f:
        json.dump(report, f, indent=2, default=json_default)

    print("=" * 65)
    print(f"FINAL RESULT:     {overall_result}")
    print(f"CLASSIFICATION:   {classification}")
    print(f"Report:           {report_path}")
    print("=" * 65)

    sys.exit(0 if all_cases_passed else 1)


if __name__ == "__main__":
    main()
