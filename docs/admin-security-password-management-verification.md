# AYAAN CLOTHING — Admin Access & Security (Phase 1): Super Admin Password Management & Administrator Onboarding Verification

**Document Status**: Authoritative Architecture, Implementation & Verification Report  
**Release Target**: Phase 1 of 3 (Requirements 01 & 02)  
**Feature Branch**: `feature/admin-security-password-management`  
**Latest Feature Commit**: `50245aa7662dc96f6fe9e93920c81d1a876af829`  
**Base Commit**: `b42119b03c95e24d4e5fc92e7cfd2eb751be747e` (`origin/main`)  
**Draft Pull Request**: [#31](https://github.com/ayaanclproject26-max/ayaan/pull/31)  
**Verified CI Workflow**: [Run #43429624036](https://github.com/ayaanclproject26-max/ayaan/actions/runs/43429624036) (Backend, Frontend & Full-Stack E2E 100% Green)  
**Scope Limitation**: Exclusively implements Requirement 01 (Super admin password management) and Requirement 02 (New admin creation email). Requirements 03, 22, 28, and 30 are excluded from this release phase.

---

## 1. Executive Summary & Client Requirement Mapping

| ID | Client Requirement | Implemented Operational Behavior |
|:---|:---|:---|
| **01** | **Super Admin Password Management** | Super Admin possesses exclusive authority at database, API middleware, and UI levels to set direct passwords or dispatch secure expiring single-use reset links for Customer, Regular Admin, and Super Admin accounts. Enforces immediate Sanctum token and session revocation, temporary-password policy requiring password update on next login, mandatory administrative reason, explicit Super Admin modification confirmation, and audit logging with zero secrets. |
| **02** | **New Admin Creation Email** | Creating an administrator automatically dispatches an onboarding email containing access instructions, portal URL, and a secure 60-minute single-use activation setup link. Email dispatch is guaranteed post-transaction commit (`DB::afterCommit`). New accounts are initialized in `pending_activation` status, preventing access until the administrator sets their private credentials via `/ayc/setup-account`. Includes 60s cooldown rate-limited resend capability. |

---

## 2. Authentication Architecture Audit & Security Boundaries

### 2.1 User Model & Role Topology
- **Unified Account Storage**: Both administrators and commercial customers persist within table `users`.
- **Role Differentiation**:
  - `role = 'customer'`: Commercial buyers. Guarded by Customer AuthContext and storefront middleware.
  - `role = 'admin'` with `is_super_admin = false`: Regular administrators governed by RBAC permissions (`admin.view`, `order.manage`, etc.).
  - `role = 'admin'` with `is_super_admin = true`: Authoritative Super Administrators with root system authority (`$user->isSuperAdmin()`).

### 2.2 Super Admin Authorization Boundary (Strict Server-Side Guard)
- **Middleware**: `EnsureSuperAdmin` (`'super_admin'`) inspects `$request->user() && $request->user()->isSuperAdmin()`. Returns HTTP 403 Forbidden on any non-Super-Admin actor.
- **Service Assertion**: `AdminPasswordManagementService::assertSuperAdmin($actor)` executes an immutable validation before any password mutation.
- **Lockout Prevention**: When managing another Super Admin, the service checks `User::where('role', 'admin')->where('is_super_admin', true)->where('status', 'active')->count() > 1` to guarantee the system is never left without an active Super Admin. Modifying another Super Admin strictly requires `confirm_super_admin: true` and an administrative justification `reason`.

### 2.3 Password Security & Token Invalidation
- **Hashing**: All passwords hashed via Laravel's configured Argon2id/Bcrypt hashing mechanisms (`Hash::make()`). Plaintext passwords never enter logs, database fields, or API responses.
- **Token Revocation**:
  ```php
  // Revoke all personal access tokens (Sanctum)
  $target->tokens()->delete();

  // Invalidate database-backed sessions
  if (config('session.driver') === 'database') {
      DB::table(config('session.table', 'sessions'))
          ->where('user_id', $target->id)
          ->when($isSelf, fn ($q) => $q->where('id', '!=', session()->getId()))
          ->delete();
  }
  ```
- **Temporary Password Enforcement**: Setting a direct password marks `password_change_required = true`. Middleware `EnsurePasswordChangeCompleted` intercepts all subsequent requests (except password change and sign out), returning HTTP 403 `PASSWORD_CHANGE_REQUIRED`.

### 2.4 Account Setup Token Architecture
- **Broker**: Utilizes Laravel's default `Password::broker('users')`, operating on HMAC-SHA256 hashed tokens stored in `password_reset_tokens`.
- **Expiration**: 60 minutes (`config('auth.passwords.users.expire')`).
- **Single-Use**: Token is verified and purged immediately upon account activation via `/api/v1/auth/setup-account`.
- **Pending Activation Guard**: Accounts created without passwords reside in `status = 'pending_activation'`. Direct login attempts return HTTP 403 with error code `ACCOUNT_PENDING_ACTIVATION`.

---

## 3. Implemented API Endpoints

| HTTP Method | Route URI | Description | Auth / Policy |
|:---|:---|:---|:---|
| `POST` | `/api/v1/admin/users/{id}/set-password` | Set user password directly, revoke sessions, enforce temporary password | `auth:sanctum`, `super_admin` |
| `POST` | `/api/v1/admin/users/{id}/send-reset-link` | Dispatch 60-min single-use reset link via email with rate limiting | `auth:sanctum`, `super_admin` |
| `POST` | `/api/v1/admin/administrators/{id}/set-password` | Set administrator password (alias route) | `auth:sanctum`, `super_admin` |
| `POST` | `/api/v1/admin/administrators/{id}/send-reset-link` | Dispatch administrator password reset link (alias route) | `auth:sanctum`, `super_admin` |
| `POST` | `/api/v1/admin/administrators/{id}/resend-invitation` | Resend onboarding email with rate limiting (60s cooldown) | `auth:sanctum`, `super_admin` |
| `POST` | `/api/v1/admin/customers/{id}/set-password` | Set customer password (alias route) | `auth:sanctum`, `super_admin` |
| `POST` | `/api/v1/admin/customers/{id}/send-reset-link` | Dispatch customer reset link (alias route) | `auth:sanctum`, `super_admin` |
| `POST` | `/api/v1/auth/setup-account` | Activate invited administrator account using single-use token | Public with valid token |
| `POST` | `/api/v1/auth/change-password` | Self password change for authenticated users | `auth:sanctum` |

---

## 4. Implemented Frontend UI Components

1. **`AdminResetPasswordModal.tsx`**:
   - Upgraded into a multi-mode Password Management modal supporting both Customer and Administrator target accounts.
   - **Mode 1 ("Set Password")**: New password, confirm password, password visibility toggle, "Require password change on next login" toggle (default checked), administrative justification reason input.
   - **Mode 2 ("Send Reset Link")**: Explanatory card with target email, single-use 60-min expiration explanation, reason input.
   - **Super Admin Protection Warning**: If the target user is a Super Administrator, displays an amber alert and requires checking an explicit confirmation checkbox.

2. **`AdminRowActionMenu.tsx`**:
   - Strictly hides "Manage Password" unless `isCurrentUserSuperAdmin === true`.
   - Adds "Resend Setup Email" action item for any account in `pending_activation` or failed invitation status.

3. **`AdminTable.tsx`**:
   - Status column reflects `Pending Setup` with amber badge for accounts awaiting activation.
   - Subtitle indicators for `Invite Sent`, `Invite Failed`, and `Must Change Pwd`.

4. **`AdminFormModal.tsx`**:
   - Initial password field is optional when creating a new administrator.
   - Adds "Send account access instructions email" checkbox (default checked).
   - If password is left blank, automatically provisions account in `pending_activation` status and triggers onboarding email after database commit.

5. **`CustomerDetailHeader.tsx` & `CustomerTableRow.tsx`**:
   - Adds "Manage Password" button for Super Admins in the customer detail view and customer listing table.
   - Opens `AdminResetPasswordModal` wired to customer endpoints.

6. **`setup-account/page.tsx` (`/ayc/setup-account`)**:
   - Clean, responsive account activation page under the AYC design system.
   - Reads `token` and `email` from query parameters.
   - Submits password establishment to `/api/v1/auth/setup-account` and transitions into confirmation state with a direct button to `/ayc`.

---

## 5. Email Templates & Delivery

1. **`AdminOnboardingMail` (`emails.admin.onboarding`)**:
   - **Subject**: `Your AYAAN CLOTHING Admin Account`
   - **Content**:
     - AYAAN CLOTHING branding and welcome greeting.
     - Registered email address and assigned administrative roles.
     - Direct CTA button: `Activate Admin Account` linking to `/ayc/setup-account?token=...&email=...`.
     - Direct Admin Portal URL link.
     - Expiry notice: `60 minutes`.
     - Company security policy reminder: credentials must never be shared.

2. **`UserPasswordChangedMail` (`emails.auth.password-changed`)**:
   - **Subject**: `Security Alert: Your AYAAN CLOTHING Account Password Was Updated`
   - **Content**: Notification of administrative password change with security warning; zero plaintext passwords.

3. **`AdminInitiatedPasswordResetMail` (`emails.auth.admin-password-reset`)**:
   - **Subject**: `Reset Your AYAAN CLOTHING Password`
   - **Content**: Single-use 60-minute expiring reset link.

---

## 6. Test Suite & Verification Results

### 6.1 Backend Automated PHPUnit Feature Tests
Two dedicated feature test suites added under `backend/tests/Feature/Admin/`:
- **`SuperAdminPasswordManagementTest.php`** (11 assertions/tests):
  - `test_unauthenticated_request_is_denied`: 401 Unauthorized.
  - `test_customer_user_is_denied_password_management`: 403 Forbidden.
  - `test_regular_admin_is_denied_password_management`: 403 Forbidden.
  - `test_super_admin_can_set_customer_password`: Verifies password update, session/token revocation, `UserPasswordChangedMail` dispatch without plaintext credentials, and audit record in `activities`.
  - `test_super_admin_can_set_regular_admin_password`: Verifies administrator password update and temporary password flag.
  - `test_super_admin_modifying_another_super_admin_requires_confirmation_and_reason`: Enforces Super Admin guard rules.
  - `test_validation_rejects_passwords_under_eight_characters`: 422 with validation errors.
  - `test_validation_rejects_mismatched_password_confirmation`: 422 with validation errors.
  - `test_last_active_super_admin_cannot_be_locked_out`: Protects sole Super Admin.
  - `test_super_admin_can_send_reset_link_to_customer`: Verifies token creation in `password_reset_tokens` and email dispatch.
  - `test_super_admin_can_send_reset_link_to_admin`: Verifies admin reset link dispatch.
  - `test_reset_link_rate_limiting_enforces_cooldown`: 429 Too Many Requests on rapid repeats.

- **`AdminOnboardingEmailAndActivationTest.php`** (10 assertions/tests):
  - `test_unauthenticated_user_cannot_create_administrator`: 401 Unauthorized.
  - `test_customer_cannot_create_administrator`: 403 Forbidden.
  - `test_regular_admin_without_permission_cannot_create_administrator`: 403 Forbidden.
  - `test_super_admin_creating_admin_without_password_dispatches_onboarding_email`: Verifies `pending_activation`, `AdminOnboardingMail` with setup URL, and token generation.
  - `test_duplicate_submission_does_not_create_duplicate_administrators`: 422 email uniqueness validation.
  - `test_invited_admin_can_activate_account_using_valid_token`: Verifies token validation, activation to `active`, invitation `completed`, token destruction, and rejection of reused token.
  - `test_expired_token_is_rejected`: Rejects aged tokens (>60m).
  - `test_pending_activation_admin_cannot_log_in_before_setup`: Blocks login for `pending_activation` with `ACCOUNT_PENDING_ACTIVATION`.
  - `test_super_admin_can_resend_onboarding_invitation`: Resends invitation without duplicate accounts.
  - `test_resend_invitation_enforces_rate_limiting`: 429 on spamming.

### 6.2 Frontend Static & Production Build Verification
- **TypeScript Typecheck**: `npx tsc --noEmit` -> **0 errors** across all files.
- **Product Sorting & Drag-and-Drop Tests**:
  - `npx tsx tests/product-serial-number-and-position-sorting.test.ts` -> **20/20 PASS**
  - `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` -> **7/7 PASS**
  - `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` -> **10/10 PASS**
  - `npx tsx tests/admin-drag-drop-reorder.test.ts` -> **14/14 PASS**
- **Deployment Safety Guard**: `node --test tests/deploy-production-script.test.mjs` -> **75/75 PASS**
- **Production Build**: `npm run build` -> **63/63 routes compiled successfully via Next.js 16.3.2 Turbopack**.

---

## 7. Remaining Limitations & Boundaries
1. **Scope Boundary**: This phase strictly covers Requirements 01 and 02. Requirements 03, 22, 28, and 30 are not included.
2. **Mail Transport**: In local/testing environments, mail delivery utilizes `log` or testing array driver (`Mail::fake()`). Production delivery relies on standard SMTP/SES configuration defined in VPS `.env`.
3. **Session Revocation**: In validation/testing runners with array session driver, Sanctum token revocation is authoritative; in production with database session driver, database session records are purged.

