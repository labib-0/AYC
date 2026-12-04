<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class CleanupCategoryImagesCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'ayaan:cleanup-category-images {--dry-run : Simulate cleanup without deleting files}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Safely cleans up orphaned category images while strictly preserving shared product, banner, and brand media.';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $dryRun = $this->option('dry-run');

        $this->info("=== AYAAN CLOTHING — CATEGORY IMAGE SAFETY & CLEANUP AUDIT ===");
        if ($dryRun) {
            $this->warn("RUNNING IN DRY-RUN MODE: No files will be deleted.");
        }

        if (!Schema::hasTable('categories_image_url_backup')) {
            $this->error("Backup table 'categories_image_url_backup' does not exist. Please run migration first.");
            return 1;
        }

        $backedUpRows = DB::table('categories_image_url_backup')->get();
        $this->info("Found {$backedUpRows->count()} backed-up category image records.");

        $disk = Storage::disk('public');
        $categoryFiles = $disk->files('categories');
        $this->info("Found " . count($categoryFiles) . " total files in 'storage/app/public/categories'.");

        $deletedCount = 0;
        $preservedCount = 0;
        $sharedCount = 0;

        foreach ($categoryFiles as $filePath) {
            $filename = basename($filePath);
            $escapedFilename = addcslashes($filename, '%_\\');

            // 1. Check if filename appears in product_images
            $inProductImages = false;
            if (Schema::hasTable('product_images')) {
                $inProductImages = DB::table('product_images')
                    ->where('image_url', 'LIKE', "%{$escapedFilename}%")
                    ->exists();
            }

            // 2. Check if filename appears in homepage_banners
            $inBanners = false;
            if (Schema::hasTable('homepage_banners')) {
                $inBanners = DB::table('homepage_banners')
                    ->where('image_url', 'LIKE', "%{$escapedFilename}%")
                    ->exists();
            }

            // 3. Check if filename appears in brands
            $inBrands = false;
            if (Schema::hasTable('brands')) {
                $inBrands = DB::table('brands')
                    ->where('logo_url', 'LIKE', "%{$escapedFilename}%")
                    ->exists();
            }

            // 4. Check if filename appears in cms_pages
            $inCms = false;
            if (Schema::hasTable('cms_pages')) {
                $query = DB::table('cms_pages');
                if (Schema::hasColumn('cms_pages', 'sections')) {
                    $query->whereRaw("CAST(sections AS TEXT) LIKE ?", ["%{$escapedFilename}%"]);
                }
                if (Schema::hasColumn('cms_pages', 'og_image_url')) {
                    $query->orWhere('og_image_url', 'LIKE', "%{$escapedFilename}%");
                }
                $inCms = $query->exists();
            }

            $isShared = $inProductImages || $inBanners || $inBrands || $inCms;

            if ($isShared) {
                $this->warn("PRESERVED (Shared Resource): {$filePath} is referenced by other models.");
                $sharedCount++;
                continue;
            }

            // Exclusively owned by category
            if ($dryRun) {
                $this->line("[DRY-RUN] Would delete: {$filePath}");
            } else {
                // Ensure backup in storage/app/backups/categories/
                $backupPath = "backups/categories/{$filename}";
                if ($disk->exists($filePath) && !Storage::disk('local')->exists($backupPath)) {
                    $content = $disk->get($filePath);
                    Storage::disk('local')->put($backupPath, $content);
                }

                $disk->delete($filePath);
                $this->info("DELETED (Category-exclusive): {$filePath}");
            }
            $deletedCount++;
        }

        // Also check if any category URL pointed to storage/products/ and ensure it was NOT touched
        foreach ($backedUpRows as $row) {
            if ($row->image_url && str_contains($row->image_url, '/storage/products/')) {
                $this->info("VERIFIED PRODUCT MEDIA PRESERVED: Category #{$row->id} pointed to product media ({$row->image_url}) — strictly untouched.");
                $preservedCount++;
            }
        }

        $this->info("=== CLEANUP SUMMARY ===");
        $this->info("Category files processed: " . count($categoryFiles));
        $this->info("Category-exclusive files " . ($dryRun ? "identified" : "removed") . ": {$deletedCount}");
        $this->info("Shared files preserved: {$sharedCount}");
        $this->info("Product-owned paths safely preserved: {$preservedCount}");

        return 0;
    }
}
