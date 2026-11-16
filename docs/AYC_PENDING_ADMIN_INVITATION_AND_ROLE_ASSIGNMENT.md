# AYAAN CLOTHING (AYC) — Pending Administrator Invitation, Role Assignment & Lifecycle Directives

**Authoritative Repository Document**  
**Topology Standard**: Flat `/docs/` standard strictly enforced.  
**Domain**: Administrator Onboarding, RBAC Delegation, Direct Permissions, and Lifecycle Management.

---

## 1. Context & Architectural Problem

Previously, when a new administrator was created without an immediate password or with `send_invitation = true`, the user record was initialized with `status = 'pending_activation'`.

While Super Admin could pass initial roles in `POST /api/v1/admin/administrators`, two defects prevented effective management prior to password activation:
1. **Inspection Defect**: In `backend/app/Services/Rbac/AdminAuthorizationService.php`, both `getEffectivePermissions()` and `getPermissionSourceMap()` checked:
   ```php
   if (! $user->isActiveAdmin()) {
       return [];
   }
   ```
   Because `isActiveAdmin()` requires `$user->status === 'active'`, any call to `GET /api/v1/admin/administrators/{id}/permissions` returned 0 permissions and an empty provenance breakdown for pending administrators, and `effective_permissions_count` appeared as 0 in the admin table.
2. **Update Validation Defect**: In `backend/app/Http/Controllers/Api/V1/Admin/AdminUserController.php`, the `update()` action strictly validated:
   ```php
   'status' => ['sometimes', 'string', 'in:active,inactive'],
   ```
   When editing a pending administrator in `AdminFormModal.tsx`, the form payload included `status: 'pending_activation'`, resulting in an immediate `HTTP 422 Unprocessable Entity` validation error.

---

## 2. Reconstructed Architectural Solution

### 2.1 Decoupled Authorization vs. Configuration Resolution
The authorization engine distinguishes two distinct questions:
- **Execution Authorization (`can()` / `canOrFail()`)**: *"Can this user execute an administrative API action right now?"*
  - **Rule**: STRICTLY requires `isActiveAdmin()` (`role = 'admin'` AND `status = 'active'`).
  - Unactivated accounts (`status = 'pending_activation'`) or suspended accounts (`status = 'inactive'`) return `false` unconditionally.
- **Configured Capability Resolution (`getEffectivePermissions()` / `getPermissionSourceMap()`)**: *"What permissions are configured for this administrator (via assigned roles, direct permissions, and dependencies)?"*
  - **Rule**: Evaluated for any administrator whose status is `active` OR `pending_activation`.
  - Enables Super Admin to pre-configure roles, grant direct permissions, inspect the full provenance tree, and view the correct `effective_permissions_count` before the invitee sets their password.

### 2.2 Direct User Permissions Pivot (`admin_permissions`)
In addition to role-based access (`admin_roles`), administrators can now receive direct atomic permissions stored in `admin_permissions`:
- Table structure: `id`, `user_id`, `permission_id`, `assigned_by`, `assigned_at`, `timestamps`.
- Unique constraint on `[user_id, permission_id]`.
- Relationships:
  - `User::directPermissions(): BelongsToMany`
  - `Permission::directAdmins(): BelongsToMany`
- Effective permission resolution combines:
  $$\text{Effective Permissions} = \text{Dependencies}(\text{Role Permissions} \cup \text{Direct Permissions})$$

---

## 3. End-to-End Pending Administrator Workflow

```
1. Super Admin Invites Admin:
   POST /api/v1/admin/administrators
   {
     "name": "Jane Doe",
     "email": "jane@ayaan.com",
     "send_invitation": true,
     "role_slugs": ["product_draft_editor"],
     "direct_permission_slugs": ["supplier.view"]
   }
   └── User created with status = 'pending_activation', password_change_required = true
   └── admin_roles synced with [product_draft_editor]
   └── admin_permissions synced with [supplier.view]
   └── Onboarding invitation dispatched with secure single-use signed link

2. Pre-Activation Inspection & Modification:
   GET /api/v1/admin/administrators
   └── Displays: "Pending Setup" status badge
   └── Displays: "product_draft_editor" role badge and "+1 direct" badge
   └── Displays: Effective Perms count = 17 (16 from role + 1 direct)

   GET /api/v1/admin/administrators/{id}/permissions
   └── Returns full provenance map grouped by module
   └── Displays "Direct User Grant" for supplier.view
   └── Displays "From Role: Product Draft Editor" for catalog permissions
   └── Displays informative notice banner: "Pending Activation: Configured permissions will become active upon password setup."

   PUT /api/v1/admin/administrators/{id} or PUT /api/v1/admin/administrators/{id}/permissions
   └── Allows updating roles, direct permissions, phone, name while status is 'pending_activation'
   └── Validation accepts 'pending_activation' without 422 error

3. Resending Invitations:
   POST /api/v1/admin/administrators/{id}/resend-invitation
   └── Generates new expiring signed setup token
   └── All assigned roles and direct permissions are 100% PRESERVED

4. Invitee Sets Password (Public Setup):
   POST /api/v1/admin/setup-password
   {
     "token": "<signed_token>",
     "email": "jane@ayaan.com",
     "password": "StrongPassword123!",
     "password_confirmation": "StrongPassword123!"
   }
   └── User password hashed and saved
   └── status updated to 'active'
   └── password_change_required set to false
   └── invitation_status set to 'completed'

5. Immediate Activation:
   POST /api/v1/admin/login
   └── Jane logs in successfully
   └── Receives Sanctum token
   └── Can immediately access /ayc/products and /ayc/suppliers
   └── Attempting to access /ayc/orders or /ayc/roles returns HTTP 403 Forbidden!
```

---

## 4. Security & Safety Guarantees

1. **Zero Pre-Activation Privilege**:
   An unactivated account cannot execute actions. Even if a bearer token were somehow minted for a pending user, `RequirePermission` middleware and `AdminAuthorizationService::can()` block execution with HTTP 403 Forbidden.
2. **Delegation Guarding**:
   An administrator assigning roles or direct permissions cannot grant privileges they do not hold themselves. Only Super Admin can grant unrestricted roles or sensitive permissions (`permission.manage`, `admin.delete`).
3. **Super Admin Invulnerability**:
   - Super Admin accounts (`is_super_admin = true`, ID 3, `ayaanclproject26@gmail.com`) cannot be deleted, deactivated, or stripped of authority.
   - Any attempt to delete Super Admin returns `HTTP 403 Forbidden: Super Administrator accounts are protected and cannot be deleted.`
4. **Permanent Account Deletion (Hard Delete)**:
   When an administrator account is deleted via `DELETE /api/v1/admin/administrators/{id}`, it is permanently purged (`forceDelete()`) after detaching roles, clearing direct permissions, revoking tokens, and reassigning inventory adjustments. The email address is immediately available for reuse.
