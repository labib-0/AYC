<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Models\Order;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use App\Services\Auth\CustomerAccountResetService;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CustomerController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}

    /**
     * GET /api/v1/admin/customers/summary
     * Calculate customer statistics strictly from customer accounts only.
     * Administrators are strictly excluded.
     */
    public function summary(Request $request): JsonResponse
    {
        $admin = $request->user();
        $canViewSpending = $admin && $this->authorization->can($admin, 'customer.view_spending');

        $base = User::where('role', User::ROLE_CUSTOMER);

        $totalCustomers = (clone $base)->count();
        $totalOrders = Order::whereHas('user', function ($q) {
            $q->where('role', User::ROLE_CUSTOMER);
        })->count();
        $totalSpent = $canViewSpending ? (float) Order::whereHas('user', function ($q) {
            $q->where('role', User::ROLE_CUSTOMER);
        })->where(function ($q) {
            $q->where('payment_status', 'paid')->orWhere('status', 'delivered');
        })->sum('total_amount') : null;

        return $this->success([
            'totalCustomers' => $totalCustomers,
            'totalOrders' => $totalOrders,
            'totalSpent' => $totalSpent !== null ? round($totalSpent, 2) : null,
        ], 'Customer summary metrics retrieved successfully');
    }

    /**
     * GET /api/v1/admin/customers
     * List customers strictly (role = customer).
     * Administrators are strictly excluded from queries, counts, and search results.
     */
    public function index(Request $request): JsonResponse
    {
        $status = strtolower($request->input('status', 'all'));

        // If explicitly requesting deleted/trash customers
        if ($status === 'deleted' || $status === 'trash') {
            $query = User::onlyTrashed()->where('role', User::ROLE_CUSTOMER);
        } else {
            // Strictly filter to active/non-deleted customer accounts only. Administrators must never appear here.
            $query = User::where('role', User::ROLE_CUSTOMER);

            if ($status === 'suspended') {
                $query->where('status', 'suspended');
            } elseif ($status === 'active') {
                $query->where(function ($q) {
                    $q->whereNull('status')->orWhere('status', 'active');
                });
            }
        }

        $query->withCount('orders')
            ->withSum(['orders as total_spent' => function ($q) {
                $q->where('payment_status', 'paid')->orWhere('status', 'delivered');
            }], 'total_amount');

        // Search by name, email, phone, or company
        if ($request->filled('search')) {
            $search = $request->input('search');
            $likeOp = DB::connection()->getDriverName() === 'pgsql' ? 'ilike' : 'like';
            $query->where(function ($q) use ($search, $likeOp) {
                $q->where('name', $likeOp, "%{$search}%")
                  ->orWhere('email', $likeOp, "%{$search}%")
                  ->orWhere('phone', $likeOp, "%{$search}%")
                  ->orWhere('company_name', $likeOp, "%{$search}%");
            });
        }

        // Sorting
        $sort = $request->input('sort', 'created_at');
        $direction = $request->input('direction', 'desc');
        if (in_array($sort, ['name', 'email', 'created_at', 'orders_count', 'total_spent'])) {
            $query->orderBy($sort, $direction === 'asc' ? 'asc' : 'desc');
        } else {
            $query->orderBy('created_at', 'desc');
        }

        $perPage = min((int) $request->input('per_page', 20), 100);
        $customers = $query->paginate($perPage);

        $admin = $request->user();
        $canViewSpending = $admin && $this->authorization->can($admin, 'customer.view_spending');

        // Transform collection to ensure clean customer attributes
        $customers->getCollection()->transform(function ($user) use ($canViewSpending) {
            return [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'status' => $user->status ?? 'active',
                'phone' => $user->phone,
                'company_name' => $user->company_name,
                'avatar_url' => $user->avatar_url,
                'orders_count' => (int) $user->orders_count,
                'total_spent' => $canViewSpending ? round((float) ($user->total_spent ?? 0), 2) : null,
                'created_at' => $user->created_at?->toISOString(),
                'deleted_at' => $user->deleted_at?->toISOString(),
            ];
        });

        return $this->success($customers, 'Customers retrieved successfully');
    }

    /**
     * GET /api/v1/admin/customers/{id}
     * Retrieve single customer details with addresses, orders, and purchased products.
     * Administrators cannot be fetched via this endpoint.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $admin = $request->user();
        $canViewSpending = $admin && $this->authorization->can($admin, 'customer.view_spending');
        $canViewOrders = $admin && $this->authorization->can($admin, 'customer.view_orders');

        $user = User::where('role', User::ROLE_CUSTOMER)
            ->with([
                'addresses',
                'orders' => function ($q) {
                    $q->with(['items.product.images', 'items.variant'])
                      ->orderBy('created_at', 'desc')
                      ->limit(20);
                },
                'quotes' => function ($q) {
                    $q->orderBy('created_at', 'desc')->limit(10);
                },
            ])
            ->withCount('orders')
            ->withSum(['orders as total_spent' => function ($q) {
                $q->where('payment_status', 'paid')->orWhere('status', 'delivered');
            }], 'total_amount')
            ->find($id);

        if (!$user) {
            return $this->notFound('Customer not found');
        }

        // Format orders and purchased products
        $orders = $canViewOrders ? $user->orders->map(function ($order) {
            return [
                'id' => $order->id,
                'order_number' => $order->order_number,
                'status' => $order->status,
                'fulfillment_status' => $order->fulfillment_status,
                'payment_status' => $order->payment_status,
                'total_amount' => round((float) $order->total_amount, 2),
                'currency' => $order->currency ?? 'USD',
                'items_count' => $order->items->count(),
                'created_at' => $order->created_at?->toISOString(),
                'items' => $order->items->map(function ($item) use ($order) {
                    return [
                        'id' => $item->id,
                        'product_id' => $item->product_id,
                        'product_name' => $item->product_name ?? $item->product?->name ?? 'Product',
                        'sku' => $item->variant?->sku ?? $item->product?->sku ?? 'N/A',
                        'quantity' => (int) $item->quantity,
                        'unit_price' => round((float) $item->unit_price, 2),
                        'line_total' => round((float) ($item->total_price ?? ($item->unit_price * $item->quantity)), 2),
                        'order_number' => $order->order_number,
                        'order_date' => $order->created_at?->toISOString(),
                    ];
                }),
            ];
        }) : [];

        // Collect all purchased products across orders
        $purchasedProducts = [];
        if ($canViewOrders) {
            foreach ($user->orders as $order) {
                foreach ($order->items as $item) {
                    $purchasedProducts[] = [
                        'id' => $item->id,
                        'product_id' => $item->product_id,
                        'product_name' => $item->product_name ?? $item->product?->name ?? 'Product',
                        'sku' => $item->variant?->sku ?? $item->product?->sku ?? 'N/A',
                        'quantity' => (int) $item->quantity,
                        'unit_price' => round((float) $item->unit_price, 2),
                        'line_total' => round((float) ($item->total_price ?? ($item->unit_price * $item->quantity)), 2),
                        'order_number' => $order->order_number,
                        'order_id' => $order->id,
                        'order_date' => $order->created_at?->toISOString(),
                    ];
                }
            }
        }

        $data = [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'status' => $user->status ?? 'active',
            'phone' => $user->phone,
            'company_name' => $user->company_name,
            'tax_id' => $user->tax_id,
            'avatar_url' => $user->avatar_url,
            'orders_count' => (int) $user->orders_count,
            'quotes_count' => (int) ($user->quotes_count ?? $user->quotes->count()),
            'total_spent' => $canViewSpending ? round((float) ($user->total_spent ?? 0), 2) : null,
            'addresses' => $user->addresses,
            'recent_orders' => $canViewOrders ? $orders : [],
            'purchased_products' => $purchasedProducts,
            'recent_quotes' => $user->quotes,
            'created_at' => $user->created_at?->toISOString(),
            'updated_at' => $user->updated_at?->toISOString(),
            'deleted_at' => $user->deleted_at?->toISOString(),
        ];

        return $this->success($data, 'Customer details retrieved');
    }

    /**
     * PUT /api/v1/admin/customers/{id}
     * Update customer identity and contact information only.
     * Roles cannot be changed from this endpoint.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $user = User::where('role', User::ROLE_CUSTOMER)->find($id);
        if (!$user) {
            return $this->notFound('Customer not found');
        }

        if ($request->has('email')) {
            $normalizedEmail = User::normalizeEmail((string) $request->input('email', '')) ?? '';
            $request->merge(['email' => $normalizedEmail]);

            if (! empty($normalizedEmail) && User::whereNormalizedEmail($normalizedEmail)->where('id', '!=', $id)->exists()) {
                throw ValidationException::withMessages([
                    'email' => ['An active account with this email address already exists.'],
                ]);
            }
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'email', Rule::unique('users', 'email')->ignore($id)->whereNull('deleted_at')],
            'phone' => ['nullable', 'string', 'max:50'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'tax_id' => ['nullable', 'string', 'max:100'],
            'role' => ['sometimes', 'string', 'in:customer'],
        ]);

        // Role changes are strictly forbidden in customer management
        unset($validated['role']);

        $user->update($validated);

        ActivityLogger::log('customer.updated', $user, [
            'updated_fields' => array_keys($validated),
        ]);

        return $this->success([
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'phone' => $user->phone,
            'company_name' => $user->company_name,
            'tax_id' => $user->tax_id,
            'updated_at' => $user->updated_at?->toISOString(),
        ], 'Customer updated successfully');
    }

    /**
     * POST /api/v1/admin/customers/{id}/suspend
     * Suspend a customer account and immediately revoke all active sessions and access tokens.
     */
    public function suspend(Request $request, int $id): JsonResponse
    {
        $admin = $request->user();
        if (! $admin || (! $admin->isSuperAdmin() && ! $this->authorization->can($admin, 'customer.edit'))) {
            return $this->forbidden('You do not have permission to suspend customers.');
        }

        $user = User::where('role', User::ROLE_CUSTOMER)->find($id);
        if (! $user) {
            return $this->notFound('Customer not found');
        }

        $reason = $request->input('reason', 'Administrative suspension');
        $user->status = 'suspended';
        $user->save();

        // Immediately revoke all Sanctum tokens
        $user->tokens()->delete();

        ActivityLogger::log('customer.suspended', $user, [
            'customer_id'  => $user->id,
            'email'        => $user->email,
            'reason'       => $reason,
            'suspended_by' => $admin->name,
        ], $admin);

        return $this->success([
            'id'         => $user->id,
            'name'       => $user->name,
            'email'      => $user->email,
            'status'     => $user->status,
            'updated_at' => $user->updated_at?->toISOString(),
        ], "Customer '{$user->name}' has been suspended successfully");
    }

    /**
     * POST /api/v1/admin/customers/{id}/unsuspend
     * Reactivate a suspended customer account.
     */
    public function unsuspend(Request $request, int $id): JsonResponse
    {
        $admin = $request->user();
        if (! $admin || (! $admin->isSuperAdmin() && ! $this->authorization->can($admin, 'customer.edit'))) {
            return $this->forbidden('You do not have permission to reactivate customers.');
        }

        $user = User::where('role', User::ROLE_CUSTOMER)->find($id);
        if (! $user) {
            return $this->notFound('Customer not found');
        }

        $user->status = 'active';
        $user->save();

        ActivityLogger::log('customer.unsuspended', $user, [
            'customer_id'    => $user->id,
            'email'          => $user->email,
            'unsuspended_by' => $admin->name,
        ], $admin);

        return $this->success([
            'id'         => $user->id,
            'name'       => $user->name,
            'email'      => $user->email,
            'status'     => $user->status,
            'updated_at' => $user->updated_at?->toISOString(),
        ], "Customer '{$user->name}' has been reactivated successfully");
    }

    /**
     * GET /api/v1/admin/customers/deleted
     * List all soft-deleted customers (Trash view).
     */
    public function deleted(Request $request): JsonResponse
    {
        $admin = $request->user();
        if (! $admin || (! $admin->isSuperAdmin() && ! $this->authorization->can($admin, 'customer.view'))) {
            return $this->forbidden('You do not have permission to view deleted customers.');
        }

        $query = User::onlyTrashed()
            ->where('role', User::ROLE_CUSTOMER)
            ->withCount('orders')
            ->withSum(['orders as total_spent' => function ($q) {
                $q->where('payment_status', 'paid')->orWhere('status', 'delivered');
            }], 'total_amount');

        if ($request->filled('search')) {
            $search = $request->input('search');
            $likeOp = DB::connection()->getDriverName() === 'pgsql' ? 'ilike' : 'like';
            $query->where(function ($q) use ($search, $likeOp) {
                $q->where('name', $likeOp, "%{$search}%")
                  ->orWhere('email', $likeOp, "%{$search}%")
                  ->orWhere('phone', $likeOp, "%{$search}%")
                  ->orWhere('company_name', $likeOp, "%{$search}%");
            });
        }

        $query->orderBy('deleted_at', 'desc');

        $perPage = min((int) $request->input('per_page', 20), 100);
        $customers = $query->paginate($perPage);

        $canViewSpending = $admin && $this->authorization->can($admin, 'customer.view_spending');

        $customers->getCollection()->transform(function ($user) use ($canViewSpending) {
            return [
                'id'           => $user->id,
                'name'         => $user->name,
                'email'        => $user->email,
                'role'         => $user->role,
                'status'       => $user->status ?? 'active',
                'phone'        => $user->phone,
                'company_name' => $user->company_name,
                'avatar_url'   => $user->avatar_url,
                'orders_count' => (int) $user->orders_count,
                'total_spent'  => $canViewSpending ? round((float) ($user->total_spent ?? 0), 2) : null,
                'created_at'   => $user->created_at?->toISOString(),
                'deleted_at'   => $user->deleted_at?->toISOString(),
            ];
        });

        return $this->success($customers, 'Deleted customers retrieved successfully');
    }

    /**
     * POST /api/v1/admin/customers/{id}/restore
     * Restore a soft-deleted customer while safeguarding email uniqueness and previous status.
     */
    public function restore(Request $request, int $id): JsonResponse
    {
        $admin = $request->user();
        if (! $admin || (! $admin->isSuperAdmin() && ! $this->authorization->can($admin, 'customer.delete'))) {
            return $this->forbidden('You do not have permission to restore customers.');
        }

        $user = User::onlyTrashed()->where('role', User::ROLE_CUSTOMER)->find($id);
        if (! $user) {
            return $this->notFound('Deleted customer not found');
        }

        if (User::isArchivedTombstoneEmail($user->email)) {
            return $this->error('Cannot restore an anonymized archival customer record whose original email was permanently released.', 422);
        }

        // Case-insensitive email and Google ID uniqueness safeguard: verify no active account holds either identity
        $conflict = ! empty($user->email) && User::whereNormalizedEmail($user->email)->exists();
        if ($conflict) {
            return $this->error("Cannot restore customer. An active account with email '{$user->email}' already exists.", 422);
        }

        if (! empty($user->google_id) && User::where('google_id', $user->google_id)->exists()) {
            return $this->error('Cannot restore customer. Another active account is already linked to this Google identity.', 422);
        }

        // Restore preserves existing status (e.g. suspended stays suspended)
        $user->restore();

        ActivityLogger::log('customer.restored', $user, [
            'customer_id' => $user->id,
            'email'       => $user->email,
            'status'      => $user->status,
            'restored_by' => $admin->name,
        ], $admin);

        return $this->success([
            'id'           => $user->id,
            'name'         => $user->name,
            'email'        => $user->email,
            'role'         => $user->role,
            'status'       => $user->status ?? 'active',
            'phone'        => $user->phone,
            'company_name' => $user->company_name,
            'updated_at'   => $user->updated_at?->toISOString(),
        ], "Customer '{$user->name}' has been restored successfully");
    }

    /**
     * DELETE /api/v1/admin/customers/{id}
     * Soft delete customer account while preserving historical order, invoice, and transaction records.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $admin = $request->user();
        if (! $admin || (! $admin->isSuperAdmin() && ! $this->authorization->can($admin, 'customer.delete'))) {
            return $this->forbidden('You do not have permission to delete customers.');
        }

        $user = User::where('role', User::ROLE_CUSTOMER)->find($id);
        if (! $user) {
            return $this->notFound('Customer not found');
        }

        DB::transaction(function () use ($user, $admin) {
            // Revoke all Sanctum tokens, active sessions, verification tokens, password reset tokens, and remember-me tokens
            app(CustomerAccountResetService::class)->revokeAllAuthArtifacts($user, $user->email);
            $user->forceFill(['remember_token' => null])->saveQuietly();

            ActivityLogger::log('customer.deleted', $user, [
                'customer_id' => $user->id,
                'name'        => $user->name,
                'email'       => $user->email,
                'deleted_by'  => $admin->name,
            ], $admin);

            $user->delete();
        });

        return $this->success(null, 'Customer deleted successfully');
    }
}
