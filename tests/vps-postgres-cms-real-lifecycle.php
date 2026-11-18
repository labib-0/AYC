<?php
/**
 * tests/vps-postgres-cms-real-lifecycle.php
 *
 * PROMPT 8: CMS REAL BACKEND API & STOREFRONT LIFECYCLE TEST SUITE
 *
 * Exclusively executes against `ayaan_testing` database on PostgreSQL 16 (Port 5432).
 * Zero production mutations.
 *
 * Covers:
 * 1. Full 8 Section Types Creation & Normalization via AdminCmsPageController
 * 2. Strict Draft Isolation: Public storefront returns 404 for drafts
 * 3. Atomic Publish Action: Public storefront immediately serves normalized sections
 * 4. Pending Draft Isolation on Published Pages: Storefront serves published snapshot while admin edits draft
 * 5. Pending Publish Badge & hasPendingChanges Verification
 * 6. Return Policy Real Reproduction: Verification that storefront never shows unapproved drafts
 */

require_once '/var/www/ayaan/current/backend/vendor/autoload.php';

$app = require_once '/var/www/ayaan/current/backend/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Http\Request;
use App\Models\User;
use App\Models\CmsPage;
use App\Http\Controllers\Api\V1\Admin\AdminCmsPageController;
use App\Http\Controllers\Api\V1\PublicCmsPageController;

config(['database.default' => 'pgsql_testing']);
config(['database.connections.pgsql_testing' => [
    'driver'   => 'pgsql',
    'host'     => '127.0.0.1',
    'port'     => '5432',
    'database' => 'ayaan_testing',
    'username' => 'ayaan_user',
    'password' => config('database.connections.pgsql.password'),
    'charset'  => 'utf8',
    'prefix'   => '',
    'schema'   => 'public',
    'sslmode'  => 'prefer',
]]);

DB::purge('pgsql_testing');
$conn = DB::connection('pgsql_testing');

$dbInfo = $conn->select("SELECT current_database(), version()")[0];
echo "===============================================================================\n";
echo "  PROMPT 8: CMS FULL 8-SECTION LIFECYCLE & DRAFT ISOLATION (VPS)\n";
echo "  Database: " . $dbInfo->current_database . " | Engine: " . substr($dbInfo->version, 0, 35) . "\n";
echo "===============================================================================\n\n";

if ($dbInfo->current_database !== 'ayaan_testing') {
    echo "FATAL SECURITY HALT: Target is NOT ayaan_testing. Aborting immediately.\n";
    exit(1);
}

$admin = User::updateOrCreate(
    ['email' => 'cms.lifecycle.admin@ayaanclothing.com'],
    [
        'name' => 'CMS Lifecycle Admin',
        'password' => Hash::make('Secret123!'),
        'role' => 'admin',
        'is_super_admin' => true,
        'status' => 'active',
    ]
);

$adminController = $app->make(AdminCmsPageController::class);
$publicController = $app->make(PublicCmsPageController::class);

$passed = 0;
$failed = 0;

function assertCondition(bool $cond, string $label, &$passed, &$failed) {
    if ($cond) {
        echo "  [PASS] $label\n";
        $passed++;
    } else {
        echo "  [FAIL] $label\n";
        $failed++;
    }
}

function createStoreRequest(array $payload, $user, $app) {
    $req = \App\Http\Requests\Admin\StoreCmsPageRequest::create('/api/v1/admin/pages', 'POST', $payload);
    $req->setUserResolver(fn() => $user);
    $req->setContainer($app);
    $req->validateResolved();
    return $req;
}

function createUpdateRequest(string $url, array $payload, $user, $app) {
    $req = \App\Http\Requests\Admin\UpdateCmsPageRequest::create($url, 'PUT', $payload);
    $req->setUserResolver(fn() => $user);
    $req->setContainer($app);
    $req->validateResolved();
    return $req;
}

// ─────────────────────────────────────────────────────────────────────────────
// PART 1: ALL 8 SECTION TYPES PAYLOAD DEFINITION
// ─────────────────────────────────────────────────────────────────────────────
echo "--- PART 1: Definition of All 8 Canonical CMS Section Types ---\n";

