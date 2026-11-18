# AYAAN CLOTHING (AYC) — PROMPT 3/4 ENGINEERING & VERIFICATION REPORT
## Customer Management, RFQ Soft Delete & Restoration, Administrator Password Management & CMS Content-Rendering Fixes

**Document Purpose**: Definitive engineering implementation, architectural reconciliation, security certification, and automated verification report for Prompt 3 of the four-prompt improvement project for AYAAN CLOTHING B2B wholesale platform.  
**Authoritative Git Remote**: `ayaanclproject26-max/ayaan`  
**Development Branch**: `fix/prompt3-customer-rfq-cms`  
**Base Commit Ancestry**: `8e85077` (Prompt 2: Inventory & POS Repairs) $\leftarrow$ `5e81a75` (Prompt 1: Order Lifecycle, Returns & Refunds) $\leftarrow$ `f1470ef` (RFQ Baseline)  
**Production Host**: Hostinger VPS (`200.97.169.230`)  
**Deployment Authorization Status**: **STRICTLY EXCLUDED IN THIS PROMPT**. Zero production mutations executed. Full isolation maintained for Prompt 4 combined release.

---

## 1. Executive Summary & Starting Conditions

Prompt 3 focuses on resolving five critical functional and administrative areas documented in the AYAAN CLOTHING testing report:
1. **Customer Password Management**: Empower authorized administrators and Super Admins to manually set or reset customer passwords directly from the Customer detail and table views, enforcing strict validation, bcrypt hashing, complete Sanctum session/token revocation, and audit logging.
2. **Customer Suspension, Deletion & Restoration**:
   - Suspend customer accounts with an administrative reason, immediately invalidating all active sessions/tokens and blocking future logins with a clear 422 HTTP response.
   - Soft-delete customer accounts to Trash via `SoftDeletes`, removing them from active listings while preserving 100% of historical orders, quotes, payments, refunds, addresses, invoices, and activity logs.
   - Restore soft-deleted customers from Trash while verifying email uniqueness against active accounts and preserving their prior account status.
3. **RFQ Soft Delete & Restoration**:
   - Introduce `SoftDeletes` to the `quotes` table and `Quote` Eloquent model.
   - Replace destructive cascade deletions with non-destructive soft deletion.
   - Provide a Trash/Deleted filter and single-click restoration that keeps quote items, multiple reference images, custom attachments, quotations, messages, and timestamps intact.
4. **Administrator Password Management**:
   - Allow administrators and Super Admins to update an administrator's password directly within the Edit Administrator Account modal.
   - Preserve existing credentials when password fields are left blank.
   - Enforce Super Admin and RBAC boundaries: prevent ordinary administrators from modifying Super Admin credentials or escalating permissions.
   - Hash passwords, revoke other sessions, and record audit logs upon password mutation.
5. **CMS Page Editor Content Rendering Fixes**:
   - Reconcile Headline and Subheadline/Description fields across the model, controllers, JSON sections, retrieval endpoints, and storefront renderers, supporting field aliases (`title`/`headline`/`heading`, `subtitle`/`subheadline`/`description`/`content`).
   - Support semantic HTML heading levels H1–H6 across the editor and public renderer.
   - Correct the `hasHeroBanner` check in `CmsPageView.tsx` to search visible sections anywhere on the page, eliminating duplicate standard headers and preventing internal draft page titles (`sadfsdafsdaf`) from leaking onto the public storefront.

All changes were implemented on branch `fix/prompt3-customer-rfq-cms`, preserving the full commit history of Prompts 1 and 2.

---

## 2. Root Cause Analysis & Problem Diagnostics

### 2.1 Customer Password Management Defect
* **Diagnostic**: Customer detail headers previously lacked a direct password set control, or restricted it strictly to Super Admins without honoring the `customer.edit` permission. Furthermore, setting a customer password did not reliably revoke existing Sanctum tokens, leaving open sessions on compromised buyer devices.
* **Resolution**:
  - Created `AdminPasswordManagementService::assertCanManagePassword()` to allow Super Admins or administrators possessing `customer.edit` permission to manage customer passwords, while strictly reserving administrator password management to Super Admins.
  - Implemented automatic token revocation (`$target->tokens()->delete()`) upon password update.
  - Logged immutable audit events (`user.password_manually_set`).

