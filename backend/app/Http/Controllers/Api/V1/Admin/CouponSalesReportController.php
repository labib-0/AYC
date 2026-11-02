<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Http\Resources\Api\V1\OrderResource;
use App\Services\Coupon\CouponAdminBindingService;
use App\Services\Coupon\CouponSalesReportService;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CouponSalesReportController extends ApiController
{
    public function __construct(
        private readonly CouponSalesReportService $reportService,
        private readonly AdminAuthorizationService $authorization,
        private readonly CouponAdminBindingService $bindingService
    ) {}

    /**
     * GET /api/v1/admin/coupon-sales/summary
     * Retrieve aggregated dashboard metrics (total orders, total sales, total discounts, bound coupons).
     * Authoritative server-side scoping: Normal Admin restricted to bound scope; Super Admin sees global.
     * Requires: coupon.sales.view permission AND at least one assigned coupon for normal admins.
     */
    public function summary(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Administrator access required.');
        }

        if (!$user->isSuperAdmin()) {
            if (!$this->authorization->can($user, 'coupon.sales.view')) {
                return $this->forbidden("Forbidden: you do not have the 'coupon.sales.view' permission to access coupon sales.");
            }

            $boundIds = $this->bindingService->getBoundCouponIds($user);
            if (empty($boundIds)) {
                return $this->success([
                    'total_orders'             => 0,
                    'total_sales'              => 0.0,
                    'total_discounts'          => 0.0,
                    'total_commission'         => 0.0,
                    'total_customer_discounts' => 0.0,
                    'total_manager_earnings'   => 0.0,
                    'bound_coupons'            => [],
                    'bound_coupons_count'      => 0,
                    'has_bindings'             => false,
                    'has_assigned_coupons'     => false,
                    'is_super_admin'           => false,
                    'message'                  => 'No coupon has been assigned to your account yet. Please contact Super Admin.',
                ], 'No coupon has been assigned to your account yet. Please contact Super Admin.');
            }
        }

        $couponId = $request->filled('coupon_id') ? (int) $request->input('coupon_id') : null;
        $dateFilter = $request->input('date_filter');
        $startDate = $request->input('start_date') ?? $request->input('date_from');
        $endDate = $request->input('end_date') ?? $request->input('date_to');
        $search = $request->input('search');
        $orderStatus = $request->input('order_status') ?? $request->input('status');
        $filterAdminId = $request->filled('admin_id') ? (int) $request->input('admin_id') : null;

        $summary = $this->reportService->getSummary(
            adminUser: $user,
            couponId: $couponId,
            dateFilter: $dateFilter,
            startDate: $startDate,
            endDate: $endDate,
            search: $search,
            orderStatus: $orderStatus,
            filterAdminId: $filterAdminId
        );

        return $this->success($summary, 'Coupon sales summary retrieved successfully');
    }

    /**
     * GET /api/v1/admin/coupon-sales/orders
     * Retrieve paginated qualifying orders strictly scoped to authorized coupon scope.
     * Requires: coupon.sales.view permission AND at least one assigned coupon for normal admins.
     */
    public function orders(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Administrator access required.');
        }

        $perPage = (int) $request->input('per_page', 20);

        if (!$user->isSuperAdmin()) {
            if (!$this->authorization->can($user, 'coupon.sales.view')) {
                return $this->forbidden("Forbidden: you do not have the 'coupon.sales.view' permission to access coupon sales.");
            }

            $boundIds = $this->bindingService->getBoundCouponIds($user);
            if (empty($boundIds)) {
                return $this->success([
                    'data'                 => [],
                    'current_page'         => 1,
                    'last_page'            => 1,
                    'per_page'             => $perPage,
                    'total'                => 0,
                    'from'                 => null,
                    'to'                   => null,
                    'has_assigned_coupons' => false,
                    'message'              => 'No coupon has been assigned to your account yet. Please contact Super Admin.',
                ], 'No coupon has been assigned to your account yet. Please contact Super Admin.');
            }
        }

        $paginator = $this->reportService->getOrders($user, $request->all(), $perPage);

        // Transform collection using OrderResource
        $transformedItems = OrderResource::collection($paginator->getCollection())->resolve($request);

        $response = [
            'data'         => $transformedItems,
            'current_page' => $paginator->currentPage(),
            'last_page'    => $paginator->lastPage(),
            'per_page'     => $paginator->perPage(),
            'total'        => $paginator->total(),
            'from'         => $paginator->firstItem(),
            'to'           => $paginator->lastItem(),
        ];

        return $this->success($response, 'Coupon sales orders retrieved successfully');
    }

    /**
     * GET /api/v1/admin/coupon-sales/coupons-overview
     * Retrieve overall coupon performance/usage table (Super Admin only).
     */
    public function couponsOverview(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Administrator access required.');
        }

        if (!$user->isSuperAdmin()) {
            return $this->forbidden('Forbidden: Super Administrator access required to view global coupon performance.');
        }

        try {
            $overview = $this->reportService->getCouponsOverview($user, $request->all());
            return $this->success($overview, 'Coupons overview retrieved successfully');
        } catch (AuthorizationException $e) {
            return $this->forbidden($e->getMessage());
        }
    }

    /**
     * GET /api/v1/admin/coupon-sales/orders/{id}
     * Retrieve single order details strictly scoped to admin's authorized scope.
     * Requires: coupon.sales.view permission AND order within assigned coupon scope.
     */
    public function show(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Administrator access required.');
        }

        if (!$user->isSuperAdmin()) {
            if (!$this->authorization->can($user, 'coupon.sales.view')) {
                return $this->forbidden("Forbidden: you do not have the 'coupon.sales.view' permission to view coupon order details.");
            }

            $boundIds = $this->bindingService->getBoundCouponIds($user);
            if (empty($boundIds)) {
                return $this->forbidden('Forbidden: No coupon has been assigned to your account yet. Please contact Super Admin.');
            }

            $requestedCouponId = $request->filled('coupon_id') ? (int) $request->input('coupon_id') : null;
            if ($requestedCouponId !== null && !in_array($requestedCouponId, $boundIds, true)) {
                return $this->forbidden('Forbidden: You are not authorized to export data for this coupon.');
            }
        }

        try {
            $order = $this->reportService->getOrderDetail($user, $id);
            return $this->success(new OrderResource($order), 'Order details retrieved successfully');
        } catch (AuthorizationException $e) {
            return $this->forbidden($e->getMessage());
        }
    }

    /**
     * GET /api/v1/admin/coupon-sales/export
     * Stream CSV export strictly scoped to admin's authorized scope.
     * Requires: coupon.sales.view permission AND at least one assigned coupon.
     */
    public function export(Request $request): StreamedResponse|JsonResponse
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Administrator access required.');
        }

        if (!$user->isSuperAdmin()) {
            if (!$this->authorization->can($user, 'coupon.sales.view')) {
                return $this->forbidden("Forbidden: you do not have the 'coupon.sales.view' permission to export coupon sales.");
            }

            $boundIds = $this->bindingService->getBoundCouponIds($user);
            if (empty($boundIds)) {
                return $this->forbidden('Forbidden: No coupon has been assigned to your account yet. Please contact Super Admin.');
            }

            $requestedCouponId = $request->filled('coupon_id') ? (int) $request->input('coupon_id') : null;
            if ($requestedCouponId !== null && !in_array($requestedCouponId, $boundIds, true)) {
                return $this->forbidden('Forbidden: You are not authorized to export data for this coupon.');
            }
        }

        return $this->reportService->exportOrdersCsv($user, $request->all());
    }
}
