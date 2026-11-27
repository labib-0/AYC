# AYAAN CLOTHING — Demo Order Cleanup & Inventory Restoration Report

**Date:** November 27, 2026  
**Environment:** Production (`https://ayaanclothing.com`, Hostinger VPS, PostgreSQL `ayaan_production`)  
**Release Commit Deployed:** `27f3e0f43e2e569e04835ebf05858edb342cfb9b` (`release_20261127_104304_27f3e0f`)  
**Cleanup Batch IDs:**
- Primary execution: `SPEC_CLEANUP_20261127_105624_chozjc`
- Idempotency verification run: `SPEC_CLEANUP_20261127_105624_glkz7g`

---

## 1. Strict Target Verification & Discrepancy Resolution

Prior to executing any database or filesystem mutation, a read-only character-by-character verification identified two exact discrepancies between the initial brief and live `ayaan_production` records:

1. **Order Reference Character Mismatch (`AYN-20261125-RQN00R` vs `AYN-20261125-RQNO0R`)**
   - Exact lookup for `AYN-20261125-RQN00R` (two zeros `00`) returned **0 matches**.
   - Order `id = 111` (`$650.00`, `1` item, `500` pcs of SKU `SIN-TSH-BOY-4803-01` `"Boy's Short Sleeve T-Shirt"`, created `2026-11-25 13:45:58`) is stored in PostgreSQL as **`AYN-20261125-RQNO0R`** — capital letter **`O`** followed by digit **`0`** (ASCII hex `41594e2d32303236313132352d52514e4f3052`).
2. **Customer Account Display Name (`Simon Prodhan` vs `Sumon Prodhan`)**
   - Zero accounts matching `Simon` existed in `ayaan_production.users`.
   - All `4` active orders (`id = 110, 111, 112, 115`) belong to active customer account **`user_id = 194`**, stored with **`name = "Sumon Prodhan"`** and **`email = "sumonpro.dev@gmail.com"`**.

Execution halted until explicit user authorization was obtained to target exact stored references `AYN-20261125-CUESLB` (`id = 110`), `AYN-20261125-RQNO0R` (`id = 111`), and `AYN-20261125-MPRNA3` (`id = 112`) under customer `Sumon Prodhan` (`user_id = 194`), while preserving genuine order `AYN-20261125-59CF5V` (`id = 115`).

---

## 2. Pre-Cleanup Backups & Restore Verification

Created in `/var/www/ayaan/shared/storage/app/backups/` (`chmod 660`, `chown ayaan:ayaan`) prior to any cleanup run:

| Backup Artifact | Size | Verification / SHA-256 |
|---|---|---|
| `db_backup_pre_specific_order_cleanup_20261127_103501.dump` | `681K` | `pg_restore --list` (`727` TOC entries); `sha256: 6ccbb0defb61ef72da383988a820017166d8d4c0b54fef4bda6d63424c32f1d0` |
| `db_backup_pre_specific_order_cleanup_20261127_103501.sql.gz` | `436K` | `gzip -t` `OK`; `sha256: 034aaf0ecd77c95e03f2b6678f32057caedb59ee0b0fc35f95521fefa3d976b1` |
| `specific_order_documents_backup_20261127_103501.tar.gz` | `12M` | Archive listing verified (`documents_cache/order_{110,111,112,115}`, `public/order-receipts`, `public/receipts`); `sha256: cd623ba01d8f5cc84f30afea6bf5df8a4792ea326c8b8c18747a8f7571c19683` |
| `specific_order_cleanup_backups_20261127_103501.sha256` | `497 B` | `sha256sum -c` passed `OK` (`3/3` artifacts) |

- **Isolated Restore Test:** Restored `db_backup_pre_specific_order_cleanup_20261127_103501.dump` into temporary database `ayaan_backup_verify_20261127_103501` (`4` orders, `35` order items, `4` payments, `309` inventory rows, `253` products), then dropped the temporary database cleanly without affecting `ayaan_production`.

---

## 3. Targeted Orders Removed & Genuine Order Preserved

### Deleted Demo Orders (`3` Orders Under `user_id = 194`)

| DB `id` | Exact `order_number` | Items | Total Qty | Total (`USD`) | Status / Payment (`method`) | Inventory Case |
|---:|---|---:|---:|---:|---|---|
| `110` | `AYN-20261125-CUESLB` | `16` | `5,700` pcs | `$14,907.00` | `pending` / `pending` (`proforma_invoice`) | Case D (`never decremented`) |
| `111` | `AYN-20261125-RQNO0R` | `1` (`prod 259`, `SIN-TSH-BOY-4803-01`) | `500` pcs | `$650.00` | `pending` / `pending` (`proforma_invoice`) | Case D (`never decremented`) |
| `112` | `AYN-20261125-MPRNA3` | `1` (`prod 259`, `SIN-TSH-BOY-4803-01`) | `1,000` pcs | `$1,300.00` | `pending` / `pending` (`proforma_invoice`) | Case D (`never decremented`) |