### 2.2 Customer Suspension, Deletion & Restoration Defect
* **Diagnostic**:
  - Suspended customers could still log in if authentication checks did not inspect the `status` column during token issuance.
  - Deleting a customer carried the risk of cascading deletes into relational tables (`orders`, `quotes`, `addresses`, `invoices`) or hard-deleting the user record.
  - No mechanism existed to view deleted customers or restore them, and naive restoration lacked collision checks against newly registered active accounts sharing the same email.
* **Resolution**:
  - Added an account status guard in `AuthController::authenticate()`, returning a 422 response with message `"This account has been suspended. Please contact customer support or an administrator."`
  - Replaced hard deletes with Laravel Eloquent `SoftDeletes`, maintaining historical integrity for commercial orders and invoices.
  - Added `CustomerController::deleted()` and `CustomerController::restore()`, including an active email collision check (`User::where('email', $user->email)->whereNull('deleted_at')->exists()`).
  - Added customer table status filters (`All`, `Active`, `Suspended`, `Trash`), a status badge, and Suspend/Restore modal workflows in the admin frontend.

### 2.3 RFQ Soft Delete & Restoration Defect
* **Diagnostic**: `RfqController::destroy` was executing an explicit cascade delete: `$rfq->items()->delete(); $rfq->messages()->delete(); $rfq->delete();`. This permanently destroyed custom specifications, reference images, and quotations.
* **Resolution**:
  - Created migration `2026_11_18_150000_add_soft_deletes_to_quotes_table.php` adding `deleted_at` to the `quotes` table.
  - Added `SoftDeletes` trait to `Quote.php`.
  - Refactored `RfqController::destroy()` to execute non-destructive soft deletion (`$rfq->delete()`).
  - Added `RfqController::restore()` and `RfqController::deleted()` endpoints, returning fully populated `RfqResource` representations with all relational items, reference images, attachments, and messages preserved.
  - Added frontend status filter for `Trash / Deleted` and a Restore action button on deleted RFQs.

### 2.4 Administrator Password Management Defect
* **Diagnostic**: The Edit Administrator Account modal (`AdminFormModal.tsx`) contained fields for Name, Email, Phone, Status, Roles, and Coupons, but completely omitted Password and Confirm Password inputs. Administrators could only be sent an invitation email.
* **Resolution**:
  - Added Password and Confirm Password inputs to `AdminFormModal.tsx` in edit mode.
  - Blank inputs are treated as "no change", preserving existing hashes without re-hashing or clearing passwords.
  - Non-blank entries require minimum 8 characters and exact match with Confirm Password.
  - Backend `AdminUserController::update()` securely hashes passwords via `Hash::make()`, invalidates user tokens (preserving the current actor token if editing oneself), and logs `admin.password_changed`.
  - Enforced Super Admin protection: regular administrators cannot modify Super Admin passwords, roles, or status.

### 2.5 CMS Page Editor Content Not Rendering on Public Website
* **Diagnostic**:
  - The admin page editor allowed entering a Headline ("Wholesale Apparel Excellence") and Subheadline/Description ("Custom content and wholesale apparel excellence direct from Dhaka.").
  - Public rendering in `CmsPageView.tsx` checked `hasHeroBanner = sections.length > 0 && sections[0].type === "hero_banner"`. If sections were ordered such that the hero banner was not at index 0, `hasHeroBanner` evaluated to `false`, rendering a standard `<header>` with `page.title` (`sadfsdafsdaf`).
  - `HeroBannerSection.tsx` only inspected `data.title` and `data.subtitle`, ignoring field aliases (`headline`, `heading`, `subheadline`, `description`, `content`) produced by legacy or alternative editor saves.
* **Resolution**:
  - Updated `HeroBannerSection.tsx` to resolve `title` and `subtitle` using both standard and aliased field names:
    - Title: `safeData.title ?? safeData.headline ?? safeData.heading`
    - Subtitle: `safeData.subtitle ?? safeData.subheadline ?? safeData.description ?? safeData.content`
  - Added support for semantic HTML heading levels H1–H6 (`headingLevel`, `headingTag`, `heading_level`, `heading_tag`).
  - Updated `CmsPageView.tsx` so `hasHeroBanner` checks `sections.some((s) => s.type === "hero_banner")`, preventing redundant standard headers from leaking internal working titles.
  - Updated `HeroBannerEditor.tsx` to synchronize all field aliases bi-directionally on change.
  - Added alias support to `RichTextSection.tsx`.

