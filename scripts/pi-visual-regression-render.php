<?php
/**
 * Proforma Invoice Blade-to-Dompdf Visual Regression Renderer
 *
 * Bootstraps the actual Laravel application and renders both BASELINE and CURRENT
 * Proforma Invoice Blade templates through the real Dompdf stack (DocumentPdfService)
 * across 4 deterministic test fixture cases (Case A, Case B, Case C, Case D).
 *
 * Cases:
 *   - Case A: 0% tax, no discount (canonical $4,980.00 regression fixture)
 *   - Case B: 5% tax, no discount ($5,000.00 subtotal, $250.00 tax, $5,250.00 total)
 *   - Case C: 5% tax with discount ($2,964.00 subtotal, $222.30 discount, $137.09 tax, $2,878.79 total)
 *   - Case D: Legacy unknown tax with neutral "Tax:" label ($2,000.00 subtotal, $100.00 tax, $2,100.00 total)
 *
 * Usage:
 *   php scripts/pi-visual-regression-render.php \
 *       --baseline-template=/tmp/pi-baseline.blade.php \
 *       --baseline-marker-template=/tmp/pi-baseline-marker.blade.php \
 *       --current-marker-template=/tmp/pi-current-marker.blade.php \
 *       --output-dir=/tmp/pi-visual-regression \
 *       --case=all
 */

declare(strict_types=1);

require_once __DIR__ . '/pi-visual-regression-fixtures.php';

$opts = getopt('', [
    'baseline-template:',
    'current-template:',
    'baseline-marker-template:',
    'current-marker-template:',
    'output-dir:',
    'case:',
    'preserve-case-financials',
    'dynamic-height',
]);

$baselineTemplatePath       = $opts['baseline-template'] ?? null;
$currentTemplatePath        = $opts['current-template']  ?? null;
$baselineMarkerTemplatePath = $opts['baseline-marker-template'] ?? null;
$currentMarkerTemplatePath  = $opts['current-marker-template']  ?? null;
$outputDir                  = $opts['output-dir'] ?? '/tmp/pi-visual-regression';
$requestedCase              = strtolower($opts['case'] ?? 'all');
$preserveFinancials         = isset($opts['preserve-case-financials']) || isset($opts['dynamic-height']);

if (!$baselineTemplatePath || !file_exists($baselineTemplatePath)) {
    fwrite(STDERR, "ERROR: --baseline-template must point to an existing file.\n");
    exit(1);
}

if (!is_dir($outputDir)) {
    mkdir($outputDir, 0755, true);
}

// ─── Bootstrap Laravel ─────────────────────────────────────────────────────
$backendDir = __DIR__ . '/../backend';

if (!file_exists("{$backendDir}/vendor/autoload.php")) {
    fwrite(STDERR, "ERROR: backend/vendor/autoload.php not found. Run: cd backend && composer install\n");
    exit(1);
}

require_once "{$backendDir}/vendor/autoload.php";
chdir($backendDir);

$app = require_once "{$backendDir}/bootstrap/app.php";
$app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$currentViewPath = $currentTemplatePath ?: resource_path('views/pdf/proforma-invoice.blade.php');
if (!file_exists($currentViewPath)) {
    fwrite(STDERR, "ERROR: Current template not found at {$currentViewPath}\n");
    exit(1);
}

// ─── Setup Temporary Blade Views ───────────────────────────────────────────
$tempViewsDir = sys_get_temp_dir() . '/pi-regression-views-' . getmypid();
mkdir($tempViewsDir, 0755, true);
mkdir("{$tempViewsDir}/pdf", 0755, true);

copy($baselineTemplatePath, "{$tempViewsDir}/pdf/pi-baseline.blade.php");

if ($baselineMarkerTemplatePath && file_exists($baselineMarkerTemplatePath)) {
    copy($baselineMarkerTemplatePath, "{$tempViewsDir}/pdf/pi-baseline-marker.blade.php");
}
if ($currentMarkerTemplatePath && file_exists($currentMarkerTemplatePath)) {
    copy($currentMarkerTemplatePath, "{$tempViewsDir}/pdf/pi-current-marker.blade.php");
}

$viewFinder = app('view.finder');
$viewFinder->prependLocation($tempViewsDir);
\Illuminate\Support\Facades\View::addLocation($tempViewsDir);

$allowedChroots = array_values(array_unique(array_filter([
    realpath($backendDir) ?: $backendDir,
    realpath("{$backendDir}/storage") ?: "{$backendDir}/storage",
    realpath("{$backendDir}/public") ?: "{$backendDir}/public",
])));

$casesToRun = ($requestedCase === 'all')
    ? ['case_a', 'case_b', 'case_c', 'case_d']
    : [$requestedCase];

echo "=== Proforma Invoice Blade-to-Dompdf Multi-Case Renderer ===\n";
echo "Current template: {$currentViewPath}\n";
echo "Baseline template: {$baselineTemplatePath}\n";
echo "Cases to execute: " . implode(', ', $casesToRun) . "\n\n";

$renderedMetadata = [];

function renderPdfToFile(string $viewName, array $doc, string $destinationPath, array $chroots): void {
    $pdf = \Barryvdh\DomPDF\Facade\Pdf::loadView($viewName, ['doc' => $doc])
        ->setPaper('a4', 'portrait')
        ->setOptions([
            'isHtml5ParserEnabled' => true,
            'isRemoteEnabled'      => false,
            'isPhpEnabled'         => true,
            'defaultFont'          => 'sans-serif',
            'chroot'               => $chroots,
        ]);

    $content = $pdf->output(['compress' => 0]);
    file_put_contents($destinationPath, $content);
}

