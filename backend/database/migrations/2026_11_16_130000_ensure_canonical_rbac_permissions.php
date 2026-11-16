<?php

use App\Models\Permission;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Ensures all 158 canonical permissions from Permission::catalog()
 * exist in the permissions table, including marketing.view, marketing.manage, and product.restore.
 */
return new class extends Migration
{
    public function up(): void
    {
        $catalog = Permission::catalog();

        foreach ($catalog as $slug => $data) {
            $perm = Permission::updateOrCreate(
                ['slug' => $slug],
                [
                    'name'        => $data['name'],
                    'module'      => $data['module'],
                    'action'      => $data['action'],
                    'description' => $data['description'],
                    'is_system'   => true,
                ]
            );

            // Ensure dependencies are recorded
            foreach (($data['requires'] ?? []) as $requiredSlug) {
                $required = Permission::where('slug', $requiredSlug)->first();
                if ($required) {
                    DB::table('permission_dependencies')->insertOrIgnore([
                        'permission_id'          => $perm->id,
                        'requires_permission_id' => $required->id,
                        'created_at'             => now(),
                        'updated_at'             => now(),
                    ]);
                }
            }
        }
    }

    public function down(): void
    {
        // Non-destructive: do not drop canonical permissions on rollback
    }
};