$allEightSections = [
    [
        'id' => 'sec_hero_1',
        'type' => 'hero_banner',
        'is_visible' => true,
        'data' => [
            'title' => 'Global Apparel Manufacturing Direct from Source',
            'headingLevel' => 'h1',
            'subtitle' => 'Export-grade ready-made garments with verified quality controls.',
            'badge' => 'AYC OEM / ODM Excellence',
            'alignment' => 'center',
            'overlayOpacity' => 45,
            'ctaText' => 'Request OEM Quote',
            'ctaUrl' => '/rfq',
            'ctaVariant' => 'primary',
            'secondaryCtaText' => 'Browse Catalog',
            'secondaryCtaUrl' => '/products',
        ],
    ],
    [
        'id' => 'sec_rich_2',
        'type' => 'rich_text',
        'is_visible' => true,
        'data' => [
            'heading' => 'Certified Compliance & Sustainable Sourcing',
            'subheading' => 'Strict environmental & social auditing standards',
            'content' => '<p>All Ayaan Clothing facilities strictly adhere to international labour and environmental conventions.</p>',
            'maxWidth' => 'normal',
        ],
    ],
    [
        'id' => 'sec_img_text_3',
        'type' => 'image_text',
        'is_visible' => true,
        'data' => [
            'heading' => 'High-Precision Automated Pattern Cutting',
            'content' => 'State of the art Gerber computerized cutting systems ensuring minimal fabric wastage and 0.5mm precision.',
            'imageUrl' => '/storage/cms/cutting-floor.jpg',
            'imageAlt' => 'Automated cutting room',
            'imagePosition' => 'left',
            'badge' => 'Technology',
            'ctaText' => 'Learn More',
            'ctaUrl' => '/about-us',
        ],
    ],
    [
        'id' => 'sec_feat_grid_4',
        'type' => 'feature_grid',
        'is_visible' => true,
        'data' => [
            'heading' => 'Why Partner With Ayaan Clothing',
            'subheading' => 'Built for enterprise volume buyers and growing private labels',
            'columns' => 3,
            'items' => [
                ['title' => 'Rapid Prototyping', 'description' => '7-day sample turnaround with custom techpack assistance.', 'icon' => 'zap'],
                ['title' => 'Direct Port Dispatch', 'description' => 'FOB Chittagong ocean freight with Aramex air express options.', 'icon' => 'truck'],
                ['title' => 'Flexible Tiered MOQs', 'description' => 'Low starter MOQs from 100 PCS up to 100,000 PCS full container loads.', 'icon' => 'shield'],
            ],
        ],
    ],
    [
        'id' => 'sec_faq_5',
        'type' => 'faq_accordion',
        'is_visible' => true,
        'data' => [
            'heading' => 'Frequently Asked Questions',
            'subheading' => 'Common commercial export inquiries',
            'items' => [
                ['question' => 'What payment terms are supported?', 'answer' => 'We accept 30% advance with 70% against Bill of Lading, or irrevocable LC at sight.'],
                ['question' => 'Can we provide custom techpacks?', 'answer' => 'Yes, techpacks in PDF, AI, or PNG format can be uploaded directly during RFQ submission.'],
            ],
        ],
    ],
    [
        'id' => 'sec_gallery_6',
        'type' => 'gallery_grid',
        'is_visible' => true,
        'data' => [
            'heading' => 'Production Facility Showcase',
            'columns' => 3,
            'items' => [
                ['imageUrl' => '/storage/cms/sewing-line.jpg', 'caption' => 'Sewing Floor A', 'alt' => 'Sewing lines'],
                ['imageUrl' => '/storage/cms/finishing.jpg', 'caption' => 'Ironing & Finishing', 'alt' => 'Finishing station'],
                ['imageUrl' => '/storage/cms/qc-inspection.jpg', 'caption' => '4-Point Quality Inspection', 'alt' => 'QC line'],
            ],
        ],
    ],
    [
        'id' => 'sec_cta_7',
        'type' => 'call_to_action',
        'is_visible' => true,
        'data' => [
            'title' => 'Ready to Scale Your Apparel Production?',
            'subtitle' => 'Contact our merchandising team for a customized production schedule and pricing quote.',
            'primaryBtnText' => 'Submit Bulk RFQ',
            'primaryBtnUrl' => '/rfq',
            'backgroundColor' => 'navy',
        ],
    ],
    [
        'id' => 'sec_form_8',
        'type' => 'form',
        'is_visible' => true,
        'data' => [
            'formKey' => 'factory_tour_inquiry',
            'title' => 'Schedule a Virtual Factory Tour',
            'description' => 'Connect directly with our Dhaka engineering floor via live video call.',
            'fields' => [
                ['id' => 'f1', 'type' => 'text', 'label' => 'Company Name', 'required' => true],
                ['id' => 'f2', 'type' => 'email', 'label' => 'Corporate Email', 'required' => true],
                ['id' => 'f3', 'type' => 'textarea', 'label' => 'Production Requirements', 'required' => false],
            ],
            'submitButtonText' => 'Request Tour',
            'successMessage' => 'Thank you. A merchandising manager will contact you within 24 hours.',
        ],
    ],
];