foreach ($casesToRun as $caseKey) {
    echo "--- Rendering Case: {$caseKey} ---\n";
    $caseOutputDir = "{$outputDir}/{$caseKey}";
    if (!is_dir($caseOutputDir)) {
        mkdir($caseOutputDir, 0755, true);
    }

    $doc = getFixtureForCase($caseKey);

    // Build baseline doc: in legacy mode (PR #27 fixed-height 58.1pt), discount and tax were zeroed on baseline.
    // In dynamic height mode (Change C / v13+), each fixture case preserves its authentic financials.
    $baseDoc = $doc;
    if (!$preserveFinancials) {
        $baseDoc['tax'] = 0.00;
        $baseDoc['tax_amount'] = 0.00;
        $baseDoc['discount'] = 0.00;
        $baseDoc['coupon_code'] = null;
        if (isset($baseDoc['financials'])) {
            $baseDoc['financials']['tax'] = 0.00;
            $baseDoc['financials']['tax_amount'] = 0.00;
            $baseDoc['financials']['tax_rate'] = 0.00;
            $baseDoc['financials']['discount_amount'] = 0.00;
            $baseDoc['financials']['coupon_code'] = null;
            $baseDoc['financials']['merchandise_total'] = $baseDoc['financials']['subtotal'];
            $baseDoc['financials']['net_merchandise_value'] = $baseDoc['financials']['subtotal'];
            $baseDoc['financials']['total_payable'] = $baseDoc['financials']['subtotal'];
        }
    }

    // 1. Standard Baseline PDF
    $basePdfPath = "{$caseOutputDir}/baseline-proforma-invoice.pdf";
    renderPdfToFile('pdf.pi-baseline', $baseDoc, $basePdfPath, $allowedChroots);
    echo "  ✔ Baseline standard PDF: {$basePdfPath} (" . filesize($basePdfPath) . " bytes)\n";

    // 2. Standard Current PDF
    $currPdfPath = "{$caseOutputDir}/current-proforma-invoice.pdf";
    renderPdfToFile('pdf.proforma-invoice', $doc, $currPdfPath, $allowedChroots);
    echo "  ✔ Current standard PDF:  {$currPdfPath} (" . filesize($currPdfPath) . " bytes)\n";

    // 3. Baseline Marker PDF (if template provided)
    if ($baselineMarkerTemplatePath && file_exists($baselineMarkerTemplatePath)) {
        $baseMarkerPath = "{$caseOutputDir}/baseline-marker.pdf";
        renderPdfToFile('pdf.pi-baseline-marker', $baseDoc, $baseMarkerPath, $allowedChroots);
        echo "  ✔ Baseline marker PDF:   {$baseMarkerPath}\n";
    }

    // 4. Current Marker PDF (if template provided)
    if ($currentMarkerTemplatePath && file_exists($currentMarkerTemplatePath)) {
        $currMarkerPath = "{$caseOutputDir}/current-marker.pdf";
        renderPdfToFile('pdf.pi-current-marker', $doc, $currMarkerPath, $allowedChroots);
        echo "  ✔ Current marker PDF:    {$currMarkerPath}\n";
    }

    // Copy case_a to root output directory for top-level backward compatibility
    if ($caseKey === 'case_a') {
        copy($basePdfPath, "{$outputDir}/baseline-proforma-invoice.pdf");
        copy($currPdfPath, "{$outputDir}/current-proforma-invoice.pdf");
        if (isset($baseMarkerPath)) {
            copy($baseMarkerPath, "{$outputDir}/baseline-marker.pdf");
        }
        if (isset($currMarkerPath)) {
            copy($currMarkerPath, "{$outputDir}/current-marker.pdf");
        }
    }

    $renderedMetadata[$caseKey] = [
        'doc_number'      => $doc['docNumber'] ?? '',
        'order_number'    => $doc['orderNumber'] ?? '',
        'subtotal'        => $doc['financials']['subtotal'] ?? 0,
        'tax_amount'      => $doc['financials']['tax_amount'] ?? 0,
        'tax_label'       => $doc['financials']['tax_label'] ?? '',
        'total_payable'   => $doc['financials']['total_payable'] ?? 0,
        'baseline_bytes'  => filesize($basePdfPath),
        'current_bytes'   => filesize($currPdfPath),
    ];
}

$metadata = [
    'cases'                  => $renderedMetadata,
    'baseline_template_path' => $baselineTemplatePath,
    'current_template_path'  => $currentViewPath,
    'dompdf_package'         => 'barryvdh/laravel-dompdf v3.1.2 (dompdf/dompdf v3.1.6)',
    'paper_size'             => 'A4 portrait',
    'php_version'            => PHP_VERSION,
    'rendered_at'            => gmdate('c'),
];

file_put_contents("{$outputDir}/render-metadata.json", json_encode($metadata, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n");
echo "\n✔ Multi-case render metadata written: {$outputDir}/render-metadata.json\n";

// Cleanup temp views
array_map('unlink', glob("{$tempViewsDir}/pdf/*") ?: []);
rmdir("{$tempViewsDir}/pdf");
rmdir($tempViewsDir);

echo "✔ All requested PDF cases rendered successfully via actual Laravel Blade + Dompdf.\n";
exit(0);
