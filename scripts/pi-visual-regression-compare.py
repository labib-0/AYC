#!/usr/bin/env python3
"""
Proforma Invoice PDF Visual Regression Comparator

Compares two rasterized PDF pages (baseline vs current) using pixel-level
comparison. Automatically detects the .totals-card region using a coloured
marker injected into test-only copies of both Blade templates, then masks
that region from the diff so only unauthorized changes outside the card are
flagged.

Usage:
    python3 scripts/pi-visual-regression-compare.py \
        --output-dir /tmp/pi-visual-regression \
        --pr-number 30 \
        --base-sha b42119b \
        --feature-sha e8f7e64

Returns:
    Exit code 0: comparison passed (no unauthorized visual changes)
    Exit code 1: comparison failed (unauthorized visual changes detected)
"""

import os
import sys
import json
import argparse
import glob
import subprocess
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageDraw
    import numpy as np
except ImportError:
    print("ERROR: Pillow and numpy are required. Install: pip install Pillow numpy")
    sys.exit(1)


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--output-dir", required=True)
    p.add_argument("--pr-number", default="unknown")
    p.add_argument("--base-sha", default="unknown")
    p.add_argument("--feature-sha", default="unknown")
    p.add_argument("--dpi", type=int, default=150)
    p.add_argument("--tolerance", type=int, default=10,
                   help="Max pixel channel difference to treat as identical (anti-aliasing tolerance)")
    p.add_argument("--max-changed-pixels-pct", type=float, default=0.1,
                   help="Maximum allowed changed pixel percentage outside totals-card (default 0.1%%)")
    return p.parse_args()


def load_pngs(directory, prefix):
    """Load all pages for a render as sorted PNG paths."""
    pattern1 = os.path.join(directory, f"{prefix}-page-*.png")
    pages = sorted(glob.glob(pattern1))
    if not pages:
        pattern2 = os.path.join(directory, f"{prefix}*.png")
        pages = sorted(glob.glob(pattern2))
    return pages


def find_marker_bbox(img_array, marker_color=(255, 0, 128), tolerance=35):
    """
    Locate the bounding box of the injected totals-card marker colour.
    Returns (x1, y1, x2, y2) in pixel coordinates, or None if not found.
    """
    r, g, b = marker_color
    mask = (
        (np.abs(img_array[:, :, 0].astype(int) - r) <= tolerance) &
        (np.abs(img_array[:, :, 1].astype(int) - g) <= tolerance) &
        (np.abs(img_array[:, :, 2].astype(int) - b) <= tolerance)
    )
    # Also check pure magenta (255, 0, 255) if not found
    if not np.any(mask):
        mask = (
            (np.abs(img_array[:, :, 0].astype(int) - 255) <= tolerance) &
            (np.abs(img_array[:, :, 1].astype(int) - 0) <= tolerance) &
            (np.abs(img_array[:, :, 2].astype(int) - 255) <= tolerance)
        )
    rows = np.any(mask, axis=1)
    cols = np.any(mask, axis=0)
    if not rows.any():
        return None
    y1, y2 = np.where(rows)[0][[0, -1]]
    x1, x2 = np.where(cols)[0][[0, -1]]
    # Add a small padding to cover card border pixels
    pad = 4
    return (max(0, int(x1) - pad), max(0, int(y1) - pad),
            int(x2) + pad, int(y2) + pad)


