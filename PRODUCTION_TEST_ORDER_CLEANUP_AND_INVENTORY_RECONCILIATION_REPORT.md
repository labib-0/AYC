# PRODUCTION TEST ORDER CLEANUP & INVENTORY RECONCILIATION REPORT

**Executed:**
- Batch 1 (Orders, Items, Payments, Files): `2026-11-26 03:18:06 UTC` (`CLEANUP_BATCH_20261126_031806_f26ad3a`)
- Batch 2 (Order-Linked Notifications & Re-Verification): `2026-11-26 03:51:50 UTC` (`CLEANUP_BATCH_20261126_035150_d3570c6`)

**Command:** `php artisan ayc:complete-order-cleanup --execute` (alias `ayaan:cleanup-test-orders`)  
**Production VPS:** `200.97.169.230` — `/var/www/ayaan/current` (`release_20261126_034827_ca268b6`, SHA `ca268b6ffd9b68c26874ded5dc0b63e827b03f54`)

---

## 1. Production Backups & Restore Verification

| Backup Artifact | Path on VPS | Size | Verification |
|---|---|---:|---|
| Pre-Order-Cleanup PostgreSQL Dump | `/var/backups/ayaan_pre_order_cleanup_20261126_031701.dump` | 915 KB | `pg_restore --list` (64 tables); **Isolated test restore passed** into temporary database `ayaan_backup_verify_tmp` (inspected `orders` + `order_items` + `inventories`, then dropped temp DB) |
| PostgreSQL Dump SHA-256 | `73df13bef1e4f8119b8f3974c1ef87dd0067ed6572570571868bf213b3e4a2da` | — | Verified via `sha256sum` |
| Pre-Draft-Rebuild Offer Sheets Archive | `/var/backups/ayaan_pre_draft_rebuild_offer_sheets_20261126.tar.gz` | 58 MB | Preserved outside active deletion paths |

> [!CAUTION]
> Both backups reside under `/var/backups/` outside the application's working and deletion directories.

---

## 2. Pre-Cleanup Census & Payment Safety Audit

| Operational Entity | Pre-Cleanup Count |
|---|---:|
| Total Orders | 9 |
| Orders with `inventory_decremented = true` | **0** |
| Order Items | 42 |
| Payments | 10 |
| Order Refunds | 0 |
| Order Status Events | 12 |
| Order Email Dispatches | 11 |
| Order Idempotency Keys | 1 |
| Order-Linked Notifications (`OrderLifecycleNotification`) | 167 |
| Cached Order Document Directories (`documents_cache/order_*`) | 9 |
| Payment Receipt Files (`public/order-receipts`) | 3 |
| Customer Accounts (Preserved) | 6 |
| Admin Accounts (Preserved) | 4 |
| Product Catalog (`products`, including trashed) | 249 (167 active + 82 trashed) |
| Total Sellable Stock Units (`inventories.quantity`) | 386,048 |

### Inspected Orders & Payment Safety (Confirmed from Isolated Backup Restore)

| Order ID | Order Number | Status | Payment Status | Shipping Method | Total (USD) | Decremented | Payment Notes |
|---:|---|---|---|---|---:|---|---|
| 108 | `AYN-20261124-ZZRNLD` | pending | `payment_submitted` | Discuss Directly | \$240.00 | No | Test bank-transfer receipt (`TX 2026112525-2-365435`, unapproved/pending) |
| 109 | `AYN-20261124-I2CDXN` | pending | `pending` | Discuss Directly | \$384.00 | No | Unpaid test order |
| 110 | `AYN-20261125-CUESLB` | pending | `pending` | Discuss Directly | \$14,907.00 | No | Unpaid test order |
| 111 | `AYN-20261125-RQNO0R` | pending | `pending` | Discuss Directly | \$650.00 | No | Unpaid test order |
| 112 | `AYN-20261125-MPRNA3` | pending | `pending` | Discuss Directly | \$1,300.00 | No | Unpaid test order |
| 113 | `AYN-20261125-AXKCG2` | pending | `pending` | Discuss Directly | \$660.00 | No | Unpaid test order |
| 114 | `AYN-20261125-UB973T` | pending | `pending` | Discuss Directly | \$6,200.00 | No | Unpaid test order |
| 115 | `AYN-20261125-59CF5V` | pending | `pending` | Discuss Directly | \$12,627.00 | No | Unpaid test order |
| 116 | `AYN-20261126-I1XXZP` | pending | `pending` | DOOR TO DOOR | \$2,293.28 | No | Unpaid test order |

- ✅ **Payment Safety Verified:** Zero captured/settled payments, zero verified bank transfers, zero pending refunds or settlements, zero gateway calls executed.

---

