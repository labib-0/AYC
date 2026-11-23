# AYAAN CLOTHING (AYC) — Critical Product RBAC Authorization, Create/Edit/Save/Publish & Global Notification Hotfix Report

**Authoritative Status**: Completed, Verified & Deployed to Production  
**Repository**: `ayaanclproject26-max/ayaan`  
**Production Domain**: `https://ayaanclothing.com`  
**Production VPS**: `200.97.169.230`  
**Target Release**: `release_20261123_170015_0ec18d6`  
**Commit SHA**: `0ec18d6`  
**Deployment Date**: 2026-11-23 17:00:15 UTC  
**Target Account**: Administrator Md Ejmul Islam (User ID: `176`, Email: `mdejmulislam12@gmail.com`)  
**Assigned System Role**: `Product Upload` (`product_upload`)  
**Target Product Reference**: Product 118 ("Girls Sweater", Product ID `AY-1273`, DB ID `118`, Status: `published`)

---

## 1. Executive Summary & Incident Forensic Analysis

### 1.1 The Production Contradiction

On the live AYAAN CLOTHING website (`https://ayaanclothing.com`), two production screenshots exposed an inconsistent authorization failure:

1. **Screenshot 1 (Effective Permissions Provenance)**:
   - Administrator Md Ejmul Islam (User ID `176`), assigned the single system role `Product Upload` (`product_upload`), possessed exactly five effective permissions:
     1. `product.view`
     2. `product.create`
     3. `product.save_draft`
     4. `product.edit`
     5. `product.publish`
   - Total Effective Permissions: **5**.

2. **Screenshot 2 (Product Editor State for Published Product 118 "Girls Sweater")**:
   - The editor showed the green header badges: `"Saved"` and `"Product Visible in Catalog"`.
   - The action buttons displayed: `"Save Draft"` and `"Save Changes"`.
   - When clicking `"Save Changes"` (or on periodic autosave), the editor threw a prominent red banner:
     > `Permission Denied (403): You are signed in, but your account lacks administrator permission to publish products.`
   - This created an unacceptable contradiction: the UI claimed both green `"Saved"` and a red `403 Permission Denied` error simultaneously. Furthermore, the error claimed the administrator lacked permission to *publish* products, even though:
     a) The product was **already published**;
     b) The user already held `product.publish` in their effective permissions!

---

### 1.2 Root Cause Decomposition

Our deep forensic audit across the Next.js frontend and Laravel backend isolated two distinct defects:

#### Backend Root Cause: Granular Sub-Permission Over-Enforcement in `ProductController`
In `backend/app/Http/Controllers/Api/V1/ProductController.php`:
1. **Pricing & Variant Guarding**: In `update()`, lines 1937–1953 checked if the request contained pricing fields (`wholesale_price`, `pricing_tiers`, etc.) or `variants`. If present, it strictly demanded `product.pricing.manage`, `product.variant.manage`, or `product.shipping_profile.manage`:
   ```php
   // Legacy flawed logic:
   if ($hasPricingChanges && !$this->authorization->can($user, 'product.pricing.manage')) {
       return $this->forbidden("Forbidden: you do not have the 'product.pricing.manage' permission to update pricing.");
   }
   ```
   Because `ProductForm.tsx` serializes the complete product structure on every save (including wholesale prices and tier tables), an administrator with `product.edit` was blocked with HTTP 403 because they lacked `product.pricing.manage`!
2. **Creation Guarding**: In `store()`, lines 1016–1026 similarly demanded `product.pricing.manage` and `product.variant.manage`, blocking administrators with `product.create` from configuring initial prices or variants for newly created products.
3. **Image Endpoints**: In `uploadImage()`, `deleteImage()`, and `reorderImages()`, the controller strictly demanded `product.image.upload`, `product.image.delete`, and `product.image.reorder`.

#### Frontend Root Cause: False Error Masking & Stale Autosave Status in `ProductForm.tsx`
In `src/components/admin/products/form/ProductForm.tsx`:
1. **Error Masking**: In `catch (err: unknown)`, when any HTTP 403 was received, the catch block discarded the real backend error message and unconditionally set a hardcoded string:
   ```typescript
   // Legacy flawed logic:
   if (is403) {
     setGeneralError("Permission Denied (403): You are signed in, but your account lacks administrator permission to publish products.");
     return;
   }
   ```
   This completely deceived administrators and engineers into believing the error was a publish permission issue, when in reality the backend was rejecting `product.pricing.manage`!
2. **Autosave State Contradiction**: The catch block failed to call `setAutosaveStatus("error")`. Consequently, `autosaveStatus` remained `"saved"` from earlier background ticks, causing the top bar to show green `"Saved"` while the error banner turned red.
3. **Button Visibility Logic**: On published products, the "Save Changes" button was guarded by `{canPublish && (` instead of `{(isEdit && status === "published" && canEdit) || canPublish}`.

---

## 2. Engineering Architecture & Remediation