- **Deleted Related DB Records (`whereIn('order_id', [110, 111, 112])`):** `18` `order_items` (`id = 307–324`), `3` `payments` (`id = 119, 120, 121`), `3` `order_status_events` (`id = 182, 183, 184`), `3` `order_email_dispatches` (`id = 128, 129, 130`), `0` `order_refunds`, `0` `order_idempotency_keys`, `0` `quotations`, and `0` order notifications.
- **Deleted Scoped Cached Artifacts:**
  - `/var/www/ayaan/shared/storage/app/private/documents_cache/order_110/` (`ORDER_OFFER_SHEET_...pdf` `5,915,320` B + `PROFORMA_INVOICE_...pdf` `16,619` B)
  - `/var/www/ayaan/shared/storage/app/private/documents_cache/order_111/` (`PROFORMA_INVOICE_...pdf` `13,455` B)
  - `/var/www/ayaan/shared/storage/app/private/documents_cache/order_112/` (`PROFORMA_INVOICE_...pdf` `13,459` B)
  - *(Note: `public/order-receipts/` and `public/receipts/` contained `0` receipt files.)*

### Preserved Genuine Commercial Order (`100%` Untouched)

| Field | Verified Post-Cleanup State |
|---|---|
| DB `id` & `order_number` | `115` — `AYN-20261125-59CF5V` |
| Owner Account | `user_id = 194` (`Sumon Prodhan`, `sumonpro.dev@gmail.com`) |
| Consignee Details | `Fernando Arriaga`, `ferarriaga5@hotmail.com`, `US` |
| Items & Units | `17` items, `5,100` pcs |
| Totals & Status | `subtotal = $12,627.00`, `shipping_cost = $0.00`, `total_amount = $12,627.00` (`pending` / `pending`, `proforma_invoice`) |
| Related Rows Preserved | `17` `order_items`, `1` `payment` (`id = 124`), `1` `order_status_event` (`id = 187`), `1` `order_email_dispatch` (`id = 133`) |
| Order Document Cache Preserved | `documents_cache/order_115/` (`ORDER_OFFER_SHEET` `6,316,837` B + `PROFORMA_INVOICE` `16,799` B) |

---

## 4. Inventory Reconciliation Analysis & Verification

Under AYAAN CLOTHING's single-pool inventory architecture (`inventories.quantity`; `reserved_quantity` dropped), [OrderController.php](backend/app/Http/Controllers/Api/V1/OrderController.php#L920-L924) decrements inventory **only** once payment is approved (`$isPaid || $isTerms`), and [Order.php](backend/app/Models/Order.php#L1254-L1259) gates restoration on `payment_details['inventory_decremented']`.

- Orders `110`, `111`, and `112` were all unpaid `proforma_invoice` checkouts (`status = pending`, `payment_status = pending`, `payment_details = null`).
- Pre-cleanup audit confirmed zero deduction adjustments against any of the `17` involved products; e.g., `product_id = 259` (`SIN-TSH-BOY-4803-01`) remained at `10,856` pcs since initial publication (`2026-11-21 07:22:14 UTC`).
- Therefore **Case D (`never deducted or reserved`)** applied cleanly: deleting the `3` orders performed **0 inventory increments** (`inventories` sum remained `394,411` before and after; `admin_inventory_adjustments` count remained `898`), preventing phantom stock inflation.
- An audit log entry (`activities.id = 4551`, `action = order.specific_demo_cleanup`) recorded all deleted IDs, deleted numbers, preserved baseline, and removed directories without dispatching any customer emails or notifications.

| Metric | Pre-Cleanup (`ayaan_production`) | Post-Cleanup (`ayaan_production`) | Delta |
|---|---:|---:|---:|
| Active Orders | `4` | `1` (`id = 115`) | `-3` |
| Trashed Orders | `0` | `0` | `0` |
| `order_items` | `35` | `17` | `-18` |
| `payments` | `4` | `1` | `-3` |
| `order_status_events` | `4` | `1` | `-3` |
| `order_email_dispatches` | `4` | `1` | `-3` |
| Total `inventories.quantity` | `394,411` | `394,411` | `0` |
| `product_id = 259` Stock (`inv 292`) | `10,856` | `10,856` | `0` |
| `admin_inventory_adjustments` | `898` | `898` | `0` |
| `notifications` | `8` | `8` | `0` |
| `product_offer_sheets` PDFs | `219` | `219` | `0` |

---

## 5. Production Implementation, Verification & Checks

