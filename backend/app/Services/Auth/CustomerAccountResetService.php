<?php

namespace App\Services\Auth;

use App\Models\Cart;
use App\Models\User;
use App\Models\Wishlist;
use App\Services\Audit\ActivityLogger;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Controlled Customer Account Reset & Email Release Service.
 *
 * Safely clears customer authentication identities, tokens, sessions, saved addresses,
 * carts, and wishlists so previously used customer emails can be registered cleanly
 * as brand-new customer accounts or authorized admin accounts.
 *
 * Strict invariants:
 *   - NEVER modifies or deletes admin or super_admin accounts.
 *   - NEVER deletes historical orders, payments, quotes/RFQs, quotations, or invoices.
 *   - Preserves referential integrity by archiving customers linked to historical
 *     transactions with a non-routable @archived.invalid email tombstone.
 */
class CustomerAccountResetService
{
    /**
     * Collect a read-only, non-PII inventory of customer and preserved business records.
     */
    public function inventory(): array
    {
        $customerIdsQuery = DB::table('users')->where('role', User::ROLE_CUSTOMER)->select('id');
        $customerIds = $customerIdsQuery->pluck('id')->all();

        $customerEmails = DB::table('users')
            ->where('role', User::ROLE_CUSTOMER)
            ->whereNotNull('email')
            ->pluck('email')
            ->map(fn ($e) => strtolower(trim((string) $e)))
            ->filter()
            ->unique()
            ->values()
            ->all();

        $archivedCount = DB::table('users')
            ->where('role', User::ROLE_CUSTOMER)
            ->whereNotNull('deleted_at')
            ->whereRaw('LOWER(email) LIKE ?', ['%@archived.invalid'])
            ->count();

        $cartsCount = ! empty($customerIds) && Schema::hasTable('carts')
            ? DB::table('carts')->whereIn('user_id', $customerIds)->count()
            : 0;
        $cartItemsCount = ! empty($customerIds) && Schema::hasTable('carts') && Schema::hasTable('cart_items')
            ? DB::table('cart_items')->whereIn('cart_id', DB::table('carts')->whereIn('user_id', $customerIds)->select('id'))->count()
            : 0;

        $wishlistsCount = ! empty($customerIds) && Schema::hasTable('wishlists')
            ? DB::table('wishlists')->whereIn('user_id', $customerIds)->count()
            : 0;
        $wishlistItemsCount = ! empty($customerIds) && Schema::hasTable('wishlists') && Schema::hasTable('wishlist_items')
            ? DB::table('wishlist_items')->whereIn('wishlist_id', DB::table('wishlists')->whereIn('user_id', $customerIds)->select('id'))->count()
            : 0;

        return [
            'admins_preserved' => [
                'total_admins'   => DB::table('users')->where('role', User::ROLE_ADMIN)->count(),
                'super_admins'   => DB::table('users')->where('role', User::ROLE_ADMIN)->where('is_super_admin', true)->count(),
                'regular_admins' => DB::table('users')->where('role', User::ROLE_ADMIN)->where('is_super_admin', false)->count(),
            ],
            'customers' => [
                'total'               => count($customerIds),
                'active'              => DB::table('users')->where('role', User::ROLE_CUSTOMER)->whereNull('deleted_at')->where('status', 'active')->count(),
                'inactive'            => DB::table('users')->where('role', User::ROLE_CUSTOMER)->whereNull('deleted_at')->where('status', 'inactive')->count(),
                'suspended'           => DB::table('users')->where('role', User::ROLE_CUSTOMER)->whereNull('deleted_at')->where('status', 'suspended')->count(),
                'soft_deleted'        => DB::table('users')->where('role', User::ROLE_CUSTOMER)->whereNotNull('deleted_at')->count(),
                'already_archived'    => $archivedCount,
                'with_google_id'      => DB::table('users')->where('role', User::ROLE_CUSTOMER)->whereNotNull('google_id')->count(),
            ],
            'dependent_customer_data' => [
                'addresses'                  => ! empty($customerIds) && Schema::hasTable('addresses') ? DB::table('addresses')->whereIn('user_id', $customerIds)->count() : 0,
                'carts'                      => $cartsCount,
                'cart_items'                 => $cartItemsCount,
                'wishlists'                  => $wishlistsCount,
                'wishlist_items'             => $wishlistItemsCount,
                'personal_access_tokens'     => ! empty($customerIds) && Schema::hasTable('personal_access_tokens')
                    ? DB::table('personal_access_tokens')->where('tokenable_type', User::class)->whereIn('tokenable_id', $customerIds)->count()
                    : 0,
                'sessions'                   => ! empty($customerIds) && Schema::hasTable('sessions')
                    ? DB::table('sessions')->whereIn('user_id', $customerIds)->count()
                    : 0,
                'email_verification_tokens'  => ! empty($customerIds) && Schema::hasTable('email_verification_tokens')
                    ? DB::table('email_verification_tokens')->whereIn('user_id', $customerIds)->count()
                    : 0,
                'password_reset_tokens'      => ! empty($customerEmails) && Schema::hasTable('password_reset_tokens')
                    ? DB::table('password_reset_tokens')->whereIn(DB::raw('LOWER(email)'), $customerEmails)->count()
                    : 0,
                'order_idempotency_keys'     => ! empty($customerIds) && Schema::hasTable('order_idempotency_keys')
                    ? DB::table('order_idempotency_keys')->whereIn('user_id', $customerIds)->count()
                    : 0,
            ],
            'preserved_business_records' => [
                'orders'     => ! empty($customerIds) && Schema::hasTable('orders') ? DB::table('orders')->whereIn('user_id', $customerIds)->count() : 0,
                'payments'   => ! empty($customerIds) && Schema::hasTable('payments') ? DB::table('payments')->whereIn('customer_id', $customerIds)->count() : 0,
                'quotes'     => ! empty($customerIds) && Schema::hasTable('quotes') ? DB::table('quotes')->whereIn('user_id', $customerIds)->count() : 0,
                'quotations' => ! empty($customerIds) && Schema::hasTable('quotations') ? DB::table('quotations')->whereIn('user_id', $customerIds)->count() : 0,
            ],
        ];
    }

