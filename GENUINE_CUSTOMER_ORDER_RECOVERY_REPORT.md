# AYAAN CLOTHING — Genuine Customer Order Recovery Report

**Date:** November 26, 2026
**Authoritative Target Customer:** Sumon Prodhan (`sumonpro.dev@gmail.com`)
**Scope:** Forensic identification, transactional restoration, inventory verification, and commercial PDF recovery of genuine deleted customer orders following the November 26 test-order cleanup.
**Exclusion Guarantee:** Test orders (`#108`, `#109`, `#113`, `#114`, `#116`) remain permanently excluded (`0` restored).

---

## 1. Identity Resolution & Forensic Findings

1. **Display Name Disambiguation:**
   - Initial recovery brief referenced *"Simon Prodhan"*; database and backup inspection confirmed zero accounts matching `"Simon Prodhan"` across live PostgreSQL and all November 18–26 backups.
   - Clarified with stakeholder as **`Sumon Prodhan`** (`sumonpro.dev@gmail.com`).
2. **Account Reset Relationship:**
   - **Original Account (`ID 180`):** Soft-deleted/archived during the `2026-11-26 00:22:46 UTC` customer cleanup (`archived+cust-180-f69cc2c644b5@archived.invalid`).
   - **Active Customer Portal Account (`ID 194`):** Re-created via Google OAuth (`google_id: 113035064803747727989`) at `2026-11-26 06:58:44 UTC` under `sumonpro.dev@gmail.com`, verified email, active (`deleted_at = null`, `role = customer`).
3. **Genuine Orders Identified Under Original Account `ID 180`:**
   All 4 orders placed by `user_id = 180` on `2026-11-25` in `/var/backups/ayaan_pre_order_cleanup_20261126_031701.dump` passed conflict checks with zero SKU, product, variant, or primary-key conflicts:

| Order ID | Order Number | Line Items | Units | Subtotal / Total (USD) | Status / Payment / Fulfillment | Destination Snapshot | Placed At (UTC) |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- | :--- |
| `110` | `AYN-20261125-CUESLB` | 16 | 5,700 | `$14,907.00` | `pending` / `pending` / `unfulfilled` | Sumon Prodhan — Dhaka, `BD` | `2026-11-25 12:59:32` |
| `111` | `AYN-20261125-RQNO0R` | 1 | 500 | `$650.00` | `pending` / `pending` / `unfulfilled` | Sumon Prodhan — Dhaka, `BD` | `2026-11-25 13:45:58` |
| `112` | `AYN-20261125-MPRNA3` | 1 | 1,000 | `$1,300.00` | `pending` / `pending` / `unfulfilled` | Sumon Prodhan — Dhaka, `BD` | `2026-11-25 13:59:02` |
| `115` | `AYN-20261125-59CF5V` | 17 | 5,100 | `$12,627.00` | `pending` / `pending` / `unfulfilled` | Fernando Arriaga — California, `US` | `2026-11-25 14:51:45` |

---

## 2. Pre-Recovery Safety Backup & Snapshot Extraction

1. **Fresh Pre-Recovery Full Production Dump:**
   - File: `/var/backups/ayaan_pre_recovery_20261126_083006.dump` (`905K`)
   - SHA-256: `de19c06b548f29484b8c194aae0911f7ad5e9e62138e30a5234d980d85e65f64`
   - Isolated test restore into temporary `ayaan_backup_verify_tmp` confirmed `12` users, `253` products, and `0` orders prior to cleanup drop.
2. **Authoritative Recovery Snapshot Export:**
   - Extracted from `/var/backups/ayaan_pre_order_cleanup_20261126_031701.dump` into `/var/backups/sumon_prodhan_orders_recovery_snapshot.json` (`67K`, mode `0600`, owned by `ayaan:ayaan`, kept off Git):
     - `orders`: `4`
     - `order_items`: `35`
     - `payments`: `4` (`pending` commercial payment records)
     - `order_status_events`: `4`
     - `order_email_dispatches`: `4`
   - Temporary database `ayaan_extract_tmp` dropped immediately after export.

---

## 3. Recovery Command Implementation & Automated Verification

