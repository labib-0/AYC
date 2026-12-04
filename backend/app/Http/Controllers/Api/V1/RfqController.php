<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Http\Resources\Api\V1\RfqMessageResource;
use App\Http\Resources\Api\V1\RfqResource;
use App\Models\Quote;
use App\Models\QuoteItem;
use App\Models\QuoteItemAttachment;
use App\Models\RfqMessage;
use App\Models\User;
use App\Notifications\RfqCreatedNotification;
use App\Notifications\RfqMessageNotification;
use App\Services\Audit\ActivityLogger;
use App\Services\Notification\RfqNotificationService;
use App\Services\Rbac\AdminAuthorizationService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;

class RfqController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization,
        private readonly RfqNotificationService $notificationService = new RfqNotificationService()
    ) {}
    /**
     * GET /api/v1/rfq
     * List RFQs with date/time, status, and search filters.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to view RFQs');
        }

        $statusParam = strtoupper((string) $request->input('status', ''));
        $isTrashQuery = in_array($statusParam, ['DELETED', 'TRASH', 'TRASHED'], true) || $request->boolean('trashed');

        // Customer access isolation: Customers see only their own active RFQs; trash is admin-only
        if (!$user->isAdmin()) {
            if ($isTrashQuery) {
                return $this->forbidden('Only administrators can view deleted RFQs.');
            }
            $query = Quote::with(['items.attachments', 'items.product.images', 'messages', 'latestQuotation'])
                ->where(function ($q) use ($user) {
                    $q->where('user_id', $user->id);
                    if (!empty($user->email) && $user->hasVerifiedEmail()) {
                        $q->orWhere(function ($unclaimed) use ($user) {
                            $unclaimed->whereNull('user_id')
                                ->whereRaw('LOWER(buyer_email) = ?', [strtolower((string) $user->email)]);
                        });
                    }
                });
        } else {
            $query = $isTrashQuery
                ? Quote::onlyTrashed()->with(['items.attachments', 'items.product.images', 'messages', 'latestQuotation'])
                : Quote::with(['items.attachments', 'items.product.images', 'messages', 'latestQuotation']);
        }

        // Status Filter (only apply if not a trash query)
        if (! $isTrashQuery && $request->filled('status') && $request->input('status') !== 'all') {
            $statusFilter = strtoupper($request->input('status'));
            if ($statusFilter === 'PENDING') {
                $query->whereIn('status', ['PENDING', 'SUBMITTED', 'RFQ_RECEIVED', 'UNDER_REVIEW', 'NEED_INFORMATION']);
            } elseif ($statusFilter === 'APPROVED') {
                $query->whereIn('status', ['APPROVED', 'QUOTATION_GENERATED', 'QUOTATION_APPROVED', 'QUOTATION_PREPARED', 'SENT_TO_BUYER', 'ACCEPTED', 'PAID']);
            } else {
                $query->where('status', $statusFilter);
            }
        }

        // Search Query
        if ($request->filled('search') || $request->filled('q')) {
            $search = trim($request->input('search', $request->input('q')));
            $query->where(function ($q) use ($search) {
                $q->where('rfq_number', 'like', "%{$search}%")
                  ->orWhere('buyer_name', 'like', "%{$search}%")
                  ->orWhere('buyer_email', 'like', "%{$search}%")
                  ->orWhere('company_name', 'like', "%{$search}%")
                  ->orWhere('destination_country', 'like', "%{$search}%");
            });
        }

        // Destination Country Filter
        if ($request->filled('country') && $request->input('country') !== 'all') {
            $query->where('destination_country', 'like', '%' . $request->input('country') . '%');
        }

        // SECTION 5: Admin Date/Time-based Filtering
        if ($request->filled('date_filter')) {
            $dateFilter = strtolower($request->input('date_filter'));
            match ($dateFilter) {
                'today' => $query->whereDate('created_at', Carbon::today()),
                'yesterday' => $query->whereDate('created_at', Carbon::yesterday()),
                'last_7_days', '7_days', '7days' => $query->where('created_at', '>=', Carbon::now()->subDays(7)->startOfDay()),
                'last_30_days', '30_days', '30days' => $query->where('created_at', '>=', Carbon::now()->subDays(30)->startOfDay()),
                'this_week' => $query->whereBetween('created_at', [Carbon::now()->startOfWeek(), Carbon::now()->endOfWeek()]),
                'this_month' => $query->whereBetween('created_at', [Carbon::now()->startOfMonth(), Carbon::now()->endOfMonth()]),
                'last_month' => $query->whereBetween('created_at', [Carbon::now()->subMonth()->startOfMonth(), Carbon::now()->subMonth()->endOfMonth()]),
                'all', 'all_dates' => null,
                default => null,
            };
        }

        // Custom Date Range Filters
        $fromDate = $request->input('from_date', $request->input('from'));
        $toDate = $request->input('to_date', $request->input('to'));

        if ($fromDate) {
            $from = Carbon::parse($fromDate);
            if ($request->filled('from_time')) {
                $timeParts = explode(':', $request->input('from_time'));
                $from->setTime((int) ($timeParts[0] ?? 0), (int) ($timeParts[1] ?? 0));
                $query->where('created_at', '>=', $from);
            } else {
                $query->whereDate('created_at', '>=', $from->toDateString());
            }
        }

        if ($toDate) {
            $to = Carbon::parse($toDate);
            if ($request->filled('to_time')) {
                $timeParts = explode(':', $request->input('to_time'));
                $to->setTime((int) ($timeParts[0] ?? 23), (int) ($timeParts[1] ?? 59));
                $query->where('created_at', '<=', $to);
            } else {
                $query->whereDate('created_at', '<=', $to->toDateString());
            }
        }

        // Sorting
        $defaultSortBy = $isTrashQuery ? 'deleted_at' : 'created_at';
        $sortBy = $request->input('sort_by', $defaultSortBy);
        $sortOrder = strtolower($request->input('sort_order', 'desc')) === 'asc' ? 'asc' : 'desc';
        $allowedSorts = ['created_at', 'updated_at', 'rfq_number', 'buyer_name', 'status', 'company_name', 'id', 'deleted_at'];
        if (in_array($sortBy, $allowedSorts)) {
            $query->orderBy($sortBy, $sortOrder);
        } else {
            $query->orderBy($defaultSortBy, 'desc');
        }

        // Optional Pagination
        if ($request->has('page') || $request->has('per_page') || $request->boolean('paginate')) {
            $perPage = max(1, min(500, (int) $request->input('per_page', 20)));
            $paginated = $query->paginate($perPage);
            return $this->success([
                'data' => RfqResource::collection($paginated->items()),
                'meta' => [
                    'current_page' => $paginated->currentPage(),
                    'last_page' => $paginated->lastPage(),
                    'per_page' => $paginated->perPage(),
                    'total' => $paginated->total(),
                ],
            ], 'RFQs retrieved successfully');
        }

        $rfqs = $query->get();

        return $this->success(RfqResource::collection($rfqs), 'RFQs retrieved successfully');
    }

    /**
     * GET /api/v1/rfq/{id}
     * Retrieve single RFQ details with items, conversation, and latest quotation.
     */
    public function show(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to view RFQ details');
        }

        $query = $user->isAdmin()
            ? Quote::withTrashed()->with(['items.attachments', 'items.product.images', 'messages.user', 'latestQuotation', 'user'])
            : Quote::with(['items.attachments', 'items.product.images', 'messages.user', 'latestQuotation', 'user']);

        if (is_numeric($id)) {
            $rfq = $query->where('id', (int) $id)->first();
        } else {
            $rfq = $query->where('rfq_number', $id)->first();
        }

        if (!$rfq) {
            return $this->notFound('RFQ record not found');
        }

        // Enforce Ownership Isolation
        if (!$user->isAdmin()) {
            if (!$this->customerOwnsRfq($user, $rfq)) {
                return $this->forbidden('You are not authorized to view this RFQ');
            }
        }

        return $this->success(new RfqResource($rfq), 'RFQ details retrieved');
    }

    /**
     * POST /api/v1/rfq
     * Create new RFQ with items and initialize persistent conversation.
     */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Please log in to submit an RFQ.');
        }

        if ($user->isAdmin() || !$user->isCustomer()) {
            return $this->forbidden('Only customer accounts may submit quotation requests.');
        }

        $botError = app(\App\Services\Security\NativeBotProtectionService::class)
            ->validateSubmission($request, 'rfq-create', minSeconds: 1, requireToken: true);
        if ($botError !== null) {
            return $this->error($botError, 422);
        }

        // Support both snake_case and camelCase payloads seamlessly
        $rawItems = $request->input('items', []);
        $formattedItems = [];

        if (is_array($rawItems)) {
            foreach ($rawItems as $item) {
                $rawProductId = $item['product_id'] ?? $item['productId'] ?? null;
                $cleanProductId = null;
                if (!empty($rawProductId) && is_numeric($rawProductId) && (int) $rawProductId > 0) {
                    if (\App\Models\Product::where('id', (int) $rawProductId)->exists()) {
                        $cleanProductId = (int) $rawProductId;
                    }
                }

                // Parse custom reference images (supports array of objects or strings)
                $rawRefImages = $item['reference_images'] ?? $item['referenceImages'] ?? [];
                if (!is_array($rawRefImages) && !empty($rawRefImages)) {
                    $rawRefImages = [$rawRefImages];
                }

                $formattedItems[] = [
                    'product_id' => $cleanProductId,
                    'product_name' => $item['product_name'] ?? $item['productName'] ?? 'Requested Garment',
                    'product_slug' => $item['product_slug'] ?? $item['productSlug'] ?? null,
                    'brand' => $item['brand'] ?? 'Ayaan',
                    'sku' => $item['sku'] ?? null,
                    'image_url' => $item['image_url'] ?? $item['image'] ?? null,
                    'reference_images' => is_array($rawRefImages) ? $rawRefImages : [],
                    'selected_color' => $item['selected_color'] ?? $item['selectedColor'] ?? null,
                    'selected_size' => $item['selected_size'] ?? $item['selectedSize'] ?? null,
                    'quantity' => (int) ($item['quantity'] ?? 1),
                    'moq' => (int) ($item['moq'] ?? 1),
                    'unit_price' => isset($item['unit_price']) ? (float) $item['unit_price'] : (isset($item['unitPrice']) ? (float) $item['unitPrice'] : null),
                    'target_price' => isset($item['target_price']) ? (float) $item['target_price'] : (isset($item['targetPrice']) ? (float) $item['targetPrice'] : null),
                    'buyer_notes' => $item['buyer_notes'] ?? $item['buyerNotes'] ?? null,
                ];
            }
        }

        $mergeData = [
            'buyer_name' => $request->input('buyer_name', $request->input('buyerName', $request->input('contact_name', $user->name ?? ''))),
            'buyer_email' => $request->input('buyer_email', $request->input('buyerEmail', $request->input('contact_email', $user->email ?? ''))),
            'buyer_phone' => $request->input('buyer_phone', $request->input('buyerPhone', $request->input('contact_phone', $user->phone ?? null))),
            'company_name' => $request->input('company_name', $request->input('companyName', $user->company_name ?? 'Individual Buyer')),
            'business_type' => $request->input('business_type', $request->input('businessType', 'Wholesale Buyer')),
            'website' => $request->input('website', null),
            'tax_number' => $request->input('tax_number', $request->input('taxNumber', $user->tax_id ?? null)),
            'destination_country' => $request->input('destination_country', $request->input('destinationCountry', $request->input('country_code', 'United States'))),
            'destination_city' => $request->input('destination_city', $request->input('destinationCity', '')),
            'shipping_port' => $request->input('shipping_port', $request->input('shippingPort', null)),
            'target_delivery_date' => $request->input('target_delivery_date', $request->input('targetDeliveryDate', null)),
            'request_title' => $request->input('request_title', $request->input('requestTitle', null)),
            'general_notes' => $request->input('general_notes', $request->input('generalNotes', $request->input('notes', null))),
            'items' => $formattedItems,
        ];

        $request->merge($mergeData);

        $validated = $request->validate([
            'buyer_name' => ['required', 'string', 'max:255'],
            'buyer_email' => ['required', 'email'],
            'buyer_phone' => ['nullable', 'string', 'max:50'],
            'company_name' => ['required', 'string', 'max:255'],
            'business_type' => ['nullable', 'string'],
            'website' => ['nullable', 'string'],
            'tax_number' => ['nullable', 'string'],
            'destination_country' => ['nullable', 'string'],
            'destination_city' => ['nullable', 'string'],
            'shipping_port' => ['nullable', 'string'],
            'target_delivery_date' => [
                'nullable',
                'string',
                function ($attribute, $value, $fail) {
                    if (empty($value)) {
                        return;
                    }
                    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $matches)) {
                        $fail('The target delivery date must be a real future calendar date (YYYY-MM-DD).');
                        return;
                    }
                    $year = (int) $matches[1];
                    $month = (int) $matches[2];
                    $day = (int) $matches[3];

                    if (!checkdate($month, $day, $year)) {
                        $fail('The target delivery date must be a real future calendar date (YYYY-MM-DD).');
                        return;
                    }

                    $date = Carbon::createFromDate($year, $month, $day, 'Asia/Dhaka')->startOfDay();
                    $today = Carbon::today('Asia/Dhaka');

                    if ($date->lt($today)) {
                        $fail('The target delivery date must be a real future calendar date (YYYY-MM-DD).');
                    }
                },
            ],
            'request_title' => ['nullable', 'string'],
            'general_notes' => ['nullable', 'string'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['nullable'],
            'items.*.product_name' => ['required', 'string'],
            'items.*.product_slug' => ['nullable', 'string'],
            'items.*.brand' => ['nullable', 'string'],
            'items.*.sku' => ['nullable', 'string'],
            'items.*.image_url' => ['nullable', 'string'],
            'items.*.reference_images' => ['nullable', 'array', 'max:8'],
            'items.*.reference_images.*' => ['nullable'],
            'items.*.selected_color' => ['nullable', 'string'],
            'items.*.selected_size' => ['nullable', 'string'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.moq' => ['nullable', 'integer'],
            'items.*.unit_price' => ['nullable', 'numeric'],
            'items.*.target_price' => ['nullable', 'numeric'],
            'items.*.buyer_notes' => ['nullable', 'string'],
        ]);

        $year = date('Y');
        $randSuffix = str_pad((string) mt_rand(100000, 999999), 6, '0', STR_PAD_LEFT);
        $rfqNumber = "RFQ-AYN-{$year}-{$randSuffix}";

        $rfq = DB::transaction(function () use ($validated, $user, $rfqNumber) {
            $quote = Quote::create([
                'rfq_number' => $rfqNumber,
                'user_id' => $user->id,
                'buyer_name' => $validated['buyer_name'],
                'buyer_email' => $validated['buyer_email'],
                'buyer_phone' => $validated['buyer_phone'] ?? null,
                'company_name' => $validated['company_name'],
                'business_type' => $validated['business_type'] ?? 'Wholesaler',
                'website' => $validated['website'] ?? null,
                'tax_number' => $validated['tax_number'] ?? null,
                'destination_country' => $validated['destination_country'] ?? 'United States',
                'destination_city' => $validated['destination_city'] ?? null,
                'shipping_port' => $validated['shipping_port'] ?? null,
                'target_delivery_date' => $validated['target_delivery_date'] ?? null,
                'request_title' => $validated['request_title'] ?? "RFQ — " . count($validated['items']) . " Items",
                'general_notes' => $validated['general_notes'] ?? null,
                'status' => 'SUBMITTED',
            ]);

            foreach ($validated['items'] as $item) {
                $rawRefImages = $item['reference_images'] ?? [];
                $cleanAttachments = [];
                $orderIndex = 0;

                // Process reference images array
                if (is_array($rawRefImages) && count($rawRefImages) > 0) {
                    foreach ($rawRefImages as $refImg) {
                        $imgId = is_array($refImg) ? ($refImg['id'] ?? null) : null;
                        $imgUrl = is_array($refImg) ? ($refImg['url'] ?? '') : (string) $refImg;
                        if (empty($imgUrl) && empty($imgId)) continue;

                        // Case 1: Staged attachment by integer database ID
                        if (!empty($imgId) && is_numeric($imgId)) {
                            $staged = QuoteItemAttachment::where('id', (int) $imgId)
                                ->where('user_id', $user->id)
                                ->first();

                            if ($staged) {
                                $cleanAttachments[] = [
                                    'id' => (string) $staged->id,
                                    'url' => $staged->url,
                                    'storage_path' => $staged->storage_path,
                                    'filename' => $staged->filename,
                                    'original_filename' => $staged->original_filename,
                                    'mime_type' => $staged->mime_type,
                                    'file_size' => $staged->file_size,
                                    'display_order' => $orderIndex++,
                                    'existing_attachment_id' => $staged->id,
                                ];
                                continue;
                            } else {
                                // If the ID belongs to another customer or does not exist, reject/skip it
                                continue;
                            }
                        }

                        // Case 2: Base64 fallback decoding (store to private local disk)
                        if (str_starts_with($imgUrl, 'data:image/')) {
                            if (preg_match('/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i', $imgUrl, $matches)) {
                                $mimeSub = strtolower($matches[1]);
                                $base64Str = substr($imgUrl, strpos($imgUrl, ',') + 1);
                                $decoded = base64_decode($base64Str, true);
                                if ($decoded !== false && strlen($decoded) <= 5242880 && @getimagesizefromstring($decoded) !== false) {
                                    $ext = ($mimeSub === 'jpeg' || $mimeSub === 'jpg') ? 'jpg' : $mimeSub;
                                    $fileName = 'rfq_' . $user->id . '_' . uniqid() . '_' . time() . '.' . $ext;
                                    $storagePath = "rfq-attachments/{$user->id}/{$fileName}";
                                    Storage::disk('local')->put($storagePath, $decoded);
                                    $imgUrl = "/api/v1/rfq/attachments/pending";
                                    $cleanAttachments[] = [
                                        'url' => $imgUrl,
                                        'storage_path' => $storagePath,
                                        'filename' => $fileName,
                                        'original_filename' => $fileName,
                                        'mime_type' => 'image/' . ($ext === 'jpg' ? 'jpeg' : $ext),
                                        'file_size' => strlen($decoded),
                                        'display_order' => $orderIndex++,
                                    ];
                                }
                            }
                            continue;
                        }

                        $storagePath = $this->resolveOwnedRfqStoragePath($imgUrl, (int) $user->id);
                        if ($storagePath === null) {
                            continue;
                        }
                        $filename = is_array($refImg) ? basename((string) ($refImg['filename'] ?? $storagePath)) : basename($storagePath);
                        $origName = is_array($refImg) ? basename((string) ($refImg['original_filename'] ?? $refImg['originalFilename'] ?? $filename)) : $filename;
                        $mime = is_array($refImg) ? ($refImg['mime_type'] ?? $refImg['mimeType'] ?? null) : null;
                        $fileSize = is_array($refImg) ? ($refImg['size'] ?? null) : null;

                        $cleanAttachments[] = [
                            'url' => '/api/v1/rfq/attachments/pending',
                            'storage_path' => $storagePath,
                            'filename' => $filename,
                            'original_filename' => $origName,
                            'mime_type' => $mime,
                            'file_size' => $fileSize,
                            'display_order' => $orderIndex++,
                        ];
                    }
                }

                // Legacy fallback: If reference_images is empty, check legacy image_url for custom upload
                $legacyImg = $item['image_url'] ?? null;
                if (empty($cleanAttachments) && !empty($legacyImg)) {
                    if (str_starts_with($legacyImg, 'data:image/')) {
                        if (preg_match('/^data:image\/(\w+);base64,/', $legacyImg, $matches)) {
                            $mimeSub = strtolower($matches[1]);
                            $base64Str = substr($legacyImg, strpos($legacyImg, ',') + 1);
                            $decoded = base64_decode($base64Str, true);
                            if ($decoded !== false && strlen($decoded) <= 5242880) {
                                $ext = $mimeSub === 'jpeg' ? 'jpg' : ($mimeSub === 'webp' ? 'webp' : 'png');
                                $fileName = 'rfq_' . $user->id . '_' . uniqid() . '_' . time() . '.' . $ext;
                                $storagePath = "rfq-attachments/{$user->id}/{$fileName}";
                                Storage::disk('local')->put($storagePath, $decoded);
                                $cleanAttachments[] = [
                                    'url' => '/api/v1/rfq/attachments/pending',
                                    'storage_path' => $storagePath,
                                    'filename' => $fileName,
                                    'original_filename' => $fileName,
                                    'display_order' => 0,
                                ];
                            }
                        }
                    } elseif (($ownedLegacyPath = $this->resolveOwnedRfqStoragePath($legacyImg, (int) $user->id)) !== null) {
                        $cleanAttachments[] = [
                            'url' => '/api/v1/rfq/attachments/pending',
                            'storage_path' => $ownedLegacyPath,
                            'filename' => basename($ownedLegacyPath),
                            'original_filename' => basename($ownedLegacyPath),
                            'display_order' => 0,
                        ];
                    }
                }

                $primaryCustomImage = !empty($cleanAttachments) ? $cleanAttachments[0]['url'] : null;

                $quoteItem = QuoteItem::create([
                    'quote_id' => $quote->id,
                    'product_id' => $item['product_id'] ?? null,
                    'product_name' => $item['product_name'],
                    'product_slug' => $item['product_slug'] ?? null,
                    'brand' => $item['brand'] ?? 'Ayaan',
                    'sku' => $item['sku'] ?? null,
                    'image_url' => $primaryCustomImage,
                    'reference_images' => $cleanAttachments,
                    'selected_color' => $item['selected_color'] ?? null,
                    'selected_size' => $item['selected_size'] ?? null,
                    'quantity' => $item['quantity'],
                    'moq' => $item['moq'] ?? 1,
                    'unit_price' => $item['unit_price'] ?? null,
                    'target_price' => $item['target_price'] ?? null,
                    'buyer_notes' => $item['buyer_notes'] ?? null,
                ]);

                // Create relational attachments in quote_item_attachments
                $persistedAttachments = [];
                foreach ($cleanAttachments as $att) {
                    if (!empty($att['existing_attachment_id'])) {
                        $existing = QuoteItemAttachment::find($att['existing_attachment_id']);
                        if ($existing && (int)$existing->user_id === (int)$user->id) {
                            $existing->update([
                                'quote_id' => $quote->id,
                                'quote_item_id' => $quoteItem->id,
                                'display_order' => $att['display_order'] ?? 0,
                            ]);
                            $persistedAttachments[] = [
                                'id' => (string) $existing->id,
                                'url' => "/api/v1/rfq/attachments/{$existing->id}",
                                'path' => $existing->storage_path,
                                'filename' => $existing->filename,
                                'original_filename' => $existing->original_filename,
                                'mime_type' => $existing->mime_type,
                                'file_size' => $existing->file_size,
                                'display_order' => $existing->display_order,
                            ];
                            continue;
                        }
                    }

                    $createdAtt = QuoteItemAttachment::create([
                        'quote_id' => $quote->id,
                        'quote_item_id' => $quoteItem->id,
                        'user_id' => $user->id,
                        'storage_path' => $att['storage_path'],
                        'url' => '/api/v1/rfq/attachments/pending',
                        'filename' => $att['filename'] ?? basename($att['url']),
                        'original_filename' => $att['original_filename'] ?? basename($att['url']),
                        'mime_type' => $att['mime_type'] ?? null,
                        'file_size' => $att['file_size'] ?? null,
                        'display_order' => $att['display_order'] ?? 0,
                    ]);
                    $createdAtt->url = "/api/v1/rfq/attachments/{$createdAtt->id}";
                    $createdAtt->save();

                    $persistedAttachments[] = [
                        'id' => (string) $createdAtt->id,
                        'url' => $createdAtt->url,
                        'path' => $createdAtt->storage_path,
                        'filename' => $createdAtt->filename,
                        'original_filename' => $createdAtt->original_filename,
                        'mime_type' => $createdAtt->mime_type,
                        'file_size' => $createdAtt->file_size,
                        'display_order' => $createdAtt->display_order,
                    ];
                }

                if (!empty($persistedAttachments)) {
                    $quoteItem->reference_images = $persistedAttachments;
                    $quoteItem->image_url = $persistedAttachments[0]['url'];
                    $quoteItem->save();
                }
            }

            // Persist initial message into persistent RFQ conversation if notes provided
            if (!empty($validated['general_notes'])) {
                RfqMessage::create([
                    'quote_id' => $quote->id,
                    'user_id' => $user?->id,
                    'sender_role' => 'customer',
                    'sender_name' => $validated['buyer_name'],
                    'message' => $validated['general_notes'],
                ]);
            }

            return $quote;
        });

        // Trigger Notifications safely (Customer confirmation + Admin alerts)
        try {
            $this->notificationService->notifySubmission($rfq);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error("Failed to dispatch RFQ submission notifications: " . $e->getMessage(), [
                'rfq_id' => $rfq->id,
                'rfq_number' => $rfq->rfq_number,
                'exception' => $e,
            ]);
        }

        return $this->success(new RfqResource($rfq->load(['items', 'messages'])), 'Quotation request submitted successfully', 201);
    }

    /**
     * PATCH /api/v1/rfq/{id}/status
     * Update RFQ status with transition validation.
     */
    public function updateStatus(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required');
        }

        $query = Quote::query();
        $rfq = is_numeric($id) ? $query->find((int) $id) : $query->where('rfq_number', $id)->first();

        if (!$rfq) {
            return $this->notFound('RFQ not found');
        }

        if (!$user->isAdmin()) {
            if (!$this->customerOwnsRfq($user, $rfq)) {
                return $this->forbidden('You are not authorized to update this RFQ');
            }
        }

        $validated = $request->validate([
            'status' => ['required', 'string'],
            'note' => ['nullable', 'string'],
        ]);

        $newStatus = strtoupper($validated['status']);
        $validStatuses = [
            'PENDING', 'SUBMITTED', 'RFQ_RECEIVED', 'UNDER_REVIEW', 'APPROVED', 'NEED_INFORMATION', 'QUOTATION_PREPARED',
            'QUOTATION_GENERATED', 'QUOTATION_APPROVED', 'PAID', 'ISSUED', 'QUOTED', 'SENT_TO_BUYER', 'NEGOTIATION',
            'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED_TO_ORDER', 'CANCELLED', 'CLOSED',
        ];

        if (!in_array($newStatus, $validStatuses)) {
            return $this->error("Invalid RFQ status '{$newStatus}'", 422);
        }

        // Granular RBAC enforcement for administrative status updates
        if ($user->isAdmin()) {
            if (!$this->authorization->can($user, 'rfq.update_status')) {
                return $this->forbidden("Forbidden: you do not have the 'rfq.update_status' permission.");
            }
            if ($newStatus === 'ACCEPTED' && !$this->authorization->can($user, 'rfq.accept')) {
                return $this->forbidden("Forbidden: you do not have the 'rfq.accept' permission to accept RFQs.");
            }
            if ($newStatus === 'REJECTED' && !$this->authorization->can($user, 'rfq.reject')) {
                return $this->forbidden("Forbidden: you do not have the 'rfq.reject' permission to reject RFQs.");
            }
        }

        // Customer Permission Constraint: Customers can only cancel, accept, or reject
        if (!$user->isAdmin() && !in_array($newStatus, ['CANCELLED', 'REJECTED', 'ACCEPTED', 'CLOSED'])) {
            return $this->forbidden("Customers cannot set administrative status '{$newStatus}'");
        }

        // Repeated approval requests must not generate duplicate approval events or inconsistent records
        $isAlreadyApproved = in_array(strtoupper($rfq->status), [
            'APPROVED', 'ACCEPTED', 'QUOTATION_GENERATED', 'QUOTATION_APPROVED', 'PAID'
        ]);
        if ($newStatus === 'APPROVED' && $isAlreadyApproved) {
            return $this->success(new RfqResource($rfq->load(['items', 'messages'])), 'RFQ is already approved');
        }

        // Repeated rejection requests must not generate duplicate rejection events or notifications
        if ($newStatus === 'REJECTED' && strtoupper($rfq->status) === 'REJECTED') {
            return $this->success(new RfqResource($rfq->load(['items', 'messages'])), 'RFQ is already rejected');
        }

        $rfq->update(['status' => $newStatus]);

        ActivityLogger::log('rfq.status_changed', $rfq, [
            'rfq_number' => $rfq->rfq_number,
            'new_status' => $newStatus,
            'note' => $validated['note'] ?? null,
        ]);

        if (!empty($validated['note'])) {
            $msgContent = $newStatus === 'APPROVED'
                ? "Approval Note: " . $validated['note']
                : "Status changed to {$newStatus}. " . $validated['note'];

            RfqMessage::create([
                'quote_id' => $rfq->id,
                'user_id' => $user->id,
                'sender_role' => $user->isAdmin() ? 'admin' : 'customer',
                'sender_name' => $user->name,
                'message' => $msgContent,
            ]);
        }

        // Trigger transactional customer email notifications
        try {
            if ($newStatus === 'APPROVED') {
                $this->notificationService->notifyApproval($rfq, $validated['note'] ?? null);
            } elseif ($newStatus === 'REJECTED') {
                $this->notificationService->notifyRejection($rfq, $validated['note'] ?? null);
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error("Failed to dispatch RFQ status update notification: " . $e->getMessage(), [
                'rfq_id' => $rfq->id,
                'status' => $newStatus,
                'exception' => $e,
            ]);
        }

        return $this->success(new RfqResource($rfq->load(['items', 'messages'])), 'RFQ status updated successfully');
    }

    /**
     * GET /api/v1/rfq/{id}/messages
     * Retrieve persistent message thread for this RFQ.
     */
    public function getMessages(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to view messages');
        }

        $rfq = is_numeric($id) ? Quote::find((int) $id) : Quote::where('rfq_number', $id)->first();
        if (!$rfq) {
            return $this->notFound('RFQ not found');
        }

        if (!$user->isAdmin()) {
            if (!$this->customerOwnsRfq($user, $rfq)) {
                return $this->forbidden('You are not authorized to view messages for this RFQ');
            }
        } else {
            if (!$this->authorization->can($user, 'rfq.message.view')) {
                return $this->forbidden("Forbidden: you do not have the 'rfq.message.view' permission to view internal messages.");
            }
        }

        $messages = $rfq->messages()->orderBy('created_at', 'asc')->get();

        return $this->success(RfqMessageResource::collection($messages), 'Messages retrieved');
    }

    /**
     * POST /api/v1/rfq/{id}/messages
     * Send a persistent message in the RFQ conversation thread.
     */
    public function addMessage(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to send messages');
        }

        $rfq = is_numeric($id) ? Quote::find((int) $id) : Quote::where('rfq_number', $id)->first();
        if (!$rfq) {
            return $this->notFound('RFQ not found');
        }

        if (!$user->isAdmin()) {
            if (!$this->customerOwnsRfq($user, $rfq)) {
                return $this->forbidden('You are not authorized to post messages on this RFQ');
            }
        } else {
            if (!$this->authorization->can($user, 'rfq.message.send')) {
                return $this->forbidden("Forbidden: you do not have the 'rfq.message.send' permission to send internal messages.");
            }
        }

        $validated = $request->validate([
            'message' => ['required', 'string', 'max:5000'],
            'sender_name' => ['nullable', 'string', 'max:255'],
        ]);

        $senderRole = $user->isAdmin() ? 'admin' : 'customer';
        $senderName = $validated['sender_name'] ?? $user->name ?? ($senderRole === 'admin' ? 'Export Desk' : 'Valued Buyer');

        $message = RfqMessage::create([
            'quote_id' => $rfq->id,
            'user_id' => $user->id,
            'sender_role' => $senderRole,
            'sender_name' => $senderName,
            'message' => $validated['message'],
        ]);

        // Send alert notification to the other party
        if ($user->isAdmin() && $rfq->user) {
            $rfq->user->notify(new RfqMessageNotification($message));
        } else {
            // If customer replied, notify active export admins
            $admins = User::where('role', 'admin')
                ->where('status', 'active')
                ->whereNotNull('email')
                ->get();
            if ($admins->isNotEmpty()) {
                Notification::send($admins, new RfqMessageNotification($message));
            }
        }

        ActivityLogger::log('rfq.message_sent', $rfq, [
            'rfq_number' => $rfq->rfq_number,
            'sender_role' => $senderRole,
        ]);

        return $this->success(new RfqMessageResource($message), 'Message posted successfully', 201);
    }

    /**
     * POST /api/v1/rfq/upload-image
     * Durable reference image upload for RFQ line items.
     * Supports both single ('image') and multiple ('images') file uploads.
     */
    public function uploadImage(Request $request): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Please log in to upload reference images.');
        }

        $validator = Validator::make($request->all(), [
            'image' => 'nullable|file|mimes:jpeg,png,jpg,webp|max:5120',
            'images' => 'nullable|array|max:8',
            'images.*' => 'file|mimes:jpeg,png,jpg,webp|max:5120',
        ]);
        if ($validator->fails()) {
            return $this->error($validator->errors()->first(), 422, $validator->errors()->toArray());
        }

        $files = [];
        if ($request->hasFile('images')) {
            $rawFiles = $request->file('images');
            $files = is_array($rawFiles) ? $rawFiles : [$rawFiles];
        } elseif ($request->hasFile('image')) {
            $files = [$request->file('image')];
        } else {
            return $this->error('No image file was provided for upload.', 422);
        }

        if (count($files) > 8) {
            return $this->error('A maximum of 8 reference images can be uploaded per item.', 422);
        }

        $uploaded = [];
        $validExts = ['jpeg', 'jpg', 'png', 'webp'];
        $orderIndex = 0;

        foreach ($files as $file) {
            if (!$file->isValid()) {
                return $this->error('One or more uploaded files are invalid.', 422);
            }

            if ($file->getSize() <= 0) {
                return $this->error('The uploaded file is empty (0 bytes).', 422);
            }

            if ($file->getSize() > 5 * 1024 * 1024) {
                return $this->error('Each reference image must not exceed 5MB.', 422);
            }

            $ext = strtolower($file->getClientOriginalExtension() ?: 'png');
            if (!in_array($ext, $validExts)) {
                return $this->error('Unsupported image format. Allowed formats: PNG, JPG, WebP.', 422);
            }

            $imageInfo = @getimagesize($file->getRealPath());
            if ($imageInfo === false || !in_array($imageInfo['mime'] ?? '', ['image/jpeg', 'image/png', 'image/webp'])) {
                return $this->error('The uploaded file is not a valid image format.', 422);
            }

            $origName = $file->getClientOriginalName() ?: ('reference_image.' . $ext);
            $filename = 'rfq_' . $user->id . '_' . uniqid() . '_' . time() . '.' . $ext;
            $storedMime = $file->getMimeType() ?: ($imageInfo['mime'] ?? 'image/png');
            $storedSize = $file->getSize();
            $diskPath = "rfq-attachments/{$user->id}/{$filename}";

            // Normalize JPEG EXIF orientation for iPhone/Android camera uploads cleanly
            $didNormalizeExif = false;
            if (($imageInfo['mime'] ?? '') === 'image/jpeg' && function_exists('exif_read_data')) {
                $exif = @exif_read_data($file->getRealPath());
                $orientation = is_array($exif) ? (int) ($exif['Orientation'] ?? 1) : 1;
                if ($orientation > 1 && $orientation <= 8) {
                    try {
                        $orientedBytes = \Illuminate\Support\Facades\Image::fromUpload($file)
                            ->orient()
                            ->toJpeg()
                            ->quality(88)
                            ->toBytes();
                        if ($orientedBytes !== '' && Storage::disk('local')->put($diskPath, $orientedBytes)) {
                            $path = $diskPath;
                            $storedSize = strlen($orientedBytes);
                            $storedMime = 'image/jpeg';
                            $didNormalizeExif = true;
                        }
                    } catch (\Throwable $e) {
                        // Fall through to raw upload storage if orientation re-encode fails
                    }
                }
            }

            if (!$didNormalizeExif) {
                // Store to private disk (local driver with root: storage_path('app/private'))
                $path = $file->storeAs("rfq-attachments/{$user->id}", $filename, 'local');
            }

            $attachment = null;
            try {
                $attachment = QuoteItemAttachment::create([
                    'quote_id' => null,
                    'quote_item_id' => null,
                    'user_id' => $user->id,
                    'storage_path' => $path,
                    'url' => '/api/v1/rfq/attachments/pending',
                    'filename' => $filename,
                    'original_filename' => $origName,
                    'mime_type' => $storedMime,
                    'file_size' => $storedSize,
                    'display_order' => $orderIndex++,
                ]);
                $attachment->url = "/api/v1/rfq/attachments/{$attachment->id}";
                $attachment->save();
            } catch (\Throwable $e) {
                $attachment = null;
            }

            $attId = $attachment ? (string) $attachment->id : ('stg_' . uniqid());
            $url = $attachment ? $attachment->url : "/api/v1/rfq/attachments/{$attId}?file=" . urlencode($filename);

            $uploaded[] = [
                'id' => $attId,
                'url' => $url,
                'path' => $path,
                'filename' => $filename,
                'original_filename' => $origName,
                'originalFilename' => $origName,
                'mime_type' => $file->getMimeType() ?: ($imageInfo['mime'] ?? 'image/png'),
                'mimeType' => $file->getMimeType() ?: ($imageInfo['mime'] ?? 'image/png'),
                'size' => $file->getSize(),
                'display_order' => $attachment ? $attachment->display_order : $orderIndex,
                'displayOrder' => $attachment ? $attachment->display_order : $orderIndex,
            ];
        }

        $first = $uploaded[0];
        return $this->success(array_merge($first, [
            'images' => $uploaded,
            'count' => count($uploaded),
        ]), 'Reference image(s) uploaded successfully', 201);
    }

    /**
     * PATCH /api/v1/rfq/{id}/items/{itemId}/image
     * Update/replace/remove reference images for a specific RFQ line item.
     */
    public function updateItemImage(Request $request, int|string $id, int|string $itemId): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required.');
        }

        $query = Quote::query();
        if (is_numeric($id)) {
            $rfq = $query->where('id', (int) $id)->first();
        } else {
            $rfq = $query->where('rfq_number', $id)->first();
        }

        if (!$rfq) {
            return $this->notFound('RFQ record not found');
        }

        // Ownership isolation: Customer can only modify their own RFQ
        if (!$user->isAdmin()) {
            $isOwner = ($rfq->user_id && (int) $rfq->user_id === (int) $user->id) ||
                       ($rfq->buyer_email && strtolower($rfq->buyer_email) === strtolower($user->email));
            if (!$isOwner) {
                return $this->forbidden('You are not authorized to update this RFQ.');
            }
        } else {
            if (!$this->authorization->can($user, 'rfq.view')) {
                return $this->forbidden("Forbidden: you do not have the 'rfq.view' permission to update RFQ items.");
            }
        }

        $item = QuoteItem::where('quote_id', $rfq->id)->where('id', (int) $itemId)->first();
        if (!$item) {
            return $this->notFound('RFQ line item not found.');
        }

        $oldImage = $item->image_url;
        $newImageUrl = null;
        $updatedAttachments = [];

        if ($request->hasFile('images')) {
            $files = $request->file('images');
            $files = is_array($files) ? $files : [$files];
            if (count($files) > 8) {
                return $this->error('A maximum of 8 reference images can be attached per item.', 422);
            }

            // Delete existing attachments for this item
            QuoteItemAttachment::where('quote_item_id', $item->id)->delete();

            $orderIndex = 0;
            foreach ($files as $file) {
                if (!$file->isValid()) {
                    return $this->error('One or more uploaded files are invalid.', 422);
                }
                if ($file->getSize() <= 0) {
                    return $this->error('The uploaded file is empty (0 bytes).', 422);
                }
                if ($file->getSize() > 5 * 1024 * 1024) {
                    return $this->error('Each reference image must not exceed 5MB.', 422);
                }
                $imageInfo = @getimagesize($file->getRealPath());
                if ($imageInfo === false || !in_array($imageInfo['mime'] ?? '', ['image/jpeg', 'image/png', 'image/webp'])) {
                    return $this->error('The uploaded file is not a valid image format.', 422);
                }
                $ext = match ($imageInfo['mime'] ?? '') {
                    'image/jpeg' => 'jpg',
                    'image/webp' => 'webp',
                    default => 'png',
                };
                $filename = 'rfq_' . $user->id . '_' . uniqid() . '_' . time() . '.' . $ext;
                $path = $file->storeAs("rfq-attachments/{$user->id}", $filename, 'local');

                $att = QuoteItemAttachment::create([
                    'quote_id' => $rfq->id,
                    'quote_item_id' => $item->id,
                    'user_id' => $user->id,
                    'storage_path' => $path,
                    'url' => '/api/v1/rfq/attachments/pending',
                    'filename' => $filename,
                    'original_filename' => $file->getClientOriginalName() ?: $filename,
                    'mime_type' => $file->getMimeType() ?: ($imageInfo['mime'] ?? 'image/png'),
                    'file_size' => $file->getSize(),
                    'display_order' => $orderIndex++,
                ]);
                $att->url = "/api/v1/rfq/attachments/{$att->id}";
                $att->save();

                $updatedAttachments[] = [
                    'id' => (string) $att->id,
                    'url' => $att->url,
                    'path' => $path,
                    'filename' => $filename,
                    'original_filename' => $att->original_filename,
                    'display_order' => $att->display_order,
                ];
            }
            $item->reference_images = $updatedAttachments;
            $item->image_url = !empty($updatedAttachments) ? $updatedAttachments[0]['url'] : null;
            $item->save();
        } elseif ($request->hasFile('image')) {
            $file = $request->file('image');
            if ($file->getSize() <= 0) {
                return $this->error('The uploaded file is empty (0 bytes).', 422);
            }
            if ($file->getSize() > 5 * 1024 * 1024) {
                return $this->error('Each reference image must not exceed 5MB.', 422);
            }
            $imageInfo = @getimagesize($file->getRealPath());
            if ($imageInfo === false || !in_array($imageInfo['mime'] ?? '', ['image/jpeg', 'image/png', 'image/webp'])) {
                return $this->error('The uploaded file is not a valid image format.', 422);
            }
            $extension = match ($imageInfo['mime'] ?? '') {
                'image/jpeg' => 'jpg',
                'image/webp' => 'webp',
                default => 'png',
            };
            $filename = 'rfq_' . $user->id . '_' . uniqid() . '_' . time() . '.' . $extension;
            $path = $file->storeAs("rfq-attachments/{$user->id}", $filename, 'local');

            $att = QuoteItemAttachment::create([
                'quote_id' => $rfq->id,
                'quote_item_id' => $item->id,
                'user_id' => $user->id,
                'storage_path' => $path,
                'url' => '/api/v1/rfq/attachments/pending',
                'filename' => $filename,
                'original_filename' => $file->getClientOriginalName() ?: $filename,
                'mime_type' => $file->getMimeType() ?: ($imageInfo['mime'] ?? 'image/png'),
                'file_size' => $file->getSize(),
                'display_order' => 0,
            ]);
            $newImageUrl = "/api/v1/rfq/attachments/{$att->id}";
            $att->url = $newImageUrl;
            $att->save();

            $item->image_url = $newImageUrl;
            $item->reference_images = [[
                'id' => (string) $att->id,
                'url' => $newImageUrl,
                'path' => $path,
                'filename' => $filename,
                'original_filename' => $att->original_filename,
                'display_order' => 0,
            ]];
            $item->save();
        } elseif ($request->has('reference_images')) {
            $rawImages = $request->input('reference_images');
            $rawImages = is_array($rawImages) ? $rawImages : [];
            $existingIdsToKeep = [];
            $resolvedEntries = [];

            foreach ($rawImages as $rImg) {
                $imgId = is_array($rImg) ? ($rImg['id'] ?? null) : null;
                $imgUrl = is_array($rImg) ? ($rImg['url'] ?? '') : (string) $rImg;
                if (!empty($imgId) && is_numeric($imgId)) {
                    $owned = QuoteItemAttachment::where('id', (int) $imgId)
                        ->where('user_id', $user->id)
                        ->first();
                    if ($owned) {
                        $existingIdsToKeep[] = $owned->id;
                        $resolvedEntries[] = ['model' => $owned];
                    }
                    continue;
                }
                if (empty($imgUrl)) {
                    continue;
                }
                $storagePath = $this->resolveOwnedRfqStoragePath($imgUrl, (int) $user->id);
                if ($storagePath === null) {
                    return $this->error('Invalid or unauthorized reference image path provided.', 422);
                }
                $resolvedEntries[] = [
                    'storage_path' => $storagePath,
                    'filename' => basename($storagePath),
                    'original_filename' => is_array($rImg) ? basename((string) ($rImg['original_filename'] ?? $storagePath)) : basename($storagePath),
                ];
            }

            QuoteItemAttachment::where('quote_item_id', $item->id)
                ->when(!empty($existingIdsToKeep), fn ($q) => $q->whereNotIn('id', $existingIdsToKeep))
                ->delete();

            $orderIndex = 0;
            foreach ($resolvedEntries as $entry) {
                if (isset($entry['model'])) {
                    $att = $entry['model'];
                    $att->update([
                        'quote_id' => $rfq->id,
                        'quote_item_id' => $item->id,
                        'display_order' => $orderIndex++,
                    ]);
                } else {
                    $att = QuoteItemAttachment::create([
                        'quote_id' => $rfq->id,
                        'quote_item_id' => $item->id,
                        'user_id' => $user->id,
                        'storage_path' => $entry['storage_path'],
                        'url' => '/api/v1/rfq/attachments/pending',
                        'filename' => $entry['filename'],
                        'original_filename' => $entry['original_filename'],
                        'display_order' => $orderIndex++,
                    ]);
                    $att->url = "/api/v1/rfq/attachments/{$att->id}";
                    $att->save();
                }
                $updatedAttachments[] = [
                    'id' => (string) $att->id,
                    'url' => $att->url,
                    'path' => $att->storage_path,
                    'filename' => $att->filename,
                    'original_filename' => $att->original_filename,
                    'display_order' => $att->display_order,
                ];
            }
            $item->reference_images = $updatedAttachments;
            $item->image_url = !empty($updatedAttachments) ? $updatedAttachments[0]['url'] : null;
            $item->save();
        } elseif ($request->has('image_url')) {
            $newImageUrl = $request->input('image_url');
            $item->image_url = $newImageUrl;
            if (empty($newImageUrl)) {
                QuoteItemAttachment::where('quote_item_id', $item->id)->delete();
                $item->reference_images = [];
            }
            $item->save();
        }

        ActivityLogger::log('rfq.item_image_updated', $rfq, [
            'quote_id' => $rfq->id,
            'quote_item_id' => $item->id,
            'user_id' => $user->id,
        ]);

        return $this->success([
            'item_id' => $item->id,
            'image_url' => $item->image_url,
            'reference_images' => $item->reference_images ?? [],
        ], 'Line item reference images updated successfully');
    }

    /**
     * DELETE /api/v1/rfq/{id} or /api/v1/rfqs/{id}
     * Soft delete an RFQ while strictly preserving items, messages, attachments, quotations, and timestamps.
     */
    public function destroy(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Only administrators can delete RFQs.');
        }

        $query = Quote::query();
        $rfq = is_numeric($id) ? $query->find((int) $id) : $query->where('rfq_number', $id)->first();

        if (!$rfq) {
            return $this->notFound('RFQ not found');
        }

        // Soft-delete the quote without deleting associated items or messages
        $rfq->delete();

        ActivityLogger::log('rfq.deleted', null, [
            'rfq_number' => $rfq->rfq_number,
            'id' => $rfq->id,
            'deleted_by' => $user->name,
        ]);

        return $this->success(null, 'RFQ moved to trash successfully');
    }

    /**
     * POST /api/v1/rfqs/{id}/restore
     * Restore a soft-deleted RFQ from Trash.
     */
    public function restore(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Only administrators can restore RFQs.');
        }

        $query = Quote::onlyTrashed();
        $rfq = is_numeric($id) ? $query->find((int) $id) : $query->where('rfq_number', $id)->first();

        if (!$rfq) {
            return $this->notFound('Deleted RFQ not found in trash');
        }

        $rfq->restore();

        ActivityLogger::log('rfq.restored', null, [
            'rfq_number'  => $rfq->rfq_number,
            'id'          => $rfq->id,
            'restored_by' => $user->name,
        ]);

        return $this->success(
            new RfqResource($rfq->load(['items.attachments', 'items.product.images', 'messages', 'latestQuotation'])),
            "RFQ '{$rfq->rfq_number}' has been successfully restored"
        );
    }

    /**
     * GET /api/v1/rfqs/deleted
     * List all soft-deleted RFQs (Trash view).
     */
    public function deleted(Request $request): JsonResponse
    {
        $request->merge(['status' => 'DELETED']);
        return $this->index($request);
    }

    /**
     * GET /api/v1/admin/rfqs/summary
     * Accurate active and deleted KPI counts.
     */
    public function summary(Request $request): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Only administrators can view RFQ summary.');
        }

        $activeQuery = Quote::query(); // Eloquent SoftDeletes excludes soft-deleted records
        $totalActive = $activeQuery->count();
        $pending = (clone $activeQuery)->whereIn('status', ['PENDING', 'SUBMITTED', 'RFQ_RECEIVED', 'UNDER_REVIEW', 'NEED_INFORMATION'])->count();
        $approved = (clone $activeQuery)->whereIn('status', ['APPROVED', 'QUOTATION_GENERATED', 'QUOTATION_APPROVED', 'QUOTATION_PREPARED', 'SENT_TO_BUYER', 'ACCEPTED', 'PAID'])->count();
        $rejected = (clone $activeQuery)->whereIn('status', ['REJECTED', 'CANCELLED', 'DECLINED'])->count();

        $deleted = Quote::onlyTrashed()->count();

        return $this->success([
            'totalRfqs' => $totalActive,
            'pending' => $pending,
            'approved' => $approved,
            'rejected' => $rejected,
            'deleted' => $deleted,
        ], 'RFQ summary retrieved successfully');
    }

    /**
     * Strictly validate that a client-supplied reference image URL/path maps cleanly
     * to a pre-uploaded file inside the authenticated user's own RFQ storage folder.
     */
    private function resolveOwnedRfqStoragePath(string $rawUrl, int $userId): ?string
    {
        $parsedPath = parse_url(trim($rawUrl), PHP_URL_PATH);
        $candidate = is_string($parsedPath) && $parsedPath !== '' ? $parsedPath : trim($rawUrl);
        $candidate = rawurldecode($candidate);

        if (
            $candidate === ''
            || str_contains($candidate, '..')
            || str_contains($candidate, '\\')
            || str_contains($candidate, "\0")
        ) {
            return null;
        }

        $relative = preg_replace('#^/(?:efg27|ayc)/#i', '/', $candidate);
        $relative = ltrim(str_replace(['/storage/', '/api/v1/rfq/attachments/'], '', $relative), '/');

        if (preg_match("#^(?:rfq-attachments|rfq/reference-images)/{$userId}/[A-Za-z0-9._-]+$#", $relative) !== 1) {
            return null;
        }

        if (Storage::disk('local')->exists($relative) || Storage::disk('public')->exists($relative)) {
            return $relative;
        }

        return null;
    }

    /**
     * Check whether a customer owns an RFQ via user_id or verified email match on an unclaimed quote.
     */
    private function customerOwnsRfq(User $user, Quote $rfq): bool
    {
        if ($rfq->user_id !== null && (int) $rfq->user_id === (int) $user->id) {
            return true;
        }

        if ($rfq->user_id === null && $user->hasVerifiedEmail() && !empty($rfq->buyer_email)) {
            return strtolower(trim((string) $rfq->buyer_email)) === strtolower(trim((string) $user->email));
        }

        return false;
    }
}
