<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     * Safely backs up existing category image URLs and hot sale category mappings,
     * nullifies category image URLs, and decouples Hot Sale from categories.
     */
    public function up(): void
    {
        // 1. Create categories_image_url_backup table if not exists
        if (!Schema::hasTable('categories_image_url_backup')) {
            Schema::create('categories_image_url_backup', function (Blueprint $table) {
                $table->bigInteger('id')->primary();
                $table->text('image_url')->nullable();
                $table->timestamp('backed_up_at')->useCurrent();
            });

            if (DB::getDriverName() === 'sqlite') {
                DB::statement("
                    INSERT OR IGNORE INTO categories_image_url_backup (id, image_url)
                    SELECT id, image_url
                    FROM categories
                    WHERE image_url IS NOT NULL
                ");
            } else {
                DB::statement("
                    INSERT INTO categories_image_url_backup (id, image_url)
                    SELECT id, image_url
                    FROM categories
                    WHERE image_url IS NOT NULL
                    ON CONFLICT (id) DO UPDATE SET image_url = EXCLUDED.image_url
                ");
            }
        }

        // 2. Create homepage_hot_sale_categories_backup table if not exists
        if (Schema::hasTable('homepage_hot_sale_categories') && !Schema::hasTable('homepage_hot_sale_categories_backup')) {
            Schema::create('homepage_hot_sale_categories_backup', function (Blueprint $table) {
                $table->bigIncrements('id');
                $table->bigInteger('category_id');
                $table->integer('sort_order')->default(0);
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });

            if (DB::getDriverName() === 'sqlite') {
                DB::statement("
                    INSERT OR IGNORE INTO homepage_hot_sale_categories_backup (id, category_id, sort_order, is_active, created_at, updated_at)
                    SELECT id, category_id, sort_order, is_active, created_at, updated_at
                    FROM homepage_hot_sale_categories
                ");
            } else {
                DB::statement("
                    INSERT INTO homepage_hot_sale_categories_backup (id, category_id, sort_order, is_active, created_at, updated_at)
                    SELECT id, category_id, sort_order, is_active, created_at, updated_at
                    FROM homepage_hot_sale_categories
                    ON CONFLICT (id) DO NOTHING
                ");
            }
        }

        // 3. Nullify image_url on all categories and clear legacy landing flags
        if (Schema::hasTable('categories')) {
            DB::table('categories')->update([
                'image_url' => null,
                'is_featured_on_landing' => false,
                'landing_sort_order' => 0,
            ]);
        }

        // 4. Safely clear homepage_hot_sale_categories records
        if (Schema::hasTable('homepage_hot_sale_categories')) {
            DB::table('homepage_hot_sale_categories')->truncate();
        }
    }

    /**
     * Reverse the migrations.
     * Restores backed-up category image URLs and hot sale category mappings.
     */
    public function down(): void
    {
        if (Schema::hasTable('categories') && Schema::hasTable('categories_image_url_backup')) {
            DB::statement("
                UPDATE categories c
                SET image_url = b.image_url
                FROM categories_image_url_backup b
                WHERE c.id = b.id
            ");
        }

        if (Schema::hasTable('homepage_hot_sale_categories') && Schema::hasTable('homepage_hot_sale_categories_backup')) {
            if (DB::getDriverName() === 'sqlite') {
                DB::statement("
                    INSERT OR REPLACE INTO homepage_hot_sale_categories (id, category_id, sort_order, is_active, created_at, updated_at)
                    SELECT id, category_id, sort_order, is_active, created_at, updated_at
                    FROM homepage_hot_sale_categories_backup
                ");
            } else {
                DB::statement("
                    INSERT INTO homepage_hot_sale_categories (id, category_id, sort_order, is_active, created_at, updated_at)
                    SELECT id, category_id, sort_order, is_active, created_at, updated_at
                    FROM homepage_hot_sale_categories_backup
                    ON CONFLICT (id) DO UPDATE SET
                        sort_order = EXCLUDED.sort_order,
                        is_active = EXCLUDED.is_active,
                        updated_at = EXCLUDED.updated_at
                ");
            }
        }

        Schema::dropIfExists('homepage_hot_sale_categories_backup');
        Schema::dropIfExists('categories_image_url_backup');
    }
};