assertCondition(count($allEightSections) === 8, "All 8 canonical section types defined in test payload", $passed, $failed);

// ─────────────────────────────────────────────────────────────────────────────
// PART 2: DRAFT CREATION & STOREFRONT DRAFT ISOLATION
// ─────────────────────────────────────────────────────────────────────────────
echo "\n--- PART 2: Draft Creation & Storefront Draft Isolation ---\n";

$testSlug = 'capabilities-test-' . time();

$storeReq = createStoreRequest([
    'title' => 'Manufacturing Capabilities & Quality Standards',
    'slug' => $testSlug,
    'status' => 'draft',
    'sections' => $allEightSections,
    'draft_sections' => $allEightSections,
    'meta_title' => 'Capabilities | Ayaan Clothing',
    'meta_description' => 'Comprehensive garment manufacturing capabilities in Dhaka, Bangladesh.',
], $admin, $app);

$createRes = $adminController->store($storeReq);
assertCondition($createRes->getStatusCode() === 201, "Admin creates new CMS page draft (HTTP 201 Created)", $passed, $failed);

$createdData = json_decode($createRes->getContent(), true)['data'];
$pageId = $createdData['id'];

// Verify Admin Show returns all 8 sections
$showAdminReq = Request::create("/api/v1/admin/pages/{$pageId}", 'GET');
$showAdminReq->setUserResolver(fn() => $admin);
$showAdminRes = $adminController->show($showAdminReq, $pageId);
$adminPageData = json_decode($showAdminRes->getContent(), true)['data'];
assertCondition(count($adminPageData['draft_sections']) === 8, "Admin editor retrieves all 8 normalized draft sections", $passed, $failed);
assertCondition($adminPageData['status'] === 'draft', "Page status is strictly 'draft'", $passed, $failed);

// Verify Public Storefront Isolation: Draft returns HTTP 404
$pubResDraft = $publicController->show($testSlug);
assertCondition($pubResDraft->getStatusCode() === 404, "Public storefront returns 404 Not Found for unpublished draft (Draft Isolation Gate)", $passed, $failed);

// ─────────────────────────────────────────────────────────────────────────────
// PART 3: ATOMIC PUBLISH ACTION & STOREFRONT RENDERING
// ─────────────────────────────────────────────────────────────────────────────
echo "\n--- PART 3: Atomic Publish Action & Storefront Delivery ---\n";

$publishReq = Request::create("/api/v1/admin/pages/{$pageId}/publish", 'POST');
$publishReq->setUserResolver(fn() => $admin);

$publishRes = $adminController->publish($publishReq, $pageId);
assertCondition($publishRes->getStatusCode() === 200, "Admin publishes page (HTTP 200 OK)", $passed, $failed);

