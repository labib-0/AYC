<?php

use App\Http\Controllers\Api\V1\AddressController;
use App\Http\Controllers\Api\V1\Admin\ActivityController as AdminActivityController;
use App\Http\Controllers\Api\V1\Admin\AdminImpersonationController;
use App\Http\Controllers\Api\V1\Admin\AdminPasswordManagementController;
use App\Http\Controllers\Api\V1\Admin\AdminUserController;
use App\Http\Controllers\Api\V1\Admin\AnalyticsController as AdminAnalyticsController;
use App\Http\Controllers\Api\V1\Admin\CouponController as AdminCouponController;
use App\Http\Controllers\Api\V1\Admin\CouponAdminBindingController;
use App\Http\Controllers\Api\V1\Admin\CouponSalesReportController;
use App\Http\Controllers\Api\V1\Admin\CustomerController as AdminCustomerController;
use App\Http\Controllers\Api\V1\Admin\DashboardController as AdminDashboardController;
use App\Http\Controllers\Api\V1\Admin\InventoryController as AdminInventoryController;
use App\Http\Controllers\Api\V1\Admin\SupplierController as AdminSupplierController;
use App\Http\Controllers\Api\V1\Admin\OrderController as AdminOrderController;
use App\Http\Controllers\Api\V1\Admin\PosController as AdminPosController;
use App\Http\Controllers\Api\V1\Admin\RbacController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\BrandController;
use App\Http\Controllers\Api\V1\CartController;
use App\Http\Controllers\Api\V1\CategoryController;
use App\Http\Controllers\Api\V1\CouponController;
use App\Http\Controllers\Api\V1\EmailVerificationController;
use App\Http\Controllers\Api\V1\GoogleAuthController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\Admin\HomepageManagementController as AdminHomepageManagementController;
use App\Http\Controllers\Api\V1\HomepageController;
use App\Http\Controllers\Api\V1\OrderController;
use App\Http\Controllers\Api\V1\PaymentWebhookController;
use App\Http\Controllers\Api\V1\ProductController;
use App\Http\Controllers\Api\V1\QuotationController;
use App\Http\Controllers\Api\V1\RfqAttachmentController;
use App\Http\Controllers\Api\V1\RfqController;
use App\Http\Controllers\Api\V1\SearchController;
use App\Http\Controllers\Api\V1\SecurityController;
use App\Http\Controllers\Api\V1\ShippingController;
use App\Http\Controllers\Api\V1\UserController;
use App\Http\Controllers\Api\V1\WishlistController;
use App\Http\Controllers\Api\V1\UploadController;
use App\Http\Controllers\Api\V1\PublicSettingsController;
use App\Http\Controllers\Api\V1\Admin\AdminSettingsController;
use App\Http\Controllers\Api\V1\Admin\AdminStorefrontPreviewGrantController;
use App\Http\Controllers\Api\V1\PublicCmsPageController;
use App\Http\Controllers\Api\V1\Admin\AdminCmsPageController;
use App\Http\Controllers\Api\V1\PublicFormSubmissionController;
use App\Http\Controllers\Api\V1\Admin\AdminFormSubmissionController;
use App\Http\Controllers\Api\V1\GeolocationController;
use App\Http\Controllers\Api\V1\Internal\InternalStorefrontAccessController;
use App\Http\Controllers\Api\V1\Admin\AdminDocumentSettingsController;
use App\Http\Controllers\Api\V1\Admin\MarketingController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes (v1)
|--------------------------------------------------------------------------
|
| Prefix: /api/v1/...
| Base URL: http://localhost:8000/api/v1
|
*/

Route::get('/health', [HealthController::class, 'check']);

