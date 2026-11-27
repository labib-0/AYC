<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Http\Resources\Api\V1\Admin\DashboardResource;
use App\Models\Order;
use App\Models\Product;
use App\Models\Quote;
use App\Models\User;
use App\Services\Analytics\SalesProfitAnalyticsService;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use App\Services\Catalog\AdminProductMetricsService;
use Illuminate\Support\Facades\DB;

class DashboardController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization,
        private readonly SalesProfitAnalyticsService $analyticsService,
        private readonly AdminProductMetricsService $productMetricsService
    ) {}

    /**
     * GET /api/v1/admin/dashboard
     * Return admin dashboard metrics without data leakage.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        // Enforce least-privilege: user must be Super Admin or have at least one operational view permission
        $canAccessDashboard = $user && (
            $user->isSuperAdmin() ||
            $this->authorization->can($user, 'analytics.dashboard.view') ||
            $this->authorization->can($user, 'product.view') ||
            $this->authorization->can($user, 'order.view') ||
            $this->authorization->can($user, 'customer.view') ||
            $this->authorization->can($user, 'inventory.view') ||
            $this->authorization->can($user, 'rfq.view') ||
            $this->authorization->can($user, 'analytics.sales.view') ||
            $this->authorization->can($user, 'analytics.profit.view') ||
            $this->authorization->can($user, 'analytics.cogs.view')
        );

        if (! $canAccessDashboard) {
            return $this->forbidden("Forbidden: you do not have permission to view the executive dashboard.");
        }

        $canViewProducts = $this->authorization->can($user, 'product.view');
        $canViewCustomers = $this->authorization->can($user, 'customer.view');
        $canViewOrders = $this->authorization->can($user, 'order.view');
        $canViewSales = $this->authorization->can($user, 'analytics.sales.view');
        $canViewProfit = $this->authorization->can($user, 'analytics.profit.view');
        $canViewCogs = $this->authorization->can($user, 'analytics.cogs.view');
        $canViewInventory = $this->authorization->can($user, 'inventory.view');
        $canViewRfq = $this->authorization->can($user, 'rfq.view');

        // 1 & 2. Product metrics from authoritative shared service
        $productMetrics = $canViewProducts ? $this->productMetricsService->getMetrics() : [
            'total_products' => 0,
            'published_products' => 0,
            'active_products' => 0,
            'draft_products' => 0,
            'archived_products' => 0,
            'low_stock_products' => 0,
            'low_stock_items' => 0,
            'shipping_fee_pending_products' => 0,
            'price_pending_products' => 0,
        ];

        $totalProducts = $productMetrics['total_products'];
        $activeProducts = $productMetrics['published_products'];
        $draftProducts = $productMetrics['draft_products'];

        // 3. Customers: Authoritative customer accounts only (excluding admins and soft-deleted)
        $totalCustomers = $canViewCustomers ? User::where('role', User::ROLE_CUSTOMER)->count() : 0;
        
        // 4. Orders: Authoritative count of real orders (excluding soft-deleted)
        $totalOrders = $canViewOrders ? Order::count() : 0;
        $pendingOrders = $canViewOrders ? Order::where('status', 'pending')->count() : 0;
        $processingOrders = $canViewOrders ? Order::where('status', 'processing')->count() : 0;
        $deliveredOrders = $canViewOrders ? Order::where('status', 'delivered')->count() : 0;
        $cancelledOrders = $canViewOrders ? Order::where('status', 'cancelled')->count() : 0;
        $cancelledOnlineOrders = $canViewOrders ? Order::where('status', 'cancelled')->where(function ($q) {
            $q->whereNull('order_source')->orWhere('order_source', 'storefront');
        })->count() : 0;
        $cancelledPosOrders = $canViewOrders ? Order::where('status', 'cancelled')->where('order_source', 'pos')->count() : 0;
        
        // 5. Low Stock: Authoritative shared metric (available stock strictly below effective MOQ)
        $lowStockItems = $canViewInventory ? $productMetrics['low_stock_products'] : 0;

        // 6. Sales, COGS, Profit, Margin & Chart Overview (filtered by requested period and date range)
        $period = $request->query('period', 'daily');
        $dateFrom = $request->query('start_date') ?? $request->query('date_from');
        $dateTo = $request->query('end_date') ?? $request->query('date_to');

        $salesData = null;
        if ($canViewSales || $canViewProfit || $canViewCogs) {
            $salesData = $this->analyticsService->calculate($period, $dateFrom, $dateTo);
        }

        // Apply strict independent permission filtering on salesData
        if ($salesData) {
            // Mask Sales if user lacks analytics.sales.view
            if (! $canViewSales) {
                if (isset($salesData['summary']['total_sales'])) {
                    $salesData['summary']['total_sales'] = null;
                }
                if (isset($salesData['summary']['sales'])) {
                    $salesData['summary']['sales'] = null;
                }
                if (isset($salesData['summary']['gross_sales'])) {
                    $salesData['summary']['gross_sales'] = null;
                }
                if (isset($salesData['summary']['revenue'])) {
                    $salesData['summary']['revenue'] = null;
                }
                if (isset($salesData['summary']['units_sold'])) {
                    $salesData['summary']['units_sold'] = null;
                }
                if (isset($salesData['timeline'])) {
                    foreach ($salesData['timeline'] as &$pt) {
                        $pt['sales'] = null;
                        $pt['gross_sales'] = null;
                        $pt['units_sold'] = null;
                    }
                    unset($pt);
                }
                if (isset($salesData['series'])) {
                    foreach ($salesData['series'] as &$pt) {
                        $pt['sales'] = null;
                        $pt['gross_sales'] = null;
                        $pt['units_sold'] = null;
                    }
                    unset($pt);
                }
            }

            // Mask Profit and Margin if user lacks analytics.profit.view
            if (! $canViewProfit) {
                if (isset($salesData['summary']['gross_profit'])) {
                    $salesData['summary']['gross_profit'] = null;
                }
                if (isset($salesData['summary']['total_gross_profit'])) {
                    $salesData['summary']['total_gross_profit'] = null;
                }
                if (isset($salesData['summary']['profit_margin'])) {
                    $salesData['summary']['profit_margin'] = null;
                }
                if (isset($salesData['summary']['margin'])) {
                    $salesData['summary']['margin'] = null;
                }
                if (isset($salesData['timeline'])) {
                    foreach ($salesData['timeline'] as &$pt) {
                        $pt['profit'] = null;
                        $pt['gross_profit'] = null;
                        $pt['profit_margin'] = null;
                        $pt['margin'] = null;
                    }
                    unset($pt);
                }
                if (isset($salesData['series'])) {
                    foreach ($salesData['series'] as &$pt) {
                        $pt['profit'] = null;
                        $pt['gross_profit'] = null;
                        $pt['profit_margin'] = null;
                        $pt['margin'] = null;
                    }
                    unset($pt);
                }
            }

            // Mask COGS if user lacks analytics.cogs.view
            if (! $canViewCogs) {
                if (isset($salesData['summary']['total_cogs'])) {
                    $salesData['summary']['total_cogs'] = null;
                }
                if (isset($salesData['summary']['cogs'])) {
                    $salesData['summary']['cogs'] = null;
                }
                if (isset($salesData['summary']['cost'])) {
                    $salesData['summary']['cost'] = null;
                }
                if (isset($salesData['timeline'])) {
                    foreach ($salesData['timeline'] as &$pt) {
                        $pt['cogs'] = null;
                        $pt['cost'] = null;
                    }
                    unset($pt);
                }
                if (isset($salesData['series'])) {
                    foreach ($salesData['series'] as &$pt) {
                        $pt['cogs'] = null;
                        $pt['cost'] = null;
                    }
                    unset($pt);
                }
            }
        }

        $sales = $canViewSales && $salesData && isset($salesData['summary']['total_sales']) && $salesData['summary']['total_sales'] !== null
            ? round((float) $salesData['summary']['total_sales'], 2)
            : null;

        $grossProfit = $canViewProfit && $salesData && isset($salesData['summary']['gross_profit']) && $salesData['summary']['gross_profit'] !== null
            ? round((float) $salesData['summary']['gross_profit'], 2)
            : null;

        $unitsSold = $canViewSales && $salesData && isset($salesData['summary']['units_sold']) && $salesData['summary']['units_sold'] !== null
            ? (int) $salesData['summary']['units_sold']
            : null;

        $profitMargin = $canViewProfit && $salesData && isset($salesData['summary']['profit_margin']) && $salesData['summary']['profit_margin'] !== null
            ? (float) $salesData['summary']['profit_margin']
            : null;

        $totalCogs = $canViewCogs && $salesData && isset($salesData['summary']['total_cogs']) && $salesData['summary']['total_cogs'] !== null
            ? round((float) $salesData['summary']['total_cogs'], 2)
            : null;

        $chart = ($canViewSales || $canViewProfit || $canViewCogs) && $salesData ? ($salesData['series'] ?? []) : null;

        // All-time confirmed revenue
        $revenue = $canViewSales ? round((float) Order::where(function ($q) {
            $q->where('payment_status', 'paid')
              ->orWhere('status', 'delivered');
        })->sum('total_amount'), 2) : null;

        // 7. Recent store operations
        $recentOrders = $canViewOrders ? Order::with('user')
            ->orderByDesc('created_at')
            ->limit(5)
            ->get() : collect();
            
        $recentRfqs = $canViewRfq ? Quote::orderByDesc('created_at')
            ->limit(5)
            ->get() : collect();

        return $this->success(new DashboardResource([
            'total_products' => $totalProducts,
            'active_products' => $activeProducts,
            'published_products' => $activeProducts,
            'draft_products' => $draftProducts,
            'total_customers' => $totalCustomers,
            'total_orders' => $totalOrders,
            'pending_orders' => $pendingOrders,
            'processing_orders' => $processingOrders,
            'delivered_orders' => $deliveredOrders,
            'cancelled_orders' => $cancelledOrders,
            'cancelled_online_orders' => $cancelledOnlineOrders,
            'cancelled_pos_orders' => $cancelledPosOrders,
            'revenue' => $revenue,
            'low_stock_items' => $lowStockItems,
            'low_stock_products' => $lowStockItems,
            'shipping_fee_pending_products' => $productMetrics['shipping_fee_pending_products'] ?? 0,
            'shipping_fee_pending' => $productMetrics['shipping_fee_pending_products'] ?? 0,
            'sales' => $sales,
            'gross_profit' => $grossProfit,
            'units_sold' => $unitsSold,
            'profit_margin' => $profitMargin,
            'total_cogs' => $totalCogs,
            'chart' => $chart,
            'sales_profit' => $salesData,
            'recent_orders' => $recentOrders,
            'recent_rfqs' => $recentRfqs,
        ]), 'Admin dashboard metrics retrieved successfully');
    }
}
