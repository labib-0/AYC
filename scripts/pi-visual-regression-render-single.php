<?php
/**
 * Single-template Proforma Invoice Dompdf Renderer
 *
 * Renders one specific Blade template file (by absolute path) using the
 * actual Laravel + Dompdf stack. Used by the visual regression CI step to
 * render marker-injected copies of the baseline and current templates.
 *
 * Usage:
 *   php scripts/pi-visual-regression-render-single.php \
 *       --template=/tmp/pi-baseline-marker.blade.php \
 *       --output=/tmp/pi-visual-regression/baseline-marker.pdf \
 *       --backend-dir=/path/to/backend
 */

declare(strict_types=1);

$opts = getopt('', ['template:', 'output:', 'backend-dir:']);

$templatePath = $opts['template'] ?? null;
$outputPath   = $opts['output']   ?? null;
$backendDir   = $opts['backend-dir'] ?? __DIR__ . '/../backend';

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

// Same deterministic fixture as the main renderer
$FIXTURE_PI_NUMBER = 'PI-2026-TEST01';
$FIXTURE_ORDER_NUM = 'ORD-TEST-4980';
$FIXTURE_DATE      = '2026-01-15';

$fixtureDoc = [
    'id'          => 'doc_PROFORMA_INVOICE_visual_regression',
    'docNumber'   => $FIXTURE_PI_NUMBER,
    'doc_number'  => $FIXTURE_PI_NUMBER,
    'docType'     => 'PROFORMA_INVOICE',
    'title'       => 'PROFORMA INVOICE',
    'date'        => $FIXTURE_DATE,
    'validUntil'  => '2026-01-22',
    'orderNumber' => $FIXTURE_ORDER_NUM,
    'order_id'    => '99999',
    'exporter' => [
        'company_name'    => 'AYAAN CLOTHING',
        'name'            => 'AYAAN CLOTHING',
        'business_type'   => 'Original-Branded Garments Manufacturer & Exporter • Est. 2010',
        'tagline'         => 'Original-Branded Garments Manufacturer & Exporter • Est. 2010',
        'address'         => 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
        'office_address'  => 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
        'country_of_origin' => 'Bangladesh',
        'country'         => 'Bangladesh',
        'contact_email'   => 'sales@ayaanclothing.com',
        'email'           => 'sales@ayaanclothing.com',
        'whatsapp_display' => '+880 1620-853502',
        'whatsapp'        => '+880 1620-853502',
        'phone'           => '+880 1620-853502',
        'reg_number'      => 'TRAD/DNCC/012458/2022',
    ],
    'buyer' => [
        'name'         => 'Visual Regression Test Buyer',
        'company_name' => 'AYC Visual Regression Corp',
        'email'        => 'visual-regression@example.test',
        'phone'        => '+1-555-000-9999',
        'address'      => '123 Test Street, Suite 100',
        'city'         => 'New York',
        'postal_code'  => '10001',
        'country'      => 'United States',
        'country_code' => 'US',
        'region'       => 'NY',
    ],
    'companyName' => 'AYC Visual Regression Corp',
    'buyerName'   => 'Visual Regression Test Buyer',
    'buyerEmail'  => 'visual-regression@example.test',
    'buyerPhone'  => '+1-555-000-9999',
    'buyerAddress' => '123 Test Street, Suite 100',
    'buyerCountry' => 'United States',
    'items' => [
        [
            'id' => '1', 'item_no' => 1, 'product_id' => '10001',
            'product_name' => 'Interlock Jacket', 'brand' => 'AYAAN CLOTHING',
            'brand_logo' => null, 'brand_logo_url' => null,
            'description' => 'Interlock Jacket',
            'standard_package' => 'Standard Package: 100 pcs (9 cartons)',
            'sku' => 'JAC-JAC-MEN-1363-01', 'hs_code' => '6201.92',
            'marks_and_numbers' => "AYN/{$FIXTURE_ORDER_NUM}/ITEM-1",
            'product_image_url' => '/placeholder.jpg',
            'quantity' => 100, 'unit_price' => 4.30, 'line_total' => 430.00,
            'size' => null, 'color' => null, 'package_breakdown' => null, 'details' => null,
        ],
        [
            'id' => '2', 'item_no' => 2, 'product_id' => '10002',
            'product_name' => 'Sherpa Jacket', 'brand' => 'AYAAN CLOTHING',
            'brand_logo' => null, 'brand_logo_url' => null,
            'description' => 'Sherpa Jacket',
            'standard_package' => 'Standard Package: 50 pcs (3 cartons)',
            'sku' => 'OLD-JAC-MEN-8087-01', 'hs_code' => '6201.93',
            'marks_and_numbers' => "AYN/{$FIXTURE_ORDER_NUM}/ITEM-2",
            'product_image_url' => '/placeholder.jpg',
            'quantity' => 50, 'unit_price' => 7.00, 'line_total' => 350.00,
            'size' => null, 'color' => null, 'package_breakdown' => null, 'details' => null,
        ],
        [
            'id' => '3', 'item_no' => 3, 'product_id' => '10003',
            'product_name' => 'Denim Long Pant', 'brand' => 'AYAAN CLOTHING',
            'brand_logo' => null, 'brand_logo_url' => null,
            'description' => 'Denim Long Pant',
            'standard_package' => 'Standard Package (MOQ basis): 500 pcs (18 cartons)',
            'sku' => 'HER-PAN-MEN-1125-01', 'hs_code' => '6203.42',
            'marks_and_numbers' => "AYN/{$FIXTURE_ORDER_NUM}/ITEM-3",
            'product_image_url' => '/placeholder.jpg',
            'quantity' => 1000, 'unit_price' => 4.20, 'line_total' => 4200.00,
            'size' => null, 'color' => null, 'package_breakdown' => null, 'details' => null,
        ],
    ],
    'shipment_summary' => [
        'total_cbm' => 1.728, 'total_gross_weight' => 756.0, 'carton_count' => 54,
        'total_cbm_formatted' => '1.7280 m³', 'total_gross_weight_formatted' => '756 KG',
        'has_missing_profile' => false, 'missing_product_ids' => [],
    ],
    'total_cbm_formatted' => '1.7280 m³',
    'total_gross_weight_formatted' => '756 KG',
    'shipping_charge_text' => 'Excluded',
    'shippingArrangement' => 'Discuss Directly on WhatsApp or Email',
    'shipping_arrangement' => 'Discuss Directly on WhatsApp or Email',
    'financials' => [
        'currency' => 'USD', 'subtotal' => 4980.00, 'goods_value' => 4980.00,
        'shipping_charge' => 0.00, 'shipping_charge_text' => 'Excluded',
        'tax_amount' => 0.00, 'tax' => 0.00, 'tax_rate' => 0.00,
        'tax_label' => 'Tax (0.00%)', 'discount_amount' => 0.00,
        'coupon_code' => null, 'coupon_discount_amount' => 0.00, 'manual_discount_amount' => 0.00,
        'paid_amount' => 0.00, 'balance_due' => 4980.00,
        'grand_total' => 4980.00, 'total_payable' => 4980.00,
        'merchandise_total' => 4980.00, 'net_merchandise_value' => 4980.00,
        'amount_in_words' => 'Four Thousand Nine Hundred Eighty Dollars',
    ],
    'estimated_shipping_data' => [
        'carrier' => 'AYAAN CLOTHING Export Desk',
        'shipping_method' => 'Discuss Directly on WhatsApp or Email',
        'carton_count' => 54, 'gross_weight' => 756.0, 'net_weight' => 680.0,
        'total_cbm' => 1.728, 'total_cbm_formatted' => '1.7280 m³',
        'total_gross_weight_formatted' => '756 KG',
        'country_of_origin' => 'Bangladesh',
        'port_of_loading' => 'Hazrat Shahjalal International Airport (DAC), Dhaka',
        'destination_port' => 'New York Airport / Hub',
    ],
    'subtotal' => 4980.00, 'shipping' => 0.00, 'tax' => 0.00, 'tax_amount' => 0.00,
    'tax_rate' => 0.00, 'tax_label' => 'Tax (0.00%)',
    'discount' => 0.00, 'coupon_discount' => 0.00, 'manual_discount' => 0.00,
    'grandTotal' => 4980.00, 'total_payable' => 4980.00,
    'merchandise_total' => 4980.00, 'net_merchandise_value' => 4980.00,
    'currency' => 'USD',
    'paymentTerms' => 'Bank Wire Transfer (T/T Advance)',
    'shippingTerms' => 'Express Air Freight (DAP / DDP)',
    'incoterm' => 'DAP',
    'bank_details' => [
        'bank_name' => 'Pubali Bank Limited', 'account_name' => 'M/S AYAAN CLOTHING',
        'account_no' => '1788-901-044316', 'account_number' => '1788-901-044316',
        'swift_code' => 'PUBABDDH210',
        'branch' => 'Nawabpur Road Branch., 125 Nawabpur Road., Dhaka-1100', 'currency' => 'USD',
    ],
    'bankDetails' => [
        'bank_name' => 'Pubali Bank Limited', 'account_name' => 'M/S AYAAN CLOTHING',
        'account_no' => '1788-901-044316', 'account_number' => '1788-901-044316',
        'swift_code' => 'PUBABDDH210',
        'branch' => 'Nawabpur Road Branch., 125 Nawabpur Road., Dhaka-1100', 'currency' => 'USD',
    ],
    'notes' => 'Commercial Proforma Invoice. Please remit payment against provided Beneficiary Bank Details.',
    'signatory_name' => 'Authorized Representative',
    'signatory_title' => 'Managing Director / Commercial Head',
    'signatory_division' => 'Ayaan Clothing Export Division',
    'document_defaults' => [
        'currency' => 'USD', 'payment_terms' => 'Bank Wire Transfer (T/T Advance)',
        'shipping_terms' => 'Express Air Freight (DAP / DDP)', 'incoterm' => 'DAP',
        'signatory_name' => 'Authorized Representative',
        'signatory_title' => 'Managing Director / Commercial Head',
        'signatory_division' => 'Ayaan Clothing Export Division',
        'pi_notes' => 'Commercial Proforma Invoice. Please remit payment against provided Beneficiary Bank Details.',
        'country_of_origin' => 'Bangladesh',
        'air_port_of_loading' => 'Hazrat Shahjalal International Airport (DAC), Dhaka',
    ],
];

