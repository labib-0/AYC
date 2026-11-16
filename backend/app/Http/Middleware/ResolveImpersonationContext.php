<?php

namespace App\Http\Middleware;

use App\Services\Auth\AdminImpersonationService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * ResolveImpersonationContext — Server-side Impersonation Context Resolver.
 *
 * Runs after auth:sanctum. When an active impersonation session is present for
 * a Super Admin actor, switches the effective user across $request->user(),
 * auth()->user(), and auth('sanctum')->user() to the target administrator,
 * while attaching the original actor to $request->attributes->get('impersonated_by').
 */
class ResolveImpersonationContext
{
    public function __construct(
        private readonly AdminImpersonationService $impersonationService
    ) {}

    /**
     * Handle an incoming request.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $actor = $request->user();

        if ($actor && $actor->isSuperAdmin()) {
            $path = $request->path();

            // Do not switch context on impersonation management routes
            if ($this->isImpersonationManagementRoute($path)) {
                return $next($request);
            }

            $target = $this->impersonationService->validateAndResolveTarget($actor);

            if ($target) {
                $session = $this->impersonationService->getActiveImpersonation($actor);

                $request->attributes->set('impersonated_by', $actor);
                $request->attributes->set('is_impersonating', true);
                $request->attributes->set('impersonation_session', $session);

                // Switch request user resolver and auth guards
                $request->setUserResolver(fn () => $target);
                auth()->setUser($target);
                if (auth('sanctum')->check()) {
                    auth('sanctum')->setUser($target);
                }
            }
        }

        return $next($request);
    }

    private function isImpersonationManagementRoute(string $path): bool
    {
        return str_ends_with($path, 'impersonation/exit') ||
               str_ends_with($path, 'impersonation/status') ||
               (str_contains($path, 'administrators/') && str_ends_with($path, '/impersonate'));
    }
}
