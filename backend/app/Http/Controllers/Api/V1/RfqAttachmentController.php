<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\QuoteItemAttachment;
use App\Models\User;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

class RfqAttachmentController extends Controller
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}

    /**
     * GET /api/v1/rfq/attachments/{id}
     * Authenticated, privacy-guarded stream of customer reference images.
     */
    public function show(Request $request, int|string $id): Response
    {
        return $this->deliverAttachment($request, $id, false);
    }

    /**
     * GET /api/v1/rfq/attachments/{id}/download
     * Authenticated download of customer reference images with attachment Content-Disposition.
     */
    public function download(Request $request, int|string $id): Response
    {
        return $this->deliverAttachment($request, $id, true);
    }

    /**
     * Resolve authenticated user from request context or bearer/query token.
     */
    private function resolveUser(Request $request): ?User
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if ($user instanceof User) {
            return $user;
        }

        $rawToken = $request->bearerToken() ?: $request->query('token');
        if (!empty($rawToken) && is_string($rawToken)) {
            $accessToken = PersonalAccessToken::findToken($rawToken);
            $expiration = (int) config('sanctum.expiration', 0);
            $withinGlobalLifetime = $accessToken && (!$expiration || (
                $accessToken->created_at && $accessToken->created_at->gt(now()->subMinutes($expiration))
            ));
            if ($withinGlobalLifetime && (!$accessToken->expires_at || $accessToken->expires_at->isFuture())) {
                $tokenable = $accessToken->tokenable;
                if ($tokenable instanceof User) {
                    return $tokenable;
                }
            }
        }

        return null;
    }

    /**
     * Deliver attachment binary with strict privacy isolation and defensive headers.
     */
    private function deliverAttachment(Request $request, int|string $id, bool $forceDownload): Response
    {
        // 1. Authentication Gate
        $user = $this->resolveUser($request);
        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated: Valid authentication token required to access RFQ reference attachments.',
            ], 401);
        }

        // 2. Attachment Existence Verification
        if (!is_numeric($id)) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid attachment identifier.',
            ], 404);
        }

        $attachment = QuoteItemAttachment::with('quote')->find((int) $id);
        if (!$attachment) {
            return response()->json([
                'success' => false,
                'message' => 'RFQ reference attachment not found.',
            ], 404);
        }

        // 3. Authorization & Privacy Gate
        if ($user->isAdmin()) {
            if (!$this->authorization->can($user, 'rfq.view')) {
                return response()->json([
                    'success' => false,
                    'message' => "Forbidden: You do not have the required 'rfq.view' permission to view reference attachments.",
                ], 403);
            }
        } else {
            // Customer role: Enforce strict user-to-RFQ ownership isolation
            if (!$attachment->isOwnedBy($user)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Forbidden: You are not authorized to view or download this attachment.',
                ], 403);
            }
        }

        // 4. Resolve Storage Path (Strictly confine to user's RFQ folder on private local disk or legacy public/rfq/)
        $storagePath = trim((string) $attachment->storage_path, '/');
        if (
            $storagePath === ''
            || str_contains($storagePath, '..')
            || str_contains($storagePath, '\\')
            || str_contains($storagePath, "\0")
        ) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid attachment storage path.',
            ], 403);
        }

        $resolvedFullPath = null;
        $localDisk = Storage::disk('local');
        if (preg_match('#^(rfq-attachments|rfq/reference-images)/[0-9]+/[A-Za-z0-9._-]+$#', $storagePath) === 1) {
            if ($localDisk->exists($storagePath)) {
                $candidate = realpath($localDisk->path($storagePath));
                $root = realpath($localDisk->path(''));
                if ($candidate !== false && $root !== false && str_starts_with($candidate, rtrim($root, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR)) {
                    $resolvedFullPath = $candidate;
                }
            } elseif (Storage::disk('public')->exists($storagePath)) {
                $publicDisk = Storage::disk('public');
                $candidate = realpath($publicDisk->path($storagePath));
                $root = realpath($publicDisk->path(''));
                if ($candidate !== false && $root !== false && str_starts_with($candidate, rtrim($root, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR)) {
                    $resolvedFullPath = $candidate;
                }
            }
        }

        if ($resolvedFullPath === null) {
            return response()->json([
                'success' => false,
                'message' => 'Attachment file not found on storage disk.',
            ], 404);
        }

        // 5. Binary & MIME Verification
        $mimeType = $attachment->mime_type;
        if (empty($mimeType) || $mimeType === 'application/octet-stream') {
            $detected = @mime_content_type($resolvedFullPath);
            $mimeType = $detected ?: 'image/png';
        }

        $filename = $attachment->original_filename ?: $attachment->filename ?: basename($storagePath);
        $safeFilename = str_replace(['"', "\r", "\n"], '', basename($filename));

        $isDownload = $forceDownload || $request->boolean('download') || $request->query('download') === '1';
        $disposition = $isDownload ? 'attachment' : 'inline';

        // 6. Return Streaming Binary Response with Anti-Caching & Anti-Sniff Headers
        $headers = [
            'Content-Type' => $mimeType,
            'Content-Disposition' => "{$disposition}; filename=\"{$safeFilename}\"",
            'X-Content-Type-Options' => 'nosniff',
        ];

        $response = response()->file($resolvedFullPath, $headers);
        $response->setPrivate();
        $response->headers->set('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
        $response->headers->set('Pragma', 'no-cache');
        $response->headers->set('Expires', '0');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
