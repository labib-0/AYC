<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use App\Models\Permission;
use App\Models\Role;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Seed documents.manage permission into RBAC catalog idempotently
        $docManagePerm = Permission::updateOrCreate(
            ['slug' => 'documents.manage'],
            [
                'name' => 'Manage Document Settings',
                'module' => 'Documents',
                'action' => 'manage',
                'description' => 'Configure Exporter info, Beneficiary Banking, and Tax settings for commercial documents',
                'is_system' => true,
            ]
        );

        // Attach prerequisites: document.view, settings.view
        foreach (['document.view', 'settings.view'] as $reqSlug) {
            $req = Permission::where('slug', $reqSlug)->first();
            if ($req) {
                DB::table('permission_dependencies')->updateOrInsert(
                    ['permission_id' => $docManagePerm->id, 'requires_permission_id' => $req->id]
                );
            }
        }

        // Attach to super_admin and admin roles if they exist
        $roles = Role::whereIn('slug', ['super_admin', 'admin'])->get();
        foreach ($roles as $role) {
            DB::table('role_permissions')->updateOrInsert(
                ['role_id' => $role->id, 'permission_id' => $docManagePerm->id]
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $perm = Permission::where('slug', 'documents.manage')->first();
        if ($perm) {
            DB::table('permission_dependencies')->where('permission_id', $perm->id)->delete();
            DB::table('permission_dependencies')->where('requires_permission_id', $perm->id)->delete();
            DB::table('role_permissions')->where('permission_id', $perm->id)->delete();
            $perm->delete();
        }
    }
};

