<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('permissions') && Schema::hasTable('roles')) {
            // 1. Idempotently create or update coupon.sales.view permission
            $permission = Permission::updateOrCreate(
                ['slug' => 'coupon.sales.view'],
                [
                    'name'        => 'View Coupon Sales',
                    'module'      => 'Marketing',
                    'action'      => 'sales.view',
                    'description' => 'View exclusive coupon sales, orders, and commissions for assigned coupons',
                    'is_system'   => true,
                ]
            );

            // 2. Idempotently create or update Sales Manager (Coupon) role
            $role = Role::updateOrCreate(
                ['slug' => 'sales_manager_coupon'],
                [
                    'name'        => 'Sales Manager (Coupon)',
                    'description' => 'Dedicated sales manager role restricted exclusively to viewing sales, attributed orders, and commissions for assigned coupons.',
                    'is_system'   => true,
                    'is_active'   => true,
                ]
            );

            // 3. Ensure role has EXACTLY this one permission and no other permissions
            $role->permissions()->sync([$permission->id]);

            // 4. Invalidate RBAC caches
            Cache::forget('rbac:all_permission_slugs');
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('roles')) {
            $role = Role::where('slug', 'sales_manager_coupon')->first();
            if ($role) {
                $role->permissions()->detach();
                $role->delete();
            }
        }

        if (Schema::hasTable('permissions')) {
            Permission::where('slug', 'coupon.sales.view')->delete();
        }

        Cache::forget('rbac:all_permission_slugs');
    }
};

