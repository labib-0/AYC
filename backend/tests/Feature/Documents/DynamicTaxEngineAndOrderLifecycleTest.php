<?php

namespace Tests\Feature\Documents;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\DocumentHelper;
use App\Services\Documents\ProformaInvoiceService;
use App\Services\Order\OrderCalculationService;
use App\Services\Tax\TaxCalculationService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\View;
use Tests\TestCase;

class DynamicTaxEngineAndOrderLifecycleTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private User $admin;
    private TaxCalculationService $taxService;
    private ProformaInvoiceService $piService;
    private CommercialInvoiceService $ciService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->customer = User::factory()->create([
            'name' => 'Nordic Importer AS',
            'email' => 'buyer@nordic-importer.no',
            'role' => 'customer',
            'company_name' => 'Nordic Importer AS',
        ]);

        $this->admin = User::factory()->create([
            'name' => 'Super Admin',
            'email' => 'admin@ayaanclothing.com',
            'role' => 'admin',
        ]);

        $this->taxService = app(TaxCalculationService::class);
        $this->piService = app(ProformaInvoiceService::class);
        $this->ciService = app(CommercialInvoiceService::class);

        // Ensure default baseline settings
        SystemSetting::set('tax_rate_percent', '0.00', 'float', 'financial');
        SystemSetting::set('tax_display_name', 'Tax', 'string', 'financial');
        SystemSetting::set('bank_account_number', '1788-901-044316', 'string', 'banking');
    }

    private function createSampleProduct(float $price = 50.00): Product
    {
        return Product::factory()->create([
            'name' => 'Organic Cotton Hoodie',
            'sku' => 'HOODIE-ORG-001',
            'wholesale_price' => $price,
        ]);
    }

    public function test_01_new_order_defaults_to_zero_tax_rate(): void
    {
        $this->assertEquals(0.00, $this->taxService->getConfiguredTaxRate());

        // Place an order with subtotal 2000.00 and coupon 200.00
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TEST-001',
            'subtotal' => 2000.00,
            'discount_amount' => 200.00,
            'tax_rate' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1800.00,
            'document_snapshot' => DocumentHelper::captureSnapshotData(taxRate: 0.00, taxAmount: 0.00, subtotal: 2000.00, discount: 200.00),
        ]);

        $this->assertEquals(0.00, (float) $order->tax_rate);
        $this->assertEquals(0.00, (float) $order->tax_amount);
        $this->assertNotNull($order->document_snapshot);
        $this->assertEquals(0.00, (float) ($order->document_snapshot['tax']['rate_percent'] ?? -1));
    }

    public function test_02_new_order_receives_updated_tax_rate(): void
    {
        // Admin configures tax rate to 5.00%
        SystemSetting::set('tax_rate_percent', '5.00', 'float', 'financial');
        $this->assertEquals(5.00, $this->taxService->getConfiguredTaxRate());

        $calcService = app(OrderCalculationService::class);
        $product = $this->createSampleProduct(100.00);

        $cart = [
            [
                'product_id' => $product->id,
                'quantity' => 10,
                'unit_price' => 100.00,
            ],
        ];

        $calc = $calcService->calculateTotals($cart, ['coupon_discount' => 100.00]);

        $this->assertEquals(1000.00, $calc['subtotal']);
        $this->assertEquals(100.00, $calc['discount_amount']);
        $this->assertEquals(900.00, $calc['net_merchandise_value']);
        $this->assertEquals(5.00, $calc['tax_rate']);
        $this->assertEquals(45.00, $calc['tax_amount']); // 900 * 0.05 = 45.00
        $this->assertEquals(945.00, $calc['total_amount']);
    }

    public function test_03_historical_order_tax_rate_and_snapshot_remain_immutable_when_global_rate_changes(): void
    {
        // 1. Order created when rate is 5.00%
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-HISTORICAL-5PCT',
            'subtotal' => 2000.00,
            'discount_amount' => 200.00,
            'tax_rate' => 5.00,
            'tax_amount' => 90.00, // (2000 - 200) * 0.05 = 90.00
            'shipping_cost' => 0.00,
            'total_amount' => 1890.00,
            'document_snapshot' => DocumentHelper::captureSnapshotData(taxRate: 5.00, taxAmount: 90.00, subtotal: 2000.00, discount: 200.00),
        ]);

        $product = $this->createSampleProduct(50.00);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 40,
            'unit_price' => 50.00,
            'line_total' => 2000.00,
        ]);

        // 2. Global tax rate is changed to 0.00%
        SystemSetting::set('tax_rate_percent', '0.00', 'float', 'financial');
        $this->assertEquals(0.00, $this->taxService->getConfiguredTaxRate());

        // 3. Historical order must still retain 5.00%
        $order->refresh();
        $this->assertEquals(5.00, (float) $order->tax_rate);
        $this->assertEquals(90.00, (float) $order->tax_amount);

        // 4. PI payload must use the frozen 5.00%
        $piPayload = $this->piService->generateForOrder($order);
        $this->assertEquals(5.00, (float) $piPayload['tax_rate']);
        $this->assertEquals(90.00, (float) $piPayload['tax']);

        // 5. CI payload must use the frozen 5.00%
        $ciPayload = $this->ciService->generateForOrder($order);
        $this->assertEquals(5.00, (float) $ciPayload['tax_rate']);
        $this->assertEquals(90.00, (float) $ciPayload['tax']);
    }

    public function test_04_proforma_and_commercial_invoice_share_exact_financial_parity(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-PARITY-001',
            'subtotal' => 2964.00,
            'discount_amount' => 222.30,
            'tax_rate' => 5.00,
            'tax_amount' => 137.09,
            'shipping_cost' => 150.00,
            'total_amount' => 3028.79, // Net 2741.70 + 137.09 + 150 = 3028.79
            'document_snapshot' => DocumentHelper::captureSnapshotData(taxRate: 5.00, taxAmount: 137.09, subtotal: 2964.00, discount: 222.30),
        ]);

        $product = $this->createSampleProduct(49.40);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 60,
            'unit_price' => 49.40,
            'line_total' => 2964.00,
        ]);

        $piPayload = $this->piService->generateForOrder($order);
        $ciPayload = $this->ciService->generateForOrder($order);

        // Subtotal parity
        $this->assertEquals($piPayload['subtotal'], $ciPayload['subtotal']);
        $this->assertEquals(2964.00, $piPayload['subtotal']);

        // Discount parity
        $this->assertEquals($piPayload['discount'], $ciPayload['discount']);
        $this->assertEquals(222.30, $piPayload['discount']);

        // Net merchandise parity
        $this->assertEquals($piPayload['net_merchandise_value'], $ciPayload['net_merchandise_value']);
        $this->assertEquals(2741.70, $piPayload['net_merchandise_value']);

        // Tax rate and amount parity
        $this->assertEquals($piPayload['tax_rate'], $ciPayload['tax_rate']);
        $this->assertEquals(5.00, $piPayload['tax_rate']);
        $this->assertEquals($piPayload['tax'], $ciPayload['tax']);
        $this->assertEquals(137.09, $piPayload['tax']);
    }

    public function test_05_proforma_invoice_pricing_summary_renders_blade_view_accurately(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-BLADE-PI-001',
            'subtotal' => 2964.00,
            'discount_amount' => 222.30,
            'tax_rate' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 2741.70,
            'document_snapshot' => DocumentHelper::captureSnapshotData(taxRate: 0.00, taxAmount: 0.00, subtotal: 2000.00, discount: 200.00),
        ]);

        $product = $this->createSampleProduct(49.40);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 60,
            'unit_price' => 49.40,
            'line_total' => 2964.00,
        ]);

        $piPayload = $this->piService->generateForOrder($order);
        $html = View::make('pdf.proforma-invoice', ['doc' => $piPayload])->render();

        // Check required rows in redesigned pricing summary box
        $this->assertStringContainsString('Goods Value / Subtotal:', $html);
        $this->assertStringContainsString('$2,964.00', $html);
        $this->assertStringContainsString('Net Merchandise Value:', $html);
        $this->assertStringContainsString('$2,741.70', $html);
        $this->assertStringContainsString('Tax (0.00%):', $html);
        $this->assertStringContainsString('$0.00', $html);
        $this->assertStringContainsString('Shipping Charge:', $html);
        $this->assertStringContainsString('Excluded', $html);
        $this->assertStringContainsString('TOTAL PAYABLE AMOUNT:', $html);
        $this->assertStringContainsString('$2,741.70 USD', $html);
    }

    public function test_06_commercial_identity_freezes_at_first_document_issuance_not_order_creation(): void
    {
        // Step 1: Global state initially has Bank Alpha and 5% tax
        SystemSetting::set('company_name', 'AYAAN CLOTHING ORIGINAL', 'string', 'exporter');
        SystemSetting::set('office_address', 'Address 1, Dhaka', 'string', 'exporter');
        SystemSetting::set('office_address_formatted', 'Address 1, Dhaka', 'string', 'exporter');
        SystemSetting::set('bank_name', 'Bank Alpha', 'string', 'banking');
        SystemSetting::set('bank_account_number', '1111-2222-3333', 'string', 'banking');
        SystemSetting::set('tax_rate_percent', '5.00', 'float', 'financial');

        // Order is placed - captures ONLY financial tax snapshot (exporter & bank null)
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TIMING-001',
            'subtotal' => 1000.00,
            'discount_amount' => 100.00,
            'tax_rate' => 5.00,
            'tax_amount' => 45.00,
            'shipping_cost' => 0.00,
            'total_amount' => 945.00,
            'document_snapshot' => DocumentHelper::captureSnapshotData(
                currency: 'USD',
                freezeIdentity: false,
                subtotal: 1000.00,
                discount: 100.00,
                taxRate: 5.00,
                taxAmount: 45.00
            ),
        ]);

        $product = $this->createSampleProduct(50.00);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 20,
            'unit_price' => 50.00,
            'line_total' => 1000.00,
        ]);

        // Verify order snapshot does not yet have frozen exporter/bank
        $this->assertNull($order->document_snapshot['exporter'] ?? null);
        $this->assertNull($order->document_snapshot['bank'] ?? null);

        // Step 2: Admin updates Exporter address and Bank details to Bank Bravo BEFORE first PI
        SystemSetting::set('office_address', 'Address 2 Updated, Dhaka', 'string', 'exporter');
        SystemSetting::set('office_address_formatted', 'Address 2 Updated, Dhaka', 'string', 'exporter');
        SystemSetting::set('bank_name', 'Bank Bravo', 'string', 'banking');
        SystemSetting::set('bank_account_number', '4444-5555-6666', 'string', 'banking');

        // Step 3: First PI is generated for the order
        $piPayload = $this->piService->generateForOrder($order);

        // Verify PI received updated details (Bank Bravo and Address 2) and original 5% tax
        $this->assertEquals('Bank Bravo', $piPayload['bank_details']['bank_name']);
        $this->assertEquals('4444-5555-6666', $piPayload['bank_details']['account_number']);
        $this->assertEquals('Address 2 Updated, Dhaka', $piPayload['exporter']['address']);
        $this->assertEquals(5.00, (float) $piPayload['tax_rate']);
        $this->assertEquals(45.00, (float) $piPayload['tax']);

        // Verify order document_snapshot has now frozen Bank Bravo and Address 2
        $order->refresh();
        $this->assertNotNull($order->document_snapshot['bank'] ?? null);
        $this->assertEquals('Bank Bravo', $order->document_snapshot['bank']['bank_name']);
        $this->assertEquals('4444-5555-6666', $order->document_snapshot['bank']['account_number']);

        // Step 4: Admin alters global tax to 0% and updates bank to Bank Charlie
        SystemSetting::set('tax_rate_percent', '0.00', 'float', 'financial');
        SystemSetting::set('bank_name', 'Bank Charlie', 'string', 'banking');
        SystemSetting::set('bank_account_number', '7777-8888-9999', 'string', 'banking');
        SystemSetting::set('office_address', 'Address 3 Changed, Dhaka', 'string', 'exporter');
        SystemSetting::set('office_address_formatted', 'Address 3 Changed, Dhaka', 'string', 'exporter');

        // Step 5: Commercial Invoice (CI) is generated
        $ciPayload = $this->ciService->generateForOrder($order);

        // Verify CI uses the FROZEN Bank Bravo (from PI), not Bank Charlie!
        $this->assertEquals('Bank Bravo', $ciPayload['bank_details']['bank_name']);
        $this->assertEquals('4444-5555-6666', $ciPayload['bank_details']['account_number']);
        $this->assertEquals('Address 2 Updated, Dhaka', $ciPayload['exporter']['address']);

        // Verify CI still uses the original 5% tax, not the new 0%
        $this->assertEquals(5.00, (float) $ciPayload['tax_rate']);
        $this->assertEquals(45.00, (float) $ciPayload['tax']);

        // Verify 100% parity between PI and CI
        $this->assertEquals($piPayload['bank_details']['bank_name'], $ciPayload['bank_details']['bank_name']);
        $this->assertEquals($piPayload['bank_details']['account_number'], $ciPayload['bank_details']['account_number']);
        $this->assertEquals($piPayload['tax_rate'], $ciPayload['tax_rate']);
        $this->assertEquals($piPayload['tax'], $ciPayload['tax']);
        $this->assertEquals($piPayload['total_payable'], $ciPayload['total_payable']);
    }

    public function test_07_tax_rate_validation_prevents_negative_and_out_of_bounds_values(): void
    {
        $this->assertEquals(0.00, TaxCalculationService::validateTaxRate(0.00));
        $this->assertEquals(5.00, TaxCalculationService::validateTaxRate(5.00));
        $this->assertEquals(100.00, TaxCalculationService::validateTaxRate(100.00));

        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('Tax rate cannot be negative.');
        TaxCalculationService::validateTaxRate(-1.00);
    }

    public function test_08_tax_rate_validation_rejects_greater_than_100(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('Tax rate cannot exceed 100.00%.');
        TaxCalculationService::validateTaxRate(100.01);
    }

    public function test_09_legacy_order_with_null_tax_rate_preserves_tax_amount_and_neutral_label(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-LEGACY-NULL-RATE',
            'subtotal' => 1200.00,
            'discount_amount' => 0.00,
            'tax_rate' => null, // Explicitly NULL rate from historical legacy state
            'tax_amount' => 45.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1245.00,
            'document_snapshot' => null, // Legacy order with no initial snapshot
        ]);

        $product = $this->createSampleProduct(60.00);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 20,
            'unit_price' => 60.00,
            'line_total' => 1200.00,
        ]);

        $piPayload = $this->piService->generateForOrder($order);

        // Tax rate should remain null
        $this->assertNull($piPayload['tax_rate']);
        // Stored tax amount must be preserved exactly
        $this->assertEquals(45.00, (float) $piPayload['tax']);
        // Label rendered in blade should be 'Tax' without synthetic percentage
        $this->assertEquals('Tax', $piPayload['tax_label']);

        $html = View::make('pdf.proforma-invoice', ['doc' => $piPayload])->render();
        $this->assertStringContainsString('Tax:', $html);
        $this->assertStringNotContainsString('Tax (', $html);
        $this->assertStringContainsString('$45.00', $html);
        $this->assertStringContainsString('$1,245.00 USD', $html);
    }

    public function test_10_mandatory_numerical_cases_and_fractional_rates(): void
    {
        $subtotal = 2964.00;
        $discount = 222.30;
        $netMerchandise = 2741.70;

        // At 0.00%
        $calc0 = $this->taxService->calculate($subtotal, $discount, 0.00);
        $this->assertEquals(0.00, $calc0['rate_percent']);
        $this->assertEquals($netMerchandise, $calc0['net_merchandise_value']);
        $this->assertEquals(0.00, $calc0['tax_amount']);
        $this->assertEquals(2741.70, round($calc0['net_merchandise_value'] + $calc0['tax_amount'], 2));

        // At 5.00%
        $calc5 = $this->taxService->calculate($subtotal, $discount, 5.00);
        $this->assertEquals(5.00, $calc5['rate_percent']);
        $this->assertEquals($netMerchandise, $calc5['net_merchandise_value']);
        $this->assertEquals(137.09, $calc5['tax_amount']); // 2741.70 * 0.05 = 137.085 -> 137.09
        $this->assertEquals(2878.79, round($calc5['net_merchandise_value'] + $calc5['tax_amount'], 2));

        // At valid fractional rate: 7.25%
        $calc725 = $this->taxService->calculate($subtotal, $discount, 7.25);
        $this->assertEquals(7.25, $calc725['rate_percent']);
        $this->assertEquals($netMerchandise, $calc725['net_merchandise_value']);
        $this->assertEquals(198.77, $calc725['tax_amount']); // 2741.70 * 0.0725 = 198.77325 -> 198.77
        $this->assertEquals(2940.47, round($calc725['net_merchandise_value'] + $calc725['tax_amount'], 2));
    }

    /**
     * CORRECTION A: Comprehensive regression verification for the 6 historical tax rate cases
     * across both Proforma Invoice and Commercial Invoice Blade rendering and service generation.
     */
    public function test_11_six_historical_and_legacy_tax_rate_matrix_cases(): void
    {
        $ciService = app(\App\Services\Documents\CommercialInvoiceService::class);

        // Case 1: 5% known historical order -> label Tax (5.00%), amount preserved
        $order1 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TAX-CASE-1',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_rate' => 5.00,
            'tax_amount' => 50.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1050.00,
        ]);
        $piPayload1 = $this->piService->generateForOrder($order1);
        $this->assertEquals(5.00, $piPayload1['tax_rate']);
        $this->assertEquals(50.00, (float) $piPayload1['tax']);
        $this->assertEquals('Tax (5.00%)', $piPayload1['tax_label']);
        $htmlPi1 = View::make('pdf.proforma-invoice', ['doc' => $piPayload1])->render();
        $this->assertStringContainsString('Tax (5.00%):', $htmlPi1);
        $this->assertStringContainsString('$50.00', $htmlPi1);
        $ciPayload1 = $ciService->generateForOrder($order1);
        $htmlCi1 = View::make('pdf.commercial-invoice', ['doc' => $ciPayload1])->render();
        $this->assertStringContainsString('Tax (5.00%):', $htmlCi1);

        // Case 2: 0% known historical order -> label Tax (0.00%), amount = 0
        $order2 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TAX-CASE-2',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_rate' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1000.00,
        ]);
        $piPayload2 = $this->piService->generateForOrder($order2);
        $this->assertEquals(0.00, $piPayload2['tax_rate']);
        $this->assertEquals(0.00, (float) $piPayload2['tax']);
        $this->assertEquals('Tax (0.00%)', $piPayload2['tax_label']);
        $htmlPi2 = View::make('pdf.proforma-invoice', ['doc' => $piPayload2])->render();
        $this->assertStringContainsString('Tax (0.00%):', $htmlPi2);
        $this->assertStringContainsString('$0.00', $htmlPi2);

        // Case 3: Positive tax with unknown rate (NULL) -> label Tax:, amount preserved, NOT 5% inferred
        $order3 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TAX-CASE-3',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_rate' => null,
            'tax_amount' => 38.50,
            'shipping_cost' => 0.00,
            'total_amount' => 1038.50,
        ]);
        $piPayload3 = $this->piService->generateForOrder($order3);
        $this->assertNull($piPayload3['tax_rate']);
        $this->assertEquals(38.50, (float) $piPayload3['tax']);
        $this->assertEquals('Tax', $piPayload3['tax_label']);
        $htmlPi3 = View::make('pdf.proforma-invoice', ['doc' => $piPayload3])->render();
        $this->assertStringContainsString('Tax:', $htmlPi3);
        $this->assertStringNotContainsString('Tax (5.00%):', $htmlPi3);
        $this->assertStringNotContainsString('Tax (', $htmlPi3);
        $this->assertStringContainsString('$38.50', $htmlPi3);
        $ciPayload3 = $ciService->generateForOrder($order3);
        $htmlCi3 = View::make('pdf.commercial-invoice', ['doc' => $ciPayload3])->render();
        $this->assertStringContainsString('Tax:', $htmlCi3);
        $this->assertStringNotContainsString('Tax (5.00%):', $htmlCi3);

        // Case 4: Zero tax with unknown rate (NULL) -> label Tax:, amount = 0
        $order4 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TAX-CASE-4',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_rate' => null,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1000.00,
        ]);
        $piPayload4 = $this->piService->generateForOrder($order4);
        $this->assertNull($piPayload4['tax_rate']);
        $this->assertEquals(0.00, (float) $piPayload4['tax']);
        $this->assertEquals('Tax', $piPayload4['tax_label']);
        $htmlPi4 = View::make('pdf.proforma-invoice', ['doc' => $piPayload4])->render();
        $this->assertStringContainsString('Tax:', $htmlPi4);
        $this->assertStringNotContainsString('Tax (', $htmlPi4);

        // Case 5: Missing legacy tax metadata -> graceful handling in direct Blade render
        $rawDocWithoutTaxMeta = [
            'doc_number' => 'PI-RAW-LEGACY',
            'financials' => [
                'subtotal' => 500.00,
                'discount_amount' => 0.00,
                'tax_amount' => 25.00, // positive tax without rate or label keys
                'total_payable' => 525.00,
            ],
        ];
        $htmlRawPi = View::make('pdf.proforma-invoice', ['doc' => $rawDocWithoutTaxMeta])->render();
        $this->assertStringContainsString('Tax:', $htmlRawPi);
        $this->assertStringNotContainsString('5.00%', $htmlRawPi);
        $htmlRawCi = View::make('pdf.commercial-invoice', ['doc' => $rawDocWithoutTaxMeta])->render();
        $this->assertStringContainsString('Tax:', $htmlRawCi);
        $this->assertStringNotContainsString('5.00%', $htmlRawCi);

        // Case 6: New order with explicit 0% rate -> label Tax (0.00%)
        SystemSetting::set('default_tax_percentage', '0.00');
        $order6 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TAX-CASE-6',
            'subtotal' => 2500.00,
            'discount_amount' => 0.00,
            'tax_rate' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 2500.00,
        ]);
        $piPayload6 = $this->piService->generateForOrder($order6);
        $this->assertEquals(0.00, $piPayload6['tax_rate']);
        $this->assertEquals('Tax (0.00%)', $piPayload6['tax_label']);
        $htmlPi6 = View::make('pdf.proforma-invoice', ['doc' => $piPayload6])->render();
        $this->assertStringContainsString('Tax (0.00%):', $htmlPi6);
    }

    /**
     * Requirement 04 + 21: Disabling tax engine applies 0.00% tax to new orders while preserving configured rate.
     */
    public function test_11_disabling_tax_engine_applies_zero_tax_to_new_orders_while_preserving_configured_rate(): void
    {
        // 1. Configure tax rate to 7.50% and explicitly enable it
        SystemSetting::set('tax_rate_percent', '7.50', 'float', 'financial');
        SystemSetting::set('tax_is_enabled', true, 'boolean', 'financial');

        $this->assertTrue($this->taxService->isTaxEnabled());
        $this->assertEquals(7.50, $this->taxService->getConfiguredTaxRate());
        $this->assertEquals(7.50, $this->taxService->getEffectiveTaxRate());

        // 2. Create historical order under active 7.50% tax
        $calcService = app(OrderCalculationService::class);
        $product = $this->createSampleProduct(100.00);
        $cart = [
            ['product_id' => $product->id, 'quantity' => 10, 'unit_price' => 100.00],
        ];
        $historicalCalc = $calcService->calculateTotals($cart, ['coupon_discount' => 0.00]);
        $this->assertEquals(75.00, $historicalCalc['tax_amount']); // 1000 * 0.075 = 75.00

        $historicalOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-TAX-HIST-75',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_rate' => 7.50,
            'tax_amount' => 75.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1075.00,
            'document_snapshot' => DocumentHelper::captureSnapshotData(taxRate: 7.50, taxAmount: 75.00, subtotal: 1000.00, discount: 0.00),
        ]);

        // 3. Admin disables tax engine
        SystemSetting::set('tax_is_enabled', false, 'boolean', 'financial');

        // Configured rate is preserved!
        $this->assertFalse($this->taxService->isTaxEnabled());
        $this->assertEquals(7.50, $this->taxService->getConfiguredTaxRate());
        // Effective rate drops to 0.00%
        $this->assertEquals(0.00, $this->taxService->getEffectiveTaxRate());

        // 4. New order calculation receives 0.00% tax
        $newCalc = $calcService->calculateTotals($cart, ['coupon_discount' => 0.00]);
        $this->assertEquals(0.00, $newCalc['tax_rate']);
        $this->assertEquals(0.00, $newCalc['tax_amount']);
        $this->assertEquals(1000.00, $newCalc['total_amount']);

        // 5. Historical order remains untouched with 7.50% tax
        $freshHistorical = Order::find($historicalOrder->id);
        $this->assertEquals(7.50, (float) $freshHistorical->tax_rate);
        $this->assertEquals(75.00, (float) $freshHistorical->tax_amount);
        $this->assertEquals(7.50, (float) ($freshHistorical->document_snapshot['tax']['rate_percent'] ?? 0));

        // 6. Admin re-enables tax: configured rate immediately restores
        SystemSetting::set('tax_is_enabled', true, 'boolean', 'financial');
        $this->assertTrue($this->taxService->isTaxEnabled());
        $this->assertEquals(7.50, $this->taxService->getEffectiveTaxRate());
    }
}