def compare_pages(baseline_path, current_path, output_dir, page_idx, tolerance, max_pct,
                  baseline_marker_bbox=None, current_marker_bbox=None):
    """
    Compare two rasterized PDF pages pixel by pixel.
    Masks out the totals-card region identified by marker bounding boxes.
    Returns a dict with comparison results.
    """
    baseline_img = Image.open(baseline_path).convert("RGB")
    current_img  = Image.open(current_path).convert("RGB")

    bw, bh = baseline_img.size
    cw, ch = current_img.size

    dimensions_match = (bw == cw and bh == ch)

    if not dimensions_match:
        print(f"  WARNING: Page {page_idx+1} dimensions differ: baseline={bw}x{bh} current={cw}x{ch}")
        # Resize current to baseline size for comparison (the diff will be large)
        current_img = current_img.resize((bw, bh), Image.LANCZOS)

    baseline_arr = np.array(baseline_img, dtype=np.int16)
    current_arr  = np.array(current_img, dtype=np.int16)
    diff_arr     = np.abs(baseline_arr - current_arr)

    # Build the mask: pixels inside the totals-card box are excluded from comparison
    mask = np.zeros((bh, bw), dtype=bool)

    # Apply baseline mask (the card position in baseline)
    if baseline_marker_bbox:
        bx1, by1, bx2, by2 = baseline_marker_bbox
        mask[by1:by2+1, bx1:bx2+1] = True

    # Apply current mask (the card position in current — may differ if card grew)
    if current_marker_bbox:
        cx1, cy1, cx2, cy2 = current_marker_bbox
        mask[cy1:cy2+1, cx1:cx2+1] = True

    # A pixel is "changed" if any channel differs beyond tolerance
    pixel_changed = np.max(diff_arr, axis=2) > tolerance

    # Outside-mask changed pixels
    outside_mask_changed = pixel_changed & ~mask

    total_pixels         = bw * bh
    masked_pixels        = int(np.sum(mask))
    outside_total        = total_pixels - masked_pixels
    outside_changed      = int(np.sum(outside_mask_changed))
    outside_changed_pct  = float(outside_changed / outside_total * 100.0) if outside_total > 0 else 0.0
    max_pixel_diff       = int(np.max(diff_arr[~mask])) if np.any(~mask) else 0

    passed = bool(outside_changed_pct <= max_pct)

    # Detect vertical flow shift below totals-card
    card_height_delta = None
    bank_card_shifted = False
    above_card_changed = 0
    below_card_changed = 0

    if baseline_marker_bbox and current_marker_bbox:
        base_h = int(baseline_marker_bbox[3] - baseline_marker_bbox[1])
        curr_h = int(current_marker_bbox[3] - current_marker_bbox[1])
        card_height_delta = curr_h - base_h
        bank_card_shifted = bool(abs(card_height_delta) > 5)

        card_top_y = min(int(baseline_marker_bbox[1]), int(current_marker_bbox[1]))
        above_card_mask = np.zeros((bh, bw), dtype=bool)
        above_card_mask[:card_top_y, :] = True
        above_card_changed = int(np.sum(outside_mask_changed & above_card_mask))
        below_card_changed = int(np.sum(outside_mask_changed & ~above_card_mask))

    # Save diff image (highlight changed pixels in red)
    diff_rgb = np.zeros((bh, bw, 3), dtype=np.uint8)
    # Faint grey background
    diff_rgb[:, :] = [240, 240, 240]
    # Highlight outside-mask changes in bright red
    diff_rgb[outside_mask_changed] = [255, 0, 0]
    # Highlight masked region in blue tint (permitted area)
    diff_rgb[mask & (np.max(diff_arr, axis=2) > tolerance)] = [100, 100, 255]

    diff_img = Image.fromarray(diff_rgb)
    # Draw the mask bounding boxes for reference
    draw = ImageDraw.Draw(diff_img)
    if baseline_marker_bbox:
        bx1, by1, bx2, by2 = baseline_marker_bbox
        draw.rectangle([bx1, by1, bx2, by2], outline=(0, 0, 200), width=2)
    if current_marker_bbox and current_marker_bbox != baseline_marker_bbox:
        cx1, cy1, cx2, cy2 = current_marker_bbox
        draw.rectangle([cx1, cy1, cx2, cy2], outline=(200, 0, 200), width=2)

    diff_path = os.path.join(output_dir, f"diff-page-{page_idx+1:02d}.png")
    diff_img.save(diff_path)

    # Save crops of the totals-card region for visual inspection
    if baseline_marker_bbox:
        bx1, by1, bx2, by2 = baseline_marker_bbox
        crop_b = baseline_img.crop((bx1, by1, bx2+1, by2+1))
        crop_b.save(os.path.join(output_dir, f"baseline-totals-card-p{page_idx+1:02d}.png"))

    if current_marker_bbox:
        cx1, cy1, cx2, cy2 = current_marker_bbox
        crop_c = current_img.crop((cx1, cy1, cx2+1, cy2+1))
        crop_c.save(os.path.join(output_dir, f"current-totals-card-p{page_idx+1:02d}.png"))

    return {
        "page": page_idx + 1,
        "baseline_dimensions": f"{bw}x{bh}",
        "current_dimensions": f"{cw}x{ch}",
        "dimensions_match": bool(dimensions_match),
        "baseline_marker_bbox": [int(x) for x in baseline_marker_bbox] if baseline_marker_bbox else None,
        "current_marker_bbox": [int(x) for x in current_marker_bbox] if current_marker_bbox else None,
        "card_height_delta_px": card_height_delta,
        "bank_card_and_signatory_shifted": bank_card_shifted,
        "total_pixels": int(total_pixels),
        "masked_pixels": int(masked_pixels),
        "outside_mask_total_pixels": int(outside_total),
        "outside_mask_changed_pixels": outside_changed,
        "outside_mask_changed_pct": round(outside_changed_pct, 6),
        "outside_mask_changed_pixels_above_card": above_card_changed,
        "outside_mask_changed_pixels_below_card": below_card_changed,
        "above_card_parity_status": "100% IDENTICAL (0 pixels changed)" if above_card_changed == 0 else f"{above_card_changed} pixels changed",
        "max_pixel_diff_outside_mask": max_pixel_diff,
        "tolerance": int(tolerance),
        "threshold_pct": float(max_pct),
        "passed": bool(passed),
        "diff_image": diff_path,
    }


