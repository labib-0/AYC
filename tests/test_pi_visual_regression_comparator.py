#!/usr/bin/env python3
"""
Unit and Regression Test Suite for Proforma Invoice Visual Regression Comparator

Tests all 12 mandatory failure conditions plus a fully valid 4-case fixture:
  1. Missing totals-card marker
  2. Missing bank-card marker
  3. Missing signatory marker
  4. Missing baseline marker PNG
  5. Missing current marker PNG
  6. Incorrect canonical reference keys
  7. Bank-card shift greater than 2 px
  8. Signatory shift greater than 2 px
  9. Totals-card height greater than 146 px
  10. Baseline/current page dimension mismatch
  11. Baseline/current page-count mismatch
  12. Outside-card changed pixels exceeding 0.1%
  13. Valid four-case fixture returns exit code 0 and PI-VISUAL-REGRESSION-VERIFIED

Usage:
  python3 -m unittest tests/test_pi_visual_regression_comparator.py
"""

import os
import sys
import shutil
import tempfile
import unittest
import subprocess
import importlib.util
import numpy as np
from PIL import Image

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
COMPARATOR_SCRIPT = os.path.join(REPO_ROOT, "scripts", "pi-visual-regression-compare.py")

spec = importlib.util.spec_from_file_location("pi_comparator_mod", COMPARATOR_SCRIPT)
pi_comparator_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pi_comparator_mod)

compare_case          = pi_comparator_mod.compare_case
MARKER_TOTALS         = pi_comparator_mod.MARKER_TOTALS
MARKER_BANK           = pi_comparator_mod.MARKER_BANK
MARKER_SIGNATORY      = pi_comparator_mod.MARKER_SIGNATORY
CANONICAL_CARD_HEIGHT = pi_comparator_mod.CANONICAL_CARD_HEIGHT
CANONICAL_PAGE_WIDTH  = pi_comparator_mod.CANONICAL_PAGE_WIDTH
CANONICAL_PAGE_HEIGHT = pi_comparator_mod.CANONICAL_PAGE_HEIGHT

CANONICAL_TOTALS_BBOX = (648, 886, 1160, 1030)  # height = 144
CANONICAL_BANK_BBOX   = (81, 1037, 1158, 1195)
CANONICAL_SIG_BBOX    = (816, 1226, 1158, 1291)


def create_marker_image(width, height, totals_bbox=None, bank_bbox=None, sig_bbox=None):
    """Generate a synthetic white image with specified injected marker rectangles."""
    img = Image.new("RGB", (width, height), (255, 255, 255))
    arr = np.array(img, dtype=np.uint8)

    if totals_bbox:
        x1, y1, x2, y2 = totals_bbox
        arr[y1+4:y2-3, x1+4:x2-3] = MARKER_TOTALS
    if bank_bbox:
        x1, y1, x2, y2 = bank_bbox
        arr[y1+2:y2-1, x1+2:x2-1] = MARKER_BANK
    if sig_bbox:
        x1, y1, x2, y2 = sig_bbox
        arr[y1+2:y2-1, x1+2:x2-1] = MARKER_SIGNATORY

    return Image.fromarray(arr)


def create_standard_page(width, height, totals_bbox=None, outside_noise=False):
    """Generate a synthetic standard page with simulated text and optional outside noise."""
    img = Image.new("RGB", (width, height), (255, 255, 255))
    arr = np.array(img, dtype=np.uint8)

    # Simulated common header / text lines (identical on baseline and current)
    arr[100:150, 80:400] = 50
    arr[200:300, 80:600] = 100
    arr[400:800, 80:1160] = 80
    arr[1040:1180, 80:1150] = 60
    arr[1230:1280, 816:1150] = 40

    if outside_noise:
        # Inject substantial pixel differences outside totals-card (e.g. 5,000 pixels > tolerance)
        arr[500:600, 100:150] = 200

    return Image.fromarray(arr)