// Now public storefront must return 200 with all 8 sections
$pubResLive = $publicController->show($testSlug);
assertCondition($pubResLive->getStatusCode() === 200, "Public storefront now serves published page (HTTP 200 OK)", $passed, $failed);

$liveData = json_decode($pubResLive->getContent(), true)['data'];
assertCondition(count($liveData['sections']) === 8, "Public storefront delivers exactly 8 normalized sections", $passed, $failed);

$returnedTypes = array_column($liveData['sections'], 'type');
$expectedTypes = ['hero_banner', 'rich_text', 'image_text', 'feature_grid', 'faq_accordion', 'gallery_grid', 'call_to_action', 'form'];
assertCondition($returnedTypes === $expectedTypes, "Exact section type order preserved: " . implode(', ', $returnedTypes), $passed, $failed);

// ─────────────────────────────────────────────────────────────────────────────
// PART 4: PENDING DRAFT CHANGES ON PUBLISHED PAGE (ISOLATION GATE)
// ─────────────────────────────────────────────────────────────────────────────
echo "\n--- PART 4: Draft Modification on Published Page & Storefront Immutability ---\n";

// Modify Hero subtitle and Rich Text content in working draft
$modifiedSections = $allEightSections;
$modifiedSections[0]['data']['subtitle'] = 'MODIFIED DRAFT SUBTITLE: Unreleased 2027 Line';
$modifiedSections[1]['data']['content'] = '<p>DRAFT CONTENT: Pending internal executive sign-off.</p>';

$updateReq = createUpdateRequest("/api/v1/admin/pages/{$pageId}", [
    'draft_sections' => $modifiedSections,
], $admin, $app);

$updateRes = $adminController->update($updateReq, $pageId);
assertCondition($updateRes->getStatusCode() === 200, "Admin saves draft revisions to published page (HTTP 200 OK)", $passed, $failed);

// Public storefront MUST STILL serve the original published content!
$pubResCheck = $publicController->show($testSlug);
$checkData = json_decode($pubResCheck->getContent(), true)['data'];
$liveHeroSubtitle = $checkData['sections'][0]['data']['subtitle'];
$liveRichContent = $checkData['sections'][1]['data']['content'];

assertCondition(
    $liveHeroSubtitle === 'Export-grade ready-made garments with verified quality controls.',
    "Public storefront retains original published Hero subtitle (Draft is strictly isolated)",
    $passed,
    $failed
);
assertCondition(
    !str_contains($liveRichContent, 'DRAFT CONTENT'),
    "Public storefront does NOT leak draft rich text content",
    $passed,
    $failed
);

// Admin Show MUST return both: sections (published) and draft_sections (working)
$showAdminAfterReq = Request::create("/api/v1/admin/pages/{$pageId}", 'GET');
$showAdminAfterReq->setUserResolver(fn() => $admin);
$showAdminAfterRes = $adminController->show($showAdminAfterReq, $pageId);
$adminAfterData = json_decode($showAdminAfterRes->getContent(), true)['data'];

$hasPendingChanges = json_encode($adminAfterData['draft_sections']) !== json_encode($adminAfterData['sections']);
assertCondition($hasPendingChanges === true, "Admin detects pending changes (draft_sections != sections) -> Pending Publish Badge Active", $passed, $failed);

// Publish the revisions
$publishReq2 = Request::create("/api/v1/admin/pages/{$pageId}/publish", 'POST');
$publishReq2->setUserResolver(fn() => $admin);
$adminController->publish($publishReq2, $pageId);

// Public storefront MUST NOW reflect the new revisions!
$pubResUpdated = $publicController->show($testSlug);
$updatedData = json_decode($pubResUpdated->getContent(), true)['data'];
assertCondition(
    $updatedData['sections'][0]['data']['subtitle'] === 'MODIFIED DRAFT SUBTITLE: Unreleased 2027 Line',
    "Public storefront now delivers promoted revisions after explicit publish",
    $passed,
    $failed
);

