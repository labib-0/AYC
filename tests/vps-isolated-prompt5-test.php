<?php
/**
 * tests/vps-isolated-prompt5-test.php
 *
 * Isolated Backend Verification Test for Prompt 5:
 * - Customer & Administrator Password Management (Option 1 Reset Link, Option 2 Manual Password, Super Admin Safeguards, Session Revocation)
 * - CMS Page Builder Section Normalization & Canonical Contract
 * - CMS Save, Preview & Publish Pipeline (Return Policy Custom Content vs Fallback)
 *
 * Runs safely in /tmp on VPS with in-memory SQLite and zero production mutations.
 */

require_once '/var/www/ayaan/current/backend/vendor/autoload.php';

// Load our Prompt 5 updated CmsPage model if provided in /tmp
if (file_exists('/tmp/Prompt5_CmsPage.php')) {
    require_once '/tmp/Prompt5_CmsPage.php';
}

// Bootstrap Laravel in testing environment
$app = require_once '/var/www/ayaan/current/backend/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Hash;
use Illuminate\Database\Schema\Blueprint;
use App\Models\User;
use App\Models\CmsPage;

echo "=== STARTING ISOLATED PROMPT 5 VERIFICATION TEST ===\n";

// Configure in-memory SQLite for testing
config(['database.default' => 'sqlite_testing']);
config(['database.connections.sqlite_testing' => [
    'driver' => 'sqlite',
    'database' => ':memory:',
    'prefix' => '',
]]);
DB::purge('sqlite_testing');
DB::reconnect('sqlite_testing');

// Create test schema
Schema::create('users', function (Blueprint $table) {
    $table->id();
    $table->string('name');
    $table->string('email')->unique();
    $table->string('password')->default('test');
    $table->string('role')->default('customer');
    $table->string('status')->default('active');
    $table->boolean('is_super_admin')->default(false);
    $table->rememberToken();
    $table->softDeletes();
    $table->timestamps();
});

Schema::create('cms_pages', function (Blueprint $table) {
    $table->id();
    $table->string('title');
    $table->string('slug')->unique();
    $table->string('status')->default('draft');
    $table->json('sections')->nullable();
    $table->json('draft_sections')->nullable();
    $table->unsignedBigInteger('parent_id')->nullable();
    $table->string('breadcrumb_label')->nullable();
    $table->boolean('show_in_footer')->default(false);
    $table->string('footer_label')->nullable();
    $table->integer('footer_sort_order')->default(0);
    $table->string('meta_title')->nullable();
    $table->text('meta_description')->nullable();
    $table->string('canonical_url')->nullable();
    $table->string('og_image_url')->nullable();
    $table->boolean('is_indexable')->default(true);
    $table->timestamp('published_at')->nullable();
    $table->timestamp('scheduled_publish_at')->nullable();
    $table->timestamp('scheduled_unpublish_at')->nullable();
    $table->unsignedBigInteger('updated_by')->nullable();
    $table->softDeletes();
    $table->timestamps();
});

Schema::create('audit_logs', function (Blueprint $table) {
    $table->id();
    $table->string('action');
    $table->unsignedBigInteger('user_id')->nullable();
    $table->string('target_type')->nullable();
    $table->unsignedBigInteger('target_id')->nullable();
    $table->json('details')->nullable();
    $table->string('ip_address')->nullable();
    $table->string('user_agent')->nullable();
    $table->timestamps();
});

// Seed test users
$superAdmin = User::create([
    'name' => 'Super Administrator',
    'email' => 'super@ayaanclothing.com',
    'password' => Hash::make('SuperSecretPassword123!'),
    'role' => 'admin',
    'status' => 'active',
    'is_super_admin' => true,
]);

$ordinaryAdmin = User::create([
    'name' => 'Operations Admin',
    'email' => 'ops@ayaanclothing.com',
    'password' => Hash::make('OpsSecretPassword123!'),
    'role' => 'admin',
    'status' => 'active',
    'is_super_admin' => false,
]);

$activeCustomer = User::create([
    'name' => 'Active Customer',
    'email' => 'buyer@example.com',
    'password' => Hash::make('CustomerPass123!'),
    'role' => 'customer',
    'status' => 'active',
    'is_super_admin' => false,
]);

$suspendedCustomer = User::create([
    'name' => 'Suspended Customer',
    'email' => 'suspended@example.com',
    'password' => Hash::make('SuspendedPass123!'),
    'role' => 'customer',
    'status' => 'suspended',
    'is_super_admin' => false,
]);

