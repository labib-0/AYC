<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasTable('cms_form_submissions')) {
            Schema::table('cms_form_submissions', function (Blueprint $table) {
                if (!Schema::hasColumn('cms_form_submissions', 'idempotency_key')) {
                    $table->string('idempotency_key', 128)->nullable()->after('uuid');
                    $table->unique('idempotency_key', 'uniq_cfs_idempotency_key');
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('cms_form_submissions')) {
            Schema::table('cms_form_submissions', function (Blueprint $table) {
                if (Schema::hasColumn('cms_form_submissions', 'idempotency_key')) {
                    $table->dropUnique('uniq_cfs_idempotency_key');
                    $table->dropColumn('idempotency_key');
                }
            });
        }
    }
};