// ─────────────────────────────────────────────────────────────────────────────
// PART 5: RETURN POLICY REAL-WORLD REPRODUCTION
// ─────────────────────────────────────────────────────────────────────────────
echo "\n--- PART 5: Return Policy Real-World Reproduction & Safety Gate ---\n";

$returnPolicySlug = 'return-policy-concurrency-test-' . time();

// 1. Initial Published Policy: 7 Days
$returnPolicyPage = CmsPage::create([
    'title' => 'Commercial Return Policy',
    'slug' => $returnPolicySlug,
    'status' => CmsPage::STATUS_PUBLISHED,
    'published_at' => now(),
    'created_by' => $admin->id,
    'updated_by' => $admin->id,
    'sections' => [
        [
            'id' => 'ret_1',
            'type' => 'rich_text',
            'is_visible' => true,
            'data' => [
                'heading' => 'Commercial Defect Claims',
                'content' => '<p>Export defect claims must be lodged within 7 days of customs clearance at port of arrival.</p>',
            ],
        ],
    ],
    'draft_sections' => [
        [
            'id' => 'ret_1',
            'type' => 'rich_text',
            'is_visible' => true,
            'data' => [
                'heading' => 'Commercial Defect Claims',
                'content' => '<p>Export defect claims must be lodged within 7 days of customs clearance at port of arrival.</p>',
            ],
        ],
    ],
]);

// Public storefront serves 7 days
$retPub1 = $publicController->show($returnPolicySlug);
$retData1 = json_decode($retPub1->getContent(), true)['data'];
assertCondition(
    str_contains($retData1['sections'][0]['data']['content'], '7 days'),
    "Initial live Return Policy displays '7 days'",
    $passed,
    $failed
);

// Admin drafts change to 14 days without publishing
$updatePolicyReq = createUpdateRequest("/api/v1/admin/pages/{$returnPolicyPage->id}", [
    'draft_sections' => [
        [
            'id' => 'ret_1',
            'type' => 'rich_text',
            'is_visible' => true,
            'data' => [
                'heading' => 'Commercial Defect Claims',
                'content' => '<p>Export defect claims must be lodged within 14 days of customs clearance at port of arrival.</p>',
            ],
        ],
    ],
], $admin, $app);
$adminController->update($updatePolicyReq, $returnPolicyPage->id);

// Public storefront MUST STILL serve 7 days!
$retPub2 = $publicController->show($returnPolicySlug);
$retData2 = json_decode($retPub2->getContent(), true)['data'];
assertCondition(
    str_contains($retData2['sections'][0]['data']['content'], '7 days') && !str_contains($retData2['sections'][0]['data']['content'], '14 days'),
    "Storefront STRICTLY serves published '7 days' policy while draft '14 days' is unapproved",
    $passed,
    $failed
);

// Admin explicitly publishes
$pubPolicyReq = Request::create("/api/v1/admin/pages/{$returnPolicyPage->id}/publish", 'POST');
$pubPolicyReq->setUserResolver(fn() => $admin);
$adminController->publish($pubPolicyReq, $returnPolicyPage->id);

// Storefront now serves 14 days
$retPub3 = $publicController->show($returnPolicySlug);
$retData3 = json_decode($retPub3->getContent(), true)['data'];
assertCondition(
    str_contains($retData3['sections'][0]['data']['content'], '14 days'),
    "Storefront atomically switches to '14 days' upon administrator publication",
    $passed,
    $failed
);

echo "\n===============================================================================\n";
echo "  CMS LIFECYCLE SUMMARY: {$passed} PASSED | {$failed} FAILED\n";
echo "===============================================================================\n";

if ($failed === 0) {
    echo "  EXECUTIVE VERDICT: CMS REAL BACKEND API & STOREFRONT FULLY ACCEPTED\n";
    echo "===============================================================================\n";
    exit(0);
} else {
    echo "  EXECUTIVE VERDICT: CMS LIFECYCLE ACCEPTANCE FAILED\n";
    echo "===============================================================================\n";
    exit(1);
}
