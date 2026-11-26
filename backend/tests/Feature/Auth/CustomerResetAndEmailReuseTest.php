<?php

namespace Tests\Feature\Auth;

use App\Models\Address;
use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\EmailVerificationToken;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Quote;
use App\Models\Role;
use App\Models\User;
use App\Models\Wishlist;
use App\Models\WishlistItem;
use App\Services\Auth\CustomerAccountResetService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Laravel\Socialite\Contracts\User as SocialiteUserContract;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Mockery;
use Tests\TestCase;

class CustomerResetAndEmailReuseTest extends TestCase
{
    use RefreshDatabase;

    private function mockSocialiteUser(
        string $id,
        string $email,
        string $name = 'Google Buyer',
        bool $emailVerified = true
    ): void {
        $abstractUser = Mockery::mock(SocialiteUserContract::class);
        $abstractUser->shouldReceive('getId')->andReturn($id);
        $abstractUser->shouldReceive('getEmail')->andReturn($email);
        $abstractUser->shouldReceive('getName')->andReturn($name);
        $abstractUser->shouldReceive('getNickname')->andReturn($name);
        $abstractUser->shouldReceive('getAvatar')->andReturn('https://images.example.com/avatar.png');
        $abstractUser->user = [
            'sub'            => $id,
            'email'          => $email,
            'email_verified' => $emailVerified,
            'name'           => $name,
        ];

        $provider = Mockery::mock(GoogleProvider::class);
        $provider->shouldReceive('user')->once()->andReturn($abstractUser);

        Socialite::shouldReceive('driver')->with('google')->once()->andReturn($provider);
    }

    private function createOrderFixtureForCustomer(User $customer, string $orderNumber = 'AYN-RESET-001'): array
    {
        $brand = Brand::create(['name' => 'Ayaan Export ' . $orderNumber, 'slug' => Str::slug('ayaan-' . $orderNumber)]);
        $category = Category::create(['name' => 'Knitwear ' . $orderNumber, 'slug' => Str::slug('knitwear-' . $orderNumber)]);

        $product = Product::create([
            'brand_id'        => $brand->id,
            'name'            => 'Export Polo Shirt',
            'slug'            => 'export-polo-' . strtolower($orderNumber),
            'sku'             => 'SKU-' . $orderNumber,
            'wholesale_price' => 10.00,
            'msrp_price'      => 25.00,
            'stock'           => 200,
            'unit_weight_kg'  => 0.50,
            'status'          => 'published',
        ]);
        $product->categories()->attach($category->id);

        $order = Order::create([
            'order_number'          => $orderNumber,
            'user_id'               => $customer->id,
            'email'                 => $customer->email,
            'subtotal'              => 500.00,
            'total_amount'          => 500.00,
            'status'                => 'confirmed',
            'payment_status'        => 'paid',
            'payment_method'        => 'bank_transfer',
            'currency'              => 'USD',
            'shipping_name'         => $customer->name,
            'shipping_address1'     => '123 Buyer Ave',
            'shipping_city'         => 'London',
            'shipping_postal_code'  => 'EC1A 1BB',
            'shipping_country_code' => 'GB',
        ]);

        OrderItem::create([
            'order_id'     => $order->id,
            'product_id'   => $product->id,
            'product_name' => $product->name,
            'sku'          => $product->sku,
            'quantity'     => 50,
            'unit_price'   => 10.00,
            'line_total'   => 500.00,
        ]);

        $paymentId = DB::table('payments')->insertGetId([
            'order_id'       => $order->id,
            'customer_id'    => $customer->id,
            'amount'         => 500.00,
            'currency'       => 'USD',
            'payment_method' => 'bank_transfer',
            'status'         => 'verified',
            'created_at'     => now(),
            'updated_at'     => now(),
        ]);

        $quote = Quote::create([
            'rfq_number'   => 'RFQ-' . $orderNumber,
            'user_id'      => $customer->id,
            'buyer_name'   => $customer->name,
            'buyer_email'  => $customer->email,
            'company_name' => 'Ayaan Buyer Corp',
            'status'       => 'SUBMITTED',
        ]);

        return compact('product', 'order', 'paymentId', 'quote');
    }

