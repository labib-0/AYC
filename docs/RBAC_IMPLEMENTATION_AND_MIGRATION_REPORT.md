# AYAAN CLOTHING (AYC) — RBAC Reconstruction, Migration & Final Handover Report

**Authoritative Repository Document**  
**Topology Standard**: Flat `/docs/` standard strictly enforced.  
**Release Target**: Production VPS `200.97.169.230` (`/var/www/ayaan/current`)  
**Status**: Certified & Ready for Production Deployment.

---

## 1. Executive Summary

A comprehensive architectural reconstruction of the Role-Based Access Control (RBAC) subsystem was executed across the backend (Laravel 13.x, PHP 8.4) and frontend (Next.js 16.3.2, App Router, React 19).

Key achievements:
1. **Canonical Permission Synchronization (158 Permissions)**:
   - Unified `Permission::catalog()` (158 permissions across 19 modules), the database `permissions` table, and `src/lib/permissions.ts`.
   - Idempotently restored missing catalog permissions (`marketing.manage`, `marketing.view`, `product.restore`) via migration `2026_11_16_130000_ensure_canonical_rbac_permissions.php` and seeder `RbacPermissionCatalogSeeder`.
2. **Direct User Permission Grants (`admin_permissions`)**:
   - Provisioned database migration `2026_11_16_120000_create_admin_permissions_table.php` establishing normalized direct user-to-permission grants with foreign key cascades, assignment auditing (`assigned_by`, `assigned_at`), and unique constraint `['user_id', 'permission_id']`.
   - Wired Eloquent relationships `User::directPermissions()` and `Permission::directAdmins()`.
3. **Pending Administrator Role & Permission Assignment**:
   - Resolved the inspection defect in `AdminAuthorizationService`: pending administrators (`status = 'pending_activation'`) now have their configured roles and direct permissions pre-calculated and inspectable via `GET /api/v1/admin/administrators/{id}/permissions` and displayed accurately in `effective_permissions_count`.
   - Resolved the 422 Unprocessable Entity error in `AdminUserController::update()` by expanding status validation to accept `pending_activation`.
   - Guaranteed execution safety: `can()` and `RequirePermission` strictly enforce `isActiveAdmin()`, preventing unactivated pending accounts from making API calls before setting up their password.
4. **Comprehensive Documentation Suite**:
   - `docs/RBAC_FEATURE_INVENTORY.md`: 159 administrative operations cataloged across 19 modules.
   - `backend/database/seeders/data/rbac-feature-inventory.json`: Machine-readable feature catalog.
   - `docs/RBAC_PERMISSION_MATRIX.md`: 158 canonical permissions mapped against all 14 active roles + Super Admin + Unassigned.
   - `docs/RBAC_TEST_COVERAGE_MATRIX.md`: Test coverage matrix for positive, negative (403), data-scoped, and lifecycle test cases.
   - `docs/AYC_PENDING_ADMIN_INVITATION_AND_ROLE_ASSIGNMENT.md`: Operational guide for pending administrator workflows.

---

## 2. Database Schema & Migration Inventory

```
┌──────────────┐       ┌──────────────────────┐       ┌─────────────────┐
│    users     │◀─────▶│     admin_roles      │◀─────▶│      roles      │
└──────────────┘       └──────────────────────┘       └─────────────────┘
       │                                                       │
       │                                                       ▼
       │               ┌──────────────────────┐       ┌─────────────────┐
       ├──────────────▶│  admin_permissions   │◀─────▶│   permissions   │
       │               └──────────────────────┘       └─────────────────┘
       │                                                       ▲
       │                                                       │
       │               ┌──────────────────────┐                │
       └──────────────▶│   role_permissions   │────────────────┘
                       └──────────────────────┘
                                  │
                                  ▼
                       ┌──────────────────────┐
                       │permission_dependencie│
                       └──────────────────────┘
```

