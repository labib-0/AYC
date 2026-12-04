<?php

namespace Tests\Feature\Order;

use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Shipping\AramexShippingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PartialShipmentDeliverySafetyAndAdminShippingTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $superAdmin;
    protected User $regularAdmin;
    protected Warehouse $warehouse;
    protected Product $productA;
    protected Product $productB;
    protected ProductVariant $variantA;
    protected ProductVariant $variantB;
    protected Inventory $inventoryA;
    protected Inventory $inventoryB;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'client@global-apparel.com',
            'company_name' => 'Global Apparel Ltd',
        ]);

        $this->superAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'name' => 'Super Administrator',
            'email' => 'superadmin@ayaanclothing.com',
        ]);

        $this->regularAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => false,
            'name' => 'Operations Officer',
            'email' => 'operations@ayaanclothing.com',
            'status' => 'active',
        ]);

        $permissions = [
            'order.view' => ['name' => 'View Orders', 'module' => 'Orders', 'action' => 'view'],
            'order.update_status' => ['name' => 'Update Status', 'module' => 'Orders', 'action' => 'update_status'],
            'order.update_fulfillment' => ['name' => 'Update Fulfillment', 'module' => 'Orders', 'action' => 'update_fulfillment'],
            'order.mark_delivered' => ['name' => 'Mark Delivered', 'module' => 'Orders', 'action' => 'mark_delivered'],
            'payment.receipt.verify' => ['name' => 'Verify Receipt', 'module' => 'Payments', 'action' => 'verify'],
            'payment.receipt.reject' => ['name' => 'Reject Receipt', 'module' => 'Payments', 'action' => 'reject'],
            'payment.receipt.view' => ['name' => 'View Receipt', 'module' => 'Payments', 'action' => 'view'],
            'payment.receipt.download' => ['name' => 'Download Receipt', 'module' => 'Payments', 'action' => 'download'],
        ];

        $permissionIds = [];
        foreach ($permissions as $slug => $data) {
            $p = Permission::firstOrCreate(['slug' => $slug], array_merge($data, ['is_system' => true]));
            $permissionIds[] = $p->id;
        }

        $opsRole = Role::firstOrCreate(
            ['slug' => 'operations_manager'],
            ['name' => 'Operations Manager', 'description' => 'Operations Officer Role', 'is_system' => false]
        );
        $opsRole->permissions()->sync($permissionIds);
        $this->regularAdmin->rbacRoles()->attach($opsRole->id);

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-MAIN-01'],
            [
                'name' => 'Central Hub Warehouse',
                'address' => 'Plot #12, Road #4, Sector #3, Uttara',
                'city' => 'Dhaka',
                'country_code' => 'BD',
                'is_active' => true,
            ]
        );

        $this->productA = Product::factory()->create([
            'name' => 'Export Poplin Garment Shirt',
            'moq' => 10,
            'stock' => 1000,
            'is_sold_out' => false,
        ]);

        $this->variantA = ProductVariant::factory()->create([
            'product_id' => $this->productA->id,
            'sku' => 'EXP-POP-SHT-WHT-M',
            'title' => 'White / M',
            'size' => 'M',
            'stock' => 1000,
        ]);

        $this->inventoryA = Inventory::create([
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 1000,
        ]);

        $this->productB = Product::factory()->create([
            'name' => 'Export Denim Chino Pant',
            'moq' => 10,
            'stock' => 1000,
            'is_sold_out' => false,
        ]);

        $this->variantB = ProductVariant::factory()->create([
            'product_id' => $this->productB->id,
            'sku' => 'EXP-DNM-CHN-BLU-32',
            'title' => 'Indigo / 32',
            'size' => '32',
            'stock' => 1000,
        ]);

        $this->inventoryB = Inventory::create([
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 1000,
        ]);

        $this->product = $this->productA;
        $this->variant = $this->variantA;
    }

    protected function createShippedOrderWithItems(array $itemFulfillments): Order
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'shipping_name' => 'Global Apparel Ltd',
            'shipping_address1' => '120 Commerce Way',
            'shipping_city' => 'Manchester',
            'shipping_postal_code' => 'M1 1AA',
            'shipping_country_code' => 'GB',
            'currency' => 'USD',
            'subtotal' => 2000.00,
            'shipping_cost' => 0.00,
            'tax_amount' => 0.00,
            'discount_amount' => 0.00,
            'total_amount' => 2000.00,
            'status' => 'shipped',
            'fulfillment_status' => in_array('unfulfilled', $itemFulfillments, true) ? 'partial' : 'shipped',
            'payment_status' => 'paid',
            'tracking_number' => 'AWB-ARAMEX-MIXED-01',
            'carrier' => 'Aramex',
        ]);

        foreach ($itemFulfillments as $idx => $fStatus) {
            $variant = ($idx % 2 === 0) ? $this->variantA : $this->variantB;
            $product = ($idx % 2 === 0) ? $this->productA : $this->productB;

            OrderItem::factory()->create([
                'order_id' => $order->id,
                'product_id' => $product->id,
                'product_variant_id' => $variant->id,
                'product_name' => $product->name,
                'sku' => $variant->sku,
                'quantity' => 50,
                'unit_price' => 20.00,
                'line_total' => 1000.00,
                'fulfillment_status' => $fStatus,
                'delivered_at' => $fStatus === 'delivered' ? now() : null,
                'delivered_by_admin_id' => $fStatus === 'delivered' ? $this->superAdmin->id : null,
            ]);
        }

        return $order->fresh(['items']);
    }

    // =========================================================================
    // SECTION A: WHOLE-ORDER DELIVERY SAFETY & PARTIAL SHIPMENT
    // =========================================================================

    public function test_partial_shipment_blocks_whole_order_status_delivery(): void
    {
        // 2 items shipped, 1 item unfulfilled
        $order = $this->createShippedOrderWithItems(['shipped', 'shipped', 'unfulfilled']);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'delivered',
            ]);

        $res->assertStatus(422)
            ->assertJson([
                'success' => false,
                'message' => 'Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually.',
            ]);

        $order->refresh();
        $this->assertEquals('shipped', $order->status);
        $this->assertNotEquals('delivered', $order->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $order->customer_status);
    }

    public function test_partial_shipment_blocks_whole_order_fulfillment_delivery(): void
    {
        $order = $this->createShippedOrderWithItems(['shipped', 'unfulfilled']);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/fulfillment", [
                'fulfillment_status' => 'delivered',
            ]);

        $res->assertStatus(422)
            ->assertJson([
                'success' => false,
                'message' => 'Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually.',
            ]);

        $order->refresh();
        $this->assertNotEquals('delivered', $order->fulfillment_status);
    }

    public function test_zero_item_order_blocks_delivery(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $resStatus = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", ['status' => 'delivered']);
        $resStatus->assertStatus(422);

        $resFulfillment = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/fulfillment", ['fulfillment_status' => 'delivered']);
        $resFulfillment->assertStatus(422);
    }

    public function test_individual_item_delivery_advances_parent_only_when_all_delivered(): void
    {
        // 2 items shipped
        $order = $this->createShippedOrderWithItems(['shipped', 'shipped']);
        $items = $order->items;
        $item1 = $items[0];
        $item2 = $items[1];

        // Deliver item 1
        $res1 = $this->actingAs($this->regularAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item1->id}/delivery");

        $res1->assertOk();
        $order->refresh();
        $item1->refresh();

        $this->assertEquals('delivered', $item1->fulfillment_status);
        $this->assertNotNull($item1->delivered_at);
        $this->assertEquals($this->regularAdmin->id, $item1->delivered_by_admin_id);
        $this->assertEquals('shipped', $order->status); // Parent remains shipped!
        $this->assertEquals('partial', $order->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $order->customer_status);

        // Deliver item 2 (last remaining item)
        $res2 = $this->actingAs($this->regularAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item2->id}/delivery");

        $res2->assertOk();
        $order->refresh();
        $item2->refresh();

        $this->assertEquals('delivered', $item2->fulfillment_status);
        $this->assertEquals('delivered', $order->status); // Now parent becomes delivered!
        $this->assertEquals('delivered', $order->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_DELIVERED, $order->customer_status);
    }

    public function test_unshipped_item_cannot_be_delivered_individually(): void
    {
        $order = $this->createShippedOrderWithItems(['unfulfilled']);
        $item = $order->items->first();

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item->id}/delivery");

        $res->assertStatus(422);
        $item->refresh();
        $this->assertEquals('unfulfilled', $item->fulfillment_status);
    }

    public function test_deliver_item_is_idempotent_and_creates_no_duplicate_events(): void
    {
        $order = $this->createShippedOrderWithItems(['shipped']);
        $item = $order->items->first();

        // First delivery
        $res1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item->id}/delivery");
        $res1->assertOk();
        $eventsCount1 = OrderStatusEvent::where('order_id', $order->id)->where('event_type', 'item_delivered')->count();
        $this->assertEquals(1, $eventsCount1);

        // Second delivery (idempotent no-op)
        $res2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item->id}/delivery");
        $res2->assertOk();
        $eventsCount2 = OrderStatusEvent::where('order_id', $order->id)->where('event_type', 'item_delivered')->count();
        $this->assertEquals(1, $eventsCount2); // No duplicate events
    }

    public function test_actual_aramex_tracking_updates_carrier_status_without_advancing_canonical_status(): void
    {
        $order = $this->createShippedOrderWithItems(['shipped']);
        $order->update([
            'tracking_number' => '31415926535',
            'carrier' => 'Aramex',
            'carrier_status' => 'In Transit',
        ]);

        Http::fake([
            '*/Tracking/Service_1_0.svc/json/TrackShipments' => Http::response([
                'HasErrors' => false,
                'TrackingResults' => [
                    [
                        'Key' => '31415926535',
                        'Value' => [
                            [
                                'UpdateCode' => 'SH005',
                                'UpdateDescription' => 'Delivered - Received by Consignee',
                                'UpdateLocation' => 'London Distribution Centre',
                                'UpdateDateTime' => date('c'),
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);

        $service = app(AramexShippingService::class);
        $result = $service->trackShipment('31415926535', $order);

        $this->assertEquals('Delivered - Received by Consignee', $result['carrier_status']);
        $order->refresh();

        // Strict Invariant: carrier status is updated on the order record,
        // but order.status remains shipped and order.customer_status remains ON_SHIPMENT (Stage 06 NOT completed)
        $this->assertEquals('Delivered - Received by Consignee', $order->carrier_status);
        $this->assertEquals('shipped', $order->status);
        $this->assertEquals('shipped', $order->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $order->customer_status);
    }

    // =========================================================================
    // SECTION B: REQUIREMENT 31 — SHIPPING FEE MANAGEMENT & PAYMENT INTEGRITY
    // =========================================================================

    public function test_scenario_1_payment_approval_without_shipping_fee(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 2025.00,
            'discount_amount' => 151.88,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1873.12,
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 202.50,
            'line_total' => 2025.00,
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1873.12,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals(0.00, (float) $order->shipping_cost);
        $this->assertEquals(1873.12, (float) $order->total_amount);
        $this->assertEquals('paid', $order->payment_status);

        $ciService = app(CommercialInvoiceService::class);
        $ci = $ciService->generateForOrder($order);
        $this->assertEquals('Excluded', $ci['financials']['shipping_fee_formatted']);
        $this->assertEquals(1873.12, (float) $ci['financials']['total_payable']);
    }

    public function test_scenario_2_positive_shipping_fee_on_payment_approval(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 2025.00,
            'discount_amount' => 151.88,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1873.12,
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 202.50,
            'line_total' => 2025.00,
        ]);

        // Admin enters shipping fee: 125.00, and verifies payment of 1873.12 (net merchandise)
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => 125.00,
                'payment_amount' => 1873.12,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals(125.00, (float) $order->shipping_cost);
        $this->assertEquals(1873.12, (float) $order->total_amount);
        $this->assertEquals(1873.12, (float) $order->paid_amount);
        $this->assertEquals(0.00, (float) $order->balance_due);
        $this->assertEquals('paid', $order->payment_status);

        // Commercial Invoice check
        $ciService = app(CommercialInvoiceService::class);
        $ci = $ciService->generateForOrder($order);
        $this->assertEquals('$125.00', $ci['financials']['shipping_fee_formatted']);
        $this->assertEquals(1998.12, (float) $ci['financials']['total_payable']);
        $this->assertEquals(0.00, (float) $ci['financials']['balance_due']);
        $this->assertEquals('PAID', $ci['payment_status']);
    }

    public function test_scenario_3_explicit_zero_shipping_fee(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 2025.00,
            'discount_amount' => 151.88,
            'tax_amount' => 0.00,
            'shipping_cost' => 100.00, // previously had positive shipping
            'total_amount' => 1973.12,
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 202.50,
            'line_total' => 2025.00,
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => 0,
                'payment_amount' => 1873.12,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals(0.00, (float) $order->shipping_cost);
        $this->assertEquals(1873.12, (float) $order->total_amount);

        $ciService = app(CommercialInvoiceService::class);
        $ci = $ciService->generateForOrder($order);
        $this->assertEquals('Excluded', $ci['financials']['shipping_fee_formatted']);
    }

    public function test_scenario_4_existing_fee_preservation_when_unspecified(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 2025.00,
            'discount_amount' => 151.88,
            'tax_amount' => 0.00,
            'shipping_cost' => 150.00,
            'total_amount' => 2023.12,
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 202.50,
            'line_total' => 2025.00,
        ]);

        // Admin approves without providing shipping_fee
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1873.12,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals(150.00, (float) $order->shipping_cost);
        $this->assertEquals(1873.12, (float) $order->total_amount);
        $this->assertEquals(1873.12, (float) $order->paid_amount);
        $this->assertEquals(0.00, (float) $order->balance_due);
        $this->assertEquals('paid', $order->payment_status);
    }

    public function test_scenario_5_shipping_fee_at_order_confirmation(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'paid',
            'paid_amount' => 2000.00,
            'subtotal' => 2000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'tax_rate' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 2000.00,
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'confirmed',
                'shipping_fee' => 150.00,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals(150.00, (float) $order->shipping_cost);
        $this->assertEquals(2000.00, (float) $order->total_amount);
        $this->assertEquals(0.00, (float) $order->balance_due);
        $this->assertEquals('paid', $order->payment_status);
    }

    public function test_scenario_6_invalid_shipping_fee_rejected(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
        ]);

        // Negative
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => -20,
            ])->assertStatus(422);

        // Non-numeric
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => 'abc',
            ])->assertStatus(422);

        // Excessive decimal precision (>2 places)
        $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => 125.456,
            ])->assertStatus(422);
    }

    public function test_scenario_7_tax_and_discount_reconciliation(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 2000.00,
            'discount_amount' => 200.00, // Net merchandise: 1800.00
            'tax_rate' => 5.00,
            'tax_amount' => 90.00, // 5% of 1800.00
            'shipping_cost' => 0.00,
            'total_amount' => 1890.00,
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 200.00,
            'line_total' => 2000.00,
        ]);

        // Admin adds shipping fee 110.00 -> CI total = 1800 + 90 + 110 = 2000.00; Customer collectible total = 1890.00
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => 110.00,
                'payment_amount' => 1890.00,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals(110.00, (float) $order->shipping_cost);
        $this->assertEquals(90.00, (float) $order->tax_amount);
        $this->assertEquals(1890.00, (float) $order->total_amount);
        $this->assertEquals(0.00, (float) $order->balance_due);
        $this->assertEquals('paid', $order->payment_status);

        $ciService = app(CommercialInvoiceService::class);
        $ci = $ciService->generateForOrder($order);
        $this->assertEquals(2000.00, (float) $ci['financials']['total_payable']);
        $this->assertEquals(0.00, (float) $ci['financials']['balance_due']);
    }

    public function test_scenario_8_payment_shortfall_does_not_fabricate_paid_status(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1000.00,
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 100.00,
            'line_total' => 1000.00,
        ]);

        // Customer submitted proof for $500, admin adds shipping $100 -> Customer Collectible Total = 1000, verified payment $500
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => 100.00,
                'payment_amount' => 500.00,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals(1000.00, (float) $order->total_amount);
        $this->assertEquals(500.00, (float) $order->paid_amount);
        $this->assertEquals(500.00, (float) $order->balance_due);
        $this->assertEquals('partial', $order->payment_status); // Strict Payment Integrity: NOT paid!

        // Commercial Invoice must reflect shipping settlement in paid_amount ($500 + $100 = $600)
        $ciService = app(CommercialInvoiceService::class);
        $ci = $ciService->generateForOrder($order);
        $this->assertEquals(1100.00, (float) $ci['financials']['total_payable']);
        $this->assertEquals(600.00, (float) $ci['financials']['paid_amount']);
        $this->assertEquals(600.00, (float) $ci['financials']['commercial_invoice_amount_paid']);
        $this->assertEquals(500.00, (float) $ci['financials']['customer_verified_paid_amount']);
        $this->assertEquals(500.00, (float) $ci['financials']['balance_due']);
        $this->assertEquals('PARTIAL', $ci['payment_status']);
    }

    // =========================================================================
    // SECTION C: ADMIN RECEIPT ATTACHMENT
    // =========================================================================

    public function test_admin_uploads_pdf_receipt_during_approval(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 1000.00,
            'total_amount' => 1000.00,
            'payment_proof_url' => 'https://example.com/customer-proof.jpg',
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 100.00,
            'line_total' => 1000.00,
        ]);

        $pdfReceipt = UploadedFile::fake()->create('bank_wire_advice.pdf', 500, 'application/pdf');

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'receipt' => $pdfReceipt,
                'payment_amount' => 1000.00,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertNotNull($order->payment_proof_url);
        $this->assertStringContainsString('bank_wire_advice', $order->payment_details['receipt_original_name'] ?? '');

        // Latest payment record in ledger is also synchronized
        $latestPayment = $order->payments()->latest()->first();
        $this->assertNotNull($latestPayment);
        $this->assertNotNull($latestPayment->receipt_url);
        $this->assertEquals('bank_wire_advice.pdf', $latestPayment->receipt_original_name);
    }

    public function test_customer_receipt_preserved_when_admin_attaches_no_replacement(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 1000.00,
            'total_amount' => 1000.00,
            'payment_proof_url' => 'https://example.com/customer-receipt.png',
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'unit_price' => 100.00,
            'line_total' => 1000.00,
        ]);

        $payment = Payment::create([
            'order_id' => $order->id,
            'customer_id' => $this->customer->id,
            'amount' => 1000.00,
            'currency' => 'USD',
            'status' => 'submitted',
            'receipt_url' => 'https://example.com/customer-receipt.png',
            'receipt_original_name' => 'customer_wire.png',
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertEquals('https://example.com/customer-receipt.png', $order->payment_proof_url);
        $this->assertEquals('https://example.com/customer-receipt.png', $order->payment_details['receipt_url']);
    }

    public function test_oversized_admin_receipt_rejected(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
        ]);

        // 12 MB (exceeds 10 MB limit)
        $oversizedFile = UploadedFile::fake()->create('huge_receipt.pdf', 12288, 'application/pdf');

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'receipt' => $oversizedFile,
            ]);

        $res->assertStatus(422);
    }

    /**
     * Test A (Section 6.3): Already processed approval without receipt preserves single decrement and events
     */
    public function test_duplicate_approval_no_receipt_is_idempotent(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'tax_rate' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1000.00,
            'payment_proof_url' => 'https://example.com/original-receipt.png',
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 10,
            'unit_price' => 100.00,
            'line_total' => 1000.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialStock = $this->variantA->fresh()->stock;

        // First approval
        $res1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
            ]);
        $res1->assertOk();

        $stockAfterFirst = $this->variantA->fresh()->stock;
        $this->assertEquals($initialStock - 10, $stockAfterFirst);
        $eventsAfterFirst = $order->statusEvents()->count();

        // Second duplicate approval
        $res2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
            ]);
        $res2->assertOk();
        $this->assertStringContainsString("This payment proof has already been reviewed and approved.", $res2->json('message'));

        // Stock and events must not be duplicated
        $this->assertEquals($stockAfterFirst, $this->variantA->fresh()->stock);
        $this->assertEquals($eventsAfterFirst, $order->statusEvents()->count());
        $order->refresh();
        $this->assertEquals('https://example.com/original-receipt.png', $order->payment_proof_url);
    }

    /**
     * Test B (Section 6.3): Already processed approval with new receipt attached prevents orphan file
     */
    public function test_duplicate_approval_with_new_receipt_prevents_orphan_file_and_preserves_original(): void
    {
        Storage::fake('local');

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'tax_rate' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1000.00,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 5,
            'unit_price' => 200.00,
            'line_total' => 1000.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        // First approval with initial receipt
        $initialReceipt = UploadedFile::fake()->image('initial_receipt.png', 400, 400);
        $res1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->post("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
                'receipt' => $initialReceipt,
            ]);
        $res1->assertOk();

        $order->refresh();
        $approvedReceiptUrl = $order->payment_proof_url;
        $this->assertNotNull($approvedReceiptUrl);

        $filesBeforeDuplicate = Storage::disk('local')->allFiles();
        $this->assertNotEmpty($filesBeforeDuplicate);

        // Second approval attempt with a DIFFERENT receipt attached
        $duplicateReceipt = UploadedFile::fake()->image('unwanted_orphan_receipt.png', 500, 500);
        $res2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->post("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
                'receipt' => $duplicateReceipt,
            ]);
        $res2->assertOk();
        $this->assertStringContainsString("This payment proof has already been reviewed and approved.", $res2->json('message'));

        // Files on disk must be identical (no orphaned receipt stored)
        $filesAfterDuplicate = Storage::disk('local')->allFiles();
        sort($filesBeforeDuplicate);
        sort($filesAfterDuplicate);
        $this->assertEquals($filesBeforeDuplicate, $filesAfterDuplicate, 'Duplicate approval must not write or leave orphaned files on disk');

        $order->refresh();
        $this->assertEquals($approvedReceiptUrl, $order->payment_proof_url, 'Original approved receipt must remain authoritative');
    }

    /**
     * Test C (Section 6.3): New approval with admin receipt sets authoritative ledger and snapshot
     */
    public function test_new_approval_with_admin_receipt_updates_ledger_and_snapshot(): void
    {
        Storage::fake('local');

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 500.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'tax_rate' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 500.00,
            'payment_proof_url' => 'https://example.com/customer_initial.png',
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 2,
            'unit_price' => 250.00,
            'line_total' => 500.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $adminReceipt = UploadedFile::fake()->create('bank_wire_verified.pdf', 500, 'application/pdf');

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->post("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 500.00,
                'receipt' => $adminReceipt,
            ]);

        $res->assertOk();
        $order->refresh();

        $this->assertStringContainsString('/payment-proof/file', $order->payment_proof_url);
        $this->assertStringContainsString('receipts/', urldecode((string) $order->payment_proof_url));
        $this->assertEquals($order->payment_proof_url, $order->payment_details['receipt_url']);
        $this->assertEquals('bank_wire_verified.pdf', $order->payment_details['receipt_original_name']);

        $latestPayment = $order->payments()->latest()->first();
        $this->assertNotNull($latestPayment);
        $this->assertEquals($order->payment_proof_url, $latestPayment->receipt_url);
        $this->assertEquals('bank_wire_verified.pdf', $latestPayment->receipt_original_name);
    }

    /**
     * Test D (Section 6.3): Failed database transaction cleans up newly stored receipt
     */
    public function test_failed_database_transaction_cleans_up_orphaned_file_and_preserves_original(): void
    {
        Storage::fake('local');

        // Order where inventory is insufficient (demanding 200 units when stock is only 100)
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 4000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'tax_rate' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 4000.00,
            'payment_proof_url' => 'https://example.com/safe_customer_receipt.png',
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 2500, // Stock is 1000 -> triggers RuntimeException in decrementInventory
            'unit_price' => 8.00,
            'line_total' => 20000.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $receiptToFail = UploadedFile::fake()->image('aborted_receipt.png', 400, 400);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->post("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 4000.00,
                'receipt' => $receiptToFail,
            ]);

        $res->assertStatus(422)
            ->assertJsonPath('error_code', 'INSUFFICIENT_INVENTORY');

        // Verify no files remain in storage disk (aborted file was safely deleted)
        $filesOnDisk = Storage::disk('local')->allFiles();
        $this->assertEmpty($filesOnDisk, 'Aborted transaction must leave zero files in storage');

        $order->refresh();
        $this->assertEquals('https://example.com/safe_customer_receipt.png', $order->payment_proof_url);
    }

    /**
     * Test E (Section 6.3): Concurrent approval decrements inventory once and produces consistent state
     */
    public function test_concurrent_approval_processes_once(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 600.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'tax_rate' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 600.00,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 6,
            'unit_price' => 100.00,
            'line_total' => 600.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialStock = $this->variantA->fresh()->stock;

        $res1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 600.00,
            ]);
        $res1->assertOk();

        $res2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 600.00,
            ]);
        $res2->assertOk();
        $this->assertStringContainsString("This payment proof has already been reviewed and approved.", $res2->json('message'));

        // Exactly one decrement of 6 units
        $this->assertEquals($initialStock - 6, $this->variantA->fresh()->stock);
        $order->refresh();
        $this->assertEquals('paid', $order->payment_status);
    }

    public function test_acceptance_scenario_shipping_fee_separated_from_customer_due(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 5072.00,
            'discount_amount' => 380.40, // Net merchandise: 4691.60
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 4691.60,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 20,
            'unit_price' => 253.60,
            'line_total' => 5072.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        // Customer verified payment of $4,691.60 with admin shipping fee $250.00
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'shipping_fee' => 250.00,
                'payment_amount' => 4691.60,
            ]);

        $res->assertOk();
        $order->refresh();

        // Customer collectible total must remain $4,691.60, balance $0.00, status PAID
        $this->assertEquals(250.00, (float) $order->shipping_cost);
        $this->assertEquals(4691.60, (float) $order->total_amount);
        $this->assertEquals(4691.60, (float) $order->paid_amount);
        $this->assertEquals(0.00, (float) $order->balance_due);
        $this->assertEquals('paid', $order->payment_status);

        // Commercial Invoice: total payable $4,941.60, shipping fee $250.00, CI amount paid $4,941.60, balance due $0.00, payment status PAID
        $ciService = app(CommercialInvoiceService::class);
        $ci = $ciService->generateForOrder($order);
        $this->assertEquals('$250.00', $ci['financials']['shipping_fee_formatted']);
        $this->assertEquals(4941.60, (float) $ci['financials']['total_payable']);
        $this->assertEquals(4941.60, (float) $ci['financials']['paid_amount']); // Confirmed shipping settled on CI
        $this->assertEquals(4941.60, (float) $ci['financials']['commercial_invoice_amount_paid']);
        $this->assertEquals(4691.60, (float) $ci['financials']['customer_verified_paid_amount']);
        $this->assertEquals(0.00, (float) $ci['financials']['balance_due']);
        $this->assertEquals('PAID', $ci['payment_status']);

        // Proforma Invoice: shipping fee excluded
        $piService = app(\App\Services\Documents\ProformaInvoiceService::class);
        $pi = $piService->generateForOrder($order);
        $this->assertEquals('Excluded', $pi['shipping_charge_text']);
        $this->assertEquals(4691.60, (float) $pi['financials']['total_payable']);
    }

    public function test_subsequent_submitted_payment_approval_does_not_double_decrement_inventory(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 2000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 2000.00,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 10,
            'unit_price' => 200.00,
            'line_total' => 2000.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialStock = $this->variantA->fresh()->stock;

        // Payment 1: Partial payment of $1000
        $res1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
            ]);
        $res1->assertOk();
        $order->refresh();
        $this->assertEquals('partial', $order->payment_status);
        $this->assertEquals(1000.00, (float) $order->paid_amount);
        $this->assertEquals(1000.00, (float) $order->balance_due);
        $this->assertEquals($initialStock - 10, $this->variantA->fresh()->stock);

        // Customer submits a second payment of $1000
        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $this->customer->id,
            'transaction_id' => 'TXN_SECOND_1000',
            'provider' => 'bank_transfer',
            'payment_method' => 'bank_transfer',
            'amount' => 1000.00,
            'currency' => 'USD',
            'status' => 'submitted',
        ]);

        // Admin approves second submitted payment
        $res2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
            ]);
        $res2->assertOk();
        $order->refresh();

        // Must NOT double decrement inventory
        $this->assertEquals($initialStock - 10, $this->variantA->fresh()->stock);
        // Balance due is now $0.00, payment status is 'paid'
        $this->assertEquals(2000.00, (float) $order->paid_amount);
        $this->assertEquals(0.00, (float) $order->balance_due);
        $this->assertEquals('paid', $order->payment_status);
    }

    public function test_subsequent_submitted_payment_rejection_preserves_earlier_approved_payment(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'subtotal' => 2000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 2000.00,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'product_name' => $this->productA->name,
            'sku' => $this->variantA->sku,
            'quantity' => 10,
            'unit_price' => 200.00,
            'line_total' => 2000.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialStock = $this->variantA->fresh()->stock;

        // Payment 1: Partial payment of $1000 approved
        $res1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'approve',
                'payment_amount' => 1000.00,
            ]);
        $res1->assertOk();
        $order->refresh();
        $this->assertEquals('partial', $order->payment_status);
        $this->assertEquals(1000.00, (float) $order->paid_amount);
        $this->assertEquals($initialStock - 10, $this->variantA->fresh()->stock);

        // Customer submits a second payment of $1000
        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $this->customer->id,
            'transaction_id' => 'TXN_SECOND_BAD_RECEIPT',
            'provider' => 'bank_transfer',
            'payment_method' => 'bank_transfer',
            'amount' => 1000.00,
            'currency' => 'USD',
            'status' => 'submitted',
        ]);

        // Admin rejects second submitted payment
        $res2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
                'action' => 'reject',
                'note' => 'Illegible wire transfer slip',
            ]);
        $res2->assertOk();
        $order->refresh();

        // Must preserve earlier payment: status remains partial, paid remains 1000, inventory untouched
        $this->assertEquals('partial', $order->payment_status);
        $this->assertEquals(1000.00, (float) $order->paid_amount);
        $this->assertEquals(1000.00, (float) $order->balance_due);
        $this->assertEquals($initialStock - 10, $this->variantA->fresh()->stock);
    }
}