    public function test_controlled_customer_reset_clears_all_customer_states_while_preserving_admins_and_business_records(): void
    {
        $superAdmin = User::factory()->create([
            'name'           => 'Root Super Admin',
            'email'          => 'superadmin@ayaanclothing.com',
            'password'       => Hash::make('SuperAdminPass1!'),
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status'         => 'active',
        ]);

        $staffAdmin = User::factory()->create([
            'name'           => 'Staff Operator',
            'email'          => 'staff@ayaanclothing.com',
            'password'       => Hash::make('StaffAdminPass1!'),
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status'         => 'active',
        ]);

        // Active customer WITH historical order, payment & RFQ + addresses/cart/wishlist/tokens/session
        $activeWithHistory = User::factory()->create([
            'name'           => 'Buyer With History',
            'email'          => 'history.buyer@example.com',
            'google_id'      => 'google-hist-001',
            'password'       => Hash::make('OldSecret123!'),
            'remember_token' => Str::random(60),
            'role'           => User::ROLE_CUSTOMER,
            'status'         => 'active',
        ]);
        $fixture = $this->createOrderFixtureForCustomer($activeWithHistory, 'ORD-HIST-100');

        Address::create([
            'user_id'        => $activeWithHistory->id,
            'name'           => 'Buyer With History',
            'address_line_1' => '100 Main St',
            'city'           => 'New York',
            'postal_code'    => '10001',
            'country_code'   => 'US',
            'is_default'     => true,
        ]);
        $cart = Cart::create(['user_id' => $activeWithHistory->id, 'status' => 'active']);
        CartItem::create([
            'cart_id'    => $cart->id,
            'product_id' => $fixture['product']->id,
            'quantity'   => 10,
            'unit_price' => 10.00,
        ]);
        $wishlist = Wishlist::create(['user_id' => $activeWithHistory->id]);
        WishlistItem::create(['wishlist_id' => $wishlist->id, 'product_id' => $fixture['product']->id]);

        $oldToken = $activeWithHistory->createToken('old_customer_token')->plainTextToken;
        EmailVerificationToken::create([
            'user_id'    => $activeWithHistory->id,
            'email'      => $activeWithHistory->email,
            'token_hash' => hash('sha256', 'verify-token'),
            'expires_at' => now()->addHours(24),
        ]);
        Password::broker('users')->createToken($activeWithHistory);
        DB::table('sessions')->insert([
            'id'            => Str::random(40),
            'user_id'       => $activeWithHistory->id,
            'ip_address'    => '127.0.0.1',
            'user_agent'    => 'PHPUnit',
            'payload'       => base64_encode('test'),
            'last_activity' => time(),
        ]);

        // Deactivated, suspended, and soft-deleted customers WITHOUT historical transactions
        $deactivatedCustomer = User::factory()->create([
            'email'     => 'deactivated.buyer@example.com',
            'google_id' => 'google-deact-002',
            'password'  => Hash::make('OldPass2!'),
            'role'      => User::ROLE_CUSTOMER,
            'status'    => 'inactive',
        ]);
        $suspendedCustomer = User::factory()->create([
            'email'    => 'suspended.buyer@example.com',
            'password' => Hash::make('OldPass3!'),
            'role'     => User::ROLE_CUSTOMER,
            'status'   => 'suspended',
        ]);
        $trashedCustomer = User::factory()->create([
            'email'     => 'trashed.buyer@example.com',
            'google_id' => 'google-trash-004',
            'password'  => Hash::make('OldPass4!'),
            'role'      => User::ROLE_CUSTOMER,
            'status'    => 'active',
        ]);
        $trashedCustomer->delete();

        // Dry run first makes zero mutations
        $exitDry = Artisan::call('app:reset-customer-accounts', ['--dry-run' => true]);
        $this->assertSame(0, $exitDry);
        $this->assertEquals(1, User::where('email', 'history.buyer@example.com')->count());

        // Execute controlled reset
        $exitExec = Artisan::call('app:reset-customer-accounts', ['--force' => true]);
        $this->assertSame(0, $exitExec);

        // 1. Admins preserved completely
        $this->assertDatabaseHas('users', ['id' => $superAdmin->id, 'email' => 'superadmin@ayaanclothing.com', 'is_super_admin' => true]);
        $this->assertDatabaseHas('users', ['id' => $staffAdmin->id, 'email' => 'staff@ayaanclothing.com', 'role' => User::ROLE_ADMIN]);

        // 2. Customer with history was archived cleanly (email released to @archived.invalid, soft-deleted, google_id/tokens cleared)
        $archived = User::withTrashed()->find($activeWithHistory->id);
        $this->assertNotNull($archived);
        $this->assertTrue($archived->trashed());
        $this->assertTrue(User::isArchivedTombstoneEmail($archived->email));
        $this->assertNull($archived->google_id);
        $this->assertNull($archived->remember_token);
        $this->assertSame('inactive', $archived->status);
        $this->assertFalse(Hash::check('OldSecret123!', $archived->password));

        // 3. Ephemeral & auth records cleared
        $this->assertSame(0, Address::where('user_id', $activeWithHistory->id)->count());
        $this->assertSame(0, Cart::where('user_id', $activeWithHistory->id)->count());
        $this->assertSame(0, Wishlist::where('user_id', $activeWithHistory->id)->count());
        $this->assertSame(0, EmailVerificationToken::where('user_id', $activeWithHistory->id)->count());
        $this->assertSame(0, DB::table('sessions')->where('user_id', $activeWithHistory->id)->count());
        $this->assertSame(0, DB::table('password_reset_tokens')->whereRaw('LOWER(email) = ?', ['history.buyer@example.com'])->count());
        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $activeWithHistory->id)->count());

        // 4. Customers without history were cleanly force-deleted
        $this->assertNull(User::withTrashed()->find($deactivatedCustomer->id));
        $this->assertNull(User::withTrashed()->find($suspendedCustomer->id));
        $this->assertNull(User::withTrashed()->find($trashedCustomer->id));

        // 5. Business records remain 100% intact
        $this->assertDatabaseHas('orders', [
            'id'           => $fixture['order']->id,
            'order_number' => 'ORD-HIST-100',
            'user_id'      => $activeWithHistory->id,
            'total_amount' => 500.00,
        ]);
        $this->assertDatabaseHas('payments', ['id' => $fixture['paymentId'], 'customer_id' => $activeWithHistory->id]);
        $this->assertDatabaseHas('quotes', ['id' => $fixture['quote']->id, 'user_id' => $activeWithHistory->id]);

        // 6. Old bearer token cannot authenticate
        $this->withHeader('Authorization', 'Bearer ' . $oldToken)
            ->getJson('/api/v1/users/me')
            ->assertStatus(401);

        // 7. Rerunning reset is idempotent with zero new mutations
        $secondRun = app(CustomerAccountResetService::class)->resetAllCustomerAccounts(dryRun: false);
        $this->assertSame(0, $secondRun['summary']['processed_total']);
        $this->assertSame(1, $secondRun['summary']['already_archived_count']);
        $this->assertSame(2, $secondRun['post_inventory']['admins_preserved']['total_admins']);
        $this->assertSame(1, $secondRun['post_inventory']['preserved_business_records']['orders']);

        // 8. Existing admins can still authenticate normally
        $this->postJson('/api/v1/auth/admin/login', [
            'email'    => 'superadmin@ayaanclothing.com',
            'password' => 'SuperAdminPass1!',
        ])->assertStatus(200);
        $this->postJson('/api/v1/auth/admin/login', [
            'email'    => 'Staff@AyaanClothing.com',
            'password' => 'StaffAdminPass1!',
        ])->assertStatus(200);
    }

    public function test_released_emails_from_deleted_deactivated_and_archived_customers_can_reregister_and_isolate_old_credentials(): void
    {
        $customer = User::factory()->create([
            'name'     => 'Original Buyer',
            'email'    => 'reusable.buyer@example.com',
            'password' => Hash::make('OldPassword123!'),
            'role'     => User::ROLE_CUSTOMER,
            'status'   => 'active',
        ]);
        $oldId = $customer->id;
        $this->createOrderFixtureForCustomer($customer, 'ORD-REUSE-01');

        $oldToken = $customer->createToken('legacy_token')->plainTextToken;

        // Soft-delete via admin endpoint -> old password & token immediately invalidated & login gives generic error
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN, 'is_super_admin' => true]);
        $adminTok = $admin->createToken('adm_tok')->plainTextToken;
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer ' . $adminTok)
            ->deleteJson("/api/v1/admin/customers/{$oldId}")
            ->assertOk();

        $oldLoginRes = $this->postJson('/api/v1/auth/login', [
            'email'    => 'reusable.buyer@example.com',
            'password' => 'OldPassword123!',
        ]);
        $oldLoginRes->assertStatus(422);
        $this->assertSame('The provided credentials do not match our records.', $oldLoginRes->json('errors.email.0'));
        $this->assertStringNotContainsString('previously deactivated or deleted', strtolower((string) $oldLoginRes->json('message')));

        // Register brand-new customer with mixed-case email of deleted user -> succeeds!
        $regRes = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Brand New Buyer',
            'email'                 => '  Reusable.Buyer@Example.Com  ',
            'password'              => 'FreshSecret789!',
            'password_confirmation' => 'FreshSecret789!',
        ]);
        $regRes->assertStatus(201);
        $newId = $regRes->json('data.user.id');
        $newToken = $regRes->json('data.token');

        $this->assertNotSame($oldId, $newId);
        $this->assertSame('reusable.buyer@example.com', $regRes->json('data.user.email'));
        $this->assertSame(User::ROLE_CUSTOMER, $regRes->json('data.user.role'));

        // Old account remains soft-deleted and NOT auto-restored
        $this->assertSoftDeleted('users', ['id' => $oldId]);

        // Admin cannot restore conflicting soft-deleted record now that email is re-taken
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer ' . $adminTok)
            ->postJson("/api/v1/admin/customers/{$oldId}/restore")
            ->assertStatus(422);

        // Old password and old Sanctum token do NOT authenticate the new account
        $this->postJson('/api/v1/auth/login', [
            'email'    => 'reusable.buyer@example.com',
            'password' => 'OldPassword123!',
        ])->assertStatus(422);
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer ' . $oldToken)
            ->getJson('/api/v1/users/me')
            ->assertStatus(401);

        // Duplicate active registration in any case fails 422
        $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Duplicate Attempt',
            'email'                 => 'REUSABLE.BUYER@example.com',
            'password'              => 'AnotherPass123!',
            'password_confirmation' => 'AnotherPass123!',
        ])->assertStatus(422)->assertJsonValidationErrors(['email']);

        // New account logs in case-insensitively and reaches customer dashboard profile
        $this->postJson('/api/v1/auth/login', [
            'email'    => 'REUSABLE.BUYER@example.com',
            'password' => 'FreshSecret789!',
        ])->assertStatus(200);

        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer ' . $newToken)
            ->getJson('/api/v1/users/me')
            ->assertStatus(200)
            ->assertJsonPath('data.id', $newId);

        // Reset archives historical account -> archived tombstone email also never blocks fresh registration
        app(CustomerAccountResetService::class)->resetAllCustomerAccounts(dryRun: false);
        $this->assertTrue(User::isArchivedTombstoneEmail(User::withTrashed()->find($oldId)->email));

        $afterArchiveReg = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Post Archive Registration',
            'email'                 => 'reusable.buyer@example.com',
            'password'              => 'ThirdFreshPass123!',
            'password_confirmation' => 'ThirdFreshPass123!',
        ]);
        $afterArchiveReg->assertStatus(201);
        $this->assertSame('ORD-REUSE-01', Order::first()->order_number);
    }

    public function test_super_admin_can_provision_new_admin_using_released_customer_email_while_blocking_public_escalation(): void
    {
        Mail::fake();

        $superAdmin = User::factory()->create([
            'email'          => 'root@ayaanclothing.com',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status'         => 'active',
        ]);

        $opsRole = Role::firstOrCreate(['slug' => 'ops_manager'], ['name' => 'Ops Manager', 'is_active' => true]);

        $customer = User::factory()->create([
            'email'    => 'promoted.candidate@example.com',
            'password' => Hash::make('OldCustomerPass1!'),
            'role'     => User::ROLE_CUSTOMER,
            'status'   => 'active',
        ]);
        $oldCustomerToken = $customer->createToken('cust_tok')->plainTextToken;

        // Public registration attempts for admin/super_admin are strictly rejected
        $this->postJson('/api/v1/auth/register', [
            'name'     => 'Malicious Signup',
            'email'    => 'attacker@example.com',
            'password' => 'SecretPass123!',
            'role'     => 'admin',
        ])->assertStatus(422)->assertJsonValidationErrors(['role']);

        $this->postJson('/api/v1/auth/register', [
            'name'     => 'Malicious Super Signup',
            'email'    => 'attacker2@example.com',
            'password' => 'SecretPass123!',
            'role'     => 'super_admin',
        ])->assertStatus(422)->assertJsonValidationErrors(['role']);

        // Reset releases the customer email
        app(CustomerAccountResetService::class)->resetAllCustomerAccounts(dryRun: false);

        // Unauthorized customer cannot call admin creation endpoint
        $freshBuyer = User::factory()->create(['role' => User::ROLE_CUSTOMER, 'status' => 'active']);
        $freshBuyerToken = $freshBuyer->createToken('buyer_tok')->plainTextToken;
        $this->withHeader('Authorization', 'Bearer ' . $freshBuyerToken)
            ->postJson('/api/v1/admin/administrators', [
                'name'  => 'Unauthorized',
                'email' => 'unauth@example.com',
            ])->assertStatus(403);

        // Super Admin provisions fresh admin with released email (case-insensitive normalization verified)
        $this->app['auth']->forgetGuards();
        $superAdminToken = $superAdmin->createToken('sa_tok')->plainTextToken;
        $createAdminRes = $this->withHeader('Authorization', 'Bearer ' . $superAdminToken)
            ->postJson('/api/v1/admin/administrators', [
                'name'            => 'New Admin From Released Email',
                'email'           => '  Promoted.Candidate@Example.Com  ',
                'password'        => 'StrongAdminPass2026!',
                'send_invitation' => false,
                'role_slugs'      => [$opsRole->slug],
            ]);
        $createAdminRes->assertStatus(201)
            ->assertJsonPath('data.email', 'promoted.candidate@example.com')
            ->assertJsonPath('data.role', User::ROLE_ADMIN)
            ->assertJsonPath('data.is_super_admin', false);

        $newAdminId = $createAdminRes->json('data.id');
        $this->assertNotSame($customer->id, $newAdminId);

        // Duplicate active admin/customer check rejects reusing active admin email
        $this->withHeader('Authorization', 'Bearer ' . $superAdminToken)
            ->postJson('/api/v1/admin/administrators', [
                'name'  => 'Dup Admin',
                'email' => 'PROMOTED.CANDIDATE@example.com',
            ])->assertStatus(422);
        $this->postJson('/api/v1/auth/register', [
            'name'     => 'Dup Customer',
            'email'    => 'promoted.candidate@example.com',
            'password' => 'Secret123!',
        ])->assertStatus(422);

        // Old customer token & password fail; new admin logs into /auth/admin/login and fails /auth/login
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer ' . $oldCustomerToken)
            ->getJson('/api/v1/admin/dashboard')
            ->assertStatus(401);

        $this->postJson('/api/v1/auth/admin/login', [
            'email'    => 'promoted.candidate@example.com',
            'password' => 'OldCustomerPass1!',
        ])->assertStatus(422);

        $this->postJson('/api/v1/auth/login', [
            'email'    => 'promoted.candidate@example.com',
            'password' => 'StrongAdminPass2026!',
        ])->assertStatus(422);

        $adminLoginRes = $this->postJson('/api/v1/auth/admin/login', [
            'email'    => 'Promoted.Candidate@Example.com',
            'password' => 'StrongAdminPass2026!',
        ]);
        $adminLoginRes->assertStatus(200);
        $adminToken = $adminLoginRes->json('data.token');

        // Customer route rejects admin token
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer ' . $adminToken)
            ->getJson('/api/v1/users/me')
            ->assertStatus(403);
    }

    public function test_google_oauth_password_reset_verification_and_throttling_work_with_released_emails(): void
    {
        Mail::fake();
        Config::set('services.google.client_id', 'test-client-id');
        Config::set('services.google.client_secret', 'test-client-secret');

        $deleted = User::factory()->create([
            'email'     => 'google.reusable@example.com',
            'google_id' => 'google-old-sub-111',
            'role'      => User::ROLE_CUSTOMER,
            'status'    => 'active',
        ]);
        $deleted->delete();

        // Previously soft-deleted Google user can re-register smoothly as a fresh customer with new google_id
        $this->mockSocialiteUser('google-new-sub-222', 'Google.Reusable@Example.com', 'Fresh Google Buyer', true);
        $googleRes = $this->getJson('/api/v1/auth/google/callback');
        $googleRes->assertStatus(200)
            ->assertJsonPath('data.user.email', 'google.reusable@example.com')
            ->assertJsonPath('data.user.role', User::ROLE_CUSTOMER);

        $newUserId = $googleRes->json('data.user.id');
        $this->assertNotSame($deleted->id, $newUserId);
        $this->assertStringNotContainsString('previously deactivated or deleted', strtolower((string) $googleRes->json('message')));

        // Takeover protection: another Google subject claiming the same email must be rejected 403
        $this->mockSocialiteUser('google-attacker-sub-999', 'google.reusable@example.com', 'Spoof', true);
        $hijackRes = $this->getJson('/api/v1/auth/google/callback');
        $hijackRes->assertStatus(403);

        // Password reset + email verification enabled flow on a re-registered standard customer
        Config::set('auth.verification.enabled', true);
        $releasedEmail = 'reverify.buyer@example.com';
        $prior = User::factory()->create([
            'email'    => $releasedEmail,
            'password' => Hash::make('OldPw123!'),
            'role'     => User::ROLE_CUSTOMER,
        ]);
        $oldResetToken = Password::broker('users')->createToken($prior);
        app(CustomerAccountResetService::class)->resetAllCustomerAccounts(dryRun: false);

        // Old reset token must no longer work
        $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $oldResetToken,
            'email'                 => $releasedEmail,
            'password'              => 'Hijack123!',
            'password_confirmation' => 'Hijack123!',
        ])->assertStatus(422);

        $reg = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Verified Buyer',
            'email'                 => $releasedEmail,
            'password'              => 'InitialPass123!',
            'password_confirmation' => 'InitialPass123!',
        ]);
        $reg->assertStatus(201)->assertJsonPath('data.requires_verification', true);

        $freshUser = User::whereNormalizedEmail($releasedEmail)->firstOrFail();
        $newResetToken = Password::broker('users')->createToken($freshUser);
        $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $newResetToken,
            'email'                 => 'Reverify.Buyer@Example.com',
            'password'              => 'UpdatedPass456!',
            'password_confirmation' => 'UpdatedPass456!',
        ])->assertStatus(200);

        $this->postJson('/api/v1/auth/login', [
            'email'    => $releasedEmail,
            'password' => 'UpdatedPass456!',
        ])->assertStatus(200);

        // Login rate limiting (auth-login limiter allows 10/min per email|ip)
        for ($i = 0; $i < 12; $i++) {
            $res = $this->postJson('/api/v1/auth/login', [
                'email'    => 'ratelimit.check@example.com',
                'password' => 'WrongPass123!',
            ]);
            if ($res->status() === 429) {
                $this->assertSame(429, $res->status());
                return;
            }
        }
        $this->fail('Expected auth-login rate limiter to trigger HTTP 429 after repeated failed login attempts.');
    }
}
