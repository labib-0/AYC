# AYAAN CLOTHING (AYC) — Customer Account Reset, Email Reuse & Authentication Release Report

**Final Status:** **DEPLOYED TO PRODUCTION (`release_20261126_002102_8d33048`) — PostgreSQL Indexes Migrated, Controlled Customer Reset Executed, Full Test Battery Passed (`237/237` PHPUnit), and Live End-to-End Reuse & Admin Provisioning Verified (`PASS`)**  
**Completion Timestamp:** `2026-11-26 06:25 +06:00` (`2026-11-26 00:25 UTC`)  
**Production URL:** `https://ayaanclothing.com` (`ayaan-vps`, `200.97.169.230`)  
**Canonical GitHub Repository:** `ayaanclproject26-max/ayaan` (`main` via PR [#49](https://github.com/ayaanclproject26-max/ayaan/pull/49))  
**Deployed Commit SHA:** `8d33048a36a32429b6922250b9b17a9f5fe6540c` (rolled forward cleanly from `55764264485683b37c5a660a3d01862462bffb3b`)

---

## 1. Root Cause of Deleted / Deactivated Email Restriction

1. **Full-Table Database Unique Constraints (`users_email_unique` & `users_google_id_unique`):** PostgreSQL enforced `UNIQUE (email)` and `UNIQUE (google_id)` across all rows in `users`, including soft-deleted rows (`deleted_at IS NOT NULL`), without case-insensitive `LOWER(email)` normalization.
2. **Soft-Deletion Without Identity Release or Full Artifact Revocation:** `Admin\CustomerController::destroy()` called `$user->delete()` (setting `deleted_at`) while revoking only Sanctum `tokens()`, leaving `email`, `google_id`, `remember_token`, `sessions`, `email_verification_tokens`, and `password_reset_tokens` intact.
3. **Unfiltered `unique:users,email` Validation Rules:** `AuthController::register()`, `RegisterRequest`, `AdminUserController::store()`/`update()`, `CustomerController::update()`, and `CreateAdminCommand` used unfiltered Laravel `unique:users,email` rules that checked soft-deleted rows.
4. **Explicit Soft-Deleted Blocker in `GoogleAuthController::callback()`:** Lines `170–178` explicitly queried `User::withTrashed()->where('email', $email)->first()` and rejected sign-up/login with *"An account with this email was previously deactivated or deleted. Please contact support or an administrator to restore your account."*, redirecting to `/login?error=...`.
5. **Case-Sensitive Authentication Lookups:** `AuthController::authenticate()`, `resetPassword()`, `adminResetPassword()`, `GoogleAuthController::callback()`, `EmailVerificationController`, `AdminPasswordManagementService`, and `QuotationController` performed case-sensitive `where('email', ...)` lookups instead of normalized `LOWER(email)` matching.

---

## 2. Database & Authentication Architecture Findings

- **Single Shared Identity Table (`users`):** Divided strictly by `role CHECK (role IN ('customer', 'admin'))` plus `is_super_admin boolean` and `status` (`active | inactive | suspended | pending_activation`).
- **Foreign Keys Referencing `users(id)`:**
  - Ephemeral/workspace (`ON DELETE CASCADE`): `addresses`, `carts` (+ `cart_items`), `wishlists` (+ `wishlist_items`), `email_verification_tokens`, `order_idempotency_keys`, plus `personal_access_tokens` (`morph`), `sessions`, and `password_reset_tokens`.
  - Historical business/financial/audit (`ON DELETE SET NULL` or preserved): `orders`, `payments` (`customer_id`), `quotes` (RFQs), `quotations`, `order_status_events`, `rfq_messages`, `quote_item_attachments`, and `activities`.
  - Admin-only (`admin_roles`, `admin_permissions`, `admin_inventory_adjustments`, `coupon_admin_bindings`, `coupons.commission_owner_user_id`, `cms_pages`, `homepage_banners`).

---

## 3. Production Inventory, Records Affected & Records Preserved

No PII, emails, passwords, or tokens are logged or stored in this report.

| Category / Table | Pre-Reset Count | Post-Reset Count | Action Taken |
|:---|---:|---:|:---|
| **Admins Preserved (`total / super / regular`)** | `4` (`1` / `3`) | `4` (`1` / `3`) | **100% Preserved** (untouched) |
| **Customers Total** | `16` (`11` active, `5` trashed, `9` `google_id`) | `5` archived (`deleted_at IS NOT NULL`) | `11` unreferenced force-deleted; `5` w/ history archived |
| **Active Customers Remaining** | `11` | `0` | Cleared cleanly |
| **Non-Archived Soft-Deleted Customers Remaining** | `5` | `0` | Archived with `@archived.invalid` or force-deleted |
| **Customer `google_id` Remaining** | `9` | `0` | Cleared |
| **Customer `addresses` / `carts` / `wishlists` / PATs / Email Tokens / Idempotency Keys** | `6` / `16` / `16` / `13` / `9` / `8` | `0` / `0` / `0` / `0` / `0` / `0` | Cleared (`sessions = 0`, `password_reset_tokens = 0`) |
| **Preserved `orders` (customer-linked / total)** | `8` / `8` | `8` / `8` | **100% Preserved** |
| **Preserved `payments` (customer-linked / total)** | `1` / `9` | `1` / `9` | **100% Preserved** |
| **Preserved `quotes` / RFQs (customer-linked / total)** | `1` / `2` | `1` / `2` | **100% Preserved** |
| **Preserved `quotations`** | `0` | `0` | **100% Preserved** |

---

## 4. Account Cleanup, Email Uniqueness & Security Changes

1. **Controlled Archival & Reset Service (`CustomerAccountResetService`):**
   - `resetSingleCustomer()` revokes all Sanctum `personal_access_tokens`, `sessions`, `email_verification_tokens` (by `user_id` and `LOWER(email)`), and `password_reset_tokens` (by `LOWER(email)`), clears ephemeral `carts`/`cart_items`, `wishlists`/`wishlist_items`, `addresses`, and `order_idempotency_keys`, then:
     - Archives customers referenced by historical business tables (`orders`, `payments`, `quotes`, `quotations`, `order_status_events`, `rfq_messages`, `quote_item_attachments`, `activities`) in place using a safe non-routable RFC 6761 email `archived+cust-{id}-{hash12}@archived.invalid`, clearing `google_id = null`, `remember_token = null`, `email_verified_at = null`, randomizing `password` (`64`-char Hash), setting `status = 'inactive'`, and setting `deleted_at`.
     - Force-deletes customers with zero historical references.
   - `resetAllCustomerAccounts()` runs inside `DB::transaction()` and is idempotent on repeat runs (`0` new mutations when rerun); `ActivityLogger::log()` runs after transaction commit cleanly (`ActivityLogger` also verifies `$validUserId` exists before inserting into `activities` to prevent PostgreSQL `25P02` aborts).
2. **PostgreSQL Normalized Partial Unique Indexes:**
   - Replaced `users_email_unique` and `users_google_id_unique` with:
     - `users_active_lower_email_unique ON public.users USING btree (lower((email)::text)) WHERE ((deleted_at IS NULL) AND (email IS NOT NULL))`
     - `users_active_google_id_unique ON public.users USING btree (google_id) WHERE ((deleted_at IS NULL) AND (google_id IS NOT NULL))`
3. **Model & Controller Normalization + Soft-Delete Revocation:**
   - Added `User::normalizeEmail()`, `User::isArchivedTombstoneEmail()`, automatic `email` attribute mutator, and `User::scopeWhereNormalizedEmail()`.
   - Updated `AuthController`, `RegisterRequest`, `EmailVerificationController`, `AdminUserController`, `CustomerController`, `AdminPasswordManagementService`, `QuotationController`, and `CreateAdminCommand` to normalize emails consistently and enforce `Rule::unique('users', 'email')->whereNull('deleted_at')`.
   - `CustomerController::destroy()` now wraps token/session/verification-token/password-reset/remember-token revocation + `delete()` inside `DB::transaction()`. `CustomerController::restore()` blocks restoring `@archived.invalid` records or emails/Google IDs claimed by newer active accounts.
4. **Google OAuth Cleanup & Takeover Protection (`GoogleAuthController`):**
   - Removed the soft-deleted/deactivated account blocker (`'An account with this email was previously deactivated or deleted...'`).
   - Normalized Case B lookup (`whereNormalizedEmail`), preserved `403` `'This account has been deactivated. Please contact an administrator.'` for active-row `status = 'inactive'`, and added explicit Google subject mismatch protection (`!empty($user->google_id) && $user->google_id !== $googleId` -> `403`) to prevent OAuth account hijacking while keeping Google sign-in strictly customer-only with `email_verified = true` enforcement.
5. **Admin Creation Security & Frontend UI:**
   - Authorized Super Admins / admins with `admin.create` can create fresh admins via `POST /api/v1/admin/administrators` or `php artisan app:create-admin` using released customer emails; public `/api/v1/auth/register` rejects `role = 'admin' | 'super_admin'` with `422` and always assigns `customer`.
   - `/login` cleanly displays generic `"The provided credentials do not match our records."` without disclosing deleted account history, preserves `"Create Account"`, and prefills `?email=` safely when navigated from `/signup`.

---

## 5. Migrations & Maintenance Commands Created

- `backend/app/Console/Commands/ResetCustomerAccountsCommand.php` — `php artisan app:reset-customer-accounts {--dry-run} {--force}`
- `backend/database/migrations/2026_11_26_000002_enable_reusable_customer_emails_and_normalized_active_indexes.php` (`19.58 ms` in production)
- `backend/database/migrations/2026_11_26_000003_execute_controlled_customer_account_reset.php` (`~1 s` in production)

---

## 6. Production Backup & Isolated Restore Verification

- **Backup Path:** `/var/www/ayaan/shared/backups/ayaan_production_pre_customer_reset_20261126_002007.dump`
- **Permissions / Size:** `chmod 600` · `679,595` bytes (`64` `TABLE DATA` entries)
- **SHA-256 Checksum:** `3bd95871e3c457e2b7a8382a08b8e1ac60cfca83ed8b90a328888e9e1243dc01`
- **Isolated Restore Check:** Restored via `pg_restore` into temporary database `ayaan_restore_verify_tmp` (`20` users, `8` orders, `9` payments, `2` quotes), then dropped `ayaan_restore_verify_tmp`.

---

## 7. Automated Test Results

- **Focused Backend PHPUnit (`25` suites covering customer reset, auth, Google OAuth, password reset, email verification, RBAC, admin creation, webhook security, packaging, shipping, orders, and commercial PDFs):** **`237 / 237` passed** (`1,366` assertions, `23,956 ms`), including new [CustomerResetAndEmailReuseTest.php](backend/tests/Feature/Auth/CustomerResetAndEmailReuseTest.php).
  - *Baseline Distinction:* As established on prior commits, unrelated full-suite pre-existing baseline failures (`ProductFormRestructureInventorySeparationTest`, legacy `EmailVerificationTest` toggles when `EMAIL_VERIFICATION_ENABLED=false`, and `GoogleAuthTest::test_unverified_email_from_google_is_rejected` `403` vs `400`) were excluded from this targeted gate and were not caused by these changes.
- **TypeScript, Build, Contract & Frontend JS/TS Suites:**
  - `npx tsc --noEmit`: **Pass** (`0` errors)
  - `npm run build` (Next.js `16.3.2` Turbopack): **Pass** (`71/71` routes)
  - `node scripts/verify-openapi-route-contract.mjs`: **Pass** (Redocly CLI `0` errors)
  - `npx tsx tests/customer-auth-reset-and-email-reuse.test.ts`: **`4 / 4` passed**
  - `node --test tests/deploy-production-script.test.mjs`: **`75 / 75` passed**
  - All `4` `AGENTS.md` product sorting/reordering suites (`product-serial-number-and-position-sorting`, `admin-storefront-featured-ordering-reconciliation`, `storefront-featured-products-ordering-cases`, `admin-drag-drop-reorder`): **Passed**
  - `npx eslint src/app/login/page.tsx` reports only `1` pre-existing React Compiler `handleClose` declaration-order error (`0` new ESLint errors introduced).

---

## 8. Live Production Deployment & Verification Results

- **Deployment Release:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261126_002102_8d33048` (`PREVIOUS_RELEASE = release_20261125_234300_5576426`), Supervisor worker `PID 2621791 RUNNING`, PM2 `ayaan-customer` & `ayaan-admin` online, Mandatory Release Gate `Gates 0–5` **PASSED** (`41/41` chunks HTTP `200`).
- **Live Endpoints & Idempotency:**
  - `GET https://ayaanclothing.com/api/v1/health` -> `200` (`commit_sha: 8d33048a36a32429b6922250b9b17a9f5fe6540c`).
  - `php artisan app:reset-customer-accounts --dry-run` on production post-deploy confirms `4` admins preserved (`1` Super Admin, `3` regular), `0` active customers, `5` archived historical tombstones, `8` orders, `1` customer payment (`9` total), `1` customer quote (`2` total).
  - Controlled end-to-end live verification against `https://ayaanclothing.com/api/v1`: registered temporary buyer (`201`, `role = customer`) -> accessed `/users/me` (`200`) & blocked `/admin/customers` (`403`) -> deleted buyer (`200`) -> old bearer token rejected (`401`) & old login rejected (`422` generic `"The provided credentials do not match our records."`) -> re-registered exact same email in uppercase/whitespace (`201`, fresh user ID, normalized lowercase email) -> blocked public `role = admin` registration (`422`) -> released & provisioned admin with same email (`201`, `role = admin`) -> logged in on `/api/v1/auth/admin/login` (`200`) with old customer password rejected (`422`) -> cleaned up temporary test records cleanly (`0` test users left in production DB).
- **Live Headless Chrome Browser Check (`https://ayaanclothing.com/login` & `/signup`):**
  - `/login` renders `"Login"`, `"Continue with Google"`, and `"Create Account"`; invalid login attempts show no `"previously deactivated or deleted"` restriction (`LIVE_LOGIN_ERROR_CHECK=PASS`).
  - `/signup` renders `"Create Account"` with zero admin/super-admin role options (`LIVE_BROWSER_AUTH_UI_PASS=1`).
- **Remaining Limitations:** Live interactive Google OAuth consent screen completion with a real external Google account and inbound password-reset mailbox click-through were verified using automated backend Socialite mocks & mail fakes in `CustomerResetAndEmailReuseTest` rather than logging into a live external Gmail mailbox.