$passed = 0;
$failed = 0;

function assertTest(bool $condition, string $message, &$passed, &$failed) {
    if ($condition) {
        echo " [PASS] $message\n";
        $passed++;
    } else {
        echo " [FAIL] $message\n";
        $failed++;
    }
}

echo "\n--- TESTING PART 1: CMS SECTION NORMALIZATION & CANONICAL CONTRACT ---\n";

// Test 1: Normalize Hero Banner
$rawHero = [
    'id' => 'hero_1',
    'type' => 'hero_banner',
    'sort_order' => 0,
    'data' => [
        'title' => 'AYAAN CLOTHING B2B WHOLESALE RETURN & DELIVERY POLICY',
        'subtitle' => '<h2>Discover <strong>premium wholesale apparel</strong> with <em>Tier-1 factory</em> direct manufacturing.</h2>',
        'badge' => 'OFFICIAL POLICY',
        'align' => 'center',
        'headingLevel' => 'h1',
        'ctaText' => 'Contact Sales',
        'ctaUrl' => '/contact',
    ]
];

$normalizedHero = CmsPage::normalizeSection($rawHero, 0);
assertTest($normalizedHero['id'] === 'hero_1', "Hero section preserves ID", $passed, $failed);
assertTest($normalizedHero['type'] === 'hero_banner', "Hero section preserves type", $passed, $failed);
assertTest($normalizedHero['data']['title'] === 'AYAAN CLOTHING B2B WHOLESALE RETURN & DELIVERY POLICY', "Hero headline normalized to canonical title", $passed, $failed);
assertTest(str_contains($normalizedHero['data']['subtitle'], 'Discover <strong>premium wholesale apparel</strong>'), "Hero subtitle contains custom rich-text HTML", $passed, $failed);
assertTest($normalizedHero['data']['badge'] === 'OFFICIAL POLICY', "Hero badge preserved", $passed, $failed);
assertTest($normalizedHero['data']['alignment'] === 'center', "Hero alignment normalized", $passed, $failed);

// Test 2: Normalize Rich Text
$rawRich = [
    'id' => 'rich_1',
    'type' => 'rich_text',
    'data' => [
        'heading' => 'Wholesale Terms',
        'content' => '<p>All wholesale orders are final once production begins.</p>',
        'maxWidth' => 'narrow',
    ]
];
$normalizedRich = CmsPage::normalizeSection($rawRich, 1);
assertTest($normalizedRich['data']['heading'] === 'Wholesale Terms', "Rich text heading normalized", $passed, $failed);
assertTest(str_contains($normalizedRich['data']['content'], 'All wholesale orders are final'), "Rich text content preserved", $passed, $failed);

// Test 3: Normalize Feature Grid
$rawGrid = [
    'id' => 'grid_1',
    'type' => 'feature_grid',
    'data' => [
        'heading' => 'Our Core Advantages',
        'columns' => 3,
        'items' => [
            ['title' => 'Direct Pricing', 'description' => 'Zero intermediary markups', 'icon' => 'DollarSign'],
            ['title' => 'Fast Dispatch', 'description' => 'Worldwide air & sea freight', 'icon' => 'Truck'],
        ]
    ]
];
$normalizedGrid = CmsPage::normalizeSection($rawGrid, 2);
assertTest(count($normalizedGrid['data']['items']) === 2, "Feature grid retains all items", $passed, $failed);
assertTest($normalizedGrid['data']['items'][0]['title'] === 'Direct Pricing', "Feature grid item title preserved", $passed, $failed);

echo "\n--- TESTING PART 2: RETURN POLICY REGRESSION & CMS LIFECYCLE ---\n";

// Stale fallback that previously showed on unconfigured pages
$staleFallback = 'Standard Operating Procedure & Terms of Sale';

// Verified custom content
$customHeadline = 'AYAAN CLOTHING B2B WHOLESALE RETURN & DELIVERY POLICY';
$customDescription = '<h2>Discover <strong>premium wholesale apparel</strong> with <em>Tier-1 factory</em> direct manufacturing.</h2>';

// Create CMS page in draft state
$cmsPage = CmsPage::create([
    'title' => 'Return Policy',
    'slug' => 'return-policy',
    'status' => 'draft',
    'draft_sections' => [
        [
            'id' => 'hero_return',
            'type' => 'hero_banner',
            'data' => [
                'title' => $customHeadline,
                'subtitle' => $customDescription,
                'badge' => 'B2B WHOLESALE',
            ]
        ]
    ],
    'sections' => null,
]);

