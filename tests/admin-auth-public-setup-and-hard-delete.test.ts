import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Admin Authentication Public Setup & Hard Delete Verification Suite', () => {
  const rootDir = process.cwd();

  it('1. AdminLayoutClient exempts /efg27/setup-account and /admin/set-password from the login wall', () => {
    const layoutClientPath = path.join(rootDir, 'src/app/efg27/AdminLayoutClient.tsx');
    assert.ok(fs.existsSync(layoutClientPath), 'AdminLayoutClient.tsx must exist');
    const content = fs.readFileSync(layoutClientPath, 'utf8');

    // Must define isSetupAccountPage
    assert.ok(
      content.includes('isSetupAccountPage'),
      'Must define isSetupAccountPage variable'
    );
    assert.ok(
      content.includes('pathname === adminRoute("/setup-account")') ||
      content.includes('pathname === "/efg27/setup-account"') ||
      content.includes("pathname === '/efg27/setup-account'"),
      'Must check for /efg27/setup-account'
    );
    assert.ok(
      content.includes('pathname === "/admin/set-password"') ||
      content.includes("pathname === '/admin/set-password'"),
      'Must check for /admin/set-password'
    );

    // Public setup page guard must be placed before session loading and login guard
    const setupGuardIndex = content.indexOf('if (isSetupAccountPage)');
    const loginGuardIndex = content.indexOf('if (!isAdmin)');
    assert.ok(setupGuardIndex !== -1, 'Must have if (isSetupAccountPage) guard');
    assert.ok(loginGuardIndex !== -1, 'Must have if (!isAdmin) guard');
    assert.ok(
      setupGuardIndex < loginGuardIndex,
      'isSetupAccountPage guard must precede the unauthenticated !isAdmin login page return'
    );
  });

  it('2. Next.js proxy internally rewrites /admin/set-password and /admin/setup-account without redirect leak', () => {
    const proxyPath = path.join(rootDir, 'src/proxy.ts');
    assert.ok(fs.existsSync(proxyPath), 'src/proxy.ts must exist');
    const content = fs.readFileSync(proxyPath, 'utf8');

    assert.ok(
      content.includes("url.pathname === '/admin/set-password'") &&
      content.includes("url.pathname === '/admin/setup-account'"),
      'Proxy must check for set-password and setup-account paths'
    );
    assert.ok(
      content.includes("url.pathname = adminRoute('/setup-account')"),
      'Proxy must rewrite internally to admin setup-account path'
    );

    // Verify rewrite happens before 404 rewrite of retired legacy admin paths
    const setupRewriteIndex = content.indexOf("url.pathname = adminRoute('/setup-account')");
    const setupReturnBlock = content.slice(setupRewriteIndex, setupRewriteIndex + 120);
    assert.ok(
      setupReturnBlock.includes('NextResponse.rewrite(url)'),
      'Proxy must use NextResponse.rewrite (not redirect) so /efg27 is not disclosed'
    );
    const notFoundIndex = content.indexOf("url.pathname = '/_not-found'");
    assert.ok(
      setupRewriteIndex < notFoundIndex,
      'Account setup rewrite must occur before the retired admin 404 catch-all'
    );
  });

  it('3. Standalone /admin/set-password page exists and re-exports SetupAccountPage', () => {
    const setPasswordPagePath = path.join(rootDir, 'src/app/admin/set-password/page.tsx');
    assert.ok(fs.existsSync(setPasswordPagePath), 'src/app/admin/set-password/page.tsx must exist');
    const content = fs.readFileSync(setPasswordPagePath, 'utf8');
    assert.ok(
      content.includes('SetupAccountPage'),
      'Must import or export SetupAccountPage'
    );
  });

  it('4. AdminUserController destroy method implements true hard delete (forceDelete)', () => {
    const controllerPath = path.join(
      rootDir,
      'backend/app/Http/Controllers/Api/V1/Admin/AdminUserController.php'
    );
    assert.ok(fs.existsSync(controllerPath), 'AdminUserController.php must exist');
    const content = fs.readFileSync(controllerPath, 'utf8');

    // Strict Super Admin protection
    assert.ok(
      content.includes('$admin->isSuperAdmin()'),
      'Must check if admin is super admin'
    );
    assert.ok(
      content.includes('Super Administrator accounts are protected and cannot be deleted.'),
      'Must forbid deleting Super Admin'
    );

    // Permanent hard delete
    assert.ok(
      content.includes('$admin->forceDelete()'),
      'Must use forceDelete() to free the email address permanently'
    );

    // Inventory adjustments reattribution
    assert.ok(
      content.includes('AdminInventoryAdjustment::where'),
      'Must handle inventory adjustments on admin deletion'
    );

    // Password reset tokens deletion
    assert.ok(
      content.includes("where('email', $admin->email)->delete()"),
      'Must clean up pending password reset/invitation tokens'
    );
  });

  it('5. ResetTestBusinessDataCommand defines comprehensive data reset, inventory reconciliation, and catalog invariants', () => {
    const commandPath = path.join(
      rootDir,
      'backend/app/Console/Commands/ResetTestBusinessDataCommand.php'
    );
    assert.ok(fs.existsSync(commandPath), 'ResetTestBusinessDataCommand.php must exist');
    const content = fs.readFileSync(commandPath, 'utf8');

    // Signature
    assert.ok(
      content.includes('ayc:reset-test-business-data'),
      'Signature must be ayc:reset-test-business-data'
    );
    assert.ok(content.includes('--dry-run'), 'Must have --dry-run option');
    assert.ok(content.includes('--execute'), 'Must have --execute option');

    // Invariants
    assert.ok(content.includes('EXPECTED_PRODUCTS_COUNT = 149'), 'Expected products count must be 149');
    assert.ok(content.includes('EXPECTED_VARIANTS_COUNT = 81'), 'Expected variants count must be 81');
    assert.ok(content.includes('EXPECTED_CATEGORIES_COUNT = 50'), 'Expected categories count must be 50');
    assert.ok(content.includes('EXPECTED_BRANDS_COUNT = 124'), 'Expected brands count must be 124');

    // Inventory restoration call
    assert.ok(
      content.includes('restoreInventory('),
      'Must call restoreInventory on decremented orders'
    );
    assert.ok(
      content.includes('isDeliveredReturn: true'),
      'Must pass isDeliveredReturn: true to allow restoring delivered test orders'
    );

    // Super Admin protection
    assert.ok(
      content.includes('is_super_admin') && content.includes('super_admins_total'),
      'Must protect and audit super admin account'
    );
  });
});
