<?php

use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Trusted Proxies Configuration:
        // When directly exposed to the internet without an upstream reverse proxy/CDN,
        // trust ZERO proxies ($middleware->trustProxies(at: [])).
        // This ensures client-supplied X-Forwarded-For and X-Real-IP headers are strictly
        // ignored, and the real socket address (REMOTE_ADDR) is used for rate limiting.
        // If an upstream CDN (e.g., Cloudflare) is later enabled, configure its IP ranges in TRUSTED_PROXIES.
        $rawTrustedProxies = (string) env('TRUSTED_PROXIES', '');
        $trustedProxies = array_values(array_filter(array_map('trim', explode(',', $rawTrustedProxies))));

        if (!empty($trustedProxies)) {
            $middleware->trustProxies(
                at: $trustedProxies,
                headers: Request::HEADER_X_FORWARDED_FOR |
                         Request::HEADER_X_FORWARDED_HOST |
                         Request::HEADER_X_FORWARDED_PORT |
                         Request::HEADER_X_FORWARDED_PROTO
            );
        } else {
            $middleware->trustProxies(at: []);
        }

        $middleware->redirectGuestsTo(fn (Request $request) => $request->is('api/*') || $request->is('efg27/api/*') || $request->expectsJson() ? null : '/login');
        $middleware->append(\App\Http\Middleware\SecurityHeadersMiddleware::class);
        $middleware->validateCsrfTokens(except: [
            'api/*',
            'efg27/api/*',
        ]);
        $middleware->alias([
            'role'                      => \App\Http\Middleware\EnsureUserHasRole::class,
            'permission'                => \App\Http\Middleware\RequirePermission::class,
            'verified'                  => \App\Http\Middleware\EnsureEmailIsVerified::class,
            'storefront.country.access' => \App\Http\Middleware\EnforceStorefrontCountryAccess::class,
            'super_admin'               => \App\Http\Middleware\EnsureSuperAdmin::class,
            'password.change.enforced'  => \App\Http\Middleware\EnsurePasswordChangeCompleted::class,
            'impersonation'             => \App\Http\Middleware\ResolveImpersonationContext::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->is('efg27/api/*') || $request->expectsJson(),
        );

        $isApi = fn (Request $request) => $request->is('api/*') || $request->is('efg27/api/*') || $request->expectsJson();

        $exceptions->render(function (ValidationException $e, Request $request) use ($isApi) {
            if ($isApi($request)) {
                return response()->json([
                    'success' => false,
                    'message' => $e->getMessage(),
                    'errors' => $e->errors(),
                ], 422);
            }
        });

        $exceptions->render(function (AuthenticationException $e, Request $request) use ($isApi) {
            if ($isApi($request)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Unauthenticated',
                ], 401);
            }
        });

        $exceptions->render(function (AccessDeniedHttpException|AuthorizationException $e, Request $request) use ($isApi) {
            if ($isApi($request)) {
                return response()->json([
                    'success' => false,
                    'message' => $e->getMessage() ?: 'Forbidden',
                ], 403);
            }
        });

        $exceptions->render(function (NotFoundHttpException|ModelNotFoundException $e, Request $request) use ($isApi) {
            if ($isApi($request)) {
                return response()->json([
                    'success' => false,
                    'message' => $e->getMessage() ?: 'Resource not found',
                ], 404);
            }
        });

        $exceptions->render(function (ThrottleRequestsException $e, Request $request) use ($isApi) {
            // Defensive Browser OAuth Protection:
            // When browser top-level navigations to OAuth redirect/callback are rate limited,
            // redirect back to login page with clear feedback instead of stranding user on raw JSON.
            if ($request->is('api/v1/auth/google/callback*') || $request->is('api/v1/auth/google/redirect*')) {
                if (!$request->expectsJson() && !$request->wantsJson()) {
                    $retryAfter = (int) ($e->getHeaders()['Retry-After'] ?? 30);
                    $frontendUrl = config('app.customer_frontend_url')
                        ?: config('app.frontend_url')
                        ?: (config('app.env') === 'production' ? 'https://ayaanclothing.com' : 'http://localhost:3000');
                    if (config('app.env') === 'production' && (str_contains($frontendUrl, 'localhost') || str_contains($frontendUrl, '127.0.0.1'))) {
                        $frontendUrl = 'https://ayaanclothing.com';
                    }
                    $msg = $retryAfter > 0
                        ? "Too many sign-in attempts. Please wait {$retryAfter} seconds and try again."
                        : 'Too many sign-in attempts. Please try again in a moment.';
                    return redirect()->away(rtrim($frontendUrl, '/') . '/login?error=' . urlencode($msg));
                }
            }

            if ($isApi($request)) {
                $headers = $e->getHeaders();
                $retryAfter = $headers['Retry-After'] ?? null;
                $payload = [
                    'success' => false,
                    'message' => 'Too many requests. Please slow down and try again later.',
                ];
                if ($retryAfter !== null) {
                    $payload['retry_after'] = (int) $retryAfter;
                }
                return response()->json($payload, 429, $headers);
            }
        });

        $exceptions->render(function (\Illuminate\Http\Exceptions\PostTooLargeException $e, Request $request) use ($isApi) {
            if ($isApi($request)) {
                return response()->json([
                    'success' => false,
                    'message' => 'The uploaded file exceeds the maximum allowed size of 20 MB. Please select a smaller file.',
                ], 422);
            }
        });

        $exceptions->render(function (\Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $e, Request $request) use ($isApi) {
            if ($isApi($request)) {
                $status = $e->getStatusCode();
                $message = match ($status) {
                    413 => 'The uploaded file exceeds the maximum allowed size of 20 MB. Please select a smaller file.',
                    415 => 'The uploaded file format is not supported by the server.',
                    default => $e->getMessage() ?: 'An error occurred processing your request.',
                };

                return response()->json([
                    'success' => false,
                    'message' => $message,
                ], $status);
            }
        });

        $exceptions->render(function (\Throwable $e, Request $request) use ($isApi) {
            if ($isApi($request)) {
                \Illuminate\Support\Facades\Log::error('Unhandled API exception', [
                    'url' => $request->fullUrl(),
                    'method' => $request->method(),
                    'user_id' => $request->user()?->id,
                    'exception' => get_class($e),
                    'message' => $e->getMessage(),
                ]);

                if (!config('app.debug')) {
                    return response()->json([
                        'success' => false,
                        'message' => 'An internal server error occurred.',
                    ], 500);
                }
            }
        });
    })->create();