// Register the template as a named Blade view using a temp views directory
$tempViewsDir = sys_get_temp_dir() . '/pi-single-render-' . getmypid();
mkdir($tempViewsDir, 0755, true);
mkdir("{$tempViewsDir}/pdf", 0755, true);

$viewAlias = 'pi-visual-regression-single-' . getmypid();
copy($templatePath, "{$tempViewsDir}/pdf/{$viewAlias}.blade.php");

\Illuminate\Support\Facades\View::addLocation($tempViewsDir);

echo "▶ Rendering: {$templatePath} → {$outputPath}\n";

try {
    $pdfContent = \Barryvdh\DomPDF\Facade\Pdf::loadView(
        "pdf.{$viewAlias}",
        ['doc' => $fixtureDoc]
    )
        ->setPaper('a4', 'portrait')
        ->setOptions([
            'isHtml5ParserEnabled' => true,
            'isRemoteEnabled'      => false,
            'isPhpEnabled'         => true,
            'defaultFont'          => 'sans-serif',
            'chroot'               => array_values(array_unique(array_filter([
                realpath($backendDir) ?: $backendDir,
                realpath("{$backendDir}/storage") ?: "{$backendDir}/storage",
                realpath("{$backendDir}/public") ?: "{$backendDir}/public",
            ]))),
        ])
        ->output(['compress' => 0]);

    // Ensure output directory exists
    $outputDirPath = dirname($outputPath);
    if (!is_dir($outputDirPath)) {
        mkdir($outputDirPath, 0755, true);
    }

    file_put_contents($outputPath, $pdfContent);
    echo "✔ Rendered: {$outputPath} (" . strlen($pdfContent) . " bytes)\n";
} catch (\Throwable $e) {
    fwrite(STDERR, "ERROR: " . $e->getMessage() . "\n" . $e->getTraceAsString() . "\n");
    exit(2);
} finally {
    // Cleanup
    @unlink("{$tempViewsDir}/pdf/{$viewAlias}.blade.php");
    @rmdir("{$tempViewsDir}/pdf");
    @rmdir($tempViewsDir);
}

exit(0);