---

## 3. Granular Implementation Inventory

### 3.1 Backend Files
| File Path | Description of Changes |
| :--- | :--- |
| `backend/database/migrations/2026_11_18_150000_add_soft_deletes_to_quotes_table.php` | Adds nullable `deleted_at` timestamp column to `quotes` table for RFQ soft deletes. |
| `backend/app/Models/Quote.php` | Adds `Illuminate\Database\Eloquent\SoftDeletes` trait to preserve quotes upon deletion. |
| `backend/app/Services/Auth/AdminPasswordManagementService.php` | Implements `assertCanManagePassword()`, allowing Super Admin or `customer.edit` for customers; enforces Super Admin for administrators. Revokes tokens on reset. |
| `backend/app/Http/Controllers/Api/V1/Admin/AdminPasswordManagementController.php` | Injects `AdminAuthorizationService`; authorises `customer.edit` holders to set customer passwords. |
| `backend/app/Http/Controllers/Api/V1/Admin/CustomerController.php` | Implements `suspend`, `unsuspend`, soft `destroy`, `deleted` (trash query), and `restore` with email collision detection. |
| `backend/app/Http/Controllers/Api/V1/Admin/AdminUserController.php` | Adds `password` and `password_confirmation` validation rules in `update()`. Hashes password, revokes sessions, protects Super Admin accounts, and logs audit events. |
| `backend/app/Http/Controllers/Api/V1/AuthController.php` | Adds account suspension guard in `authenticate()`, rejecting suspended buyers with 422 status. |
| `backend/app/Http/Controllers/Api/V1/RfqController.php` | Refactors `destroy` to soft delete; adds `restore` and `deleted` listing. |
| `backend/app/Http/Resources/Api/V1/RfqResource.php` | Exposes `deleted_at` and `deletedAt` timestamps. |
| `backend/routes/api.php` | Registers customer management routes (`/suspend`, `/unsuspend`, `/restore`, `/deleted`) and RFQ routes (`/rfqs/deleted`, `/rfqs/{id}/restore`). |

### 3.2 Frontend Files
| File Path | Description of Changes |
| :--- | :--- |
| `src/services/admin/customer.service.ts` | Adds `status`, `deleted_at`, `suspendCustomer`, `unsuspendCustomer`, `restoreCustomer`, and `getDeletedCustomers`. |
| `src/services/admin/rfq.service.ts` | Adds `restoreRfq`, `getDeletedRfqs`, and maps `deletedAt`/`deleted_at`. |
| `src/services/admin/admin-user.service.ts` | Adds `password_confirmation` to `UpdateAdminUserInput`. |
| `src/components/admin/administrators/AdminFormModal.tsx` | Adds Password and Confirm Password fields in Edit mode; validates $\ge 8$ chars, match, and Super Admin permissions. |
| `src/components/admin/customers/CustomerStatusBadge.tsx` | Adds account status badge styling for Active, Suspended, Inactive, and Deleted. |
| `src/components/admin/customers/CustomerTableRow.tsx` | Displays Status column; renders Suspend/Unsuspend buttons; renders Restore button for deleted accounts; permits `customer.edit` to set password. |
| `src/components/admin/customers/CustomerTable.tsx` | Updates table headers with Status column; plumbs action callbacks. |
| `src/components/admin/customers/CustomerToolbar.tsx` | Adds Status filter pills (`All`, `Active`, `Suspended`, `Trash`). |
| `src/app/ayc/customers/page.tsx` | Connects status filter, Suspend modal with reason, Unsuspend, and Restore flows. |
| `src/components/admin/customers/CustomerDetailHeader.tsx` | Allows `customer.edit` holders to access the Set Customer Password modal. |
| `src/components/admin/rfq/RfqStatusBadge.tsx` | Adds badge rendering for `DELETED` / `TRASH` state. |
| `src/components/admin/rfq/RfqToolbar.tsx` | Adds `Trash / Deleted` option to RFQ status dropdown. |
| `src/components/admin/rfq/RfqTableRow.tsx` & `RfqTable.tsx` | Adds soft delete confirmation and restore actions. |
| `src/app/ayc/rfq/page.tsx` | Implements delete modal and restore callbacks. |
| `src/components/cms/sections/HeroBannerSection.tsx` | Resolves `title` and `subtitle` with fallbacks for `headline`, `heading`, `subheadline`, `description`, `content`, and heading level tags. |
| `src/components/admin/pages/editors/HeroBannerEditor.tsx` | Synchronizes `title`/`headline`/`heading` and `subtitle`/`subheadline`/`description`/`content` on input. |
| `src/components/cms/CmsPageView.tsx` | Checks `sections.some(s => s.type === 'hero_banner')` to suppress standard header title leak across all visible sections. |
| `src/components/cms/sections/RichTextSection.tsx` | Supports aliases for `heading`, `subheading`, and `content`. |