- **Command:** `php artisan ayaan:recover-genuine-order` ([RecoverGenuineOrderCommand.php](backend/app/Console/Commands/RecoverGenuineOrderCommand.php))
  - Supports `--source-file=`, `--order-id=*`, `--target-user-id=`, `--dry-run`, and `--execute`.
  - Runs under `Cache::lock('ayaan_recover_genuine_order_lock', 300)` and a single database transaction.
  - Remaps legacy `user_id` (`180`) to active customer `194` while preserving historical order IDs, timestamps, pricing totals, consignee snapshots, payment records, and PostgreSQL sequence alignment (`orders_id_seq`).
  - Reapplies inventory deduction **only** if `payment_details.inventory_decremented` was `true` and never restored (`0` stock change for `pending` orders `110, 111, 112, 115`).
  - Emits zero transactional emails, notifications, or webhook calls, and logs an administrative audit event (`order.recovered_from_backup`).
  - Pre-builds Proforma Invoice and Order Offer Sheet PDF artifacts (without any `ORDER COMMERCIAL OFFER SUMMARY` cover page).
- **Automated Tests:** [GenuineOrderRecoveryTest.php](backend/tests/Feature/Order/GenuineOrderRecoveryTest.php)
  - PHPUnit (`GenuineOrderRecoveryTest`, `CompleteOrderCleanupTest`, `OrderInventoryLifecycleAndRestorationTest`, `CustomerDocumentCenterTest`, `CheckoutTest`, `ProductOfferSheetLifecycleTest`, `OfferSheetSummaryPageRemovalTest`): **62 tests, 62 passed, 411 assertions**.
  - Frontend & Safety Suites: `npx tsc --noEmit`, `npx tsx` sorting suite (`4/4` files), `node --test tests/deploy-production-script.test.mjs`, and `npm run build` (`71/71` static/dynamic routes) all passed with exit code `0`.

---

## 4. Production Execution & End-to-End Verification Results

1. **Dry-Run & Execution (`release_20261126_084115_87fcb4e`, commit `87fcb4e2826c3a7b5aa8e63843e20d1de3a20187`):**
   - `--dry-run` (`RECOVER_OP_20261126_084607_8545f3f`): Verified `0` conflicts and `0` inventory mutation across all 4 orders.
   - `--execute` run #1 (`RECOVER_OP_20261126_084626_cc339e9`): `Restored: 4, Idempotent skipped: 0`.
   - `--execute` run #2 (`RECOVER_OP_20261126_084629_ee7f0b1`): `Restored: 0, Idempotent skipped: 4` (`ALREADY_RESTORED (IDEMPOTENT SKIP)`).
2. **Inventory & Notification Integrity:**
   - Pre-recovery baseline: `active_products = 169`, `total_variant_stock = 4706`, `total_inventory_qty = 391413`.
   - Post-recovery check: `total_variant_stock = 4706`, `total_inventory_qty = 391413` (`0` discrepancy).
   - Unrelated test orders (`108, 109, 113, 114, 116`): `0` rows (`withTrashed()`).
   - Customer `notifications` for User `194`: `0`.
   - PostgreSQL `orders_id_seq`: `last_value = 115, is_called = true`.
3. **Live HTTPS Customer Portal & Admin Order API Checks (`https://ayaanclothing.com`):**
   - Customer `/api/v1/orders` (User `194`): returned all `4` restored orders (`#110`, `#111`, `#112`, `#115`, status `PAYMENT_PENDING`).
   - Admin `/api/v1/admin/orders?search=AYN-20261125`: returned `4` matching orders bound to `Sumon Prodhan <sumonpro.dev@gmail.com>`.
4. **Live PDF Commercial Document Verification (Customer Document Endpoints):**

| Order | Proforma Invoice (`?format=pdf`) | Offer Sheet (`?format=pdf`) | Page 1 Verification |
| :--- | :--- | :--- | :--- |
| `#110` (`AYN-20261125-CUESLB`) | `2` pages, `16,619 B` (`sha256: 21a199f2...`) | `24` pages, `5,915,320 B` (`sha256: e6c67db0...`) | Starts at `OFFER SHEET MEN'S STRAIGHT FIT DENIM JEANS IZOD` (no summary page) |
| `#111` (`AYN-20261125-RQNO0R`) | `1` page, `13,455 B` (`sha256: 573487cf...`) | `2` pages, `517,772 B` (`sha256: e397844d...`) | Starts at `OFFER SHEET BOY'S SHORT SLEEVE T-SHIRT SINSAY` (no summary page) |
| `#112` (`AYN-20261125-MPRNA3`) | `1` page, `13,459 B` (`sha256: f38134f3...`) | `2` pages, `517,772 B` (`sha256: e397844d...`) | Starts at `OFFER SHEET BOY'S SHORT SLEEVE T-SHIRT SINSAY` (no summary page) |
| `#115` (`AYN-20261125-59CF5V`) | `2` pages, `16,799 B` (`sha256: 74802dd3...`) | `26` pages, `6,316,837 B` (`sha256: 3f53e09d...`) | Starts at `OFFER SHEET MENS PIQUE POLO SHIRT FILA` (no summary page) |
