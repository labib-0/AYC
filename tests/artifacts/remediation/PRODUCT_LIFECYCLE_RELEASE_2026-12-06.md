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

This work is prepared on `development`; the owner has now confirmed Antigravity finished the preceding release rollout. The presence of this report does not establish production deployment or successful CI; observed validation and rollout results belong below.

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
- Modified frontend files pass TypeScript with zero diagnostics and ESLint with zero errors. Existing style warnings remain non-blocking. The later workflow suites for invoice validity, storefront preview, geographic access, admin security/routing, delivery/cancellation, partial shipments, and order/cart dashboards also passed locally after their unchanged dependencies were materialized; the full CI build and browser jobs remain authoritative.
- Focused offer-sheet and related pricing/document Node tests: **63/63 passing across 13 suites**, including the reconciled legacy full-stock suite.
- Deployment safety, release-gate, storefront runner, and scheduler reconciliation tests: **114/114 passing** after the scheduler integration.
- Browser PDF fixtures for zero, one, eight, and twelve source images contain one page; a two-product fixture contains two pages.
- The eight-image and dense browser fixtures were visually inspected with an independent PDF renderer. Images, all specification rows, and all five dense-fixture prices fit without overlap or clipping.
- The bundled Poppler font substitution produces incorrect spacing even for a minimal base-14 jsPDF example. PyMuPDF renders the same fixture correctly; this environment-specific viewer behavior is not treated as an application layout failure.
- OpenAPI and both workflow files parse as YAML. HTTP route identifiers are unchanged. The corrected CI candidate passed exact PostgreSQL schema and OpenAPI route parity; full-suite/build/E2E results remain separate gates.

### Required CI gates

Both workflows include focused product lifecycle tests and `OfferSheetSinglePageTest`, followed by the existing full frontend, PHPUnit, PostgreSQL schema, OpenAPI, dependency audit, deployment safety, and real browser gates. PDF fixtures are uploaded as `product-offer-sheet-fixtures` from `backend/tests/artifacts/product-changes/` for visual inspection.

The first development candidate (`e900bb4601e049e48e9fecc76c1e50288b5e962e`, run `47563644946`) passed PHP syntax, Composer validation/audit, migration execution, and column/FK/check parity. The exact index catalog gate identified a snapshot serialization difference (`btrim` versus PostgreSQL 16 `TRIM(BOTH FROM ...)`). The snapshot was corrected to the migration output; the gate was retained. Focused PHP tests had not yet run when that gate stopped the job.

The corrected candidate (`011fdb7d23062e668e17fcf48ee80171b127c833`, run `47564125233`) passed exact PostgreSQL schema parity, OpenAPI route certification, all 17 focused product lifecycle cases, and all 18 focused offer-sheet cases. Full frontend typecheck, lint, lifecycle tests, storefront regression, and deployment safety gates also passed. A legacy frontend offer-sheet suite still required continuation pages and twelve images; those assertions were reconciled with the owner-requested single-page/eight-image contract while preserving full-stock quantity checks. The revised seven-case suite also verifies 9, 12, 16, and 29 source images remain one page, all commercial text survives, and zero/unknown stock never becomes MOQ.

The actual backend fixture artifact from run `47564125233` (artifact `15950494952`, SHA-256 `4be3d3e98bb3a597aad2b573bba9675242607381f42da0a54bb237645cfad5e4`) was downloaded and independently parsed. All pages are A4. Zero-, one-, eight-, and twelve-source-image fixtures each contain exactly one page, as do dense multi-tier and extended-Unicode fixtures. Both direct and canonical two-product fixtures contain exactly two pages. Visual inspection of the eight-image, dense, extended-Unicode, zero-image, and both canonical merged pages confirmed readable content, first-eight image ordering, all pricing rows, and no overlap or clipping.

Both workflows additionally validate the real Laravel `schedule:list --json` output with the same scheduler verifier used during deployment, including the native Asia/Dhaka purge timezone.

The full backend suite on `011fdb7d` completed **2,177 tests / 13,101 assertions** with **one error and ten failures**. These exposed additional legacy duplicate-draft expectations, an over-broad public-detail filter, changed omitted-status/full-stock validation behavior, and two unordered-data expectations. The 17 new lifecycle tests passed again within the full run. The follow-up restores the original public-detail visibility/price-redaction behavior with only an added expiry cutoff, restores omitted-status publication validation, and aligns its publish-permission check. Four remaining legacy tests now allow duplicate draft IDs while keeping distinct slug/SKU checks. Two new lifecycle regression cases cover those runtime corrections (19 cases in that focused file; the new cases await CI). The two order-sensitive tests retain exact size membership without asserting unspecified database order and select the named sent demo quotation for bank details. Both workflows now run the eight affected classes in an early compatibility gate as well as the complete suite.

The successful schema catalog comparison on `011fdb7d` covered **64 tables, 90 foreign keys, 230 indexes, and six check constraints**. Composer audit found no security vulnerability advisories, and OpenAPI route certification passed.

**Final CI result: pending the final reconciled candidate.**

## Deployment requirements

Use the existing immutable release procedure and forward migrations. Deployment now invokes the scoped scheduler reconciliation helper before activation, validating native schedule timezones and preserving unrelated cron entries with a private backup. Ambiguous or duplicate scheduler configurations abort activation. The active cron must invoke `/var/www/ayaan/current/backend/artisan schedule:run` each minute; verify the current schedules using `schedule:list`. Do not reverse this migration after drafts share IDs or inventory history has been detached from deleted inventory.

After rollout, verify the exact commit through the release health endpoint, exercise duplicate draft/save versus publish conflict, create and cancel a Bangladesh date timer, inspect Trash retention/restoration, and download a canonical one-page offer sheet. Check the scheduler and queue from the active release. Production status must be recorded from observed deployment evidence, not inferred from a successful push.

At **6 December 2026, 02:11:37 Asia/Dhaka**, the live `/api/v1/health` response reported the preceding release `be4cd2cc2f76f1061c9974c6488fe99bab349220`, release ID `release_20261205_195225_be4cd2c`, with database/cache/queue healthy. This confirms the earlier application release reached the VPS.

The owner supplied Antigravity's completed rollout report for `be4cd2c`, confirming migration, backup-restore, live route, PM2, Supervisor, and release-pointer checks. It also confirmed `ENABLE_PRODUCTION_DEPLOYMENT=false` and `ENABLE_PRODUCTION_MIGRATIONS=true`; `labib-0` has push access without repository admin permission. Automatic validation can therefore succeed while the deployment job remains skipped. The new manual rollout prompt rechecks these conditions and requires the exact verified `main` SHA.

The reported existing backup scripts still target legacy storage/environment paths. The new rollout prompt requires a fresh verified backup covering active shared public/private media and shared environment files, in addition to the database, and asks for an explicit report on recurring backup coverage. The separately reported missing Stripe webhook secret remains an owner configuration item; no secret is invented or committed as part of these product features.

**Product-feature production rollout: pending successful final CI and promotion.**
