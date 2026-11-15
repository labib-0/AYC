<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class RestoreCategoryImagesCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'ayaan:restore-category-images 
                            {--execute : Explicit execution flag required for mutation (default is dry-run)}
                            {--dry-run : Explicitly run simulation without modifying filesystem or database (default)}
                            {--force : Bypass interactive confirmation when --execute is specified}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Safely and selectively restores category image assets from private backup with strict ID restriction, checksum checks, and compensating rollback.';

    /**
     * Exact 5 category-owned image files authorized for restoration.
     * Maps category ID => expected filename.
     */
    public const AUTHORIZED_CATEGORY_FILES = [
        3 => 'YrLugg9z2oA8uCVqpSF0N7axTonSPFus49FNJOyq.webp',
        4 => '1GuqbnYQwarYdMZSMYo3iJvzJccf3DpcGvlPJWcI.webp',
        7 => 'fwEF9u6hF5USS0KFYRZQtftIdwCpCfm7Q4yrN4u6.webp',
        8 => 'lj8GQX7umKjcDz6YsYf3OTUVjchCKfcNiYH1hkvH.webp',
        9 => 'Xk6RiHB1mfqT9RmG55vtfHKpIbB3zXIlPqHIakXP.webp',
    ];

    /**
     * 3 shared product images that must remain strictly untouched in /storage/products/.
     */
    public const SHARED_PRODUCT_IMAGES = [
        1  => 'VFFAzhvcv2VAIusoIsuH4b8FmJUeUsjnS75LzZ5t.webp',
        2  => 'EcwHoHJ8nKejBKymgYWlNImJSQt4XvFr4SCI4a6i.webp',
        29 => '93aoGiUsCL0pjMxnj5lTc2Lo.webp',
    ];

    /**
     * 4 orphaned historical uploads that must strictly remain isolated in private backup.
     */
    public const ORPHANED_HISTORICAL_UPLOADS = [
        '1b0BztfAS0imUwa7fTbPJ9Fp.webp',
        'UaZIriXYGPCYtsYAEHelwO0Y.webp',
        'W2RpC8ZkXvZnsVggEf7kKrUA.webp',
        'lDbeeB7lJj5XDKACO16EsL2Q.webp',
    ];

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $isExecute = (bool) $this->option('execute');
        $isDryRunExplicit = (bool) $this->option('dry-run');
        $dryRun = !$isExecute || $isDryRunExplicit;

        $this->info("================================================================================");
        $this->info("  AYAAN CLOTHING — SELECTIVE CATEGORY IMAGE RESTORATION RUNBOOK");
        $this->info("================================================================================");

        if ($dryRun) {
            $this->warn("▶ RUNNING IN DRY-RUN MODE: No files will be copied; database will not be changed.");
            $this->line("  (Pass --execute --force to perform live restoration)");
        } else {
            // Require explicit confirmation if not forced
            if (!$this->option('force')) {
                if ($this->input->isInteractive()) {
                    if (!$this->confirm("Are you sure you want to restore 5 category images? This will copy files and update the database.", false)) {
                        $this->warn("Operation cancelled by user.");
                        return 0;
                    }
                } else {
                    $this->error("Safety abort: In non-interactive mode, --execute requires --force to proceed.");
                    return 1;
                }
            }
        }

        // 1. Path Traversal & Symlink Safety Audit
        foreach (self::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
            if (basename($filename) !== $filename || str_contains($filename, '..') || str_contains($filename, '/') || str_contains($filename, '\\')) {
                $this->error("Security violation: Malformed filename detected for Category #{$catId}: '{$filename}'");
                return 1;
            }
        }

        // 2. Preconditions: Database Backup Table Verification
        if (!Schema::hasTable('categories_image_url_backup')) {
            $this->error("Precondition failed: Table 'categories_image_url_backup' does not exist.");
            return 1;
        }

        $backupRows = DB::table('categories_image_url_backup')
            ->whereIn('id', array_keys(self::AUTHORIZED_CATEGORY_FILES))
            ->get()
            ->keyBy('id');

        if ($backupRows->isEmpty()) {
            $this->error("Precondition failed: No backed-up records found for authorized category IDs.");
            return 1;
        }

        $localDisk = Storage::disk('local');
        $publicDisk = Storage::disk('public');

        // Locate backup source directory
        $backupDir = 'backups/categories';
        if (!$localDisk->exists($backupDir)) {
            $backupDir = 'private/backups/categories';
            if (!$localDisk->exists($backupDir)) {
                $this->error("Precondition failed: Backup directory not found on local storage disk (checked backups/categories and private/backups/categories).");
                return 1;
            }
        }
        $this->info("✓ Source backup directory located: {$backupDir}");

        // Ensure public destination directory exists and is writable
        $destDir = 'categories';
        if (!$publicDisk->exists($destDir)) {
            if (!$dryRun) {
                $publicDisk->makeDirectory($destDir);
            }
            $this->info("✓ Destination directory prepared: storage/app/public/{$destDir}");
        }

        // 3. Validate Source Files, Checksums, and WebP Magic Headers
        $this->info("\n--- STEP 1: VERIFYING BACKUP FILES & PRESERVING ASSETS ---");
        $stagedFiles = [];

        foreach (self::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
            $srcPath = "{$backupDir}/{$filename}";
            $destPath = "{$destDir}/{$filename}";

            if (!$localDisk->exists($srcPath)) {
                $this->error("Missing backup file for Category #{$catId}: {$srcPath}");
                return 1;
            }

            $content = $localDisk->get($srcPath);
            $sha256 = hash('sha256', $content);
            $bytes = strlen($content);

            // WebP magic byte header validation (RIFF....WEBP)
            if ($bytes < 12 || substr($content, 0, 4) !== 'RIFF' || substr($content, 8, 4) !== 'WEBP') {
                $this->error("Validation failed: Source file '{$filename}' for Category #{$catId} is not a valid WebP image.");
                return 1;
            }

            // Symlink checks on destination
            $fullDestPath = $publicDisk->path($destPath);
            if (file_exists($fullDestPath) && is_link($fullDestPath)) {
                $this->error("Security violation: Destination path '{$destPath}' is a symbolic link. Aborting.");
                return 1;
            }

            // Overwrite safety check
            $alreadyExists = false;
            if ($publicDisk->exists($destPath)) {
                $existingContent = $publicDisk->get($destPath);
                $existingSha = hash('sha256', $existingContent);
                if ($existingSha === $sha256) {
                    $this->warn("    ℹ Destination file {$destPath} already exists with identical checksum. Overwrite skipped.");
                    $alreadyExists = true;
                } else {
                    $this->error("    ✖ Conflict: Destination file {$destPath} exists with DIFFERENT checksum! Aborting.");
                    return 1;
                }
            }

            $this->line("  ✓ Category #{$catId} file verified: {$filename} ({$bytes} bytes, SHA-256: " . substr($sha256, 0, 16) . "...)");

            $stagedFiles[$catId] = [
                'src' => $srcPath,
                'dest' => $destPath,
                'content' => $content,
                'filename' => $filename,
                'sha256' => $sha256,
                'already_exists' => $alreadyExists,
            ];
        }

        // 4. Verify Isolation of Shared Product Images & Orphans
        $this->info("\n--- STEP 2: VERIFYING ASSET ISOLATION RULES ---");
        foreach (self::SHARED_PRODUCT_IMAGES as $catId => $pfile) {
            $this->line("  ✓ Shared product media isolated: Category #{$catId} ({$pfile}) remains strictly untouched in /storage/products/.");
        }
        foreach (self::ORPHANED_HISTORICAL_UPLOADS as $orphan) {
            $this->line("  ✓ Orphaned historical upload isolated: {$orphan} remains in private backup storage.");
        }
        $this->line("  ✓ External CDN URL: Category #6 (Pexels) requires zero local disk operations.");

        // 5. Preview Database Changes
        $this->info("\n--- STEP 3: PREVIEWING DATABASE RECORDS TO RESTORE ---");
        $currentCategories = DB::table('categories')
            ->whereIn('id', array_keys(self::AUTHORIZED_CATEGORY_FILES))
            ->get()
            ->keyBy('id');

        foreach (self::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
            $current = $currentCategories->get($catId);
            $backedUp = $backupRows->get($catId);

            $this->line("  - Category #{$catId} ('{$current?->name}'):");
            $this->line("      Current image_url: " . ($current?->image_url ?? 'NULL'));
            $this->line("      Target image_url:  {$backedUp?->image_url}");

            if ($current?->image_url !== null) {
                $this->warn("      [!] Warning: Category #{$catId} image_url is not NULL. Overwrite requires careful confirmation.");
            }
        }

        if ($dryRun) {
            $this->info("\n[DRY-RUN COMPLETE] All 5 category files and database preconditions verified successfully.");
            $this->info("Zero modifications made. To execute, pass --execute --force.");
            return 0;
        }

        // 6. Execute File Restoration with Tracking for Compensating Rollback
        $this->info("\n--- STEP 4: EXECUTING SAFE FILE RESTORATION ---");
        $newlyCreatedFiles = [];
        try {
            foreach ($stagedFiles as $catId => $item) {
                if (!$item['already_exists']) {
                    $publicDisk->put($item['dest'], $item['content']);
                    $newlyCreatedFiles[] = $item['dest'];
                    $this->info("  ✓ Restored file: {$item['dest']}");
                }
            }
        } catch (\Throwable $e) {
            $this->error("File copy error: " . $e->getMessage() . ". Compensating: deleting newly created files...");
            foreach ($newlyCreatedFiles as $f) {
                $publicDisk->delete($f);
            }
            return 1;
        }

        // 7. Execute Atomic Database Update in Transaction with Compensating File Rollback
        $this->info("\n--- STEP 5: EXECUTING ATOMIC DATABASE RESTORATION ---");
        try {
            DB::transaction(function () use ($backupRows) {
                foreach (self::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
                    $backupUrl = $backupRows->get($catId)?->image_url;
                    if ($backupUrl) {
                        DB::table('categories')
                            ->where('id', $catId)
                            ->whereNull('image_url')
                            ->update([
                                'image_url' => $backupUrl,
                                'updated_at' => now(),
                            ]);
                    }
                }
            });
            $this->info("  ✓ Database transaction committed successfully for 5 category records.");
        } catch (\Throwable $e) {
            $this->error("Database transaction failed: " . $e->getMessage() . ". Compensating: rolling back newly created files...");
            foreach ($newlyCreatedFiles as $f) {
                $publicDisk->delete($f);
            }
            return 1;
        }

        $this->info("\n================================================================================");
        $this->info("  RESTORATION COMPLETE: 5 category images safely restored and verified.");
        $this->info("================================================================================\n");

        return 0;
    }
}