def main():
    args = parse_args()
    output_dir = args.output_dir

    # Load marker PNG pages (rasterized with the marker colour)
    baseline_marker_pages = load_pngs(output_dir, "baseline-marker")
    current_marker_pages  = load_pngs(output_dir, "current-marker")

    # Load standard render pages for display (without marker)
    baseline_pages = load_pngs(output_dir, "baseline")
    current_pages  = load_pngs(output_dir, "current")

    if not baseline_pages or not current_pages:
        print("ERROR: Could not find rasterized PNG pages in output dir.")
        print(f"  Looked in: {output_dir}")
        print(f"  baseline-page-*.png: {baseline_pages}")
        print(f"  current-page-*.png: {current_pages}")
        sys.exit(1)

    baseline_count = len(baseline_pages)
    current_count  = len(current_pages)
    page_count_match = (baseline_count == current_count)

    print(f"Baseline pages: {baseline_count}")
    print(f"Current pages:  {current_count}")
    if not page_count_match:
        print(f"WARNING: Page count mismatch!")

    max_pages = max(baseline_count, current_count)
    page_results = []
    all_passed = page_count_match

    for i in range(max_pages):
        if i >= baseline_count:
            print(f"  Page {i+1}: MISSING in baseline — FAIL")
            all_passed = False
            continue
        if i >= current_count:
            print(f"  Page {i+1}: MISSING in current — FAIL")
            all_passed = False
            continue

        print(f"\n  Comparing page {i+1}...")

        # Detect totals-card bounding boxes from marker renders
        baseline_bbox = None
        current_bbox  = None

        if i < len(baseline_marker_pages):
            bm_arr = np.array(Image.open(baseline_marker_pages[i]).convert("RGB"), dtype=np.uint8)
            baseline_bbox = find_marker_bbox(bm_arr)
            if baseline_bbox:
                print(f"    Baseline totals-card bbox: {baseline_bbox}")
            else:
                print(f"    WARNING: Marker not found in baseline page {i+1} — no mask applied")

        if i < len(current_marker_pages):
            cm_arr = np.array(Image.open(current_marker_pages[i]).convert("RGB"), dtype=np.uint8)
            current_bbox = find_marker_bbox(cm_arr)
            if current_bbox:
                print(f"    Current totals-card bbox:  {current_bbox}")
            else:
                print(f"    WARNING: Marker not found in current page {i+1} — no mask applied")

        result = compare_pages(
            baseline_pages[i], current_pages[i],
            output_dir, i,
            args.tolerance, args.max_changed_pixels_pct,
            baseline_bbox, current_bbox
        )

        page_results.append(result)

        status = "PASS" if result["passed"] else "FAIL"
        print(f"    Outside-mask changed pixels: {result['outside_mask_changed_pixels']} "
              f"({result['outside_mask_changed_pct']:.4f}%) — {status}")
        print(f"    Max pixel diff outside mask: {result['max_pixel_diff_outside_mask']}")

        if not result["passed"]:
            all_passed = False

    # Compile the final report
    report = {
        "result":          "PASS" if all_passed else "FAIL",
        "pr_number":       args.pr_number,
        "base_sha":        args.base_sha,
        "feature_sha":     args.feature_sha,
        "baseline_template_path": "git show <base_sha>:backend/resources/views/pdf/proforma-invoice.blade.php",
        "current_template_path":  "backend/resources/views/pdf/proforma-invoice.blade.php",
        "dompdf_package":  "barryvdh/laravel-dompdf v3.1.2 (dompdf/dompdf v3.1.6)",
        "rasterizer":      "pdftoppm (poppler-utils)",
        "dpi":             args.dpi,
        "page_count_baseline": baseline_count,
        "page_count_current":  current_count,
        "page_count_match":    bool(page_count_match),
        "tolerance_per_channel": int(args.tolerance),
        "threshold_pct":   float(args.max_changed_pixels_pct),
        "pages":           page_results,
        "classification":  "PI-VISUAL-REGRESSION-VERIFIED" if all_passed else "PI-VISUAL-REGRESSION-FAILED",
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

    print("\n" + "="*60)
    print(f"RESULT: {report['result']}")
    print(f"Classification: {report['classification']}")
    for p in page_results:
        print(f"  Page {p['page']}: Above-card: {p['above_card_parity_status']} | Below-card: {p['outside_mask_changed_pixels_below_card']} changed (card height delta: {p['card_height_delta_px']:+d}px, bank card shifted: {p['bank_card_and_signatory_shifted']})")
    print(f"Report: {report_path}")
    print("="*60)

    sys.exit(0 if all_passed else 1)


if __name__ == "__main__":
    main()