### Tooling & Deployment
- Added reusable Artisan command [CleanupSpecificDemoOrdersCommand.php](backend/app/Console/Commands/CleanupSpecificDemoOrdersCommand.php) (`ayaan:cleanup-specific-demo-orders`) and feature test suite [CleanupSpecificDemoOrdersTest.php](backend/tests/Feature/Order/CleanupSpecificDemoOrdersTest.php) via PR [#85](https://github.com/ayaanclproject26-max/ayaan/pull/85) (`27f3e0f43e2e569e04835ebf05858edb342cfb9b`).
- Enforced strict exact matching (no wildcards or fuzzy matching), mandatory customer ownership verification, delivered-order and preserved-order blockers, transaction + `Cache::lock` atomicity, accurate Case A/B/C/D inventory classification, order-scoped document/notification cleanup, and idempotency (`SPEC_CLEANUP_20261127_105624_glkz7g` cleanly exited `0` with `IDEMPOTENT_SKIP`).

### Live Production HTTPS & Integrity Verification
- `/api/v1/health`: HTTP `200`, `database: ok`, `redis: ok`, `cache: ok`, `queue: ok`, `commit_sha: 27f3e0f43e2e569e04835ebf05858edb342cfb9b`.
- Database referential integrity audit: `0` orphaned rows across `order_items`, `payments`, `order_status_events`, `order_email_dispatches`, `order_refunds`, `order_idempotency_keys`; `0` negative inventories or variant stock; `0` pending jobs; `0` failed jobs on `2026-11-27`; `orders_id_seq` = `115`.
- Customer Portal API (`user_id = 194` over `https://ayaanclothing.com`):
  - `GET /api/v1/orders` -> `200`, `count = 1` (`115: AYN-20261125-59CF5V`, `$12,627`).
  - `GET /api/v1/orders/{110,111,112}` and their document endpoints -> `404`.
  - `GET /api/v1/orders/115` -> `200` (`items = 17`).
  - `GET /api/v1/orders/115/documents/PROFORMA_INVOICE?format=pdf` -> `200`, `application/pdf`, `16,799` bytes, `%PDF-` / `%%EOF` verified (`sha256: 6cd5edff85448c469f3ce1c6468a96c98d2ba90478f56c91425b84b182e08f9c`).
  - `GET /api/v1/orders/115/documents/OFFER_SHEET?format=pdf` -> `200`, `application/pdf`, `6,316,837` bytes, `%PDF-` / `%%EOF` verified (`sha256: 7272afb146477e819d3a8f477b3f03df8880f0b55720268274a48bd0c1b66684`).
- Admin Orders & Inventory API (`https://ayaanclothing.com`):
  - `GET /api/v1/admin/orders?per_page=50` -> `200`, `total = 1` (`115: AYN-20261125-59CF5V`, `$12,627.00`).
  - Admin searches for `CUESLB`, `RQNO0R`, `RQN00R`, `MPRNA3` -> `0` matches each.
  - `GET /api/v1/admin/orders/115` -> `200` (`total_amount = 12627`, `items = 17`).
  - `GET /api/v1/admin/inventory?search=SIN-TSH-BOY-4803-01` -> `200`, `quantity = 10856`.
  - `GET /api/v1/admin/inventory/products/259/history` -> `200`, single historical entry (`2026-11-21T07:22:14Z`, `+10856`).
  - `GET /api/v1/admin/products/statistics` -> `200` (`total = 169`, `published = 163`, `draft = 6`, `low_stock = 41`).
- **Browser UI Limitation:** Interactive Chrome visual screenshot verification (`Live Admin Orders Browser Verifier`) could not be executed because the `chrome_devtools` MCP server was unavailable in this session; route rendering (`/` `200`, `/ayc` `200`) and all underlying API/PDF payloads were verified over live HTTPS.

### Automated Verification Suites Executed
- `php -l` on `CleanupSpecificDemoOrdersCommand.php` & `CleanupSpecificDemoOrdersTest.php`: **0 syntax errors**.
- `CleanupSpecificDemoOrdersTest.php`: **5/5 passed, 61 assertions**.
- Active Order PHPUnit Batch (`CleanupSpecificDemoOrdersTest`, `GenuineOrderRecoveryTest`, `OrderInventoryLifecycleAndRestorationTest`, `CustomerDocumentCenterTest`, `CheckoutTest`, `DeliveredOrderCancellationAndItemDeliveryTest`): **65/65 passed, 418 assertions**.
  - *Excluded / pre-existing note:* Pre-existing `OrderCommercialDocumentsTest::test_proforma_invoice_and_order_sheet_available_before_payment` failed on assertion `5000.0 matches expected 5620.0` (unrelated to this cleanup); legacy `CompleteOrderCleanupTest` referencing removed `App\Models\Warehouse` was not run.
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Product Sorting & Position Reconciliation (`npx tsx`): `product-serial-number-and-position-sorting.test.ts` (**20/20 passed**), `admin-storefront-featured-ordering-reconciliation.test.ts` (**7/7 passed**), `storefront-featured-products-ordering-cases.test.ts` (**10/10 passed**), `admin-drag-drop-reorder.test.ts` (**14/14 passed**).
- Deployment Safety Guard (`node --test tests/deploy-production-script.test.mjs`): **75/75 passed**.
- Next.js Production Build (`npm run build`): **compiled (`71/71` routes, exit `0`)**.
