<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // The November 24 migration is already part of the deployed history.
        // Match only the two retired machine-readable slugs, not display names.
        $permissionIds = DB::table('permissions')
            ->whereIn('slug', ['inventory.view_warehouse', 'inventory.transfer'])
            ->pluck('id');

        if ($permissionIds->isNotEmpty()) {
            // role_permissions uses ON DELETE RESTRICT. Direct grants and
            // permission dependencies are removed by their cascading FKs.
            DB::table('role_permissions')->whereIn('permission_id', $permissionIds)->delete();
            DB::table('permissions')->whereIn('id', $permissionIds)->delete();
        }

        // Invalidate RBAC caches only; never flush unrelated Redis data.
        Cache::forget('rbac:all_permission_slugs');
        DB::table('users')->where('role', 'admin')->select('id')->chunkById(200, function ($admins) {
            foreach ($admins as $admin) {
                Cache::forget('rbac:user_perms:' . $admin->id);
            }
        });
    }

    public function down(): void
    {
        // Forward-only data correction: do not recreate retired privileges.
    }
};