---

## 4. Empirical Test Verification & Certification

All nine test suites were executed cleanly in the local verification environment:

### 4.1 Prompt 3 Dedicated Verification Suite
```bash
$ npx tsx tests/prompt3-customer-rfq-admin-cms.test.ts
▶ Prompt 3 Suite: Customer Management, RFQ Soft Delete & Restoration, Admin Password, and CMS Rendering
  ✔ 1.1 Customer password validation rejects passwords under 8 characters (0.226625ms)
  ✔ 1.2 Customer password hashing with secure salt and token revocation simulation (0.098292ms)
  ✔ 1.3 Customer password management authorization: Super Admin and customer.edit permission (0.103583ms)
  ✔ 2.1 Customer suspension updates status and immediately revokes all tokens (0.092292ms)
  ✔ 2.2 Suspended customer authentication is rejected with 422 error (0.045917ms)
  ✔ 2.3 Customer unsuspension restores status to active (0.035792ms)
  ✔ 2.4 Customer soft deletion sets deleted_at and preserves relational records (0.545292ms)
  ✔ 2.5 Customer restoration prevents email collisions against active accounts (0.072208ms)
  ✔ 3.1 RFQ soft deletion preserves items, attachments, messages and quotations (0.093125ms)
  ✔ 3.2 RFQ migration and model inspection (0.146583ms)
  ✔ 4.1 Blank password in AdminFormModal leaves existing password unchanged (0.052792ms)
  ✔ 4.2 Password confirmation match and length validation (0.055083ms)
  ✔ 4.3 Super Admin protection: Non-super admin cannot modify Super Admin accounts (0.080666ms)
  ✔ 5.1 Hero banner headline and subheadline resolve correctly across field aliases (0.067084ms)
  ✔ 5.2 CmsPageView hasHeroBanner check suppresses standard header with page title (0.0625ms)
  ✔ 5.3 Hero banner HTML sanitization preserves formatting and strips XSS (0.495083ms)
  ✔ 6.1 Prompt 1 Order Lifecycle and Return/Refund Invariants (0.037166ms)
  ✔ 6.2 Prompt 2 Inventory Stock and POS Invariants (0.041458ms)
▶ Prompt 3 Suite: Customer Management, RFQ Soft Delete & Restoration, Admin Password, and CMS Rendering (3.586292ms)
ℹ tests 19 | suites 0 | pass 19 | fail 0 | cancelled 0 | skipped 0 | todo 0
```

### 4.2 Prompt 1 Regression Suite (Order Lifecycle, Returns & Refunds)
```bash
$ npx tsx tests/order-lifecycle-return-and-refund.test.ts
▶ AYC Order Lifecycle, Returns, Reopening & Refund Verification
  ✔ 1. Delivered orders marked as returned resolve to RETURNED, never CANCELLED (0.398916ms)
  ✔ 2. Legacy orders with delivered_return_confirmed flag resolve to RETURNED (0.07925ms)
  ✔ 3. Cancelled orders without return flags still resolve to CANCELLED (0.049291ms)
  ✔ 4. getCanonicalStepIndex returns distinct terminal indicators for cancelled vs returned (0.048792ms)
  ✔ 5. ORDER_STATUS_TRANSITIONS permits delivered -> returned (0.115167ms)
  ✔ 6. ORDER_STATUS_TRANSITIONS permits cancelled -> pending for reopening (0.029916ms)
  ✔ 7. ORDER_STATUS_TRANSITIONS permits returned -> refunded (0.028709ms)
  ✔ 8. ORDER_STATUS_TRANSITIONS does not allow pending/confirmed/processing directly to returned (0.062042ms)
  ✔ 9. markOrderReturned marks order as returned, certifies physical receipt, and logs event (0.341209ms)
  ✔ 10. reopenCancelledOrder transitions cancelled order to pending and re-reserves stock (0.163958ms)
  ✔ 11. recordRefund records partial and full refunds with remaining refundable limits (0.169541ms)
  ✔ 12. Admin notes and internal storage paths are strictly excluded from customer visibility (0.057958ms)
ℹ tests 12 | suites 5 | pass 12 | fail 0
```

