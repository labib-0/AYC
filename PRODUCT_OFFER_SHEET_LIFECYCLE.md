# PRODUCT OFFER SHEET LIFECYCLE

**Permanent Business Rule:**  
> Every successful product save must trigger regeneration of the latest saved product Offer Sheet.

---

## 1. Architecture Overview

```mermaid
flowchart TD
    A["Admin saves product\n(create or update)"] --> B["ProductController::store()\nor ::update()"]
    B --> C["Validate & persist\nproduct + relationships"]
    C --> D["Commit DB transaction"]
    D --> E["Product::saved() observer fires"]
    E --> F{Status = published?}
    F -- Yes --> G["Product::scheduleOfferSheetRegeneration(productId)"]
    F -- No --> H["Skip — draft products\ngenerate on first publish"]
    G --> I["De-duplication guard\n(already scheduled for this ID?)"]
    I -- Duplicate --> J["Return — already queued"]
    I -- New --> K["DB::afterCommit() callback registered"]
    K --> L["After transaction commits:\ncompute fingerprint\nupdateOrCreate ProductOfferSheet record\ndispatch GenerateProductOfferSheetJob"]
    L --> M["Queue worker picks up job"]
    M --> N["ProductOfferSheetService::getOrGenerate()"]
    N --> O{Fingerprint unchanged?}
    O -- Cache HIT --> P["Return existing PDF — no regeneration"]
    O -- Stale / New --> Q["Generate PDF via Dompdf\nAtomic file replace\nUpdate artifact record\nSet status = ready"]
    Q --> R["Old PDF preserved until\nnew one successfully written"]
```

---

## 2. Trigger Architecture

### Model Observer (`app/Models/Product.php`)

```php
static::saved(function (Product $product) {
    if ($product->status === 'published') {
        static::scheduleOfferSheetRegeneration((int) $product->id);
    }
});
```

Fires on **every** `save()`, `update()`, `saveQuietly()` call that results in a database write for a published product.

### `scheduleOfferSheetRegeneration()` (safe after-commit dispatch)

```php
public static function scheduleOfferSheetRegeneration(int $productId): void
{
    if (in_array($productId, static::$offerSheetScheduledIds, true)) {
        return; // De-duplication: prevent multiple jobs per request
    }
    static::$offerSheetScheduledIds[] = $productId;

    DB::afterCommit(function () use ($productId) {
        // Clear de-duplication guard
        static::$offerSheetScheduledIds = array_values(
            array_diff(static::$offerSheetScheduledIds, [$productId])
        );

        $p = Product::find($productId);
        if (!$p || $p->status !== 'published') return;

        $service = app(ProductOfferSheetService::class);
        ProductOfferSheet::updateOrCreate(
            ['product_id' => $p->id],
            ['status' => ProductOfferSheet::STATUS_PROCESSING, ...]
        );

        GenerateProductOfferSheetJob::dispatch($p->id, true);
    });
}
```

> [!IMPORTANT]
> `DB::afterCommit()` guarantees the job is **never dispatched for a rolled-back transaction**. The job always reads fully committed product data.

---

## 3. Fields That Trigger Regeneration

The fingerprint (`ProductOfferSheetService::computeFingerprint()`) incorporates:

| Field Category | Fields |
|---|---|
| Core identity | `id`, `sku`, `name`, `slug` |
| Content | `description`, `design_type`, `material/fabric`, `size_description`, `colour_description`, `specifications` |
| Commercial | `cbm`, `gross_weight`, `unit_weight_kg`, `moq`, `standard_price`, `wholesale_price` |
| Pricing tiers | All `ProductPricingTier` records (id, min/max qty, unit price) |
| Packaging | All `ProductShippingPackageProfile` records |
| Images | All `ProductImage` records (URL, is_primary, sort_order, file checksum) |
| Brand | Brand name, logo URL, logo file checksum |
| Exporter | Company name, address, WhatsApp, email (from `SystemSetting`) |
| Layout | `LAYOUT_VERSION` constant |

Any change to any of these fields automatically invalidates the fingerprint and triggers regeneration.

---

## 4. Queue Job (`app/Jobs/GenerateProductOfferSheetJob.php`)

| Property | Value |
|---|---|
| Queue | `config('order.emails.queue', 'default')` |
| Tries | 3 |
| Backoff | 30s, 90s, 180s |
| Timeout | 180s |
| `afterCommit()` | ✅ Always |
| Atomic replace | ✅ Old PDF never removed before new one written |

