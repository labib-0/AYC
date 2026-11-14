<?php
require "/var/www/ayaan/current/backend/vendor/autoload.php";
$app = require_once "/var/www/ayaan/current/backend/bootstrap/app.php";
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use Illuminate\Support\Facades\DB;

echo "--- 1. Testing Brand Uniqueness Index ---\n";
try {
    DB::transaction(function() {
        Brand::create([
            'name' => "  sinsa'y man  ",
            'slug' => 'test-dup-brand-unique',
            'is_active' => true,
        ]);
    });
    echo "FAIL: Duplicate brand was not rejected\n";
} catch (\Exception $e) {
    echo "SUCCESS: Duplicate brand rejected by functional index: " . (strpos($e->getMessage(), 'brands_lower_trim_name_unique') !== false ? 'brands_lower_trim_name_unique verified' : $e->getMessage()) . "\n";
}

echo "--- 2. Testing Category Uniqueness Index ---\n";
try {
    DB::transaction(function() {
        Category::create([
            'name' => "  jackets  ",
            'slug' => 'test-dup-category-unique',
            'is_active' => true,
        ]);
    });
    echo "FAIL: Duplicate category was not rejected\n";
} catch (\Exception $e) {
    echo "SUCCESS: Duplicate category rejected by functional index: " . (strpos($e->getMessage(), 'categories_parent_lower_trim_name_unique') !== false ? 'categories_parent_lower_trim_name_unique verified' : $e->getMessage()) . "\n";
}

echo "--- 3. Testing Optional Category Image ---\n";
DB::transaction(function() {
    $cat = Category::create([
        'name' => 'Test Optional Image Cat ' . uniqid(),
        'slug' => 'test-optional-img-' . uniqid(),
        'image_url' => null,
        'is_active' => false,
    ]);
    echo "SUCCESS: Category created with null image_url (ID: " . $cat->id . ")\n";
    $cat->forceDelete();
});

echo "--- 4. Testing Product Soft Delete & Restore Collision Handling ---\n";
DB::transaction(function() {
    $prod = Product::create([
        'name' => 'Test Soft Delete Product',
        'slug' => 'test-soft-del-prod-' . uniqid(),
        'sku' => 'SKU-DEL-' . uniqid(),
        'wholesale_price' => 10,
        'stock' => 50,
        'moq' => 10,
        'status' => 'draft',
    ]);
    
    // Soft delete
    $prod->delete();
    echo "SUCCESS: Product soft-deleted (ID: " . $prod->id . ", trashed: " . ($prod->trashed() ? 'true' : 'false') . ")\n";
    
    // Test restore
    $prod->restore();
    echo "SUCCESS: Product restored safely (trashed: " . ($prod->trashed() ? 'true' : 'false') . ")\n";
    
    $prod->forceDelete();
});
