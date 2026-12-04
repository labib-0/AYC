<?php

namespace App\Console\Commands;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;

class RbacTestAssignCommand extends Command
{
    protected $signature = 'rbac:test-assign 
        {--email=rbac-qa-auditor@ayaan-test.local : Target administrator email}
        {--permissions= : Comma-separated permission slugs to assign directly}
        {--role= : Role slug to assign to the user}
        {--super-admin : Set is_super_admin to true}
        {--clear : Clear all assigned roles and direct permissions, set is_super_admin to false}
        {--json : Output current state as JSON}';

    protected $description = 'Programmatically configure permissions and roles for isolated QA testing';

    public function handle(AdminAuthorizationService $authService): int
    {
        if (app()->environment('production')) {
            $this->error('SAFETY ABORT: rbac:test-assign is strictly forbidden in production.');
            return self::FAILURE;
        }

        $email = $this->option('email');
        $user = User::where('email', $email)->first();

        if (! $user) {
            $this->error("User not found: {$email}");
            return 1;
        }

        if ($this->option('clear')) {
            $user->rbacRoles()->detach();
            $user->directPermissions()->detach();
            $user->is_super_admin = false;
            $user->access_level = 'admin';
            $user->save();
        }

        if ($this->option('super-admin')) {
            $user->is_super_admin = true;
            $user->access_level = 'super_admin';
            $user->save();
        }

        if ($this->option('role')) {
            $roleSlug = $this->option('role');
            $role = Role::where('slug', $roleSlug)->first();
            if ($role) {
                $user->rbacRoles()->sync([$role->id]);
            } else {
                $this->error("Role not found: {$roleSlug}");
                return 1;
            }
        }

        if ($this->option('permissions') !== null) {
            $slugs = array_filter(array_map('trim', explode(',', $this->option('permissions'))));
            $permissionIds = Permission::whereIn('slug', $slugs)->pluck('id')->all();
            $user->directPermissions()->sync($permissionIds);
        }

        // Invalidate cache immediately
        $authService->invalidateAll();
        Cache::flush();

        $effective = $authService->getEffectivePermissions($user);
        $roles = $user->rbacRoles()->pluck('slug')->all();
        $direct = $user->directPermissions()->pluck('slug')->all();

        $payload = [
            'id' => $user->id,
            'email' => $user->email,
            'is_super_admin' => (bool) $user->is_super_admin,
            'roles' => $roles,
            'direct_permissions' => $direct,
            'effective_permissions' => $effective->keys()->all(),
            'effective_count' => $effective->count(),
            'token' => $user->createToken('audit-session')->plainTextToken,
        ];

        if ($this->option('json') || (! $this->option('clear') && ! $this->option('permissions') && ! $this->option('role') && ! $this->option('super-admin'))) {
            $this->line(json_encode($payload));
            return 0;
        }

        $this->info("User {$user->email} configured. Roles: " . count($roles) . ", Direct: " . count($direct) . ", Effective: " . $effective->count());
        return 0;
    }
}