def populate_case_dir(case_dir,
                      width=CANONICAL_PAGE_WIDTH,
                      height=CANONICAL_PAGE_HEIGHT,
                      base_totals_bbox=CANONICAL_TOTALS_BBOX,
                      curr_totals_bbox=CANONICAL_TOTALS_BBOX,
                      base_bank_bbox=CANONICAL_BANK_BBOX,
                      curr_bank_bbox=CANONICAL_BANK_BBOX,
                      base_sig_bbox=CANONICAL_SIG_BBOX,
                      curr_sig_bbox=CANONICAL_SIG_BBOX,
                      base_width=None,
                      base_height=None,
                      skip_base_pdf=False,
                      skip_curr_pdf=False,
                      skip_base_png=False,
                      skip_curr_png=False,
                      skip_base_marker=False,
                      skip_curr_marker=False,
                      extra_curr_png=False,
                      outside_noise_in_current=False):
    """Helper to populate a test case directory with standard and marker images/PDFs."""
    os.makedirs(case_dir, exist_ok=True)

    bw = base_width if base_width is not None else width
    bh = base_height if base_height is not None else height

    if not skip_base_pdf:
        with open(os.path.join(case_dir, "baseline-proforma-invoice.pdf"), "wb") as f:
            f.write(b"%PDF-1.4 dummy baseline pdf")
    if not skip_curr_pdf:
        with open(os.path.join(case_dir, "current-proforma-invoice.pdf"), "wb") as f:
            f.write(b"%PDF-1.4 dummy current pdf")

    if not skip_base_png:
        base_img = create_standard_page(bw, bh)
        base_img.save(os.path.join(case_dir, "baseline-page-01.png"))

    if not skip_curr_png:
        curr_img = create_standard_page(width, height, outside_noise=outside_noise_in_current)
        curr_img.save(os.path.join(case_dir, "current-page-01.png"))

    if extra_curr_png:
        extra_img = create_standard_page(width, height)
        extra_img.save(os.path.join(case_dir, "current-page-02.png"))

    if not skip_base_marker:
        bm_img = create_marker_image(bw, bh, base_totals_bbox, base_bank_bbox, base_sig_bbox)
        bm_img.save(os.path.join(case_dir, "baseline-marker-page-01.png"))

    if not skip_curr_marker:
        cm_img = create_marker_image(width, height, curr_totals_bbox, curr_bank_bbox, curr_sig_bbox)
        cm_img.save(os.path.join(case_dir, "current-marker-page-01.png"))


