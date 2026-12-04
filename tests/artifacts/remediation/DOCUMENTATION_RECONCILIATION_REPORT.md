# Documentation & Contract Reconciliation Report (`DOC-01`)

**Branch:** `remediation/full-platform-hardening-20261204`  
**Scope:** Reconciling [`AGENTS.md`](../../../AGENTS.md), [`README.md`](../../../README.md), [`docs/README.md`](../../../docs/README.md), all affected flat files in [`docs/`](../../../docs/README.md), machine contracts in [`contracts/`](../../../contracts/README.md), and source copy drift ([`src/lib/offer-sheet.ts`](../../../src/lib/offer-sheet.ts)).  
**Governance Rules Enforced:** `docs/` strictly flat (`25` Markdown files, `0` subdirectories, `0` non-`.md` files), zero secrets printed, zero historical archive mutation (`archive/qa/`, `archive/legacy-docs/`).

---

## 1. Ground-Truth Discrepancies Reconciled

| Domain / Artifact | Pre-Remediation State | Authoritative Remediated State | Updated Files |
| :--- | :--- | :--- | :--- |
| **Framework & Package Versions** | Cited Next.js `16.3.2`, `dompurify 3.4.17`, Laravel `v13.34.0`, and `21` npm / `9` Composer CVEs | Updated to **Next.js `16.5.0`**, **`dompurify 3.5.1`**, **Laravel `v13.45.0`**, with `0` production npm / Composer vulnerabilities locally (live VPS remains `16.3.2`/`13.34.0` until deployed) | `AGENTS.md`, `README.md`, `docs/README.md`, `docs/{02,03,09,10,11,13,14,16,18,20}.md` |
| **TypeScript Build Gate & Image SSRF / CSP** | Cited `ignoreBuildErrors: true`, `dangerouslyAllowLocalIP: true`, missing GTM/Ads CSP rules, and missing Nginx static/SVG child security headers | Reconciled to **`ignoreBuildErrors: false`**, removal of `dangerouslyAllowLocalIP`, documented CSP `script-src`/`frame-src` rules in `next.config.ts`, and Nginx static/`.svg` header inheritance fixes | `docs/README.md`, `docs/{02,09,10,14,15,18,20}.md` |
| **Redis Database Allocation** | `AGENTS.md`, `README.md`, and `docs/06` listed `DB 0: Cache, DB 1: Queues` (inverted vs Laravel config) | Corrected cleanly to **`DB 0: Queues/Default (`REDIS_DB=0`), DB 1: Cache (`REDIS_CACHE_DB=1`)`** matching `backend/config/{database,queue,cache}.php` | `AGENTS.md`, `README.md`, `docs/06-DATA-AND-SCHEMA.md`, `docs/{18,20}.md` |
| **Offer Sheet Size Caps & Validity Copy** | `AGENTS.md` / `README.md` / `docs/05` listed `1.5 MB / 2.0 MB` limits; `src/lib/offer-sheet.ts:96` printed `"30 calendar days"` | Aligned with `ProductOfferSheetService.php` (**`<= 2.0 MB` target, `5.0 MB` hard throw**) and **7 calendar days** in `src/lib/offer-sheet.ts:7,96` | `src/lib/offer-sheet.ts`, `AGENTS.md`, `README.md`, `docs/{05,18,20}.md` |
| **PostgreSQL Schema & Migration Totals** | Docs listed `130` migrations and flagged `contracts/schema.sql` column/table drift (`61` tables vs `64` app tables) | Reconciled to **`131` migrations** (`2026_12_04_000001` adding `45` FK/soft-delete indexes + pruning stale warehouse permission rows), **`65` total (`64` app + `migrations`) tables**, `90` FKs, `229` non-PK indexes + PKs, and **100% parity** in regenerated `contracts/schema.sql` | `README.md`, `docs/README.md`, `docs/{04,06,18,24}.md` |
| **OpenAPI & Artisan Route Catalog** | Cited `379` routes (`250` paths / `330` ops in OpenAPI, `58` undocumented live ops, `3` retired warehouse ops) and unthrottled `/api/admin/analytics/sales-profit` | Updated to **`380` Artisan entries** (`375` `/api/*` + `5` web) and **`301` OpenAPI paths / `386` operations (100% parity, `0` missing/stale)**; documented `SEC-12` fixes (`order.update_status` + `sales-profit` middleware) | `README.md`, `docs/README.md`, `docs/{07,11,18,20,21}.md` |
| **Documentation Index & Env / Test Counts** | Root `README.md` listed `01`–`22` (`23` docs), `197` backend env keys, `2,034` PHPUnit tests, and `77` Node tests; `docs/14` & `docs/README.md` listed Nov 25 failures | Updated `README.md` to catalog all **`25` flat docs (`01`–`24` + `README.md`)**, `214` backend `env()` keys, **`2,135` PG16 PHPUnit tests** (`2,134` pass, `1` audited path-skip), **`80` Node deploy/gate tests**, and **`42/42` Chrome E2E** scenarios | `README.md`, `docs/README.md`, `docs/{04,12,14,16,20}.md` |
| **Security & Infrastructure / Backup Status** | `docs/09`, `docs/15`, `docs/16`, `docs/24` still showed unpatched `SEC-01..SEC-13` and legacy backup bugs (`SEC-03`) | Updated register to distinguish **`FIXED_LOCAL`**, **`OPEN_OWNER_DECISION`** (`SEC-08`), **`HARDENED_PARTIAL`** (`SEC-10`), and **`[REQUIRES_OPERATOR_AUTH]`** VPS runtime tasks backed by `scripts/ops/*` and `scripts/backup/*` v2 | `docs/README.md`, `docs/{06,08,09,12,13,15,16,18,24}.md` |
| **`AGENTS.md` Rule 3 (`EnsureEmailIsVerified`)** | Stated unconditionally that `EnsureEmailIsVerified` guards commercial order creation | Clarified accurately that `verified` alias is registered in `bootstrap/app.php` while re-attachment strictly to `POST /api/v1/orders` awaits owner commercial decision | `AGENTS.md`, `README.md`, `docs/{05,08,09,18}.md` |

---

## 2. Docs Structure & Relative Link Integrity

- **`docs/` Directory Verification:** `25` Markdown files (`README.md`, `01-PROJECT-OVERVIEW.md` .. `24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md`), **`0` subdirectories**, **`0` non-Markdown files**.
- **Relative Link Audit:** Verified programmatically across `README.md`, `AGENTS.md`, and all `25` files under `docs/`. Zero broken relative Markdown links remain (the reference to `tests/artifacts/remediation/OWNER_DECISIONS_AND_LIVE_ACTIONS_REQUIRED.md` resolves cleanly alongside this report batch).
- **Protected Archives:** `archive/qa/` and `archive/legacy-docs/` and `<!-- BEGIN:nextjs-agent-rules -->` in `AGENTS.md` were preserved untouched.