### Failure behavior

1. On failure: Laravel retries up to 3 times with backoff
2. After all retries exhausted: job moves to `failed_jobs` table
3. Previous valid PDF remains accessible during and after failure
4. Failed generation is visible in Admin via the Offer Sheet status API

---

## 5. Storage Convention

```
storage/app/local/product_offer_sheets/{product_id}/OFFER_SHEET_{fingerprint}.pdf
```

- One canonical file per product per fingerprint version
- Old fingerprint files are cleaned up during generation
- Atomic write: new file written to temp path, then renamed
- `ProductOfferSheet` database record stores: `file_path`, `fingerprint`, `filesize_bytes`, `checksum_sha256`, `page_count`, `generated_at`, `status`

---

## 6. Admin Regeneration Controls

### Via API

```
POST /api/v1/products/{id}/offer-sheet/regenerate  (Admin RBAC required)
POST /api/v1/products/bulk-offer-sheet             (Admin RBAC required)
GET  /api/v1/products/{id}/offer-sheet             (returns status + download URL)
```

### Via Artisan

```bash
# Audit all products (dry-run)
php artisan ayaan:pregenerate-offer-sheets --dry-run

# Regenerate all published products
php artisan ayaan:pregenerate-offer-sheets --force

# Regenerate specific product
php artisan ayaan:pregenerate-offer-sheets --product=42 --force

# Queue all regenerations (background)
php artisan ayaan:pregenerate-offer-sheets --queue --force

# Aliases
php artisan ayaan:reconcile-offer-sheets
php artisan products:reconcile-offer-sheets
```

---

## 7. Cache Invalidation

The `ProductOfferSheetService::getOrGenerate()` method:
1. Computes the current product fingerprint
2. Checks the `ProductOfferSheet` record for a matching fingerprint + `status = ready` + file on disk
3. If all three match: returns cached PDF (cache HIT)
4. If any mismatch: regenerates and atomically replaces

**After a product update**, the fingerprint computed from new data will differ → next download request regenerates if the background job hasn't finished yet, or returns the already-regenerated PDF.

Download and preview endpoints always read from the `ProductOfferSheet` record, never from a stale cache path.

---

## 8. Create vs. Update Lifecycle

| Event | Behavior |
|---|---|
| New product created (`status=published`) | `ProductController::store()` creates pending `ProductOfferSheet` record + dispatches `GenerateProductOfferSheetJob` |
| New product created (`status=draft`) | No immediate generation; triggered on first publication |
| Product updated (`status=published`) | `Product::saved()` → `scheduleOfferSheetRegeneration()` → after-commit job dispatch |
| Product updated (stays `status=draft`) | No generation (not visible to customers) |
| Product published (draft → published) | `Product::saved()` fires → triggers generation |
| Product unpublished | No new generation dispatched |
| Product image changed | Image checksum in fingerprint changes → stale → regenerated |
| Brand logo changed | Brand logo checksum in fingerprint changes → stale → regenerated |
| Company profile changed | Exporter fingerprint changes → all products with that exporter become stale |

---

## 9. Tests

| Test File | Coverage |
|---|---|
| `tests/product-offer-sheet-lifecycle.test.ts` | Full lifecycle: generation, fingerprint, persistence, job behavior |
| `tests/offer-sheet-complete-lifecycle.test.ts` | Architecture, job, modal, bulk generation |
| `tests/admin-product-offer-sheet-action.test.ts` | Admin UI row action, modal |
| `tests/offer-sheet-distinct-pricing-tiers.test.ts` | Pricing tiers in fingerprint, layout version |
| `tests/offer-sheet-removed-content-verification.test.ts` | Confirms no summary cover page |
| `backend/tests/Feature/Product/` | Product creation, RBAC, inventory separation |

---

## 10. Operational Recovery

| Scenario | Recovery Action |
|---|---|
| Offer Sheet shows "generating" for >5 min | Check `failed_jobs` table; retry via admin UI or `php artisan queue:retry all` |
| PDF file missing but record says ready | Run `php artisan ayaan:pregenerate-offer-sheets --product={id} --force` |
| All products stale after template change | Run `php artisan ayaan:pregenerate-offer-sheets --force` |
| Corrupted PDF | Force-regenerate; old file preserved as fallback until new one succeeds |
| Fingerprint mismatch after data import | Run dry-run audit, then `--force` regeneration |

---

*Document maintained by AYAAN CLOTHING AI Operations — Last updated 2026-11-26*
