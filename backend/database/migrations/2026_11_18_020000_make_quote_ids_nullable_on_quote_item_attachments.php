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
        if (Schema::hasTable('quote_item_attachments')) {
            Schema::table('quote_item_attachments', function (Blueprint $table) {
                $table->foreignId('quote_id')->nullable()->change();
                $table->foreignId('quote_item_id')->nullable()->change();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('quote_item_attachments')) {
            Schema::table('quote_item_attachments', function (Blueprint $table) {
                $table->foreignId('quote_id')->nullable(false)->change();
                $table->foreignId('quote_item_id')->nullable(false)->change();
            });
        }
    }
};
