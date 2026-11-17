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
        if (!Schema::hasTable('quote_item_attachments')) {
            Schema::create('quote_item_attachments', function (Blueprint $table) {
                $table->id();
                $table->foreignId('quote_id')->constrained('quotes')->cascadeOnDelete();
                $table->foreignId('quote_item_id')->constrained('quote_items')->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('storage_path', 500);
                $table->string('url', 500);
                $table->string('filename', 255)->nullable();
                $table->string('original_filename', 255)->nullable();
                $table->string('mime_type', 100)->nullable();
                $table->unsignedBigInteger('file_size')->nullable();
                $table->unsignedInteger('display_order')->default(0);
                $table->string('alt_text', 255)->nullable();
                $table->timestamps();

                $table->index('quote_id');
                $table->index('quote_item_id');
                $table->index('user_id');
            });
        }

        if (Schema::hasTable('quote_items') && !Schema::hasColumn('quote_items', 'reference_images')) {
            Schema::table('quote_items', function (Blueprint $table) {
                $table->jsonb('reference_images')->nullable();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('quote_item_attachments');
        if (Schema::hasTable('quote_items') && Schema::hasColumn('quote_items', 'reference_images')) {
            Schema::table('quote_items', function (Blueprint $table) {
                $table->dropColumn('reference_images');
            });
        }
    }
};
