# PRODUCT OFFER SHEET AUDIT & RECONSTRUCTION REPORT

**Executed:** 2026-11-26 03:52–03:54 UTC (following deploy of `ca268b6ffd9b68c26874ded5dc0b63e827b03f54`)  
**Production VPS:** `200.97.169.230` — `release_20261126_034827_ca268b6`  
**Command:** `sudo -u ayaan php artisan ayaan:pregenerate-offer-sheets --force --chunk=10`  
**Execution User & Permissions:** `ayaan:www-data` with setgid (`2775` dirs / `0664` files)

---

## 1. Pre-Reconstruction Catalog Audit (All Non-Deleted Products)

| Metric | Count | % |
|---|---:|---:|
| Total Non-Deleted Products Audited (135 Published + 32 Draft) | **167** | 100.0% |
| Current Ready prior to fingerprint enhancement | 0 | 0.0% |
| Stale (Included `short_description`, `package_assortment_message`, `shippingPackageProfiles` & layout `v18.0` updates; all 31 eligible drafts previously skipped) | **166** | 99.4% |
| Record Exists but Missing File on Disk | 0 | 0.0% |
| Corrupted / Invalid PDF | 0 | 0.0% |
| **Needs Attention (Missing Required Content/Images — Skipped, Not Fabricated)** | **1** | **0.6%** |

### Product Flagged Needing Attention (Not Fabricated)

| ID | SKU | Status | Name | Missing Requirements | Recorded DB Status |
|---:|---|---|---|---|---|
| 269 | `AYN-APP-PRD-3579` | `draft` | *(Unnamed / null)* | `name`, `images`, `wholesale_price` | `failed` (`Needs attention — missing required content: name, images, wholesale_price`) |

> [!NOTE]
> Previously, Product `269` held a stale 4 KB `status=ready` placeholder record from `2026-11-25` despite having no product name, no images, and no price. The completeness guard flagged it accurately without fabricating an empty PDF.

---

## 2. Synchronous Reconstruction Results (Published + Eligible Drafts)

| Metric | Count |
|---|---:|
| Total Non-Deleted Products Processed | 167 |
| Existing Cache Hits (under `--force`) | 0 |
| **Newly Generated & Verified PDFs (135 Published + 31 Eligible Drafts)** | **166** |
| Skipped — Needs Attention (`ID 269`) | 1 |
| **Failed Generations** | **0** |
| Total Elapsed Duration | **114.14 s** |

### Post-Reconstruction Verification Dry-Run

| Metric | Count | % |
|---|---:|---:|
| Total Non-Deleted Products Audited | 167 | 100.0% |
| **Current Ready (Fingerprint + Valid PDF on Disk)** | **166** | **99.4%** |
| Stale / Missing File / Corrupted / Missing Record | **0** | **0.0%** |
| Needs Attention (`ID 269`) | **1** | **0.6%** |
| Eligible Pending Reconciliation | **0** | **0.0%** |

---

## 3. Real PDF Structure & Content Inspection (`pdfinfo` + `pdftotext`)

Sampled across both published and draft products on `/var/www/ayaan/shared/storage/app/private/product_offer_sheets/`:

| Product ID | Status | SKU | File Size | Geometry & Pages | Page 1 Header / Cover Check |
|---:|---|---|---:|---|---|
| `11` | `published` | `AY-APP-MEN-2933` | 375,230 B | `595.28 x 841.89 pts (A4)`, 1 page | ✅ Starts directly with `AYAAN CLOTHING \| OFFER SHEET \| MEN'S STRAIGHT FIT DENIM JEANS \| IZOD \| SKU: AY-APP-MEN-2933`; **no `ORDER COMMERCIAL OFFER SUMMARY` cover page** |
| `18` | `published` | `AY-APP-MEN-8522` | 962,444 B | `595.28 x 841.89 pts (A4)`, 3 pages | ✅ Starts directly with `AYAAN CLOTHING \| OFFER SHEET \| MEN'S BRANDED KNIT POLO SHIRTS... \| BERSHKA \| SKU: AY-APP-MEN-8522`; **no summary cover page** |
| `249` | `draft` | `ESM-2PC-LAD-5541` | 212,956 B | `595.28 x 841.89 pts (A4)`, 1 page | ✅ Starts directly with `AYAAN CLOTHING \| OFFER SHEET \| LADIES' TWO-PIECE TOP & BOTTOM SET \| ESMARA \| SKU: ESM-2PC-LAD-5541`; **no summary cover page** |
| `122` | `draft` | `WON-SHI-BOY-9831` | 514,835 B | `595.28 x 841.89 pts (A4)`, 2 pages | ✅ Starts directly with `AYAAN CLOTHING \| OFFER SHEET \| BOY'S SWEAFT SHIRT \| WONDER NATION \| SKU: WON-SHI-BOY-9831`; **no summary cover page** |

---

## 4. Storage, Cache-Control & RBAC Verification (Live Production)

- Storage Convention: `storage/app/local/product_offer_sheets/{product_id}/OFFER_SHEET_{fingerprint}.pdf`
- Live `GET /api/v1/products/11/offer-sheet?status_only=1`: returns `status: ready`, `is_stale: false`, `has_artifact: true`, `generated_at: 2026-11-26T03:52:17+00:00`, SHA-256 `ab259c44a59ab7d7d7d87a16c9676839c38395d593ccad44dc7fd91e76fc7611`
- Live `GET /api/v1/products/11/offer-sheet?format=pdf`: `HTTP/1.1 200 OK`, `Cache-Control: must-revalidate, no-cache, no-store, private`, `Pragma: no-cache`, `X-PDF-Cache: HIT`
- Live unauthenticated `POST /api/v1/products/offer-sheets/rebuild-all`: `HTTP 401` (blocked for non-admins)
- Live unauthenticated `GET /api/v1/products/249/offer-sheet` (draft): `HTTP 404` (blocked from storefront guests)

---

*Verified against live production storage and PostgreSQL `ayaan_production` on 2026-11-26.*