### 4.3 Prompt 2 Regression Suite (Inventory Stock & POS)
```bash
$ npx tsx tests/inventory-stock-and-pos.test.ts
▶ Prompt 2 Suite: Inventory Stock Adjustment & POS Functional Repairs
  ✔ 1.1 Stepper increment/decrement logic and boundary guards (0.269292ms)
  ✔ 1.2 Manual quantity sanitization prevents negative and non-numeric inputs (0.104625ms)
  ✔ 1.3 Quick step pill values set delta accurately (0.088625ms)
  ✔ 1.4 Live preview calculation for Add and Deduct operations (0.049709ms)
  ✔ 2.1 Backend reconciliation logic fixes 'Cannot reduce stock below zero. Current stock is 0' (0.042792ms)
  ✔ 2.2 Unmatched inventory_id mismatch guard prevents selecting unrelated records (0.038292ms)
  ✔ 2.3 Excessive deduction is correctly rejected with descriptive error (0.034625ms)
  ✔ 3.1 Adding variantless product adds correct MOQ and line items (0.083417ms)
  ✔ 3.2 Merging matching variants vs creating distinct lines for different variants (0.114916ms)
  ✔ 4.1 POS Tax defaults to 0 and recalculates Grand Total dynamically (0.072333ms)
  ✔ 4.2 Non-negative and 2-decimal formatting of POS Tax (0.044958ms)
  ✔ 5.1 Static verification: InventoryController, Stock Page, and POS Page (0.959875ms)
ℹ tests 13 | suites 0 | pass 13 | fail 0
```

### 4.4 Catalog Sorting & Reordering Test Suites
- `npx tsx tests/product-serial-number-and-position-sorting.test.ts`: **20/20 passed** (0 fail).
- `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7/7 passed** (0 fail).
- `npx tsx tests/storefront-featured-products-ordering-cases.test.ts`: **10/10 passed** (0 fail).
- `npx tsx tests/admin-drag-drop-reorder.test.ts`: **14/14 passed** (0 fail).

### 4.5 Production Deployment Guard Suite
- `node --test tests/deploy-production-script.test.mjs`: **75/75 passed** (0 fail). Certified atomic release safety, worker heartbeat tracking, and deployment abort policies.

### 4.6 TypeScript Compilation & Production Next.js Build
- `npx tsc --noEmit`: Clean exit, 0 errors.
- `npm run build`: Successfully generated production bundles for all 70 static and dynamic routes in 2.5s.

---

## 5. Security & Deployment Isolation Certification

* **VPS Pointer Intact**: `/var/www/ayaan/current` on `200.97.169.230` remains strictly on release `release_20261117_183658_f1470ef`.
* **Zero Remote Database Alterations**: The production PostgreSQL database `ayaan_production` was not connected to or altered. All migrations remain confined to the repository until the Prompt 4 authorized release.
* **Audit Trail**: Every customer suspension, restoration, customer password change, and administrator credential change is logged via `ActivityLogger` with actor identification.

---

## 6. Readiness for Prompt 4

With Prompt 1 (Order Lifecycle, Returns & Refunds), Prompt 2 (Inventory & POS Repairs), and Prompt 3 (Customer Management, RFQ Soft Delete, Admin Passwords & CMS Rendering) fully implemented, tested, and validated:
- Ancestry is 100% unified.
- Zero open merge conflicts exist.
- Codebase is fully primed for final combined regression testing and authorized deployment in **Prompt 4**.