Route::prefix('v1')->middleware('throttle:api')->group(function () {

    // Health & System Info
    Route::get('/health', [HealthController::class, 'check']);

    // Public Storefront Settings & Legal Pages
    Route::get('/settings/public', [PublicSettingsController::class, 'getPublicSettings']);
    Route::get('/seo/homepage', [PublicSettingsController::class, 'getHomepageSeo']);
    Route::get('/seo/global', [PublicSettingsController::class, 'getGlobalSeo']);
    Route::get('/legal/{type}', [PublicSettingsController::class, 'getLegalPage']);
    Route::get('/faqs', [PublicSettingsController::class, 'getFaqs']);

    // Public Storefront CMS Pages
    Route::prefix('pages')->middleware('storefront.country.access')->group(function () {
        Route::get('/footer', [PublicCmsPageController::class, 'footer']);
        Route::get('/published', [PublicCmsPageController::class, 'published']);
        Route::get('/{slug}', [PublicCmsPageController::class, 'show']);
    });

    // Public Form Submissions (Storefront Country Access Enforced)
    Route::post('/public/forms/{formKey}/submissions', [PublicFormSubmissionController::class, 'submit'])
        ->middleware(['throttle:15,1', 'storefront.country.access']);

    // Public Storefront Geolocation Detection (Reusing stevebauman/location & MaxMind GeoLite2)
    Route::get('/geolocation/detect', [GeolocationController::class, 'detect']);
    Route::get('/location/detect', [GeolocationController::class, 'detect']);

    // General-purpose Admin Media Upload
    Route::middleware(['auth:sanctum', 'role:admin'])->post('/upload', [UploadController::class, 'upload']);

    // Native Bot Mitigation Nonce Provider
    Route::get('/security/form-token', [SecurityController::class, 'getFormToken']);

    // Authentication Endpoints
    Route::prefix('auth')->group(function () {
        Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:auth-register');
        // Public Customer Login (default and explicit alias)
        Route::post('/login', [AuthController::class, 'login'])->name('login')->middleware('throttle:auth-login');
        Route::post('/customer/login', [AuthController::class, 'login'])->middleware('throttle:auth-login');
        // Dedicated Administrator Login
        Route::post('/admin/login', [AuthController::class, 'adminLogin'])->name('admin.login')->middleware('throttle:admin-login');
        
        // Password Reset Endpoints (Customer)
        Route::post('/password/forgot', [AuthController::class, 'forgotPassword'])->middleware('throttle:password-reset');
        Route::post('/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:password-reset');
        Route::post('/password/reset', [AuthController::class, 'resetPassword'])->middleware('throttle:password-reset');
        Route::post('/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:password-reset');

        // Password Reset Endpoints (Administrator)
        Route::post('/admin/password/forgot', [AuthController::class, 'adminForgotPassword'])->middleware('throttle:password-reset');
        Route::post('/admin/forgot-password', [AuthController::class, 'adminForgotPassword'])->middleware('throttle:password-reset');
        Route::post('/admin/password/reset', [AuthController::class, 'adminResetPassword'])->middleware('throttle:password-reset');
        Route::post('/admin/reset-password', [AuthController::class, 'adminResetPassword'])->middleware('throttle:password-reset');

        // Administrator Onboarding Account Setup via Invitation Token
        Route::post('/admin/setup-account', [AuthController::class, 'setupAdminAccount'])->middleware('throttle:password-reset');
        Route::post('/setup-account', [AuthController::class, 'setupAdminAccount'])->middleware('throttle:password-reset');

        // Email Verification Endpoints
        Route::get('/email/verify/{id}/{hash}', [EmailVerificationController::class, 'verify'])
            ->name('verification.verify')
            ->middleware('throttle:verification-verify');
        Route::post('/email/verify-with-credentials', [EmailVerificationController::class, 'verifyWithCredentials'])
            ->middleware('throttle:verification-verify');
        Route::post('/email/verification-notification', [EmailVerificationController::class, 'resend'])
            ->name('verification.send')
            ->middleware('throttle:verification-resend');
        Route::post('/email/verify/resend', [EmailVerificationController::class, 'resend'])
            ->middleware('throttle:verification-resend');
        Route::get('/email/verification-status', [EmailVerificationController::class, 'status'])
            ->middleware('throttle:60,1');

        // Google OAuth Endpoints (Customer Only)
        // Decoupled from generic browsing api limiter; isolated under dedicated google-oauth limiter
        Route::middleware(['web'])->withoutMiddleware('throttle:api')->group(function () {
            Route::get('/google/redirect', [GoogleAuthController::class, 'redirect'])
                ->middleware('throttle:google-oauth');
            Route::get('/google/callback', [GoogleAuthController::class, 'callback'])
                ->middleware('throttle:google-oauth');
            Route::match(['GET', 'POST'], '/google/exchange', [GoogleAuthController::class, 'exchange'])
                ->middleware('throttle:google-oauth');
        });

        Route::middleware(['auth:sanctum', 'impersonation'])->group(function () {
            Route::post('/logout', [AuthController::class, 'logout']);
            Route::get('/me', [AuthController::class, 'me']);
            Route::post('/change-password', [AuthController::class, 'changePassword']);
        });
    });

    // User Profile (Customer — Storefront Country Access Enforced)
    Route::middleware(['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access'])->prefix('users')->group(function () {
        Route::get('/me', [UserController::class, 'me']);
        Route::put('/me', [UserController::class, 'update']);
    });

    // Addresses (Customer — Storefront Country Access Enforced)
    Route::middleware(['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access'])->prefix('addresses')->group(function () {
        Route::get('/', [AddressController::class, 'index']);
        Route::post('/', [AddressController::class, 'store']);
        Route::put('/{id}', [AddressController::class, 'update']);
        Route::delete('/{id}', [AddressController::class, 'destroy']);
    });

    // Search Suggestions & History
    Route::get('/search/suggestions', [SearchController::class, 'suggestions'])
        ->middleware(['throttle:search-suggestions', 'storefront.country.access']);
    Route::get('/search/history', [SearchController::class, 'getHistory'])
        ->middleware('storefront.country.access');
    Route::post('/search/history', [SearchController::class, 'recordHistory'])
        ->middleware('storefront.country.access');
    Route::delete('/search/history', [SearchController::class, 'deleteHistory'])
        ->middleware('storefront.country.access');

    // Homepage / Landing Page Configuration (Public Storefront)
    Route::get('/homepage', [HomepageController::class, 'index'])
        ->middleware('storefront.country.access');
    Route::get('/homepage/hot-sale-products', [HomepageController::class, 'hotSaleProducts'])
        ->middleware('storefront.country.access');

    // Products (Public + Admin)
    Route::prefix('products')->group(function () {
        Route::middleware(['auth:sanctum', 'role:admin'])->group(function () {
            Route::get('/suppliers', [ProductController::class, 'suppliers'])
                ->middleware('permission:product.view|product.create|product.edit');
            Route::get('/trashed', [ProductController::class, 'trashed'])
                ->middleware('permission:product.delete|product.restore');
            Route::post('/{id}/restore', [ProductController::class, 'restore'])
                ->middleware('permission:product.restore|product.delete');
        });

        // Public Catalog Endpoints (Enforce Storefront Country Access)
        Route::middleware('storefront.country.access')->group(function () {
            Route::get('/featured', [ProductController::class, 'featured']);
            Route::get('/hot-sale', [ProductController::class, 'hotSale']);
            Route::get('/statistics', [ProductController::class, 'statistics']);
            Route::get('/check-uniqueness', [ProductController::class, 'checkUniqueness']);
            Route::post('/bulk-offer-sheet', [ProductController::class, 'bulkOfferSheet']);
            Route::get('/', [ProductController::class, 'index'])->middleware('throttle:products-browse');
            Route::get('/slug/{slug}', [ProductController::class, 'show']);
            Route::get('/{slugOrId}/shipping-specs', [ProductController::class, 'shippingSpecs']);
            Route::get('/{slugOrId}/shipping-rate', [ShippingController::class, 'resolveProductRate']);
            Route::get('/{slugOrId}/offer-sheet', [ProductController::class, 'offerSheet']);
            Route::get('/{slugOrId}/offer-sheet/pdf', [ProductController::class, 'offerSheet']);
            Route::get('/{slugOrId}', [ProductController::class, 'show']);
        });

        Route::middleware(['auth:sanctum', 'role:admin'])->group(function () {
            Route::post('/offer-sheets/rebuild-all', [ProductController::class, 'rebuildAllOfferSheets'])
                ->middleware('permission:product.edit');
            Route::post('/{id}/offer-sheet/regenerate', [ProductController::class, 'regenerateOfferSheet'])
                ->middleware('permission:product.edit');
            Route::put('/reorder', [ProductController::class, 'reorder'])
                ->middleware('permission:product.edit');
            Route::post('/reorder', [ProductController::class, 'reorder'])
                ->middleware('permission:product.edit');
            Route::match(['put', 'post'], '/{id}/position', [ProductController::class, 'updatePosition'])
                ->middleware('permission:product.edit');
            Route::match(['put', 'post'], '/{id}/sort-position', [ProductController::class, 'updatePosition'])
                ->middleware('permission:product.edit');
            Route::post('/', [ProductController::class, 'store'])
                ->middleware('permission:product.create');
            Route::post('/bulk-publish', [ProductController::class, 'bulkPublish'])
                ->middleware('permission:product.publish');
            Route::post('/bulk-delete', [ProductController::class, 'bulkDestroy'])
                ->middleware('permission:product.delete');
            Route::put('/{id}', [ProductController::class, 'update'])
                ->middleware('permission:product.edit|product.save_draft');
            Route::patch('/{id}/toggle-storefront-visibility', [ProductController::class, 'toggleStorefrontVisibility'])
                ->middleware('permission:product.edit');
            Route::match(['patch', 'post'], '/{id}/toggle-pin', [ProductController::class, 'togglePin'])
                ->middleware('permission:product.edit');
            Route::post('/{id}/pin', [ProductController::class, 'pin'])
                ->middleware('permission:product.edit');
            Route::post('/{id}/unpin', [ProductController::class, 'unpin'])
                ->middleware('permission:product.edit');
            Route::post('/{id}/mark-sold-out', [ProductController::class, 'markSoldOut'])
                ->middleware('permission:product.edit');
            Route::get('/{id}/stock-history', [AdminInventoryController::class, 'productHistory'])
                ->middleware('permission:inventory.audit');
            Route::delete('/{id}', [ProductController::class, 'destroy'])
                ->middleware('permission:product.delete');
            Route::post('/{id}/images', [ProductController::class, 'uploadImage'])
                ->middleware('permission:product.edit|product.create|product.image.upload');
            Route::delete('/{id}/images/{imageId}', [ProductController::class, 'deleteImage'])
                ->middleware('permission:product.edit|product.image.delete');
            Route::put('/{id}/images/reorder', [ProductController::class, 'reorderImages'])
                ->middleware('permission:product.edit|product.image.reorder');
            Route::get('/{id}/sea-cargo-rates', [ProductController::class, 'getSeaCargoRates'])
                ->middleware('permission:product.view|product.edit|product.shipping_profile.manage|product.pricing.manage');
            Route::put('/{id}/sea-cargo-rates', [ProductController::class, 'updateSeaCargoRates'])
                ->middleware('permission:product.edit|product.shipping_profile.manage|product.pricing.manage');
            Route::put('/{id}/sea-cargo-rates/{countryCode}', [ProductController::class, 'upsertSeaCargoCountryRate'])
                ->middleware('permission:product.edit|product.shipping_profile.manage|product.pricing.manage');
            Route::delete('/{id}/sea-cargo-rates/{countryCode}', [ProductController::class, 'deleteSeaCargoCountryRate'])
                ->middleware('permission:product.edit|product.shipping_profile.manage|product.pricing.manage');
        });
    });

    // Categories
    Route::prefix('categories')->group(function () {
        // Public Catalog Endpoints (Enforce Storefront Country Access)
        Route::middleware('storefront.country.access')->group(function () {
            Route::get('/landing', [CategoryController::class, 'landing']);
            Route::get('/', [CategoryController::class, 'index']);
            Route::get('/{slug}', [CategoryController::class, 'show']);
        });

        Route::middleware(['auth:sanctum', 'role:admin'])->group(function () {
            Route::put('/reorder', [CategoryController::class, 'reorder'])
                ->middleware('permission:category.edit');
            Route::post('/reorder', [CategoryController::class, 'reorder'])
                ->middleware('permission:category.edit');
            Route::match(['put', 'post'], '/{id}/position', [CategoryController::class, 'updatePosition'])
                ->middleware('permission:category.edit');
            Route::match(['put', 'post'], '/{id}/sort-position', [CategoryController::class, 'updatePosition'])
                ->middleware('permission:category.edit');
            Route::post('/', [CategoryController::class, 'store'])
                ->middleware('permission:category.create');
            Route::put('/{id}', [CategoryController::class, 'update'])
                ->middleware('permission:category.edit');
            Route::delete('/{id}', [CategoryController::class, 'destroy'])
                ->middleware('permission:category.delete');
        });
    });

    // Brands
    Route::prefix('brands')->group(function () {
        // Public Catalog Endpoints (Enforce Storefront Country Access)
        Route::middleware('storefront.country.access')->group(function () {
            Route::get('/landing', [BrandController::class, 'landing']);
            Route::get('/', [BrandController::class, 'index']);
            Route::get('/{slug}', [BrandController::class, 'show']);
        });

        Route::middleware(['auth:sanctum', 'role:admin'])->group(function () {
            Route::put('/reorder', [BrandController::class, 'reorder'])
                ->middleware('permission:brand.edit');
            Route::post('/reorder', [BrandController::class, 'reorder'])
                ->middleware('permission:brand.edit');
            Route::match(['put', 'post'], '/{id}/position', [BrandController::class, 'updatePosition'])
                ->middleware('permission:brand.edit');
            Route::match(['put', 'post'], '/{id}/sort-position', [BrandController::class, 'updatePosition'])
                ->middleware('permission:brand.edit');
            Route::post('/', [BrandController::class, 'store'])
                ->middleware('permission:brand.create');
            Route::put('/{id}', [BrandController::class, 'update'])
                ->middleware('permission:brand.edit');
            Route::delete('/{id}', [BrandController::class, 'destroy'])
                ->middleware('permission:brand.delete');
        });
    });

    // Cart (Session / Authenticated)
    Route::prefix('cart')->middleware(['throttle:cart-mutations', 'storefront.country.access'])->group(function () {
        Route::get('/', [CartController::class, 'index']);
        Route::post('/', [CartController::class, 'addItem']);
        Route::post('/items', [CartController::class, 'addItem']);
        Route::post('/revalidate', [CartController::class, 'revalidate']);
        Route::post('/validate', [CartController::class, 'revalidate']);
        Route::post('/merge', [CartController::class, 'merge']);
        Route::put('/items', [CartController::class, 'updateItem']);
        Route::put('/{id}', [CartController::class, 'updateItem']);
        Route::delete('/items/bulk', [CartController::class, 'bulkRemoveItems']);
        Route::post('/items/bulk-delete', [CartController::class, 'bulkRemoveItems']);
        Route::delete('/items', [CartController::class, 'removeItem']);
        Route::delete('/{id}', [CartController::class, 'removeItem']);
        Route::delete('/', [CartController::class, 'clear']);
    });

    // Checkout & Orders (Customer & Guest Checkout Preparation)
    Route::post('/coupons/validate', [CouponController::class, 'validateCoupon'])
        ->middleware(['throttle:coupons-validate', 'storefront.country.access']);

    Route::post('/checkout/validate', [OrderController::class, 'validateCheckout'])
        ->middleware(['throttle:checkout-order', 'storefront.country.access']);

    Route::prefix('orders')->group(function () {
        Route::get('/{id}/tracking', [OrderController::class, 'tracking'])
            ->middleware('storefront.country.access');

        // Order-wise Document Center (accessible by authenticated customer or admin)
        Route::get('/documents', [OrderController::class, 'documentCenter'])->middleware(['auth:sanctum', 'password.change.enforced', 'storefront.country.access']);

        // Strictly customer mutations & customer personal order listing
        Route::middleware(['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access'])->group(function () {
            Route::post('/', [OrderController::class, 'store'])->middleware(['throttle:checkout-order']);
            Route::get('/', [OrderController::class, 'index']);
            Route::post('/{id}/cancel', [OrderController::class, 'cancel']);
        });

        // Detail, document, and payment-proof updates (accessible by customer owner or admin)
        Route::get('/{id}/payment-proof/file', [OrderController::class, 'downloadPaymentProofFile'])
            ->name('orders.payment-proof.signed')
            ->middleware('storefront.country.access');
        Route::middleware(['auth:sanctum', 'password.change.enforced', 'storefront.country.access'])->group(function () {
            Route::get('/{id}', [OrderController::class, 'show']);
            Route::post('/{id}/payment-proof', [OrderController::class, 'uploadPaymentProof'])->middleware('throttle:payment-proof-upload');
            Route::get('/{id}/documents/{docType}', [OrderController::class, 'document']);
            Route::get('/{id}/documents/{docType}/pdf', [OrderController::class, 'downloadDocumentPdf'])->middleware('throttle:documents-pdf');
        });
    });

    // Customer Document Center alias
    Route::get('/customer/documents', [OrderController::class, 'documentCenter'])->middleware(['auth:sanctum', 'storefront.country.access']);

    // Customer & System Notifications
    Route::prefix('notifications')->middleware(['auth:sanctum', 'storefront.country.access'])->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\V1\NotificationController::class, 'index']);
        Route::get('/unread-count', [\App\Http\Controllers\Api\V1\NotificationController::class, 'unreadCount']);
        Route::patch('/{id}/read', [\App\Http\Controllers\Api\V1\NotificationController::class, 'markAsRead']);
        Route::post('/read-all', [\App\Http\Controllers\Api\V1\NotificationController::class, 'markAllAsRead']);
    });

    // Shipping & Real-time Rate Quotes & Settings
    Route::prefix('shipping')->group(function () {
        Route::get('/settings', [ShippingController::class, 'settings']);
        Route::get('/rate', [ShippingController::class, 'resolveProductRate'])
            ->middleware('storefront.country.access');
        Route::post('/quote', [ShippingController::class, 'quote'])
            ->middleware(['throttle:30,1', 'storefront.country.access']);
    });

    // Payments
    Route::prefix('payments')->group(function () {
        Route::post('/webhook', [PaymentWebhookController::class, 'handle'])->middleware('throttle:120,1');
    });


    // Wishlist (Customer Storefront Protected)
    Route::middleware(['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access'])->prefix('wishlist')->group(function () {
        Route::get('/', [WishlistController::class, 'index']);
        Route::post('/', [WishlistController::class, 'store']);
        Route::post('/items', [WishlistController::class, 'store']);
        Route::post('/toggle', [WishlistController::class, 'toggle']);
        Route::post('/add-selected-to-cart', [WishlistController::class, 'addSelectedToCart']);
        Route::delete('/{productId}', [WishlistController::class, 'destroy']);
        Route::delete('/items/{productId}', [WishlistController::class, 'destroy']);
    });

    // RFQ / Quotes
    Route::prefix('rfq')->group(function () {
        // Secure RFQ line-item reference attachments (authenticated delivery with anti-caching headers)
        Route::get('/attachments/{id}', [RfqAttachmentController::class, 'show'])->name('rfq.attachments.show');
        Route::get('/attachments/{id}/download', [RfqAttachmentController::class, 'download'])->name('rfq.attachments.download');

        // Customer submission (strictly customer-only)
        Route::middleware(['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access'])->group(function () {
            Route::post('/', [RfqController::class, 'store'])->middleware('throttle:rfq-create');
            Route::post('/upload-image', [RfqController::class, 'uploadImage'])->middleware('throttle:rfq-image-upload');
        });

        // RFQ management & messages
        Route::middleware(['auth:sanctum', 'password.change.enforced', 'storefront.country.access'])->group(function () {
            Route::get('/', [RfqController::class, 'index']);
            Route::get('/{id}', [RfqController::class, 'show']);
            Route::patch('/{id}/status', [RfqController::class, 'updateStatus']);
            Route::patch('/{id}/items/{itemId}/image', [RfqController::class, 'updateItemImage'])->middleware('throttle:rfq-image-upload');
            Route::get('/{id}/messages', [RfqController::class, 'getMessages']);
            Route::post('/{id}/messages', [RfqController::class, 'addMessage'])->middleware('throttle:rfq-message');
        });
    });

    // Plural alias /rfqs for customer RFQ index and detail retrieval (STF-005)
    Route::prefix('rfqs')->middleware(['auth:sanctum', 'password.change.enforced', 'storefront.country.access'])->group(function () {
        Route::get('/attachments/{id}', [RfqAttachmentController::class, 'show']);
        Route::get('/attachments/{id}/download', [RfqAttachmentController::class, 'download']);
        Route::get('/', [RfqController::class, 'index']);
        Route::get('/{id}', [RfqController::class, 'show']);
        Route::get('/{id}/messages', [RfqController::class, 'getMessages']);
        Route::post('/{id}/messages', [RfqController::class, 'addMessage'])->middleware('throttle:rfq-message');
    });

    // Customer Quotations & Documents (Storefront Country Access Enforced)
    Route::prefix('quotations')->middleware(['auth:sanctum', 'password.change.enforced', 'storefront.country.access'])->group(function () {
        Route::get('/', [QuotationController::class, 'index']);
        Route::get('/{id}', [QuotationController::class, 'show']);
        Route::middleware('role:customer')->post('/{id}/respond', [QuotationController::class, 'respond'])->middleware('throttle:quotation-action');
        Route::get('/{id}/documents/{docType}', [QuotationController::class, 'document']);
    });

    // ==========================================
    // ADMIN ROUTES (Protected by Sanctum Auth and role:admin)
    // ==========================================
    // Dedicated Admin Login Aliases
    Route::post('/admin/login', [AuthController::class, 'adminLogin'])->middleware('throttle:admin-login');
    Route::post('/admin/auth/login', [AuthController::class, 'adminLogin'])->middleware('throttle:admin-login');

    // ==========================================
    // Dedicated Admin Management Suite
    // Protected by Sanctum Auth and role:admin
    // ==========================================
    Route::prefix('admin')->middleware(['auth:sanctum', 'role:admin', 'password.change.enforced', 'impersonation'])->group(function () {
        // Dashboard Metrics & Analytics (Controller enforces fine-grained RBAC and least-privilege data masking)
        Route::get('/dashboard', [AdminDashboardController::class, 'index']);
        Route::get('/analytics/sales-profit', [AdminAnalyticsController::class, 'salesProfit']);
        Route::get('/products/statistics', [ProductController::class, 'statistics'])
            ->middleware('permission:product.view');

        // Admin RFQ Management & Messaging
        Route::get('/rfqs/summary', [RfqController::class, 'summary'])
            ->middleware('permission:rfq.view');
        Route::get('/rfqs/deleted', [RfqController::class, 'deleted'])
            ->middleware('permission:rfq.view');
        Route::get('/rfqs', [RfqController::class, 'index'])
            ->middleware('permission:rfq.view');
        Route::get('/rfqs/{id}', [RfqController::class, 'show'])
            ->middleware('permission:rfq.view');
        Route::patch('/rfqs/{id}/status', [RfqController::class, 'updateStatus'])
            ->middleware('permission:rfq.update_status');
        Route::post('/rfqs/{id}/approve', function ($id, \Illuminate\Http\Request $request) {
            $request->merge(['status' => 'APPROVED']);
            return app(RfqController::class)->updateStatus($request, $id);
        })->middleware('permission:rfq.update_status');
        Route::post('/rfqs/{id}/accept', function ($id, \Illuminate\Http\Request $request) {
            $request->merge(['status' => 'ACCEPTED']);
            return app(RfqController::class)->updateStatus($request, $id);
        })->middleware('permission:rfq.accept');
        Route::post('/rfqs/{id}/reject', function ($id, \Illuminate\Http\Request $request) {
            $request->merge(['status' => 'REJECTED']);
            return app(RfqController::class)->updateStatus($request, $id);
        })->middleware('permission:rfq.reject');
        Route::post('/rfqs/{id}/restore', [RfqController::class, 'restore'])
            ->middleware('permission:rfq.update_status');
        Route::get('/rfqs/{id}/messages', [RfqController::class, 'getMessages'])
            ->middleware('permission:rfq.message.view');
        Route::post('/rfqs/{id}/messages', [RfqController::class, 'addMessage'])
            ->middleware('permission:rfq.message.send');
        Route::delete('/rfqs/{id}', [RfqController::class, 'destroy'])
            ->middleware('permission:rfq.update_status');

        // Admin Commercial Quotations
        Route::get('/quotations', [QuotationController::class, 'index'])
            ->middleware('permission:quotation.view');
        Route::post('/quotations', [QuotationController::class, 'store'])
            ->middleware('permission:quotation.create');
        Route::get('/quotations/{id}', [QuotationController::class, 'show'])
            ->middleware('permission:quotation.view');
        Route::get('/quotations/{id}/documents/{docType}', [QuotationController::class, 'document'])
            ->middleware('permission:document.view');
        Route::get('/quotations/{id}/documents/{docType}/pdf', [QuotationController::class, 'document'])
            ->middleware(['permission:document.download', 'throttle:documents-pdf']);
        Route::get('/quotations/{id}/document/{docType}', [QuotationController::class, 'document'])
            ->middleware('permission:document.view');
        Route::put('/quotations/{id}', [QuotationController::class, 'update'])
            ->middleware('permission:quotation.edit');
        Route::patch('/quotations/{id}', [QuotationController::class, 'update'])
            ->middleware('permission:quotation.edit');
        Route::post('/quotations/{id}/approve', [QuotationController::class, 'approve'])
            ->middleware('permission:quotation.accept');
        Route::post('/quotations/{id}/payment', [QuotationController::class, 'updatePaymentStatus'])
            ->middleware('permission:payment.receipt.verify');
        Route::post('/quotations/{id}/generate-document-async', [QuotationController::class, 'generateDocumentAsync'])
            ->middleware('permission:document.generate');

        // Activity Logs & Audit Trail
        Route::get('/activities', [AdminActivityController::class, 'index'])
            ->middleware('permission:audit.view');

        // Inventory & Warehouses (Live Database State)
        Route::get('/inventory/summary', [AdminInventoryController::class, 'summary'])
            ->middleware('permission:inventory.view');
        Route::get('/inventory', [AdminInventoryController::class, 'index'])
            ->middleware('permission:inventory.view');
        Route::get('/inventory/{id}/history', [AdminInventoryController::class, 'history'])
            ->middleware('permission:inventory.audit');
        Route::get('/inventory/products/{productId}/history', [AdminInventoryController::class, 'productHistory'])
            ->middleware('permission:inventory.audit');
        Route::post('/inventory/adjust', [AdminInventoryController::class, 'adjust'])
            ->middleware('permission:inventory.adjust');

        // Supplier Master & Search (Admin Only)
        Route::get('/suppliers', [AdminSupplierController::class, 'index'])
            ->middleware('permission:supplier.view');
        Route::get('/suppliers/{id}', [AdminSupplierController::class, 'show'])
            ->middleware('permission:supplier.view');
        Route::post('/suppliers', [AdminSupplierController::class, 'store'])
            ->middleware('permission:supplier.create');

        // Customer & Account Management (Customers Only)
        Route::get('/customers/summary', [AdminCustomerController::class, 'summary'])
            ->middleware('permission:customer.view');
        Route::get('/customers/deleted', [AdminCustomerController::class, 'deleted'])
            ->middleware('permission:customer.view');
        Route::get('/customers', [AdminCustomerController::class, 'index'])
            ->middleware('permission:customer.view');
        Route::get('/customers/{id}', [AdminCustomerController::class, 'show'])
            ->middleware('permission:customer.view');
        Route::put('/customers/{id}', [AdminCustomerController::class, 'update'])
            ->middleware('permission:customer.edit');
        Route::post('/customers/{id}/suspend', [AdminCustomerController::class, 'suspend'])
            ->middleware('permission:customer.edit');
        Route::post('/customers/{id}/unsuspend', [AdminCustomerController::class, 'unsuspend'])
            ->middleware('permission:customer.edit');
        Route::post('/customers/{id}/restore', [AdminCustomerController::class, 'restore'])
            ->middleware('permission:customer.delete');
        Route::delete('/customers/{id}', [AdminCustomerController::class, 'destroy'])
            ->middleware('permission:customer.delete');
        Route::post('/customers/{id}/set-password', [AdminPasswordManagementController::class, 'setPassword'])
            ->middleware('permission:customer.edit');
        Route::post('/customers/{id}/send-reset-link', [AdminPasswordManagementController::class, 'sendResetLink'])
            ->middleware('permission:customer.edit');

        // Dedicated Administrator Management (System Management Accounts Only)
        Route::get('/users', [AdminUserController::class, 'index'])
            ->middleware('permission:admin.view');
        Route::post('/users', [AdminUserController::class, 'store'])
            ->middleware('permission:admin.create');
        Route::get('/users/{id}', [AdminUserController::class, 'show'])
            ->middleware('permission:admin.view');
        Route::put('/users/{id}', [AdminUserController::class, 'update'])
            ->middleware('permission:admin.edit');
        Route::patch('/users/{id}/status', [AdminUserController::class, 'toggleStatus'])
            ->middleware('permission:admin.edit');
        Route::delete('/users/{id}', [AdminUserController::class, 'destroy'])
            ->middleware('permission:admin.delete');
        Route::post('/users/{id}/reset-password', [AdminUserController::class, 'resetPassword'])
            ->middleware('super_admin');
        Route::get('/users/{id}/permissions', [AdminUserController::class, 'permissions'])
            ->middleware('permission:admin.view');

        Route::get('/administrators', [AdminUserController::class, 'index'])
            ->middleware('permission:admin.view');
        Route::post('/administrators', [AdminUserController::class, 'store'])
            ->middleware('permission:admin.create');
        Route::get('/administrators/{id}', [AdminUserController::class, 'show'])
            ->middleware('permission:admin.view');
        Route::put('/administrators/{id}', [AdminUserController::class, 'update'])
            ->middleware('permission:admin.edit');
        Route::patch('/administrators/{id}/status', [AdminUserController::class, 'toggleStatus'])
            ->middleware('permission:admin.edit');
        Route::delete('/administrators/{id}', [AdminUserController::class, 'destroy'])
            ->middleware('permission:admin.delete');
        Route::post('/administrators/{id}/reset-password', [AdminUserController::class, 'resetPassword'])
            ->middleware('super_admin');
        Route::get('/administrators/{id}/permissions', [AdminUserController::class, 'permissions'])
            ->middleware('permission:admin.view');
        Route::put('/administrators/{id}/permissions', [AdminUserController::class, 'updatePermissions'])
            ->middleware('permission:admin.edit');

        // Super Admin Exclusive Password Management & Invitation Operations
        Route::middleware('super_admin')->group(function () {
            Route::post('/users/{id}/set-password', [AdminPasswordManagementController::class, 'setPassword']);
            Route::post('/users/{id}/send-reset-link', [AdminPasswordManagementController::class, 'sendResetLink']);
            Route::post('/administrators/{id}/set-password', [AdminPasswordManagementController::class, 'setPassword']);
            Route::post('/administrators/{id}/send-reset-link', [AdminPasswordManagementController::class, 'sendResetLink']);
            Route::post('/administrators/{id}/resend-invitation', [AdminPasswordManagementController::class, 'resendInvitation']);
            Route::post('/administrators/{id}/impersonate', [AdminImpersonationController::class, 'impersonate']);
            Route::post('/impersonation/exit', [AdminImpersonationController::class, 'exit']);
            Route::get('/impersonation/status', [AdminImpersonationController::class, 'status']);
        });

        // Order Management & Transitions
        Route::get('/orders', [AdminOrderController::class, 'index'])
            ->middleware('permission:order.view');
        Route::get('/orders/{id}', [AdminOrderController::class, 'show'])
            ->middleware('permission:order.view');
        Route::get('/orders/{id}/documents/{docType}', [OrderController::class, 'document'])
            ->middleware('permission:document.view');
        Route::get('/orders/{id}/documents/{docType}/pdf', [OrderController::class, 'downloadDocumentPdf'])
            ->middleware('permission:document.download');
        Route::match(['patch', 'post'], '/orders/{id}/status', [AdminOrderController::class, 'updateStatus'])
            ->middleware('permission:order.update_status');
        Route::post('/orders/{id}/return', [AdminOrderController::class, 'markReturned'])
            ->middleware('permission:order.update_status');
        Route::post('/orders/{id}/physical-return', [AdminOrderController::class, 'certifyPhysicalReturn'])
            ->middleware('permission:order.update_status');
        Route::post('/orders/{id}/reopen', [AdminOrderController::class, 'reopenOrder'])
            ->middleware('permission:order.update_status');
        Route::post('/orders/{id}/refund', [AdminOrderController::class, 'processRefund'])
            ->middleware('permission:order.update_status');
        Route::post('/orders/{id}/handover', [AdminOrderController::class, 'handover'])
            ->middleware('permission:order.update_status');
        Route::get('/orders/{id}/refunds/{refundId}/proof', [AdminOrderController::class, 'downloadRefundProof'])
            ->middleware('permission:order.view|payment.receipt.view');
        Route::patch('/orders/{id}/fulfillment', [AdminOrderController::class, 'updateFulfillment'])
            ->middleware('permission:order.update_fulfillment');
        Route::patch('/orders/{id}/items/{itemId}/delivery', [AdminOrderController::class, 'deliverItem'])
            ->middleware('permission:order.update_status');
        Route::patch('/orders/{id}/shipping-quote', [AdminOrderController::class, 'updateShippingQuote'])
            ->middleware('permission:order.shipping.update');
        Route::patch('/orders/{id}/carrier', [AdminOrderController::class, 'updateCarrier'])
            ->middleware('permission:order.shipping.update|order.update_fulfillment');
        Route::post('/orders/{id}/payment-proof', [OrderController::class, 'uploadPaymentProof']);
        Route::post('/orders/{id}/payment-proof/review', [AdminOrderController::class, 'reviewPaymentProof'])
            ->middleware('permission:payment.receipt.verify');
        Route::post('/orders/{id}/payment/verify', function ($id, \Illuminate\Http\Request $request) {
            $request->merge(['action' => 'verify']);
            return app(AdminOrderController::class)->reviewPaymentProof($request, $id);
        })->middleware('permission:payment.receipt.verify');
        Route::post('/orders/{id}/payment/reject', function ($id, \Illuminate\Http\Request $request) {
            $request->merge(['action' => 'reject']);
            return app(AdminOrderController::class)->reviewPaymentProof($request, $id);
        })->middleware('permission:payment.receipt.reject');
        Route::post('/orders/{id}/shipment/aramex', [AdminOrderController::class, 'createAramexShipment'])
            ->middleware('permission:shipment.create');
        Route::post('/orders/{id}/tracking/refresh', [AdminOrderController::class, 'refreshTracking'])
            ->middleware('permission:tracking.refresh');
        Route::post('/orders/{id}/emails/{dispatchId}/retry', [AdminOrderController::class, 'retryEmailDispatch'])
            ->middleware('permission:order.update_status');

        // Point of Sale (POS) Phase 1 & Phase 2
        Route::prefix('pos')->group(function () {
            Route::get('/customers/walkin', [AdminPosController::class, 'walkinCustomer'])
                ->middleware('permission:pos.view');
            Route::post('/customers', [AdminPosController::class, 'quickCreateCustomer'])
                ->middleware('permission:pos.create');
            Route::get('/customers', [AdminPosController::class, 'customers'])
                ->middleware('permission:pos.view');
            Route::get('/products', [AdminPosController::class, 'products'])
                ->middleware('permission:pos.view');
            Route::post('/calculate', [AdminPosController::class, 'calculate'])
                ->middleware('permission:pos.view');
            Route::post('/orders', [AdminPosController::class, 'store'])
                ->middleware('permission:pos.create');
        });

        // Coupons (Granular RBAC Protection)
        Route::get('/coupons', [AdminCouponController::class, 'index'])
            ->middleware('permission:coupon.view');
        Route::post('/coupons', [AdminCouponController::class, 'store'])
            ->middleware('permission:coupon.create');
        Route::get('/coupons/{id}', [AdminCouponController::class, 'show'])
            ->whereNumber('id')
            ->middleware('permission:coupon.view');
        Route::put('/coupons/{id}', [AdminCouponController::class, 'update'])
            ->whereNumber('id')
            ->middleware('permission:coupon.edit');
        Route::patch('/coupons/{id}/activate', function ($id, \Illuminate\Http\Request $request) {
            $request->merge(['is_active' => true]);
            return app(AdminCouponController::class)->update($request, (int) $id);
        })->whereNumber('id')->middleware('permission:coupon.activate');
        Route::patch('/coupons/{id}/deactivate', function ($id, \Illuminate\Http\Request $request) {
            $request->merge(['is_active' => false]);
            return app(AdminCouponController::class)->update($request, (int) $id);
        })->whereNumber('id')->middleware('permission:coupon.deactivate');
        Route::delete('/coupons/{id}', [AdminCouponController::class, 'destroy'])
            ->whereNumber('id')
            ->middleware('permission:coupon.delete');

        // Coupon Admin Bindings (Prompt 1)
        Route::get('/coupon-bindings', [CouponAdminBindingController::class, 'index'])
            ->middleware('permission:coupon.view');
        Route::get('/coupon-bindings/my-bindings', [CouponAdminBindingController::class, 'myBindings']);
        Route::post('/coupon-bindings', [CouponAdminBindingController::class, 'store'])
            ->middleware('permission:coupon.edit');
        Route::put('/coupon-bindings/{couponId}/commission-owner', [CouponAdminBindingController::class, 'setCommissionOwner'])
            ->whereNumber('couponId')
            ->middleware('permission:coupon.edit');
        Route::delete('/coupon-bindings/{id}', [CouponAdminBindingController::class, 'destroy'])
            ->whereNumber('id')
            ->middleware('permission:coupon.edit');

        // Coupon Sales Reporting (Prompt 2: Exclusively requires coupon.sales.view)
        Route::get('/coupon-sales/summary', [CouponSalesReportController::class, 'summary'])
            ->middleware('permission:coupon.sales.view');
        Route::get('/coupon-sales/coupons-overview', [CouponSalesReportController::class, 'couponsOverview'])
            ->middleware('permission:coupon.sales.view');
        Route::get('/coupon-sales/orders', [CouponSalesReportController::class, 'orders'])
            ->middleware('permission:coupon.sales.view');
        Route::get('/coupon-sales/export', [CouponSalesReportController::class, 'export'])
            ->middleware('permission:coupon.sales.view');
        Route::get('/coupon-sales/orders/{id}', [CouponSalesReportController::class, 'show'])
            ->whereNumber('id')
            ->middleware('permission:coupon.sales.view');

        // Settings & Shipping Configuration
        Route::get('/settings/shipping', [ShippingController::class, 'settings'])
            ->middleware('permission:shipping.rate.manage|settings.view');
        Route::patch('/settings/shipping', [ShippingController::class, 'updateSettings'])
            ->middleware('permission:shipping.rate.manage|settings.edit');
        Route::post('/settings/shipping', [ShippingController::class, 'updateSettings'])
            ->middleware('permission:shipping.rate.manage|settings.edit');
        Route::post('/settings/shipping/preview', [ShippingController::class, 'previewQuote'])
            ->middleware('permission:shipping.rate.manage|settings.view');

        // Storefront Settings, Branding, Logo & Social Links
        Route::get('/settings', [AdminSettingsController::class, 'getSettings'])
            ->middleware('permission:settings.view');
        Route::put('/settings', [AdminSettingsController::class, 'updateSettings'])
            ->middleware('permission:settings.edit');
        Route::match(['patch', 'post'], '/settings/whatsapp-floating-button', [AdminSettingsController::class, 'updateWhatsAppFloatingButton'])
            ->middleware('permission:settings.edit');
        Route::post('/settings/logo', [AdminSettingsController::class, 'uploadLogo'])
            ->middleware('permission:settings.edit');
        Route::delete('/settings/logo', [AdminSettingsController::class, 'removeLogo'])
            ->middleware('permission:settings.edit');
        Route::get('/settings/business', [AdminSettingsController::class, 'getBusinessSettings'])
            ->middleware('permission:settings.view');
        Route::put('/settings/business', [AdminSettingsController::class, 'updateBusinessSettings'])
            ->middleware('permission:settings.edit');

        // Centralized Commercial Document Management & Dynamic Tax Engine
        Route::get('/document-settings', [AdminDocumentSettingsController::class, 'getSettings'])
            ->middleware('permission:documents.manage');
        Route::put('/document-settings', [AdminDocumentSettingsController::class, 'updateSettings'])
            ->middleware('permission:documents.manage');
        Route::post('/document-settings/preview', [AdminDocumentSettingsController::class, 'previewCalculation'])
            ->middleware('permission:documents.manage');

        // Admin Legal Pages Management
        Route::get('/legal', [AdminSettingsController::class, 'getLegalPages'])
            ->middleware('permission:settings.view');
        Route::get('/legal/{type}', [AdminSettingsController::class, 'getLegalPage'])
            ->middleware('permission:settings.view');
        Route::put('/legal/{type}', [AdminSettingsController::class, 'updateLegalPage'])
            ->middleware('permission:settings.edit');

        // Landing Page & Merchandising Management
        Route::prefix('homepage')->group(function () {
            Route::get('/', [AdminHomepageManagementController::class, 'index'])
                ->middleware('permission:homepage.view');
            Route::post('/banner', [AdminHomepageManagementController::class, 'updateBanner'])
                ->middleware('permission:homepage.banner.edit');
            Route::post('/brands', [AdminHomepageManagementController::class, 'syncFeaturedBrands'])
                ->middleware('permission:homepage.brand.manage');
            Route::post('/featured-brands', [AdminHomepageManagementController::class, 'syncFeaturedBrands'])
                ->middleware('permission:homepage.brand.manage');
            Route::post('/shop-by-brand', [AdminHomepageManagementController::class, 'syncFeaturedBrands'])
                ->middleware('permission:homepage.brand.manage');
            Route::post('/hot-sale-categories', [AdminHomepageManagementController::class, 'syncHotSaleCategories'])
                ->middleware('permission:homepage.category.manage');
            Route::post('/featured-products', [AdminHomepageManagementController::class, 'syncFeaturedProducts'])
                ->middleware('permission:homepage.product.manage');
            Route::get('/search-products', [AdminHomepageManagementController::class, 'searchProducts'])
                ->middleware('permission:homepage.view');
            Route::get('/search-brands', [AdminHomepageManagementController::class, 'searchBrands'])
                ->middleware('permission:homepage.view');
            Route::get('/search-categories', [AdminHomepageManagementController::class, 'searchCategories'])
                ->middleware('permission:homepage.view');
            Route::post('/ticker', [AdminHomepageManagementController::class, 'syncTickerItems'])
                ->middleware('permission:homepage.banner.edit');
            Route::post('/hot-sale-visibility', [AdminHomepageManagementController::class, 'updateHotSaleVisibility'])
                ->middleware('permission:homepage.banner.edit|homepage.product.manage|homepage.category.manage');
            Route::post('/settings', [AdminHomepageManagementController::class, 'updateSettings'])
                ->middleware('permission:homepage.banner.edit');
            Route::post('/beneficiary', [AdminHomepageManagementController::class, 'updateBeneficiarySettings'])
                ->middleware('permission:homepage.banner.edit');
            Route::get('/faqs', [AdminHomepageManagementController::class, 'getFaqs'])
                ->middleware('permission:homepage.view');
            Route::post('/faqs', [AdminHomepageManagementController::class, 'syncFaqs'])
                ->middleware('permission:homepage.banner.edit');
            Route::post('/seo', [AdminHomepageManagementController::class, 'updateGoogleSearchConsoleVerification'])
                ->middleware('permission:homepage.banner.edit');

            // Bangladesh Regional Access Control
            Route::get('/bangladesh-storefront-access', [AdminHomepageManagementController::class, 'getBangladeshStorefrontAccess'])
                ->middleware('permission:homepage.view');
            Route::patch('/bangladesh-storefront-access', [AdminHomepageManagementController::class, 'updateBangladeshStorefrontAccess'])
                ->middleware('permission:homepage.banner.edit');

            // Google Tags & Tracking Codes
            Route::get('/google-tags', [AdminHomepageManagementController::class, 'getGoogleTags'])
                ->middleware('permission:homepage.view');
            Route::post('/google-tags', [AdminHomepageManagementController::class, 'updateGoogleTags'])
                ->middleware('permission:settings.edit');
        });

        // Centralized Marketing & SEO Management
        Route::prefix('marketing')->group(function () {
            Route::get('/overview', [MarketingController::class, 'overview'])
                ->middleware('permission:marketing.view');
            Route::get('/seo', [MarketingController::class, 'getSeoSettings'])
                ->middleware('permission:marketing.view');
            Route::put('/seo', [MarketingController::class, 'updateSeoSettings'])
                ->middleware('permission:marketing.manage');
            Route::post('/seo/og-image', [MarketingController::class, 'uploadGlobalOgImage'])
                ->middleware('permission:marketing.manage');
            Route::delete('/seo/og-image', [MarketingController::class, 'removeGlobalOgImage'])
                ->middleware('permission:marketing.manage');
            Route::get('/homepage-seo', [MarketingController::class, 'getHomepageSeoSettings'])
                ->middleware('permission:marketing.view');
            Route::put('/homepage-seo', [MarketingController::class, 'updateHomepageSeoSettings'])
                ->middleware('permission:marketing.manage');
            Route::post('/homepage-seo/og-image', [MarketingController::class, 'uploadHomepageOgImage'])
                ->middleware('permission:marketing.manage');
            Route::delete('/homepage-seo/og-image', [MarketingController::class, 'removeHomepageOgImage'])
                ->middleware('permission:marketing.manage');
            Route::get('/google-verification', [MarketingController::class, 'getGoogleVerification'])
                ->middleware('permission:marketing.view');
            Route::match(['put', 'post'], '/google-verification', [MarketingController::class, 'updateGoogleVerification'])
                ->middleware('permission:marketing.manage');
            Route::get('/google-tags', [MarketingController::class, 'getGoogleTags'])
                ->middleware('permission:marketing.view');
            Route::match(['put', 'post'], '/google-tags', [MarketingController::class, 'updateGoogleTags']);
        });

        // Admin Storefront CMS Pages Management
        Route::prefix('pages')->group(function () {
            Route::get('/', [AdminCmsPageController::class, 'index'])
                ->middleware('permission:page.view');
            Route::post('/', [AdminCmsPageController::class, 'store'])
                ->middleware('permission:page.create');
            Route::put('/reorder-footer', [AdminCmsPageController::class, 'reorderFooter'])
                ->middleware('permission:page.footer.manage');
            Route::get('/{id}', [AdminCmsPageController::class, 'show'])
                ->middleware('permission:page.view');
            Route::put('/{id}', [AdminCmsPageController::class, 'update'])
                ->middleware('permission:page.edit');
            Route::post('/{id}/publish', [AdminCmsPageController::class, 'publish'])
                ->middleware('permission:page.publish');
            Route::post('/{id}/unpublish', [AdminCmsPageController::class, 'unpublish'])
                ->middleware('permission:page.publish');
            Route::post('/{id}/archive', [AdminCmsPageController::class, 'archive'])
                ->middleware('permission:page.delete');
            Route::post('/{id}/restore', [AdminCmsPageController::class, 'restore'])
                ->middleware('permission:page.delete');
            Route::delete('/{id}', [AdminCmsPageController::class, 'destroy'])
                ->middleware('permission:page.delete');
            Route::patch('/{id}/footer', [AdminCmsPageController::class, 'updateFooter'])
                ->middleware('permission:page.footer.manage');
            Route::get('/{id}/preview', [AdminCmsPageController::class, 'preview'])
                ->middleware('permission:page.view');
        });

        // Admin Form Submissions Management
        Route::prefix('form-submissions')->group(function () {
            Route::get('/', [AdminFormSubmissionController::class, 'index'])
                ->middleware('permission:page.view');
            Route::get('/forms', [AdminFormSubmissionController::class, 'formsList'])
                ->middleware('permission:page.view');
            Route::get('/{id}', [AdminFormSubmissionController::class, 'show'])
                ->middleware('permission:page.view');
            Route::patch('/{id}/status', [AdminFormSubmissionController::class, 'updateStatus'])
                ->middleware('permission:page.edit');
            Route::delete('/{id}', [AdminFormSubmissionController::class, 'destroy'])
                ->middleware('permission:page.delete');
        });

        // ── RBAC Management (Phase 1 Foundation) ────────────────────────────
        // Read endpoints: any admin with role.view or Super Admin
        // Write endpoints: Super Admin only (enforced inside controller)
        Route::prefix('rbac')->group(function () {
            // Authenticated admin's own RBAC profile
            Route::get('/me', [RbacController::class, 'myPermissions']);

            // Roles
            Route::get('/roles',                       [RbacController::class, 'indexRoles'])
                ->middleware('permission:role.view');
            Route::post('/roles',                      [RbacController::class, 'storeRole'])
                ->middleware('permission:role.create');
            Route::get('/roles/{id}',                  [RbacController::class, 'showRole'])
                ->middleware('permission:role.view');
            Route::put('/roles/{id}',                  [RbacController::class, 'updateRole'])
                ->middleware('permission:role.edit');
            Route::delete('/roles/{id}',               [RbacController::class, 'destroyRole'])
                ->middleware('permission:role.delete');
            Route::put('/roles/{id}/permissions',      [RbacController::class, 'syncRolePermissions'])
                ->middleware('permission:permission.manage');

            // Permissions catalog (read-only; manage only via sync above)
            Route::get('/permissions',                 [RbacController::class, 'indexPermissions'])
                ->middleware('permission:permission.view');

            // Admin role assignments
            Route::get('/admins/{adminId}/roles',      [RbacController::class, 'getAdminRoles'])
                ->middleware('permission:role.view');
            Route::post('/admins/{adminId}/roles',     [RbacController::class, 'assignRole'])
                ->middleware('permission:role.assign');
            Route::delete('/admins/{adminId}/roles/{roleId}', [RbacController::class, 'removeRole'])
                ->middleware('permission:role.unassign');
        });

        // Storefront Preview Grant (Authorized Admin Access under Geo-Blocking)
        Route::post('/preview-grant', [AdminStorefrontPreviewGrantController::class, 'issue'])
            ->middleware('throttle:30,1');
        Route::get('/preview-grant/status', [AdminStorefrontPreviewGrantController::class, 'status']);
    });

    // Storefront Preview Grant Revocation (Callable by Authenticated Admin OR Storefront Preview Cookie Bearer)
    Route::delete('/admin/preview-grant', [AdminStorefrontPreviewGrantController::class, 'revoke']);

    // ── Internal Server-to-Server Endpoints ──────────────────────────────
    // Protected by X-Internal-Secret; used exclusively by Next.js proxy
    Route::prefix('internal')->group(function () {
        Route::get('/storefront/access-check', [InternalStorefrontAccessController::class, 'check']);
    });
});

// Direct alias for /api/admin/analytics/sales-profit
Route::prefix('admin')->middleware(['throttle:api', 'auth:sanctum', 'role:admin', 'password.change.enforced', 'impersonation'])->group(function () {
    Route::get('/analytics/sales-profit', [AdminAnalyticsController::class, 'salesProfit']);
});

// Direct alias for /api/homepage
Route::get('/homepage', [HomepageController::class, 'index'])->middleware('storefront.country.access');

// Direct aliases for /api/geolocation/detect and /api/location/detect
Route::get('/geolocation/detect', [GeolocationController::class, 'detect']);
Route::get('/location/detect', [GeolocationController::class, 'detect']);