class TestPiVisualRegressionComparator(unittest.TestCase):

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="test_pi_comparator_")
        self.canonical_ref = {
            "bank_bbox": list(CANONICAL_BANK_BBOX),
            "sig_bbox":  list(CANONICAL_SIG_BBOX),
        }

    def tearDown(self):
        if os.path.exists(self.temp_dir):
            shutil.rmtree(self.temp_dir)

    # -------------------------------------------------------------------------
    # Scenario 1: Missing totals-card marker
    # -------------------------------------------------------------------------
    def test_missing_totals_card_marker(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, curr_totals_bbox=None)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        self.assertIn("Missing required marker: current_totals_marker", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 2: Missing bank-card marker
    # -------------------------------------------------------------------------
    def test_missing_bank_card_marker(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, curr_bank_bbox=None)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        self.assertIn("Missing required marker: current_bank_marker", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 3: Missing signatory marker
    # -------------------------------------------------------------------------
    def test_missing_signatory_marker(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, base_sig_bbox=None)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        self.assertIn("Missing required marker: baseline_signatory_marker", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 4: Missing baseline marker PNG
    # -------------------------------------------------------------------------
    def test_missing_baseline_marker_png(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, skip_base_marker=True)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        self.assertIn("Invalid baseline marker page count", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 5: Missing current marker PNG
    # -------------------------------------------------------------------------
    def test_missing_current_marker_png(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, skip_curr_marker=True)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        self.assertIn("Invalid current marker page count", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 6: Incorrect canonical reference keys
    # -------------------------------------------------------------------------
    def test_incorrect_canonical_reference_keys(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir)
        bad_canonical = {"incorrect_key": [81, 1037, 1158, 1195]}
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=bad_canonical)
        self.assertFalse(res["passed"])
        self.assertIn("Invalid or missing canonical reference bank_bbox", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 7: Bank-card shift greater than 2 px
    # -------------------------------------------------------------------------
    def test_bank_card_shift_greater_than_2px(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        # Shift current bank top Y by +5 px (1042 vs 1037)
        shifted_bank = (81, 1042, 1158, 1200)
        populate_case_dir(case_dir, curr_bank_bbox=shifted_bank)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        m = res.get("metrics", {})
        self.assertFalse(m.get("bank_position_stable"))
        self.assertEqual(m.get("bank_top_y_shift_px"), 5)

    # -------------------------------------------------------------------------
    # Scenario 8: Signatory shift greater than 2 px
    # -------------------------------------------------------------------------
    def test_signatory_shift_greater_than_2px(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        # Shift current sig top Y by +4 px (1230 vs 1226)
        shifted_sig = (816, 1230, 1158, 1295)
        populate_case_dir(case_dir, curr_sig_bbox=shifted_sig)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        m = res.get("metrics", {})
        self.assertFalse(m.get("signatory_position_stable"))
        self.assertEqual(m.get("signatory_top_y_shift_px"), 4)

    # -------------------------------------------------------------------------
    # Scenario 9: Totals-card height greater than 146 px
    # -------------------------------------------------------------------------
    def test_totals_card_height_greater_than_146px(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        # Height = 1040 - 886 = 154 px (> 146 px threshold)
        tall_totals = (648, 886, 1160, 1040)
        populate_case_dir(case_dir, curr_totals_bbox=tall_totals)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        m = res.get("metrics", {})
        self.assertFalse(m.get("card_height_stable"))
        self.assertEqual(m.get("current_card_height_px"), 154)

    # -------------------------------------------------------------------------
    # Scenario 10: Baseline/current page dimension mismatch
    # -------------------------------------------------------------------------
    def test_baseline_current_dimension_mismatch(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, base_width=1200, base_height=1754)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        self.assertIn("dimension mismatch", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 11: Baseline/current page-count mismatch
    # -------------------------------------------------------------------------
    def test_baseline_current_page_count_mismatch(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, extra_curr_png=True)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        self.assertIn("Invalid current page count", res.get("error", ""))

    # -------------------------------------------------------------------------
    # Scenario 12: Outside-card changed pixels exceeding 0.1%
    # -------------------------------------------------------------------------
    def test_outside_card_changed_pixels_exceeding_0_1_pct(self):
        case_dir = os.path.join(self.temp_dir, "case_test")
        populate_case_dir(case_dir, outside_noise_in_current=True)
        res = compare_case(case_dir, "case_test", tolerance=10, max_pct=0.1, canonical_baseline=self.canonical_ref)
        self.assertFalse(res["passed"])
        m = res.get("metrics", {})
        self.assertGreater(m.get("outside_changed_pct", 0), 0.1)

    # -------------------------------------------------------------------------
    # Scenario 13: Full valid 4-case fixture suite passes with exit code 0
    # -------------------------------------------------------------------------
    def test_valid_four_case_fixture_passes_full_suite(self):
        suite_dir = os.path.join(self.temp_dir, "full_suite")
        os.makedirs(suite_dir, exist_ok=True)

        # 1. Canonical root level case
        populate_case_dir(suite_dir)

        # 2. Sub-cases A, B, C, D
        for case_key in ["case_a", "case_b", "case_c", "case_d"]:
            cdir = os.path.join(suite_dir, case_key)
            populate_case_dir(cdir)

        # Run comparator via CLI
        proc = subprocess.run([
            sys.executable,
            COMPARATOR_SCRIPT,
            f"--output-dir={suite_dir}",
            "--base-sha=b42119b03c95e24d4e5fc92e7cfd2eb751be747e",
            "--feature-sha=7cf3390d3a591233a552e5bffed886c1de8a1bf1",
            "--pr-head-sha=7cf3390d3a591233a552e5bffed886c1de8a1bf1",
            "--rendered-tree-sha=8f3c498be1480ec1bd718db2fd111c8de9f47046",
            "--tolerance=10",
            "--max-changed-pixels-pct=0.1"
        ], capture_output=True, text=True)

        self.assertEqual(proc.returncode, 0, f"Comparator failed unexpectedly: {proc.stdout}\n{proc.stderr}")
        self.assertIn("FINAL RESULT:     PASS", proc.stdout)
        self.assertIn("CLASSIFICATION:   PI-VISUAL-REGRESSION-VERIFIED", proc.stdout)

        # Verify output report
        report_path = os.path.join(suite_dir, "visual-regression-report.json")
        self.assertTrue(os.path.exists(report_path))


if __name__ == "__main__":
    unittest.main()