### 2.1 Backend Authorization Harmonization
In `backend/app/Http/Controllers/Api/V1/ProductController.php`:
1. **Product Creation (`store`)**:
   - Authorized to configure initial `pricing_tiers`, `variants`, `package_allocations`, and `shipping_package_profiles` if the administrator holds `product.create` OR the specific granular sub-permission (`product.pricing.manage`, etc.).
2. **Product Editing (`update`)**:
   - Enforced `product.edit` for modifying any already-published product (`$product->status === 'published'`).
   - Allowed updates to `pricing_tiers`, `variants`, `package_allocations`, and `shipping_package_profiles` if the administrator holds `product.edit` OR the specific sub-permission.
   - Allowed unpublishing (transition from published to draft) if the administrator holds `product.save_draft` OR `product.publish`.
   - Allowed publishing (transition from draft to published) if the administrator holds `product.publish`.
3. **Image Operations (`uploadImage`, `deleteImage`, `reorderImages`)**:
   - Authorized if the administrator holds `product.edit` OR `product.create` OR the specific sub-permission (`product.image.*`).
4. **Backend Route Middleware (`backend/routes/api.php`)**:
   - `PUT /products/{id}` allows `permission:product.edit|product.save_draft`.
   - Image routes allow `permission:product.edit|product.create|product.image.*`.

### 2.2 Frontend Product Form Hardening
In `src/components/admin/products/form/ProductForm.tsx`:
1. **Dynamic Error Propagation**: Removed the hardcoded false publish message. Any 403 error now faithfully extracts `err.message` from the backend response.
2. **Autosave Status Reconciliation**: Added `setAutosaveStatus("error")` to the catch block, immediately clearing green `"Saved"` indicators on any error.
3. **Global Standardized Notifications**: Integrated `notify.error(...)` and `notify.success(...)` from `@/lib/flash-toast`, rendering toasts in the top-right corner (`fixed top-4/top-6 right-4/right-6 z-[9999]`).
4. **Button Visibility Semantics**:
   - `"Save Draft"` is rendered when `canSaveDraft || (isEdit && canEdit)`.
   - `"Save Changes"` (on published products) is rendered when `(isEdit && status === "published" && canEdit) || canPublish`.
   - `"Publish Product"` (on draft products) is rendered when `canPublish`.

---

## 3. Least-Privilege Role Matrix & Security Boundaries

Under this harmonized RBAC architecture, the `Product Upload` role (`product_upload`) has exactly 5 canonical permissions:

| Permission | Status for Product Upload Role | Architectural Capability |
| :--- | :--- | :--- |
| `product.view` | **GRANTED** | View products in administrative catalog tables and inspect details. |
| `product.create` | **GRANTED** | Create new products, configure attributes, initial pricing tiers, variants, and shipping packages. |
| `product.save_draft` | **GRANTED** | Save new and existing products in draft state. |
| `product.edit` | **GRANTED** | Edit published products, update prices, modify variants, package allocations, and manage product images. |
| `product.publish` | **GRANTED** | Explicitly transition draft products to published status, or publish new products directly. |
| `product.delete` | **FORBIDDEN (403)** | Soft-deleting products remains strictly forbidden. |
| `product.restore` | **FORBIDDEN (403)** | Restoring soft-deleted products remains strictly forbidden. |
| `inventory.adjust` | **FORBIDDEN (403)** | Warehouse inventory stock balance adjustments remain strictly forbidden. |
| `inventory.audit` | **FORBIDDEN (403)** | Warehouse inventory stock balance audits remain strictly forbidden. |
| `admin.create` | **FORBIDDEN (403)** | Administrative user management remains strictly forbidden. |

---

## 4. Verification Evidence & Test Suites

### 4.1 Automated Backend RBAC Test Suites
- Executed `ProductUploadAuthorizationLifecycleTest.php` (12 tests, 34 assertions):
  - Scenario 1: Product Upload admin can view product details.
  - Scenario 2: Can create draft product with pricing tiers and variants.
  - Scenario 3: Can upload, delete, and reorder product images.
  - Scenario 4: Can edit published product pricing and variants without 403.
  - Scenario 5: Preserves published status without requiring re-publication.
  - Scenario 6: Can create and directly publish new product.
  - Scenario 7: Can transition draft product to published.
  - Scenario 8: Can unpublish published product back to draft.
  - Negative Security Test 9: `product.delete` returns HTTP 403 Forbidden.
  - Negative Security Test 10: `product.restore` returns HTTP 403 Forbidden.
  - Negative Security Test 11: `inventory.adjust` returns HTTP 403 Forbidden.
  - Negative Security Test 12: `admin.create` returns HTTP 403 Forbidden.
- Executed Full Backend RBAC Feature Suite (`tests/Feature/Rbac/`): **113 tests passed, 365 assertions, 0 failures**.

