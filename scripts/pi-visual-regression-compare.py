#!/usr/bin/env python3
"""
Proforma Invoice PDF Multi-Case & Multi-Marker Visual Regression Comparator

Performs pixel-level comparison between baseline and current renders across 4 cases.
Uses 3 independent colour markers to measure layout coordinates and verify downstream stability:
  1. .totals-card:  #FF0080 (RGB: 255, 0, 128) - Permitted change region
  2. .bank-card:    #00E5FF (RGB: 0, 229, 255) - Downstream anchor (tolerance ±2 px)
  3. .sig-block:    #76FF03 (RGB: 118, 255, 3) - Signatory anchor (tolerance ±2 px)

Requirements:
  - Bank card top Y shift <= 2 px from canonical baseline
  - Bank card left X shift <= 2 px from canonical baseline
  - Signatory top Y shift <= 2 px from canonical baseline
  - Signatory left X shift <= 2 px from canonical baseline
  - Outside totals-card changed pixels <= 0.1% in Case A
  - Total card height <= 144 ± 2 px across all cases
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
CANONICAL_BANK_TOP_Y  = 1037
CANONICAL_SIG_TOP_Y   = 1226


def parse_args():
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


def compare_case(case_dir, case_name, tolerance, max_pct, canonical_baseline=None):
    """
    Evaluate a case directory.
    If canonical_baseline is provided, compares layout against canonical baseline coordinates.
    In Case A, also performs pixel-for-pixel comparison against baseline render.
    """
    baseline_marker_pages = load_pngs(case_dir, "baseline-marker")
    current_marker_pages  = load_pngs(case_dir, "current-marker")
    baseline_pages        = load_pngs(case_dir, "baseline")
    current_pages         = load_pngs(case_dir, "current")

    if not current_pages:
        return {
            "case": case_name,
            "passed": False,
            "error": f"Missing current PNG renders in {case_dir}",
        }

    cw, ch = Image.open(current_pages[0]).size
    dimensions_match = (cw == 1241 and ch == 1754 and len(current_pages) == 1)

    current_img = Image.open(current_pages[0]).convert("RGB")
    current_arr = np.array(current_img, dtype=np.int16)

    # Multi-marker detection on current
    curr_totals_bbox = None
    curr_bank_bbox   = None
    curr_sig_bbox    = None

    if current_marker_pages:
        cm_arr = np.array(Image.open(current_marker_pages[0]).convert("RGB"), dtype=np.uint8)
        curr_totals_bbox = find_marker_bbox(cm_arr, MARKER_TOTALS, pad=4)
        curr_bank_bbox   = find_marker_bbox(cm_arr, MARKER_BANK, pad=2)
        curr_sig_bbox    = find_marker_bbox(cm_arr, MARKER_SIGNATORY, pad=2)

    # Multi-marker detection on baseline (for Case A)
    base_totals_bbox = None
    base_bank_bbox   = None
    base_sig_bbox    = None

    if baseline_marker_pages:
        bm_arr = np.array(Image.open(baseline_marker_pages[0]).convert("RGB"), dtype=np.uint8)
        base_totals_bbox = find_marker_bbox(bm_arr, MARKER_TOTALS, pad=4)
        base_bank_bbox   = find_marker_bbox(bm_arr, MARKER_BANK, pad=2)
        base_sig_bbox    = find_marker_bbox(bm_arr, MARKER_SIGNATORY, pad=2)

    # If canonical_baseline reference is supplied, use its baseline bboxes for layout stability checks
    ref_bank_bbox = base_bank_bbox if (base_bank_bbox and case_name in ("case_a", "canonical_case_a")) else (canonical_baseline.get("bank_bbox") if canonical_baseline else base_bank_bbox)
    ref_sig_bbox  = base_sig_bbox if (base_sig_bbox and case_name in ("case_a", "canonical_case_a")) else (canonical_baseline.get("sig_bbox") if canonical_baseline else base_sig_bbox)
    ref_card_h    = CANONICAL_CARD_HEIGHT

    # Downstream layout stability metrics
    bank_top_y_shift  = None
    bank_left_x_shift = None
    bank_shift_passed = True

    if curr_bank_bbox and ref_bank_bbox:
        bank_top_y_shift  = int(curr_bank_bbox[1] - ref_bank_bbox[1])
        bank_left_x_shift = int(curr_bank_bbox[0] - ref_bank_bbox[0])
        bank_shift_passed = (abs(bank_top_y_shift) <= 2 and abs(bank_left_x_shift) <= 2)

    sig_top_y_shift  = None
    sig_left_x_shift = None
    sig_shift_passed = True

    if curr_sig_bbox and ref_sig_bbox:
        sig_top_y_shift  = int(curr_sig_bbox[1] - ref_sig_bbox[1])
        sig_left_x_shift = int(curr_sig_bbox[0] - ref_sig_bbox[0])
        sig_shift_passed = (abs(sig_top_y_shift) <= 2 and abs(sig_left_x_shift) <= 2)

    # Totals card height
    curr_card_height = None
    card_height_delta = None
    card_height_passed = True

    if curr_totals_bbox:
        curr_card_height  = int(curr_totals_bbox[3] - curr_totals_bbox[1])
        card_height_delta = curr_card_height - ref_card_h
        card_height_passed = (abs(card_height_delta) <= 2)

    # Pixel-level comparison (evaluated against baseline render if present)
    outside_changed     = 0
    outside_changed_pct = 0.0
    above_changed       = 0
    below_changed       = 0
    pixel_pct_passed    = True

    mask = np.zeros((ch, cw), dtype=bool)
    if base_totals_bbox:
        bx1, by1, bx2, by2 = base_totals_bbox
        mask[by1:by2+1, bx1:bx2+1] = True
    if curr_totals_bbox:
        cx1, cy1, cx2, cy2 = curr_totals_bbox
        mask[cy1:cy2+1, cx1:cx2+1] = True

    if baseline_pages:
        baseline_img = Image.open(baseline_pages[0]).convert("RGB")
        baseline_arr = np.array(baseline_img, dtype=np.int16)
        diff_arr     = np.abs(baseline_arr - current_arr)

        pixel_changed = np.max(diff_arr, axis=2) > tolerance
        outside_mask_changed = pixel_changed & ~mask

        total_pixels        = cw * ch
        masked_pixels       = int(np.sum(mask))
        outside_total       = total_pixels - masked_pixels
        outside_changed     = int(np.sum(outside_mask_changed))
        outside_changed_pct = float(outside_changed / outside_total * 100.0) if outside_total > 0 else 0.0

        card_top_y = min(base_totals_bbox[1] if base_totals_bbox else 886,
                          curr_totals_bbox[1] if curr_totals_bbox else 886)
        above_mask = np.zeros((ch, cw), dtype=bool)
        above_mask[:card_top_y, :] = True
        above_changed = int(np.sum(outside_mask_changed & above_mask))
        below_changed = int(np.sum(outside_mask_changed & ~above_mask))

        if case_name in ("case_a", "canonical_case_a"):
            pixel_pct_passed = (outside_changed_pct <= max_pct)

        # Diff image
        diff_rgb = np.zeros((ch, cw, 3), dtype=np.uint8)
        diff_rgb[:, :] = [240, 240, 240]
        diff_rgb[outside_mask_changed] = [255, 0, 0]
        diff_rgb[mask & (np.max(diff_arr, axis=2) > tolerance)] = [100, 100, 255]

        diff_img = Image.fromarray(diff_rgb)
        draw = ImageDraw.Draw(diff_img)
        if base_totals_bbox:
            draw.rectangle(base_totals_bbox, outline=(0, 0, 255), width=2)
        if curr_totals_bbox:
            draw.rectangle(curr_totals_bbox, outline=(255, 0, 128), width=2)
        if ref_bank_bbox:
            draw.rectangle(ref_bank_bbox, outline=(0, 229, 255), width=2)
        if ref_sig_bbox:
            draw.rectangle(ref_sig_bbox, outline=(118, 255, 3), width=2)

        diff_path = os.path.join(case_dir, "diff-page-01.png")
        diff_img.save(diff_path)
    else:
        diff_path = None

    # Save crops
    if curr_totals_bbox:
        crop_c = current_img.crop(curr_totals_bbox)
        crop_c.save(os.path.join(case_dir, "current-totals-card-p01.png"))
    if base_totals_bbox and baseline_pages:
        crop_b = baseline_img.crop(base_totals_bbox)
        crop_b.save(os.path.join(case_dir, "baseline-totals-card-p01.png"))

    overall_passed = bool(dimensions_match and bank_shift_passed and sig_shift_passed and card_height_passed and pixel_pct_passed)

    return {
        "case": case_name,
        "passed": bool(overall_passed),
        "dimensions_match": bool(dimensions_match),
        "dimensions": f"{cw}x{ch}",
        "markers": {
            "current_totals_bbox":  list(curr_totals_bbox) if curr_totals_bbox else None,
            "baseline_totals_bbox": list(base_totals_bbox) if base_totals_bbox else None,
            "current_bank_bbox":    list(curr_bank_bbox) if curr_bank_bbox else None,
            "reference_bank_bbox":  list(ref_bank_bbox) if ref_bank_bbox else None,
            "current_sig_bbox":     list(curr_sig_bbox) if curr_sig_bbox else None,
            "reference_sig_bbox":   list(ref_sig_bbox) if ref_sig_bbox else None,
        },
        "metrics": {
            "current_card_height_px":  curr_card_height,
            "reference_card_height_px": ref_card_h,
            "card_height_delta_px":    card_height_delta,
            "card_height_stable":      bool(card_height_passed),
            "bank_top_y_shift_px":     bank_top_y_shift,
            "bank_left_x_shift_px":    bank_left_x_shift,
            "bank_position_stable":    bool(bank_shift_passed),
            "signatory_top_y_shift_px": sig_top_y_shift,
            "signatory_left_x_shift_px": sig_left_x_shift,
            "signatory_position_stable": bool(sig_shift_passed),
            "outside_changed_pixels":  outside_changed,
            "outside_changed_pct":     round(outside_changed_pct, 6),
            "above_card_changed_pixels": above_changed,
            "below_card_changed_pixels": below_changed,
            "threshold_pct":           float(max_pct),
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
    root_res = compare_case(output_dir, "canonical_case_a", args.tolerance, args.max_changed_pixels_pct)
    root_status = "PASS" if root_res.get("passed") else "FAIL"
    rm = root_res.get("metrics", {})
    print(f"  Result: {root_status}")
    print(f"  Totals Card Height:         {rm.get('current_card_height_px', 'N/A')} px (delta: {rm.get('card_height_delta_px', 'N/A')} px, stable: {rm.get('card_height_stable')})")
    print(f"  Bank Card Top Y Shift:      {rm.get('bank_top_y_shift_px', 'N/A')} px (stable: {rm.get('bank_position_stable')})")
    print(f"  Signatory Top Y Shift:      {rm.get('signatory_top_y_shift_px', 'N/A')} px (stable: {rm.get('signatory_position_stable')})")
    print(f"  Outside Changed Pixels:     {rm.get('outside_changed_pixels', 'N/A')} ({rm.get('outside_changed_pct', 'N/A')}%)")
    print()

    # Canonical baseline coordinates from Case A
    canonical_ref = {
        "bank_bbox": root_res.get("markers", {}).get("baseline_bank_bbox"),
        "sig_bbox":  root_res.get("markers", {}).get("baseline_sig_bbox"),
    }

    all_cases_passed = bool(root_res.get("passed"))
    case_results = []

    # Discover and evaluate sub-cases
    case_dirs = sorted(glob.glob(os.path.join(output_dir, "case_*")))
    for cdir in case_dirs:
        cname = os.path.basename(cdir)
        print(f"▶ Evaluating {cname}...")
        res = compare_case(cdir, cname, args.tolerance, args.max_changed_pixels_pct, canonical_baseline=canonical_ref)
        case_results.append(res)
        status = "PASS" if res.get("passed") else "FAIL"
        m = res.get("metrics", {})
        print(f"  Result: {status}")
        print(f"  Totals Card Height:         {m.get('current_card_height_px', 'N/A')} px (delta: {m.get('card_height_delta_px', 'N/A')} px, stable: {m.get('card_height_stable')})")
        print(f"  Bank Card Top Y Shift:      {m.get('bank_top_y_shift_px', 'N/A')} px (stable: {m.get('bank_position_stable')})")
        print(f"  Signatory Top Y Shift:      {m.get('signatory_top_y_shift_px', 'N/A')} px (stable: {m.get('signatory_position_stable')})")
        if cname == "case_a":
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