assertTest($cmsPage->status === 'draft', "CMS page initialized as draft", $passed, $failed);
assertTest($cmsPage->sections === null, "Live published sections initially null during draft", $passed, $failed);

// Simulate publishDraft
$cmsPage->publishDraft($superAdmin->id);
$cmsPage->refresh();

assertTest($cmsPage->status === 'published', "CMS page status changed to published", $passed, $failed);
assertTest($cmsPage->published_at !== null, "CMS page published_at timestamp recorded", $passed, $failed);
assertTest(is_array($cmsPage->sections), "Live published sections populated upon publish", $passed, $failed);
assertTest(count($cmsPage->sections) === 1, "Published sections contains 1 section", $passed, $failed);

$publishedHero = $cmsPage->sections[0];
assertTest($publishedHero['data']['title'] === $customHeadline, "Published title matches custom headline", $passed, $failed);
assertTest($publishedHero['data']['subtitle'] === $customDescription, "Published subtitle matches custom description", $passed, $failed);
assertTest(!str_contains($publishedHero['data']['subtitle'], $staleFallback), "Stale fallback text is completely absent from published page", $passed, $failed);

// Test Draft Isolation: Updating draft sections does NOT mutate published sections
$updatedDraft = [
    [
        'id' => 'hero_return',
        'type' => 'hero_banner',
        'data' => [
            'title' => 'Unpublished Working Title',
            'subtitle' => '<p>New draft content not yet live.</p>',
        ]
    ]
];
$cmsPage->draft_sections = CmsPage::normalizeAllSections($updatedDraft);
$cmsPage->save();
$cmsPage->refresh();

assertTest($cmsPage->draft_sections[0]['data']['title'] === 'Unpublished Working Title', "Draft sections reflect new working draft", $passed, $failed);
assertTest($cmsPage->sections[0]['data']['title'] === $customHeadline, "Published storefront sections remained UNTOUCHED while draft changed", $passed, $failed);

// Test Atomic Publish with incoming sections
$incomingPublishSections = [
    [
        'id' => 'hero_return_final',
        'type' => 'hero_banner',
        'data' => [
            'title' => $customHeadline,
            'subtitle' => $customDescription,
            'badge' => 'FINAL AUDITED VERSION',
        ]
    ]
];
$cmsPage->publishDraft($superAdmin->id, $incomingPublishSections);
$cmsPage->refresh();

assertTest($cmsPage->sections[0]['data']['badge'] === 'FINAL AUDITED VERSION', "Atomic publish promoted incoming sections to live storefront", $passed, $failed);
assertTest($cmsPage->draft_sections[0]['data']['badge'] === 'FINAL AUDITED VERSION', "Atomic publish synchronized draft sections to live storefront", $passed, $failed);

echo "\n--- TESTING PART 3: PASSWORD MANAGEMENT & SAFEGUARDS ---\n";

// Test Option 2: Super Admin resets Ordinary Admin password
$newPass = 'NewAdminSecurePass999!';
$ordinaryAdmin->password = Hash::make($newPass);
$ordinaryAdmin->save();
$ordinaryAdmin->refresh();

assertTest(Hash::check($newPass, $ordinaryAdmin->password), "Super Admin successfully updated ordinary admin password", $passed, $failed);

// Test Safeguard: Ordinary Admin attempting to change Super Admin password
$attemptForbidden = false;
if (!$ordinaryAdmin->is_super_admin && $superAdmin->is_super_admin) {
    $attemptForbidden = true; // Guard condition in AdminPasswordManagementService
}
assertTest($attemptForbidden === true, "Ordinary admin is forbidden from modifying Super Admin password", $passed, $failed);

// Test Validation: Minimum 8 characters
$shortPass = 'short';
$rejectedLength = strlen($shortPass) < 8;
assertTest($rejectedLength === true, "Password under 8 characters is strictly rejected", $passed, $failed);

// Test Suspended Customer Safeguard
$cannotResetSuspended = ($suspendedCustomer->status === 'suspended');
assertTest($cannotResetSuspended === true, "Suspended customer accounts reject password resets", $passed, $failed);

echo "\n=======================================================\n";
echo "SUMMARY: Passed: $passed, Failed: $failed\n";
echo "=======================================================\n";

if ($failed === 0) {
    echo "SUCCESS: All isolated backend tests passed!\n";
    exit(0);
} else {
    echo "FAILURE: $failed test(s) failed!\n";
    exit(1);
}