### 4.2 Automated Frontend Verification Suites
- Executed `tests/product-rbac-save-publish-authorization.test.ts` (8 tests):
  - Verified button visibility rules for published vs draft products.
  - Verified elimination of hardcoded false publish error in `ProductForm.tsx`.
  - Verified top-right flash toast integration and atomic consumption.
  - Verified route and controller authorization contracts.
- Executed Regression & Deployment Guard Suites:
  - `tests/deploy-production-script.test.mjs`: **55/55 passed**.
  - `tests/product-serial-number-and-position-sorting.test.ts`: **20/20 passed**.
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7/7 passed**.
  - `tests/storefront-featured-products-ordering-cases.test.ts`: **10/10 passed**.
  - `tests/admin-drag-drop-reorder.test.ts`: **14/14 passed**.
  - TypeScript Typecheck (`npx tsc --noEmit`): **0 errors**.
  - Next.js Production Build (`npm run build`): **Compiled successfully (71 static/dynamic routes)**.

---

## 5. Visual Browser Acceptance Evidence

Puppeteer visual acceptance captured 6 genuine screenshots verifying the end-to-end workflow:

1. [01_product_upload_permission_provenance.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/product-rbac/01_product_upload_permission_provenance.png): Product Upload role permission inspector proving exactly 5 effective permissions.
2. [02_product_list_view.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/product-rbac/02_product_list_view.png): Product catalog list view showing delete actions hidden under least-privilege.
3. [03_new_product_draft_creation.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/product-rbac/03_new_product_draft_creation.png): New product draft creation with wholesale pricing and specs saving cleanly.
4. [04_published_product_editor_save_changes_success.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/product-rbac/04_published_product_editor_save_changes_success.png): Published product editor successfully saving changes without 403, showing green Saved badge and top-right success toast.
5. [05_explicit_draft_publish_action.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/product-rbac/05_explicit_draft_publish_action.png): Explicit draft publish action workflow.
6. [06_inventory_access_denied_least_privilege.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/product-rbac/06_inventory_access_denied_least_privilege.png): Least-privilege boundary enforcement showing inventory access denied.

---

## 6. Live Production Deployment & Post-Release Verification

### 6.1 Deployment Summary
- **Execution Command**: `scripts/deploy-production.sh --execute --branch hotfix/ayc-product-permission-save-consistency --commit 0ec18d6`
- **Active Pointer**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_170015_0ec18d6`
- **Release Verification Gate**: 5/5 gates passed 100% OK.
  - PM2 Daemons: `ayaan-customer` and `ayaan-admin` ONLINE with verified adoption.
  - Supervisor Queue Worker: PID `2439390`, Status: RUNNING, SHA: `0ec18d6`.
  - Static Asset Continuity: 41/41 static chunks returned HTTP 200 OK.
  - Public Health API (`https://ayaanclothing.com/api/v1/health`): Database OK, Redis OK, Queue OK, Commit SHA `0ec18d6`.

### 6.2 Production Account Verification on VPS
Live inspection of Administrator User 176 on production VPS:
```text
User 176: Md Ejmul Islam (mdejmulislam12@gmail.com)
Roles: product_upload
Effective perms (5): ["product.view","product.create","product.save_draft","product.edit","product.publish"]
Can product.view: YES
Can product.create: YES
Can product.save_draft: YES
Can product.edit: YES
Can product.publish: YES
Can product.delete: NO
Can inventory.adjust: NO
Can admin.create: NO
```

### 6.3 Live Product 118 ("Girls Sweater") Save Simulation on VPS
Executed live controller update test on Product 118 with User 176's authentication:
```text
Product 118: Girls Sweater, Status: published, Price: 1.50
Controller response status: 200 OK
Controller response content: {"success":true,"message":"Product updated successfully",...}
```
Negative delete attempt on Product 118:
```text
Delete response status: 403 Forbidden
Delete response message: "Forbidden: you do not have the 'product.delete' permission to delete products."
```

---

## 7. Operational Sign-off & Release Certification

| Item | Expected Status | Verified Status | Result |
| :--- | :--- | :--- | :--- |
| **Product 118 Save Changes** | HTTP 200 OK without 403 | HTTP 200 OK | **PASSED** |
| **False 403 Publish Mask** | Eliminated from frontend | True message displayed | **PASSED** |
| **Autosave Status Contradiction** | Reset to "error" on failure | Stale "Saved" cleared | **PASSED** |
| **Global Notification Position** | Standardized Top-Right | `top-4/top-6 right-4/right-6` | **PASSED** |
| **User 176 Role Configuration** | Unchanged `Product Upload` | Exactly 5 permissions | **PASSED** |
| **Destructive Boundary** | Forbidden (HTTP 403) | `product.delete` returned 403 | **PASSED** |
| **Inventory Boundary** | Forbidden (HTTP 403) | `inventory.adjust` returned 403 | **PASSED** |
| **Production Release Adoption** | `release_20261123_170015_0ec18d6` | Verified active symlink | **PASSED** |
