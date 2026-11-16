<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Migration to create admin_permissions pivot table for direct user-to-permission grants.
 *
 * Enables granting individual permissions directly to an administrator
 * outside of standard RBAC roles, supporting granular delegation and fine-grained
 * exceptions without disrupting existing admin_roles or role_permissions.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('admin_permissions')) {
            Schema::create('admin_permissions', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('user_id')->comment('Administrator receiving the direct permission (role = admin)');
                $table->unsignedBigInteger('permission_id')->comment('Target atomic permission');
                $table->unsignedBigInteger('assigned_by')->nullable()->comment('Administrator/Super Admin who granted this permission');
                $table->timestamp('assigned_at')->useCurrent();
                $table->timestamps();

                $table->unique(['user_id', 'permission_id'], 'admin_permission_unique');
                $table->index('user_id');
                $table->index('permission_id');

                $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
                $table->foreign('permission_id')->references('id')->on('permissions')->cascadeOnDelete();
                $table->foreign('assigned_by')->references('id')->on('users')->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('admin_permissions');
    }
};
