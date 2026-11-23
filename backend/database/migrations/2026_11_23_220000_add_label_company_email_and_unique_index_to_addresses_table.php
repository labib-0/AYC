<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('addresses', function (Blueprint $table) {
            if (!Schema::hasColumn('addresses', 'label')) {
                $table->string('label', 100)->nullable()->after('type');
            }
            if (!Schema::hasColumn('addresses', 'company_name')) {
                $table->string('company_name', 255)->nullable()->after('name');
            }
            if (!Schema::hasColumn('addresses', 'email')) {
                $table->string('email', 255)->nullable()->after('company_name');
            }
        });

        // Add customer-scoped functional unique index on (user_id, LOWER(TRIM(label)))
        // Scoped strictly per-customer (user_id), allowing different customers to use the same label.
        $driver = DB::getDriverName();
        if ($driver === 'pgsql') {
            DB::statement("CREATE UNIQUE INDEX IF NOT EXISTS addresses_user_id_lower_label_unique ON addresses (user_id, LOWER(TRIM(label))) WHERE label IS NOT NULL;");
        } elseif ($driver === 'sqlite') {
            DB::statement("CREATE UNIQUE INDEX IF NOT EXISTS addresses_user_id_lower_label_unique ON addresses (user_id, LOWER(TRIM(label)));");
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $driver = DB::getDriverName();
        if ($driver === 'pgsql') {
            DB::statement("DROP INDEX IF EXISTS addresses_user_id_lower_label_unique;");
        } elseif ($driver === 'sqlite') {
            DB::statement("DROP INDEX IF EXISTS addresses_user_id_lower_label_unique;");
        }

        Schema::table('addresses', function (Blueprint $table) {
            if (Schema::hasColumn('addresses', 'label')) {
                $table->dropColumn('label');
            }
            if (Schema::hasColumn('addresses', 'company_name')) {
                $table->dropColumn('company_name');
            }
            if (Schema::hasColumn('addresses', 'email')) {
                $table->dropColumn('email');
            }
        });
    }
};
