<?php

namespace Tests\Feature\Rbac;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class RetiredWarehousePermissionsMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_forward_migration_removes_only_retired_permissions_and_invalidates_rbac_caches(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $roleId = DB::table('roles')->insertGetId([
            'name' => 'Migration test role',
            'slug' => 'warehouse_cleanup_test',
            'is_system' => false,
        ]);
        $viewId = $this->createPermission('inventory.view_warehouse', 'View warehouse');
        $transferId = $this->createPermission('inventory.transfer', 'Transfer warehouse inventory');
        $keptId = $this->createPermission('test.inventory.keep', 'inventory.transfer');
        $canonicalId = DB::table('permissions')->where('slug', 'inventory.view')->value('id');
        $this->assertNotNull($canonicalId);

        foreach ([$viewId, $transferId, $keptId] as $permissionId) {
            DB::table('role_permissions')->insert(['role_id' => $roleId, 'permission_id' => $permissionId]);
            DB::table('admin_permissions')->insert(['user_id' => $admin->id, 'permission_id' => $permissionId]);
            DB::table('permission_dependencies')->insert([
                'permission_id' => $permissionId,
                'requires_permission_id' => $canonicalId,
            ]);
        }
        Cache::put('rbac:all_permission_slugs', ['inventory.transfer' => true], 600);
        Cache::put('rbac:user_perms:' . $admin->id, ['inventory.transfer' => true], 600);
        Cache::put('warehouse-cleanup-unrelated-cache', 'preserve', 600);

        $migration = require database_path('migrations/2026_12_05_000001_remove_retired_warehouse_permissions.php');
        $migration->up();
        $migration->up(); // Idempotent if no retired rows remain.
        $migration->down(); // Must not resurrect privileges.

        foreach ([$viewId, $transferId] as $permissionId) {
            $this->assertDatabaseMissing('permissions', ['id' => $permissionId]);
            $this->assertDatabaseMissing('role_permissions', ['permission_id' => $permissionId]);
            $this->assertDatabaseMissing('admin_permissions', ['permission_id' => $permissionId]);
            $this->assertDatabaseMissing('permission_dependencies', ['permission_id' => $permissionId]);
        }
        $this->assertDatabaseHas('permissions', ['id' => $keptId, 'slug' => 'test.inventory.keep']);
        $this->assertDatabaseHas('permissions', ['id' => $canonicalId, 'slug' => 'inventory.view']);
        $this->assertDatabaseHas('role_permissions', ['role_id' => $roleId, 'permission_id' => $keptId]);
        $this->assertDatabaseHas('admin_permissions', ['user_id' => $admin->id, 'permission_id' => $keptId]);
        $this->assertDatabaseHas('permission_dependencies', ['permission_id' => $keptId, 'requires_permission_id' => $canonicalId]);
        $this->assertNull(Cache::get('rbac:all_permission_slugs'));
        $this->assertNull(Cache::get('rbac:user_perms:' . $admin->id));
        $this->assertSame('preserve', Cache::get('warehouse-cleanup-unrelated-cache'));
    }

    private function createPermission(string $slug, string $name): int
    {
        return DB::table('permissions')->insertGetId([
            'slug' => $slug,
            'name' => $name,
            'module' => 'Inventory',
            'action' => 'view',
            'is_system' => false,
        ]);
    }
}