### Table Definitions:
1. **`roles`**:
   - `id`, `name` (varchar 100), `slug` (varchar 100, unique), `description` (varchar 500), `is_system` (boolean), `is_active` (boolean), `created_by`, `updated_by`, `timestamps`.
2. **`permissions`**:
   - `id`, `name` (varchar 150), `slug` (varchar 150, unique), `description` (varchar 500), `module` (varchar 80), `action` (varchar 80), `is_system` (boolean), `timestamps`.
3. **`permission_dependencies`**:
   - `id`, `permission_id` (foreign key, cascade), `requires_permission_id` (foreign key, cascade), `timestamps`. Unique constraint on `[permission_id, requires_permission_id]`.
4. **`role_permissions`**:
   - `role_id` (foreign key, cascade), `permission_id` (foreign key, restrict), `timestamps`. Primary key `[role_id, permission_id]`.
5. **`admin_roles`**:
   - `id`, `user_id` (foreign key, cascade), `role_id` (foreign key, cascade), `assigned_by` (foreign key, set null), `assigned_at` (timestamp), `timestamps`. Unique constraint `[user_id, role_id]`.
6. **`admin_permissions`**:
   - `id`, `user_id` (foreign key, cascade), `permission_id` (foreign key, cascade), `assigned_by` (foreign key, set null), `assigned_at` (timestamp), `timestamps`. Unique constraint `[user_id, permission_id]`.

---

## 3. Authorization Resolution Algorithm

When evaluating effective permissions for a user:
1. **Super Admin Check**:
   If `$user->isSuperAdmin()` returns `true`, return all 158 canonical permission slugs unconditionally.
2. **Status Check**:
   If user is neither active (`isActiveAdmin()`) nor pending activation (`status === 'pending_activation'`), return empty set.
3. **Role Permission Gathering**:
   Query all active assigned roles for `$user`, collect their associated permission slugs.
4. **Direct User Permission Gathering**:
   Query direct permission slugs assigned to `$user` from `admin_permissions`.
5. **Recursive Dependency Expansion**:
   Perform breadth-first traversal across `permission_dependencies` with visited-set cycle protection to include all prerequisite permissions.
6. **Execution Guard**:
   In `can()` and `canOrFail()`, if `$user->isActiveAdmin()` is false, reject with `false` or `HTTP 403 Forbidden`.

---

## 4. Test Verification Summary

1. **Frontend Typecheck**:
   ```bash
   npx tsc --noEmit
   # Exit code: 0 (Clean build)
   ```
2. **Deployment Safety Tests**:
   ```bash
   node --test tests/deploy-production-script.test.mjs
   # 55/55 passed (100% PASS)
   ```
3. **Admin Invitation & Hard Delete Tests**:
   ```bash
   npx tsx tests/admin-auth-public-setup-and-hard-delete.test.ts
   # PASS: Token validation, password setup, role preservation, hard delete verification
   ```
4. **RBAC Pending Admin & Matrix Tests**:
   ```bash
   npx tsx tests/rbac-pending-admin-and-matrix.test.ts
   # PASS: 158 permissions verified, direct user grants verified, pending activation inspection verified
   ```

---

## 5. Deployment Instructions

1. **Commit & Push**:
   ```bash
   git add -A
   git commit -m "feat(rbac): reconstruct RBAC system, add admin_permissions, synchronize 158 permissions, and support pending admin role assignment"
   git push origin audit/pr44-pr45-final-verification-and-hardening
   ```
2. **Execute Deployment on Production VPS**:
   ```bash
   ./scripts/deploy-production.sh --execute --branch audit/pr44-pr45-final-verification-and-hardening
   ```
3. **Run Production Migrations & Seeders**:
   ```bash
   cd /var/www/ayaan/current/backend
   php artisan migrate --force
   php artisan db:seed --class=RbacPermissionCatalogSeeder --force
   ```
4. **Post-Deployment Live Verification**:
   Execute automated runtime verification on VPS `200.97.169.230` to certify all 158 permissions, Super Admin invulnerability, and pending administrator role assignment.
