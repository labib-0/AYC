<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     * Enforces case-insensitive trimmed uniqueness for brands and categories,
     * adds optional SEO fields to categories, and seeds default SEO settings.
     */
    public function up(): void
    {
        // 1. Reconcile existing duplicate brands before applying unique index
        if (Schema::hasTable('brands')) {
            $duplicateBrands = DB::select("
                SELECT LOWER(TRIM(name)) AS norm_name, COUNT(*) AS cnt
                FROM brands
                GROUP BY LOWER(TRIM(name))
                HAVING COUNT(*) > 1
            ");

            foreach ($duplicateBrands as $dup) {
                $records = DB::table('brands')
                    ->whereRaw('LOWER(TRIM(name)) = ?', [$dup->norm_name])
                    ->orderBy('id', 'asc')
                    ->get();

                if ($records->count() > 1) {
                    $primary = $records->first();
                    $duplicates = $records->slice(1);

                    foreach ($duplicates as $duplicateRecord) {
                        // Re-point any products referencing duplicate to primary
                        if (Schema::hasTable('products')) {
                            DB::table('products')
                                ->where('brand_id', $duplicateRecord->id)
                                ->update(['brand_id' => $primary->id]);
                        }

                        // Re-point any homepage featured brands referencing duplicate to primary
                        if (Schema::hasTable('homepage_featured_brands')) {
                            DB::table('homepage_featured_brands')
                                ->where('brand_id', $duplicateRecord->id)
                                ->update(['brand_id' => $primary->id]);
                        }

                        // Preserve record identity while freeing normalized unique name
                        DB::table('brands')
                            ->where('id', $duplicateRecord->id)
                            ->update([
                                'name' => $duplicateRecord->name . ' (Archived Duplicate #' . $duplicateRecord->id . ')',
                                'is_active' => false,
                                'updated_at' => now(),
                            ]);
                    }
                }
            }

            // Create PostgreSQL functional unique index on brands (LOWER(TRIM(name)))
            DB::statement('CREATE UNIQUE INDEX IF NOT EXISTS brands_lower_trim_name_unique ON brands (LOWER(TRIM(name)))');
        }

        // 2. Reconcile existing duplicate categories before applying unique index
        if (Schema::hasTable('categories')) {
            $duplicateCategories = DB::select("
                SELECT COALESCE(parent_id, 0) AS parent_scope, LOWER(TRIM(name)) AS norm_name, COUNT(*) AS cnt
                FROM categories
                GROUP BY COALESCE(parent_id, 0), LOWER(TRIM(name))
                HAVING COUNT(*) > 1
            ");

            foreach ($duplicateCategories as $dupCat) {
                $query = DB::table('categories')
                    ->whereRaw('LOWER(TRIM(name)) = ?', [$dupCat->norm_name]);
                
                if ($dupCat->parent_scope == 0) {
                    $query->whereNull('parent_id');
                } else {
                    $query->where('parent_id', $dupCat->parent_scope);
                }

                $records = $query->orderBy('id', 'asc')->get();

                if ($records->count() > 1) {
                    $primaryCat = $records->first();
                    $duplicates = $records->slice(1);

                    foreach ($duplicates as $duplicateRecord) {
                        // Re-point pivot products
                        if (Schema::hasTable('category_product')) {
                            $productIds = DB::table('category_product')
                                ->where('category_id', $duplicateRecord->id)
                                ->pluck('product_id');

                            foreach ($productIds as $prodId) {
                                $exists = DB::table('category_product')
                                    ->where('product_id', $prodId)
                                    ->where('category_id', $primaryCat->id)
                                    ->exists();
                                if (!$exists) {
                                    DB::table('category_product')->insert([
                                        'product_id' => $prodId,
                                        'category_id' => $primaryCat->id,
                                    ]);
                                }
                            }
                            DB::table('category_product')
                                ->where('category_id', $duplicateRecord->id)
                                ->delete();
                        }

                        // Preserve record identity while freeing normalized unique name
                        DB::table('categories')
                            ->where('id', $duplicateRecord->id)
                            ->update([
                                'name' => $duplicateRecord->name . ' (Archived Duplicate #' . $duplicateRecord->id . ')',
                                'is_active' => false,
                                'updated_at' => now(),
                            ]);
                    }
                }
            }

            // Create PostgreSQL functional unique index on categories (COALESCE(parent_id, 0), LOWER(TRIM(name)))
            DB::statement('CREATE UNIQUE INDEX IF NOT EXISTS categories_parent_lower_trim_name_unique ON categories (COALESCE(parent_id, 0), LOWER(TRIM(name)))');

            // Add optional SEO fields to categories if not present
            Schema::table('categories', function (Blueprint $table) {
                if (!Schema::hasColumn('categories', 'seo_title')) {
                    $table->string('seo_title', 255)->nullable()->after('accent_color');
                }
                if (!Schema::hasColumn('categories', 'seo_description')) {
                    $table->text('seo_description')->nullable()->after('seo_title');
                }
            });
        }

        // 3. Seed authoritative global SEO system settings if not present
        if (Schema::hasTable('system_settings')) {
            $defaultSeoSettings = [
                'seo_meta_title' => [
                    'value' => 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh',
                    'type' => 'string',
                    'group' => 'seo',
                ],
                'seo_meta_description' => [
                    'value' => 'Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.',
                    'type' => 'text',
                    'group' => 'seo',
                ],
                'seo_og_title' => [
                    'value' => 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh',
                    'type' => 'string',
                    'group' => 'seo',
                ],
                'seo_og_description' => [
                    'value' => 'Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production from Bangladesh.',
                    'type' => 'text',
                    'group' => 'seo',
                ],
                'seo_og_image' => [
                    'value' => '/og-image.jpg',
                    'type' => 'string',
                    'group' => 'seo',
                ],
                'seo_canonical_domain' => [
                    'value' => 'https://ayaanclothing.com',
                    'type' => 'string',
                    'group' => 'seo',
                ],
                'seo_robots_index' => [
                    'value' => 'true',
                    'type' => 'boolean',
                    'group' => 'seo',
                ],
            ];

            $insertedDefaults = [];
            foreach ($defaultSeoSettings as $key => $data) {
                $exists = DB::table('system_settings')->where('key', $key)->exists();
                if (!$exists) {
                    DB::table('system_settings')->insert([
                        'key' => $key,
                        'value' => $data['value'],
                        'type' => $data['type'],
                        'group' => $data['group'],
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                    $insertedDefaults[$key] = [
                        'original_value' => (string) $data['value'],
                        'type' => $data['type'],
                        'group' => $data['group'],
                    ];
                }
            }

            // Record migration-owned keys and original default values to guarantee safe, non-destructive rollback
            if (!empty($insertedDefaults)) {
                $trackingKey = '_migration_2026_11_14_000001_created_keys';
                $existingRecord = DB::table('system_settings')->where('key', $trackingKey)->first();
                $existingDefaults = [];
                if ($existingRecord && !empty($existingRecord->value)) {
                    $decoded = json_decode($existingRecord->value, true);
                    if (is_array($decoded)) {
                        if (array_is_list($decoded)) {
                            foreach ($decoded as $k) {
                                if (is_string($k) && isset($defaultSeoSettings[$k])) {
                                    $existingDefaults[$k] = [
                                        'original_value' => (string) $defaultSeoSettings[$k]['value'],
                                        'type' => $defaultSeoSettings[$k]['type'],
                                        'group' => $defaultSeoSettings[$k]['group'],
                                    ];
                                }
                            }
                        } else {
                            $existingDefaults = $decoded;
                        }
                    }
                }
                $mergedDefaults = array_merge($existingDefaults, $insertedDefaults);

                DB::table('system_settings')->updateOrInsert(
                    ['key' => $trackingKey],
                    [
                        'value' => json_encode($mergedDefaults),
                        'type' => 'json',
                        'group' => 'system',
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]
                );
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('brands')) {
            DB::statement('DROP INDEX IF EXISTS brands_lower_trim_name_unique');
        }

        if (Schema::hasTable('categories')) {
            DB::statement('DROP INDEX IF EXISTS categories_parent_lower_trim_name_unique');

            Schema::table('categories', function (Blueprint $table) {
                if (Schema::hasColumn('categories', 'seo_title')) {
                    $table->dropColumn('seo_title');
                }
                if (Schema::hasColumn('categories', 'seo_description')) {
                    $table->dropColumn('seo_description');
                }
            });
        }

        if (Schema::hasTable('system_settings')) {
            $trackingRecord = DB::table('system_settings')
                ->where('key', '_migration_2026_11_14_000001_created_keys')
                ->first();

            if ($trackingRecord && !empty($trackingRecord->value)) {
                $trackedData = json_decode($trackingRecord->value, true);
                if (is_array($trackedData)) {
                    $isList = array_is_list($trackedData);
                    foreach ($trackedData as $key => $meta) {
                        $settingKey = $isList ? $meta : $key;
                        $originalValue = $isList 
                            ? null 
                            : (isset($meta['original_value']) ? (string) $meta['original_value'] : null);

                        $currentSetting = DB::table('system_settings')->where('key', $settingKey)->first();
                        if ($currentSetting) {
                            // Only delete if current value is still identical to the migration's original default!
                            // If modified by an administrator, preserve it!
                            if ($originalValue !== null) {
                                if ((string) $currentSetting->value === (string) $originalValue) {
                                    DB::table('system_settings')->where('key', $settingKey)->delete();
                                }
                            } else {
                                DB::table('system_settings')->where('key', $settingKey)->delete();
                            }
                        }
                    }
                }
                DB::table('system_settings')
                    ->where('key', '_migration_2026_11_14_000001_created_keys')
                    ->delete();
            }
        }
    }
};
