<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Create coupon_ownership_histories table for immutable audit trail of ownership transfers
        if (!Schema::hasTable('coupon_ownership_histories')) {
            Schema::create('coupon_ownership_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('coupon_id')->constrained('coupons')->cascadeOnDelete();
                $table->foreignId('previous_owner_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('new_owner_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('changed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('reason', 255)->nullable();
                $table->timestamps();

                $table->index('coupon_id');
                $table->index('new_owner_user_id');
                $table->index('created_at');
            });
        }

        // 2. Existing Coupon Audit & Legacy Binding Reconciliation
        // Ensure every coupon with a designated commission_owner_user_id has exactly that binding,
        // and remove ambiguous/duplicate non-owner bindings so multiple sales owners are eliminated.
        if (Schema::hasTable('coupon_admin_bindings') && Schema::hasTable('coupons')) {
            // Deduplicate: Keep only bindings that match the authoritative commission_owner_user_id.
            // For coupons with no owner, remove any legacy bindings so unresolved coupons remain Super Admin-only.
            DB::statement("
                DELETE FROM coupon_admin_bindings
                WHERE id IN (
                    SELECT b.id
                    FROM coupon_admin_bindings b
                    JOIN coupons c ON b.coupon_id = c.id
                    WHERE c.commission_owner_user_id IS NOT NULL
                      AND b.admin_user_id != c.commission_owner_user_id
                )
            ");

            // For coupons with no commission_owner_user_id, remove ambiguous bindings
            DB::statement("
                DELETE FROM coupon_admin_bindings
                WHERE coupon_id IN (
                    SELECT id FROM coupons WHERE commission_owner_user_id IS NULL
                )
            ");

            // Ensure every coupon with an owner has its single binding in place
            $couponsWithOwner = DB::table('coupons')
                ->whereNotNull('commission_owner_user_id')
                ->select('id', 'commission_owner_user_id')
                ->get();

            foreach ($couponsWithOwner as $c) {
                $exists = DB::table('coupon_admin_bindings')
                    ->where('coupon_id', $c->id)
                    ->where('admin_user_id', $c->commission_owner_user_id)
                    ->exists();

                if (!$exists) {
                    DB::table('coupon_admin_bindings')->insert([
                        'coupon_id'     => $c->id,
                        'admin_user_id' => $c->commission_owner_user_id,
                        'created_at'    => now(),
                        'updated_at'    => now(),
                    ]);
                }
            }

            // 3. Enforce Single-Owner Invariant on coupon_admin_bindings:
            // Add unique index on coupon_id so a coupon can NEVER have multiple bindings.
            // Check if index already exists before adding
            $indexes = Schema::getIndexes('coupon_admin_bindings');
            $hasUniqueCouponId = false;
            foreach ($indexes as $idx) {
                if ($idx['name'] === 'coupon_admin_bindings_coupon_id_unique') {
                    $hasUniqueCouponId = true;
                    break;
                }
            }

            if (!$hasUniqueCouponId) {
                Schema::table('coupon_admin_bindings', function (Blueprint $table) {
                    $table->unique('coupon_id', 'coupon_admin_bindings_coupon_id_unique');
                });
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('coupon_admin_bindings')) {
            Schema::table('coupon_admin_bindings', function (Blueprint $table) {
                $table->dropUnique('coupon_admin_bindings_coupon_id_unique');
            });
        }

        Schema::dropIfExists('coupon_ownership_histories');
    }
};

