<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePasswordChangeCompleted
{
    /**
     * Handle an incoming request.
     *
     * @param  \Closure(\Illuminate\Http\Request): (\Symfony\Component\HttpFoundation\Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && method_exists($user, 'requiresPasswordChange') && $user->requiresPasswordChange()) {
            // Whitelist endpoints required to complete password change, retrieve auth state, or log out
            $allowedRoutes = [
                'api/v1/auth/change-password',
                'api/v1/auth/logout',
                'api/v1/auth/me',
                'api/v1/admin/rbac/me',
                '*/auth/change-password',
                '*/auth/logout',
                '*/auth/me',
                '*/admin/rbac/me',
            ];

            foreach ($allowedRoutes as $allowed) {
                if ($request->is($allowed)) {
                    return $next($request);
                }
            }

            return response()->json([
                'success' => false,
                'code'    => 'PASSWORD_CHANGE_REQUIRED',
                'message' => 'Your password was administratively updated. You must choose a new private password before continuing.',
            ], 403);
        }

        return $next($request);
    }
}

