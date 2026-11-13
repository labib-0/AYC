<?php
/**
 * Single-template Proforma Invoice Dompdf Renderer
 *
 * Renders one specific Blade template file (by absolute path) using the
 * actual Laravel + Dompdf stack. Supports selecting a specific fixture case.
 *
 * Usage:
 *   php scripts/pi-visual-regression-render-single.php \
 *       --template=/tmp/pi-baseline-marker.blade.php \
 *       --output=/tmp/pi-visual-regression/baseline-marker.pdf \
 *       --backend-dir=/path/to/backend \
 *       --case=case_a
 */

declare(strict_types=1);

require_once __DIR__ . '/pi-visual-regression-fixtures.php';

$opts = getopt('', ['template:', 'output:', 'backend-dir:', 'case:']);

$templatePath = $opts['template'] ?? null;
$outputPath   = $opts['output']   ?? null;
$backendDir   = $opts['backend-dir'] ?? __DIR__ . '/../backend';
$caseKey      = strtolower($opts['case'] ?? 'case_a');

if (!$templatePath || !file_exists($templatePath)) {
    fwrite(STDERR, "ERROR: --template must point to an existing file.\n");
    exit(1);
}
if (!$outputPath) {
    fwrite(STDERR, "ERROR: --output must be specified.\n");
    exit(1);
}

if (!file_exists("{$backendDir}/vendor/autoload.php")) {
    fwrite(STDERR, "ERROR: backend/vendor/autoload.php not found.\n");
    exit(1);
}

require_once "{$backendDir}/vendor/autoload.php";
chdir($backendDir);

$app = require_once "{$backendDir}/bootstrap/app.php";
$app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$fixtureDoc = getFixtureForCase($caseKey);

$tempViewsDir = sys_get_temp_dir() . '/pi-single-view-' . getmypid();
mkdir($tempViewsDir, 0755, true);
mkdir("{$tempViewsDir}/pdf", 0755, true);

copy($templatePath, "{$tempViewsDir}/pdf/pi-single-render.blade.php");

$viewFinder = app('view.finder');
$viewFinder->prependLocation($tempViewsDir);
\Illuminate\Support\Facades\View::addLocation($tempViewsDir);

$allowedChroots = array_values(array_unique(array_filter([
    realpath($backendDir) ?: $backendDir,
    realpath("{$backendDir}/storage") ?: "{$backendDir}/storage",
    realpath("{$backendDir}/public") ?: "{$backendDir}/public",
])));

$pdfContent = \Barryvdh\DomPDF\Facade\Pdf::loadView(
    'pdf.pi-single-render',
    ['doc' => $fixtureDoc]
)
    ->setPaper('a4', 'portrait')
    ->setOptions([
        'isHtml5ParserEnabled' => true,
        'isRemoteEnabled'      => false,
        'isPhpEnabled'         => true,
        'defaultFont'          => 'sans-serif',
        'chroot'               => $allowedChroots,
    ])
    ->output(['compress' => 0]);

file_put_contents($outputPath, $pdfContent);
echo "✔ Single PDF rendered to: {$outputPath} (" . strlen($pdfContent) . " bytes)\n";

array_map('unlink', glob("{$tempViewsDir}/pdf/*") ?: []);
rmdir("{$tempViewsDir}/pdf");
rmdir($tempViewsDir);

exit(0);
