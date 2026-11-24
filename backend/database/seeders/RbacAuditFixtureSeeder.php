<?php

namespace Database\Seeders;

use App\Models\Brand;
use App\Models\Category;
use App\Models\CmsPage;
use App\Models\Coupon;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductPackageAllocation;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\Quotation;
use App\Models\Quote;
use App\Models\Role;
use App\Models\Supplier;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class RbacAuditFixtureSeeder extends Seeder
{
    public function run(): void
    {
        // 1. Category
        $category = Category::updateOrCreate(
            ['slug' => 'qa-disposable-category'],
            [
                'name' => 'QA Disposable Category',
                'description' => 'Disposable category for RBAC testing',
                'is_active' => true,
                'sort_order' => 999,
            ]
        );

        // 2. Brand
        $brand = Brand::updateOrCreate(
            ['slug' => 'qa-disposable-brand'],
            [
                'name' => 'QA Disposable Brand',
                'website' => 'https://example.com/qa-brand',
                'is_active' => true,
                'sort_order' => 999,
            ]
        );

        // 3. Supplier
        $supplier = Supplier::updateOrCreate(
            ['code' => 'SUPP-QA-001'],
            [
                'name' => 'QA Disposable Supplier',
                'contact_person' => 'QA Supplier Agent',
                'email' => 'qa-supplier@ayaan-test.local',
                'phone' => '+1234567890',
                'is_active' => true,
            ]
        );

        // 4. Product
        $product = Product::updateOrCreate(
            ['sku' => 'AY-DISP-001'],
            [
                'name' => 'QA Disposable Product',
                'slug' => 'qa-disposable-product',
                'brand_id' => $brand->id,
                'supplier_id' => $supplier->id,
                'supplier_name' => $supplier->name,
                'product_id' => 'AY-DISP-001',
                'short_description' => 'QA Disposable short description',
                'description' => 'Full description for QA disposable product under RBAC testing.',
                'status' => 'draft',
                'wholesale_price' => 100.00,
                'bulk_price' => 80.00,
                'bulk_threshold' => 100,
                'bulk_pricing_enabled' => true,
                'full_stock_price' => 60.00,
                'cost_price' => 50.00,
                'moq' => 10,
                'stock' => 50,
                'sort_order' => 9999,
            ]
        );

        // Attach Category
        $product->categories()->syncWithoutDetaching([$category->id]);

        // Inventory
        Inventory::updateOrCreate(
            ['product_id' => $product->id],
            [
                'quantity' => 50,
            ]
        );

        // Variant
        ProductVariant::updateOrCreate(
            ['sku' => 'AY-DISP-001-NV-L'],
            [
                'product_id' => $product->id,
                'title' => 'Navy Blue - L',
                'color' => 'Navy Blue',
                'size' => 'L',
                'price' => 100.00,
                'stock' => 25,
                'is_active' => true,
            ]
        );

        // Package allocation
        ProductPackageAllocation::updateOrCreate(
            ['product_id' => $product->id],
            [
                'package_name' => 'Carton Assortment',
                'quantity' => 10,
                'color' => 'Navy Blue',
                'size' => 'L',
            ]
        );

        // Shipping package profile
        ProductShippingPackageProfile::updateOrCreate(
            ['product_id' => $product->id],
            [
                'package_quantity' => 10,
                'carton_length' => 30,
                'carton_width' => 20,
                'carton_height' => 10,
                'gross_weight' => 5.0,
                'net_weight' => 4.5,
                'dimension_unit' => 'cm',
                'weight_unit' => 'kg',
                'is_active' => true,
            ]
        );

        // 5. Customer User
        $customer = User::firstOrCreate(
            ['email' => 'qa-customer@ayaan-test.local'],
            [
                'name' => 'QA Test Customer',
                'password' => Hash::make('Password@2026!'),
                'role' => 'customer',
                'status' => 'active',
                'email_verified_at' => now(),
            ]
        );

        // 6. Order
        $order = Order::updateOrCreate(
            ['order_number' => 'ORD-QA-DISP-001'],
            [
                'user_id' => $customer->id,
                'status' => 'pending_payment',
                'payment_status' => 'unpaid',
                'fulfillment_status' => 'unfulfilled',
                'currency' => 'USD',
                'subtotal' => 500.00,
                'shipping_cost' => 0.00,
                'tax_amount' => 0.00,
                'discount_amount' => 0.00,
                'other_charges' => 0.00,
                'manual_discount_amount' => 0.00,
                'total_amount' => 500.00,
                'paid_amount' => 0.00,
                'balance_due' => 500.00,
                'payment_method' => 'bank_transfer',
                'order_source' => 'storefront',
                'is_demo' => false,
                'email' => $customer->email,
                'shipping_name' => 'QA Buyer',
                'shipping_address1' => '123 QA Test Street',
                'shipping_city' => 'QA City',
                'shipping_postal_code' => '10001',
                'shipping_country_code' => 'US',
                'placed_at' => now(),
            ]
        );

        // Order item
        OrderItem::updateOrCreate(
            [
                'order_id' => $order->id,
                'product_id' => $product->id,
            ],
            [
                'product_name' => $product->name,
                'sku' => $product->sku,
                'quantity' => 5,
                'unit_price' => 100.00,
                'line_total' => 500.00,
                'fulfillment_status' => 'unfulfilled',
            ]
        );

        // 7. Payment
        Payment::updateOrCreate(
            ['order_id' => $order->id],
            [
                'provider' => 'bank_transfer',
                'amount' => 500.00,
                'currency' => 'USD',
                'status' => 'pending',
                'notes' => 'QA Test payment proof',
            ]
        );

        // 8. Coupon
        Coupon::updateOrCreate(
            ['code' => 'DISP10'],
            [
                'discount_type' => 'percentage',
                'discount_value' => 10.00,
                'min_spend' => 50.00,
                'is_active' => true,
                'starts_at' => now()->subDay(),
                'expires_at' => now()->addMonth(),
            ]
        );

        // 9. Quote (RFQ)
        $quote = Quote::updateOrCreate(
            ['rfq_number' => 'RFQ-QA-DISP-001'],
            [
                'user_id' => $customer->id,
                'buyer_name' => 'QA Buyer',
                'buyer_email' => $customer->email,
                'company_name' => 'QA Buyer Enterprise',
                'destination_country' => 'US',
                'destination_city' => 'New York',
                'request_title' => 'QA Test RFQ Inquiry',
                'general_notes' => 'Disposable RFQ for RBAC audit',
                'status' => 'pending',
                'is_demo' => false,
            ]
        );

        // 10. Quotation
        Quotation::updateOrCreate(
            ['quotation_number' => 'QUO-QA-DISP-001'],
            [
                'quote_id' => $quote->id,
                'user_id' => $customer->id,
                'revision_number' => 1,
                'buyer_name' => 'QA Buyer',
                'buyer_email' => $customer->email,
                'company_name' => 'QA Buyer Enterprise',
                'destination_country' => 'US',
                'currency' => 'USD',
                'currency_symbol' => '$',
                'subtotal' => 1000.00,
                'discount_total' => 0.00,
                'shipping_fee' => 50.00,
                'tax_amount' => 0.00,
                'grand_total' => 1050.00,
                'payment_terms' => '30% advance, 70% before shipment',
                'shipping_terms' => 'Air Freight CIF',
                'incoterm' => 'CIF',
                'status' => 'draft',
                'is_demo' => false,
            ]
        );

        // 11. CmsPage
        CmsPage::updateOrCreate(
            ['slug' => 'qa-disposable-page'],
            [
                'title' => 'QA Disposable Page',
                'status' => 'draft',
                'meta_title' => 'QA Page Title',
            ]
        );

        // 12. SystemSetting
        SystemSetting::updateOrCreate(
            ['key' => 'qa_audit_setting_test'],
            [
                'value' => 'initial_value',
                'type' => 'string',
                'group' => 'general',
            ]
        );

        // 13. Target Admin (to test admin management operations: edit, activate, deactivate, delete)
        User::firstOrCreate(
            ['email' => 'qa-target-admin@ayaan-test.local'],
            [
                'name' => 'QA Disposable Target Admin',
                'password' => Hash::make('TargetAdminSecret@2026!'),
                'role' => 'admin',
                'is_super_admin' => false,
                'status' => 'active',
                'email_verified_at' => now(),
            ]
        );

        // 14. Disposable Role (to test role creation, edit, delete)
        Role::updateOrCreate(
            ['slug' => 'qa_disposable_role'],
            [
                'name' => 'QA Disposable Role',
                'description' => 'Disposable role for testing RBAC CRUD operations',
                'is_system' => false,
                'is_active' => true,
            ]
        );
    }
}
