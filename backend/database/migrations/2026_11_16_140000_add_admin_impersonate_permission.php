<?php

use App\Models\Permission;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Adds the admin.impersonate permission for Super Admin impersonation of active administrators.
 */
return new class extends Migration
{
    public function up(): void
    {
        $perm = Permission::updateOrCreate(
            ['slug' => 'admin.impersonate'],
            [
                'name'        => 'Impersonate Administrator',
                'module'      => 'AdminManagement',
                'action'      => 'impersonate',
                'description' => 'Impersonate an active administrator account (Super Admin only)',
                'is_system'   => true,
            ]
        );

        $adminView = Permission::where('slug', 'admin.view')->first();
        if ($adminView) {
            DB::table('permission_dependencies')->insertOrIgnore([
                'permission_id'          => $perm->id,
                'requires_permission_id' => $adminView->id,
                'created_at'             => now(),
                'updated_at'             => now(),
            ]);
        }
    }

    public function down(): void
    {
        // Non-destructive: preserve permission
    }
};