## 3. Inventory Architecture & Per-Product Reconciliation

In AYC's inventory model, physical stock (`inventories.quantity` / `products.stock` / `product_variants.stock`, no separate `reserved_quantity` column) is decremented only upon payment approval (`payment_details->inventory_decremented = true`). None of orders `108`–`116` ever reached payment approval; all 9 remained `pending` with `inventory_decremented = false`. Accordingly, **0 units were deducted and 0 units needed restoration**, preventing any artificial stock inflation.

### Aggregated SKU Reconciliation Across All 42 Test-Order Items

| Product ID | SKU | Total Test Qty Ordered | Initial Live Stock | Net Test-Order Deduction | Already Restored | Additional Restoration | Final Stock |
|---:|---|---:|---:|---:|---:|---:|---:|
| 11 | `AY-APP-MEN-2933` | 700 | 350 | 0 | 0 | 0 | 350 |
| 18 | `AY-APP-MEN-8522` | 400 | 660 | 0 | 0 | 0 | 660 |
| 69 | `WAL-TAN-LAD-4023` | 600 | 900 | 0 | 0 | 0 | 900 |
| 78 | `AME-SHI-AME-7022` | 1,200 | 1,000 | 0 | 0 | 0 | 1,000 |
| 79 | `USP-SHI-USP-4513` | 400 | 1,000 | 0 | 0 | 0 | 1,000 |
| 81 | `TOM-SHI-TOM-8353` | 400 | 1,000 | 0 | 0 | 0 | 1,000 |
| 82 | `ZAR-SHI-ZAR-2784` | 200 | 1,300 | 0 | 0 | 0 | 1,300 |
| 99 | `FBS-BOD-LAD-3837` | 400 | 200 | 0 | 0 | 0 | 200 |
| 112 | `HUR-TSH-MEN-4739` | 600 | 700 | 0 | 0 | 0 | 700 |
| 114 | `EIG-TSH-MEN-5180` | 400 | 200 | 0 | 0 | 0 | 200 |
| 158 | `PUL-TAN-WOM-8331` | 1,000 | 6,187 | 0 | 0 | 0 | 6,187 |
| 216 | `ZAR-KNI-ZAR-8168-01` | 100 | 200 | 0 | 0 | 0 | 200 |
| 224 | `ZAR-PLA-LAD-8624` | 1,000 | 6,500 | 0 | 0 | 0 | 6,500 |
| 238 | `LEV-TSH-LEV-2021-01` | 400 | 1,600 | 0 | 0 | 0 | 1,600 |
| 239 | `PUM-TSH-PUM-9941-01` | 2,800 | 2,000 | 0 | 0 | 0 | 2,000 |
| 245 | `CAL-BOX-PRE-1151-02` | 200 | 1,000 | 0 | 0 | 0 | 1,000 |
| 251 | `ZAR-TSH-BOY-2563-01` | 232 | 232 | 0 | 0 | 0 | 232 |
| 252 | `ZAR-TRO-GIR-1427-01` | 32 | 32 | 0 | 0 | 0 | 32 |
| 254 | `AY-APP-MEN-2622-01` | 700 | 350 | 0 | 0 | 0 | 350 |
| 259 | `SIN-TSH-BOY-4803-01` | 2,500 | 10,856 | 0 | 0 | 0 | 10,856 |
| 262 | `PRI-TAN-ORI-8493-01` | 1,000 | 15,000 | 0 | 0 | 0 | 15,000 |

---

## 4. Cleanup Verification & Preserved Business Data

| Entity | Before | After | Status |
|---|---:|---:|---|
| Orders (including soft-deleted) | 9 | **0** | ✅ |
| Order Items | 42 | **0** | ✅ |
| Payments | 10 | **0** | ✅ |
| Order Status Events | 12 | **0** | ✅ |
| Order Email Dispatches | 11 | **0** | ✅ |
| Order Idempotency Keys | 1 | **0** | ✅ |
| Order-Linked Notifications (`OrderLifecycleNotification`) | 167 | **0** | ✅ |
| Cached Order Doc Directories & Receipts | 9 dirs / 3 files | **0 / 0** | ✅ |
| Customer Accounts / Admin Accounts | 6 / 4 | **6 / 4** | ✅ Preserved |
| Non-Order RFQ Notifications (`RfqCreated`, `RfqApproved`) | 6 / 2 | **6 / 2** | ✅ Preserved |
| Product Catalog (total / active / draft) | 249 / 167 / 32 | **249 / 167 / 32** | ✅ Preserved |
| Total Inventory Stock Units | 386,048 | **386,048** | ✅ Exact Match |

---

*Verified against live production PostgreSQL `ayaan_production` on 2026-11-26.*
