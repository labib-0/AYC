<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AYAAN CLOTHING (AYC) — AI Agent Operational & Architectural Directives

**Document Purpose**: Definitive guidelines, architectural constraints, test expectations, and operational boundaries for AI coding agents working in the AYC repository.
**Audience**: AI Agents, LLM Pair Programmers, Software Engineers.
**Authoritative Status**: Active Repository Directive.

---

## 1. Core Architectural Directives

1. **Decoupled Topology**:
   - The frontend is built on **Next.js 16.5.0** (Turbopack, App Router, React 19) located at the repository root and `src/`.
   - The backend is built on **Laravel 13.x** (`v13.46.0`, PHP 8.4) located in `backend/`.
   - Storefront and admin share the Next.js App Router codebase. Admin routes live under `src/app/efg27/` (`/efg27/*`) and receive administrative header injection via `scripts/admin-proxy.js` on port 3001. Legacy `/ayc` and `/admin` routes are retired with HTTP 404.
   - Database persistence is **PostgreSQL 16** (`ayaan_production` in production, `ayaan_testing` in test suites).
   - In-memory caching, sessions, and queues are managed via **Redis 7.x** (DB 0: Queues/Default, DB 1: Cache).

2. **Single-Pointer Shared-Release Deployment Model**:
   - Production lives on an isolated Hostinger VPS (`200.97.169.230`) under `/var/www/ayaan`.
   - The active release is pointed to by atomic symlink `/var/www/ayaan/current -> /var/www/ayaan/releases/release_<timestamp>_<sha>`.
   - Both frontend and backend reside inside the **same immutable release directory** to guarantee 100% commit SHA parity.
   - Persistent storage, media files, and environment files reside in `/var/www/ayaan/shared/` and are symlinked into active releases.
   - Never mutate files directly in `/var/www/ayaan/current/` or `/var/www/ayaan/releases/`.

3. **Authoritative Git Repository & CI/CD Deployment Rules**:
   - The authoritative production remote is **`ayaanclproject26-max/ayaan`**.
   - Primary deployment branch is **`main`**. In GitHub Actions, pushes to `main` run frontend and backend validation; deployment to the production VPS is triggered only when the repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true` and both validation jobs pass.
   - Pushes to **`development`** and pull requests strictly run validation only and never deploy to production.
   - Only `main` and `development` are permanent branches. Agents should commit coherent, reviewed batches directly to `development` using a non-force fast-forward update after rechecking the remote head. Do not create extra branches unless strictly necessary; remove any agent-created temporary branch once its work is safely integrated. Never force-push either permanent branch. Production promotion remains explicitly authorized.
   - Manual production deployments via `workflow_dispatch` require explicit authorization (`enable_deployment: true`) targeting branch `main`.
   - **Deployment Environment Model (Hostinger VPS + GitHub Actions CI)**:
     - *GitHub Actions Validation*: Automated CI running linters, tests, and builds in isolated Ubuntu runners on `development` and `main`.
     - *Production VPS Deployment*: Full-stack atomic single-pointer release to Hostinger VPS `200.97.169.230` (`https://ayaanclothing.com`) under `/var/www/ayaan/current`, triggered only from `main` (never from `development`).
     - *Historical Note*: Earlier frontend-only Vercel previews are decommissioned (`vercel.json` absent; production runs exclusively on Hostinger VPS).

---

## 2. Platform Invariants & Rules

1. **Product Position Sorting & Serial Numbers**:
   - Products maintain a manual integer `sort_order` column (`0, 1, 2...`).
   - The admin UI displays an explicit `Serial No.` column (`1, 2, 3...`) reflecting this order.
   - Repositioning via the three-dot Sort modal or drag-and-drop must preserve sequential ordering without duplicate ranks.
   - **Pinned Hierarchy Invariant**: Products flagged `is_pinned = true` must always remain at the top of the catalog (`sort_order` preceding all unpinned products).
   - **Auto-Placement on Publish & Published Edit**: Both newly created/published unpinned products and already-published unpinned products edited by an admin move to the first unpinned slot (`pinnedCount + 1`) across both Admin Products and Storefront Featured Products.
   - **Storefront Featured Ordering Invariant**: The storefront Featured Products section must strictly follow the admin catalog sequence (`sort_order ASC`), without pinned items artificially displacing earlier manual catalog entries.

2. **Commercial Export Documents**:
   - **Product Offer Sheets**: Exactly one A4 page per product, containing only the first eight product images at most, with the remaining space for specifications and pricing. Verify the actual rendered page count; never add continuation pages or silently clip commercial data. Canonical PDFs are pre-generated, compressed ($\le 2.0$ MB target, 5.0 MB hard limit), and cached on disk. Order downloads merge these single-page PDFs using `PdfMergerService`.
   - **Proforma Invoices (PI)**: Dynamic order-specific documents generated on-the-fly containing banking coordinates and order pricing.
   - **SHA-256 Byte Parity**: The exact PDF artifact downloaded by the browser must be identical to the PDF attached to transactional order emails.

3. **Mandatory Identity Verification**:
   - Buyers are expected to verify their email address before completing checkout. The middleware alias `verified` (`EnsureEmailIsVerified`) is registered in `backend/bootstrap/app.php` (re-attaching it to `POST /api/v1/orders` in `backend/routes/api.php` is tracked as an owner commercial decision).
   - Google OAuth (Socialite) is strictly isolated to customer accounts and cannot grant administrative role privileges.

4. **Explicitly Excluded Feature Boundary**:
   - **Do NOT start, design, implement, or create specifications for the Admin Page Builder / CMS feature**. It is an unapproved future initiative.

---

## 3. Testing & Verification Standards

Before completing any task, agents must run the relevant test suites:
- **Frontend Typecheck**: `npx tsc --noEmit`
- **Product Sorting & Reconciliation**:
  - `npx tsx tests/product-serial-number-and-position-sorting.test.ts`
  - `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts`
  - `npx tsx tests/storefront-featured-products-ordering-cases.test.ts`
  - `npx tsx tests/admin-drag-drop-reorder.test.ts`
- **Deployment Safety Guard**: `node --test tests/deploy-production-script.test.mjs` (77 tests)
- **Production Build**: `npm run build`
- **Backend Tests**: `cd backend && ./vendor/bin/phpunit`

---

## 4. Documentation & Ground-Truth Governance

1. **Zero Fabrication**: Never invent undocumented endpoints, fake test results, speculative configurations, or nonexistent features.
2. **Preserve Historical Records**: Never delete historical QA reports (`archive/qa/`, `archive/legacy-docs/`) or deployment audit logs. They are permanent verification evidence.
3. **Zero Secrets in Documentation**: Never commit or document real passwords, API secret keys, database credentials, or private SSH keys.
4. **Authoritative Master Index**: Maintain cross-links in [`docs/README.md`](docs/README.md) and index all canonical documentation files from it (keeping `docs/` strictly flat with machine contracts in [`contracts/`](contracts/)).


<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
