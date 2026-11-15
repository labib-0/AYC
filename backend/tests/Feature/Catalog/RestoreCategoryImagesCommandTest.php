<?php

namespace Tests\Feature\Catalog;

use App\Console\Commands\RestoreCategoryImagesCommand;
use App\Models\Category;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class RestoreCategoryImagesCommandTest extends TestCase
{
    use RefreshDatabase;

    private function createDummyWebP(): string
    {
        // Valid WebP header: RIFF (4 bytes) + size (4 bytes) + WEBP (4 bytes) + VP8 (4 bytes)
        return "RIFF\x20\x00\x00\x00WEBPVP8 \x14\x00\x00\x00" . str_repeat("\x00", 20);
    }

    protected function setUp(): void
    {
        parent::setUp();

        // Create categories_image_url_backup fixture table
        Schema::dropIfExists('categories_image_url_backup');
        Schema::create('categories_image_url_backup', function ($table) {
            $table->unsignedBigInteger('id')->primary();
            $table->string('image_url');
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('categories_image_url_backup');
        parent::tearDown();
    }

    public function test_dry_run_by_default_makes_no_changes(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $webp = $this->createDummyWebP();

        foreach (RestoreCategoryImagesCommand::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
            Storage::disk('local')->put("backups/categories/{$filename}", $webp);
            DB::table('categories_image_url_backup')->insert([
                'id' => $catId,
                'image_url' => "/storage/categories/{$filename}",
            ]);
            Category::factory()->create([
                'id' => $catId,
                'name' => "Category {$catId}",
                'slug' => "category-{$catId}",
                'image_url' => null,
            ]);
        }

        // Run without --execute or --force (must default to dry-run)
        $this->artisan('ayaan:restore-category-images')
            ->expectsOutputToContain('RUNNING IN DRY-RUN MODE')
            ->expectsOutputToContain('Zero modifications made')
            ->assertExitCode(0);

        // Verify public disk remains untouched
        foreach (RestoreCategoryImagesCommand::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
            $this->assertFalse(Storage::disk('public')->exists("categories/{$filename}"));
            $cat = Category::find($catId);
            $this->assertNull($cat->image_url);
        }
    }

    public function test_fails_safely_when_source_is_invalid_webp(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        foreach (RestoreCategoryImagesCommand::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
            // Write corrupt header (not WebP)
            Storage::disk('local')->put("backups/categories/{$filename}", "NOT_A_WEBP_IMAGE_CONTENT");
            DB::table('categories_image_url_backup')->insert([
                'id' => $catId,
                'image_url' => "/storage/categories/{$filename}",
            ]);
            Category::factory()->create([
                'id' => $catId,
                'name' => "Category {$catId}",
                'slug' => "category-{$catId}",
                'image_url' => null,
            ]);
        }

        $this->artisan('ayaan:restore-category-images', ['--execute' => true, '--force' => true])
            ->expectsOutputToContain('Validation failed: Source file')
            ->assertExitCode(1);

        // Verify zero files copied
        $this->assertEmpty(Storage::disk('public')->allFiles('categories'));
    }

    public function test_fails_safely_on_destination_checksum_mismatch(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $webp = $this->createDummyWebP();

        foreach (RestoreCategoryImagesCommand::AUTHORIZED_CATEGORY_FILES as $catId => $filename) {
            Storage::disk('local')->put("backups/categories/{$filename}", $webp);
            DB::table('categories_image_url_backup')->insert([
                'id' => $catId,
                'image_url' => "/storage/categories/{$filename}",
            ]);
            Category::factory()->create([
                'id' => $catId,
                'name' => "Category {$catId}",
                'slug' => "category-{$catId}",
                'image_url' => null,
            ]);
        }

        // Put different file in destination for Category #3
        Storage::disk('public')->put(
            'categories/' . RestoreCategoryImagesCommand::AUTHORIZED_CATEGORY_FILES[3],
            $this->createDummyWebP() . "DIFF"
        );

        $this->artisan('ayaan:restore-category-images', ['--execute' => true, '--force' => true])
            ->expectsOutputToContain('Conflict: Destination file')
            ->assertExitCode(1);
    }
}