    /**
     * Revoke all active access tokens, sessions, verification tokens, password reset tokens,
     * and remember-me credentials for the given user.
     */
    public function revokeAllAuthArtifacts(User $user, ?string $rawEmail = null): void
    {
        if (Schema::hasTable('personal_access_tokens')) {
            DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)
                ->where('tokenable_id', $user->id)
                ->delete();
        }

        if (Schema::hasTable('sessions')) {
            DB::table('sessions')->where('user_id', $user->id)->delete();
        }

        $emails = collect([$rawEmail, $user->email])
            ->map(fn ($e) => User::normalizeEmail($e !== null ? (string) $e : null))
            ->filter()
            ->unique()
            ->values()
            ->all();

        if (Schema::hasTable('email_verification_tokens')) {
            DB::table('email_verification_tokens')
                ->where(function ($q) use ($user, $emails) {
                    $q->where('user_id', $user->id);
                    if (! empty($emails) && Schema::hasColumn('email_verification_tokens', 'email')) {
                        $q->orWhereIn(DB::raw('LOWER(email)'), $emails);
                    }
                })
                ->delete();
        }

        if (Schema::hasTable('password_reset_tokens') && ! empty($emails)) {
            DB::table('password_reset_tokens')
                ->whereIn(DB::raw('LOWER(email)'), $emails)
                ->delete();
        }
    }

    /**
     * Delete customer-only ephemeral workspace data (carts, wishlists, addresses, idempotency keys).
     */
    public function clearCustomerEphemeralData(int $customerId): void
    {
        if (Schema::hasTable('carts')) {
            $cartIds = DB::table('carts')->where('user_id', $customerId)->pluck('id')->all();
            if (! empty($cartIds) && Schema::hasTable('cart_items')) {
                DB::table('cart_items')->whereIn('cart_id', $cartIds)->delete();
            }
            DB::table('carts')->where('user_id', $customerId)->delete();
        }

        if (Schema::hasTable('wishlists')) {
            $wishlistIds = DB::table('wishlists')->where('user_id', $customerId)->pluck('id')->all();
            if (! empty($wishlistIds) && Schema::hasTable('wishlist_items')) {
                DB::table('wishlist_items')->whereIn('wishlist_id', $wishlistIds)->delete();
            }
            DB::table('wishlists')->where('user_id', $customerId)->delete();
        }

        if (Schema::hasTable('addresses')) {
            DB::table('addresses')->where('user_id', $customerId)->delete();
        }

        if (Schema::hasTable('order_idempotency_keys')) {
            DB::table('order_idempotency_keys')->where('user_id', $customerId)->delete();
        }
    }

    /**
     * Determine whether the customer ID is referenced by preserved historical business or audit tables.
     */
    public function hasHistoricalBusinessReferences(int $customerId): bool
    {
        $checks = [
            ['orders', 'user_id'],
            ['payments', 'customer_id'],
            ['quotes', 'user_id'],
            ['quotations', 'user_id'],
            ['order_status_events', 'user_id'],
            ['rfq_messages', 'user_id'],
            ['quote_item_attachments', 'user_id'],
            ['activities', 'user_id'],
        ];

        foreach ($checks as [$table, $column]) {
            if (Schema::hasTable($table) && Schema::hasColumn($table, $column)) {
                if (DB::table($table)->where($column, $customerId)->exists()) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * Reset an individual customer account inside a transaction, safely preserving business records
     * via non-routable archival email tombstones or force-deleting unreferenced accounts.
     */
    public function resetSingleCustomer(User $customer): string
    {
        if ($customer->role !== User::ROLE_CUSTOMER || $customer->isAdmin() || $customer->is_super_admin) {
            throw new \LogicException("Refusing to reset non-customer account ID {$customer->id}.");
        }

        $originalEmail = $customer->email;
        $alreadyArchived = $customer->trashed()
            && User::isArchivedTombstoneEmail($originalEmail)
            && $customer->google_id === null
            && $customer->remember_token === null
            && $customer->status === 'inactive';

        $this->revokeAllAuthArtifacts($customer, $originalEmail);
        $this->clearCustomerEphemeralData((int) $customer->id);

        if ($alreadyArchived) {
            return 'already_archived';
        }

        if ($this->hasHistoricalBusinessReferences((int) $customer->id)) {
            $suffix = substr(
                hash('sha256', $customer->id . '|' . ($originalEmail ?? 'none') . '|' . microtime(true) . '|' . Str::random(16)),
                0,
                12
            );
            $archivedEmail = "archived+cust-{$customer->id}-{$suffix}@archived.invalid";

            $customer->forceFill([
                'email'               => $archivedEmail,
                'google_id'           => null,
                'password'            => Hash::make(Str::random(64)),
                'remember_token'      => null,
                'email_verified_at'   => null,
                'status'              => 'inactive',
                'b2b_approval_status' => 'rejected',
                'deleted_at'          => $customer->deleted_at ?? now(),
            ])->saveQuietly();

            return 'archived';
        }

        $customer->forceDelete();

        return 'deleted';
    }

    /**
     * Execute the controlled, transactional, idempotent customer account reset.
     *
     * @return array{dry_run: bool, pre_inventory: array, summary: array, post_inventory: array}
     */
    public function resetAllCustomerAccounts(bool $dryRun = false, ?User $actor = null): array
    {
        $preInventory = $this->inventory();

        if ($dryRun) {
            return [
                'dry_run'        => true,
                'pre_inventory'  => $preInventory,
                'summary'        => [
                    'archived_count'         => 0,
                    'deleted_count'          => 0,
                    'already_archived_count' => $preInventory['customers']['already_archived'],
                    'processed_total'        => 0,
                ],
                'post_inventory' => $preInventory,
            ];
        }

        $summary = DB::transaction(function () {
            $archived = 0;
            $deleted = 0;
            $alreadyArchived = 0;

            $customers = User::withTrashed()
                ->where('role', User::ROLE_CUSTOMER)
                ->orderBy('id')
                ->get();

            foreach ($customers as $customer) {
                $outcome = $this->resetSingleCustomer($customer);
                match ($outcome) {
                    'archived'         => $archived++,
                    'deleted'          => $deleted++,
                    'already_archived' => $alreadyArchived++,
                    default            => null,
                };
            }

            return [
                'archived_count'         => $archived,
                'deleted_count'          => $deleted,
                'already_archived_count' => $alreadyArchived,
                'processed_total'        => $archived + $deleted,
            ];
        });

        if ($summary['processed_total'] > 0) {
            $logActor = ($actor && $actor->isAdmin())
                ? $actor
                : User::where('role', User::ROLE_ADMIN)->where('is_super_admin', true)->first();

            ActivityLogger::log('customer.accounts_reset_executed', $logActor, [
                'archived_count'         => $summary['archived_count'],
                'deleted_count'          => $summary['deleted_count'],
                'already_archived_count' => $summary['already_archived_count'],
            ], $logActor);
        }

        $postInventory = $this->inventory();

        return [
            'dry_run'        => false,
            'pre_inventory'  => $preInventory,
            'summary'        => $summary,
            'post_inventory' => $postInventory,
        ];
    }
}
