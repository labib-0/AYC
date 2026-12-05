# Product lifecycle and single-page offer sheets

## Scope and release coordination

Owner-requested changes, 6 December 2026 (Asia/Dhaka), based on `be4cd2cc2f76f1061c9974c6488fe99bab349220`:

| Requirement | Implementation contract |
| --- | --- |
| One-page offer sheet | Exactly one A4 page per product. Use at most the first eight images in the canonical gallery order; keep specifications and every pricing tier on the same page. Multi-product packs contain one page per product. |
| Reusable draft Product IDs | Drafts can share manual IDs with drafts or published products. Publishing and saving a published product enforce case-insensitive, trimmed uniqueness against other non-deleted published products. Numeric record ID, SKU, and slug remain separate. |
| Optional deletion date | Admin selects a date, inclusive in Asia/Dhaka. Expiry is midnight at the start of the following day. Null cancels the timer; changing it requires the existing product.delete permission. |
| Product Trash | Ordinary manual, bulk, and timed deletion keep products for 60 days. Restoration clears the timer. Expired retention cannot be restored; daily cleanup purges it while preserving commercial and inventory audit history. |

The owner confirmed **date only, delete at the end of that day in Bangladesh time**. For example, selecting 10 December 2026 means a cutoff of 11 December 00:00 Asia/Dhaka (`2026-12-10T18:00:00Z`).

This work is prepared on `development` while Antigravity deploys the preceding release. The presence of this report does not establish production deployment or successful CI; observed validation and rollout results belong below.

## Important implementation decisions

- A forward migration removes both older Product ID constraints and introduces `products_published_product_id_ci_unique`. An advisory lock serializes publication attempts; an expired holder is safely moved to Trash before its code is reused.
- Only `scheduled_deletion_date` and `trash_expires_at` are stored. `scheduled_deletion_at` is derived from the Bangladesh date and exposed publicly for client expiry handling. Public queries, purchase validation, active admin views, and date-aware caches enforce expiry without waiting for cron.
- `products:expire` runs every minute. `products:purge-trash` runs at 02:10 Asia/Dhaka with scheduler locks. Existing Trash receives a fresh 60-day grace period at migration time. Ordinary deletion does not erase shared files or historical document references.
- Inventory adjustment records previously cascaded when a product's inventory was deleted. The migration makes their inventory link nullable with `ON DELETE SET NULL`, backfills a product snapshot, and preserves the actor and quantity history. New adjustments capture the same snapshot.
- A restored product returns as a draft when publication permission, readiness, or published-only ID availability prevents restoring it as published. SKU/slug conflicts remain explicit; expired retention returns HTTP 410.
- Canonical and browser PDF renderers both enforce the page count. Gallery space is reduced before specification/pricing typography. Content that cannot fit on a readable page produces an explicit generation error; it is not clipped or placed on an extra page. The layout fingerprint invalidates older multi-page caches while preserving download/email byte parity.

## Validation evidence

### Local review

- Frontend lifecycle suite: **23/23 passing**. Default storefront regression gate: **54/54 suites plus contract fixtures passing**; live integrations are correctly blocked because this workspace has no local API server.
- Modified frontend files pass TypeScript with zero diagnostics and ESLint with zero errors. Existing style warnings remain non-blocking.
- Focused offer-sheet and related pricing/document Node tests: **37 passing**.
- Deployment safety, release-gate, storefront runner, and scheduler reconciliation tests: **114/114 passing** after the scheduler integration.
- Browser PDF fixtures for zero, one, eight, and twelve source images contain one page; a two-product fixture contains two pages.
- The eight-image and dense browser fixtures were visually inspected with an independent PDF renderer. Images, all specification rows, and all five dense-fixture prices fit without overlap or clipping.
- The bundled Poppler font substitution produces incorrect spacing even for a minimal base-14 jsPDF example. PyMuPDF renders the same fixture correctly; this environment-specific viewer behavior is not treated as an application layout failure.
- OpenAPI and both workflow files parse as YAML. HTTP route identifiers are unchanged. Exact schema/OpenAPI parity, backend behavior, and full build/E2E results require the CI run.

### Required CI gates

Both workflows include focused product lifecycle tests and `OfferSheetSinglePageTest`, followed by the existing full frontend, PHPUnit, PostgreSQL schema, OpenAPI, dependency audit, deployment safety, and real browser gates. PDF fixtures are uploaded as `product-offer-sheet-fixtures` from `backend/tests/artifacts/product-changes/` for visual inspection.

The first development candidate (`e900bb4601e049e48e9fecc76c1e50288b5e962e`, run `47563644946`) passed PHP syntax, Composer validation/audit, migration execution, and column/FK/check parity. The exact index catalog gate identified a snapshot serialization difference (`btrim` versus PostgreSQL 16 `TRIM(BOTH FROM ...)`). The snapshot was corrected to the migration output; the gate was retained. Focused PHP tests had not yet run when that gate stopped the job.

**Final CI result: pending the corrected candidate.**

## Deployment requirements

Use the existing immutable release procedure and forward migrations. Deployment now invokes the scoped scheduler reconciliation helper before activation, validating native schedule timezones and preserving unrelated cron entries with a private backup. Ambiguous or duplicate scheduler configurations abort activation. The active cron must invoke `/var/www/ayaan/current/backend/artisan schedule:run` each minute; verify the current schedules using `schedule:list`. Do not reverse this migration after drafts share IDs or inventory history has been detached from deleted inventory.

After rollout, verify the exact commit through the release health endpoint, exercise duplicate draft/save versus publish conflict, create and cancel a Bangladesh date timer, inspect Trash retention/restoration, and download a canonical one-page offer sheet. Check the scheduler and queue from the active release. Production status must be recorded from observed deployment evidence, not inferred from a successful push.

At **6 December 2026, 02:11:37 Asia/Dhaka**, the live `/api/v1/health` response reported the preceding release `be4cd2cc2f76f1061c9974c6488fe99bab349220`, release ID `release_20261205_195225_be4cd2c`, with database/cache/queue healthy. This confirms the earlier application release reached the VPS.

**Product-feature production rollout: pending successful final CI and promotion.**
