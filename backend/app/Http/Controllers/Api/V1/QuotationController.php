<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Http\Resources\Api\V1\QuotationResource;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Quote;
use App\Models\Quotation;
use App\Models\QuotationItem;
use App\Models\User;
use App\Jobs\GenerateCommercialDocumentJob;
use App\Notifications\QuotationCreatedNotification;
use App\Notifications\QuotationStatusNotification;
use App\Services\Audit\ActivityLogger;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\DocumentPdfService;
use App\Services\Documents\InvoiceService;
use App\Services\Documents\OfferSheetService;
use App\Services\Documents\ProformaInvoiceService;
use App\Services\Rbac\AdminAuthorizationService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class QuotationController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}
    /**
     * GET /api/v1/quotations
     * List quotations with customer ownership isolation and admin filtering.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to view quotations');
        }

        $query = Quotation::with(['items', 'quote']);

        // Customer Access Isolation: customers only see their own quotations
        if (!$user->isAdmin()) {
            $query->where(function ($q) use ($user) {
                $q->where('user_id', $user->id);
                if (!empty($user->email) && $user->hasVerifiedEmail()) {
                    $q->orWhere(function ($unclaimed) use ($user) {
                        $unclaimed->whereNull('user_id')
                            ->whereRaw('LOWER(buyer_email) = ?', [strtolower((string) $user->email)]);
                    });
                }
            });
        }

        // Status Filter
        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', strtoupper($request->input('status')));
        }

        // Search Query
        if ($request->filled('search') || $request->filled('q')) {
            $search = trim($request->input('search', $request->input('q')));
            $query->where(function ($q) use ($search) {
                $q->where('quotation_number', 'like', "%{$search}%")
                  ->orWhere('buyer_name', 'like', "%{$search}%")
                  ->orWhere('company_name', 'like', "%{$search}%")
                  ->orWhere('buyer_email', 'like', "%{$search}%")
                  ->orWhere('destination_country', 'like', "%{$search}%");
            });
        }

        // Date Range Filters
        if ($request->filled('from_date')) {
            $query->whereDate('created_at', '>=', $request->input('from_date'));
        }
        if ($request->filled('to_date')) {
            $query->whereDate('created_at', '<=', $request->input('to_date'));
        }

        $quotations = $query->orderBy('created_at', 'desc')->get();

        return $this->success(QuotationResource::collection($quotations), 'Quotations retrieved successfully');
    }

    /**
     * GET /api/v1/quotations/{id}
     * Retrieve single quotation details.
     */
    public function show(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required');
        }

        $query = Quotation::with(['items', 'quote.items', 'creator', 'user']);
        $quotation = is_numeric($id) ? $query->find((int) $id) : $query->where('quotation_number', $id)->first();

        if (!$quotation) {
            return $this->notFound('Quotation not found');
        }

        // Authorization check
        if (!$user->isAdmin()) {
            if (!$this->customerOwnsQuotation($user, $quotation)) {
                return $this->forbidden('You are not authorized to view this quotation');
            }
        }

        return $this->success(new QuotationResource($quotation), 'Quotation details retrieved');
    }

    /**
     * POST /api/v1/admin/quotations (or /api/v1/quotations for admin)
     * Admin creates formal commercial quotation linked to RFQ using Phase 3 wholesale pricing.
     */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Only administrators can issue formal commercial quotations');
        }

        $validated = $request->validate([
            'rfq_id' => ['nullable'],
            'user_id' => ['nullable', 'exists:users,id'],
            'buyer_name' => ['required', 'string', 'max:255'],
            'buyer_email' => ['required', 'email'],
            'buyer_phone' => ['nullable', 'string', 'max:50'],
            'company_name' => ['required', 'string', 'max:255'],
            'destination_country' => ['nullable', 'string'],
            'destination_city' => ['nullable', 'string'],
            'destination_port' => ['nullable', 'string'],
            'shipping_terms' => ['nullable', 'string'],
            'payment_terms' => ['nullable', 'string'],
            'incoterm' => ['nullable', 'string'],
            'delivery_estimate' => ['nullable', 'string'],
            'valid_until' => ['nullable', 'date'],
            'admin_notes' => ['nullable', 'string'],
            'customer_notes' => ['nullable', 'string'],
            'shipping_fee' => ['nullable', 'numeric', 'min:0'],
            'discount_total' => ['nullable', 'numeric', 'min:0'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['nullable', 'exists:products,id'],
            'items.*.product_variant_id' => ['nullable', 'exists:product_variants,id'],
            'items.*.product_name' => ['required', 'string'],
            'items.*.sku' => ['nullable', 'string'],
            'items.*.selected_size' => ['nullable', 'string'],
            'items.*.selected_color' => ['nullable', 'string'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.unit_price' => ['nullable', 'numeric', 'min:0'],
            'items.*.discount_amount' => ['nullable', 'numeric', 'min:0'],
            'items.*.package_breakdown' => ['nullable'],
        ]);

        $rfq = null;
        if (!empty($validated['rfq_id'])) {
            $rfq = is_numeric($validated['rfq_id'])
                ? Quote::find((int) $validated['rfq_id'])
                : Quote::where('rfq_number', $validated['rfq_id'])->first();
        }

        // Authoritative resolution of items and Phase 3 wholesale pricing tier
        $subtotal = 0.0;
        $processedItems = [];

        foreach ($validated['items'] as $itemData) {
            $productId = $itemData['product_id'] ?? null;
            $product = !empty($productId)
                ? (is_numeric($productId)
                    ? Product::find((int) $productId)
                    : Product::where('slug', $productId)->orWhere('sku', $productId)->first())
                : null;
            $unitPrice = null;
            $quantity = (int) ($itemData['quantity'] ?? 1);

            // If unit price specified by admin, honor it; otherwise resolve authoritative wholesale tier
            if (isset($itemData['unit_price']) && is_numeric($itemData['unit_price'])) {
                $unitPrice = (float) $itemData['unit_price'];
            } elseif ($product) {
                $unitPrice = $product->getUnitPriceForQuantity($quantity);
            } else {
                $unitPrice = 0.0;
            }

            $discount = isset($itemData['discount_amount']) ? (float) $itemData['discount_amount'] : 0.0;
            $lineTotal = round(($unitPrice * $quantity) - $discount, 2);
            $subtotal += $lineTotal;

            $processedItems[] = [
                'product_id' => $product?->id,
                'product_variant_id' => $itemData['product_variant_id'] ?? null,
                'product_name' => $itemData['product_name'] ?: ($product?->name ?? 'Export Item'),
                'product_slug' => $product?->slug,
                'sku' => $itemData['sku'] ?? $product?->sku,
                'selected_size' => $itemData['selected_size'] ?? null,
                'selected_color' => $itemData['selected_color'] ?? null,
                'product_image_url' => $product?->primary_image_url ?: '/placeholder.jpg',
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'discount_amount' => $discount,
                'line_total' => $lineTotal,
                'package_breakdown' => $itemData['package_breakdown'] ?? null,
            ];
        }

        $discountTotal = isset($validated['discount_total']) ? (float) $validated['discount_total'] : 0.0;
        $shippingFee = isset($validated['shipping_fee']) ? (float) $validated['shipping_fee'] : 0.0;
        $taxService = app(\App\Services\Tax\TaxCalculationService::class);
        $taxCalc = $taxService->calculate($subtotal, $discountTotal);
        $taxRate = $taxCalc['rate_percent'];
        $taxAmount = $taxCalc['tax_amount'];
        $grandTotal = max(0.0, round($taxCalc['net_merchandise_value'] + $shippingFee + $taxAmount, 2));

        $year = date('Y');
        $randSuffix = str_pad((string) mt_rand(100000, 999999), 6, '0', STR_PAD_LEFT);
        $quotationNumber = "QT-AYN-{$year}-{$randSuffix}";

        $quotation = DB::transaction(function () use (
            $validated,
            $user,
            $rfq,
            $quotationNumber,
            $subtotal,
            $discountTotal,
            $shippingFee,
            $taxRate,
            $taxAmount,
            $grandTotal,
            $processedItems
        ) {
            $quoteRecord = Quotation::create([
                'quotation_number' => $quotationNumber,
                'revision_number' => 1,
                'quote_id' => $rfq?->id,
                'user_id' => $validated['user_id'] ?? $rfq?->user_id,
                'created_by' => $user->id,
                'buyer_name' => $validated['buyer_name'],
                'buyer_email' => $validated['buyer_email'],
                'buyer_phone' => $validated['buyer_phone'] ?? null,
                'company_name' => $validated['company_name'],
                'destination_country' => $validated['destination_country'] ?? ($rfq?->destination_country ?? 'United States'),
                'destination_city' => $validated['destination_city'] ?? $rfq?->destination_city,
                'destination_port' => $validated['destination_port'] ?? $rfq?->shipping_port,
                'currency' => 'USD',
                'currency_symbol' => '$',
                'subtotal' => $subtotal,
                'discount_total' => $discountTotal,
                'shipping_fee' => $shippingFee,
                'tax_rate' => $taxRate,
                'tax_amount' => $taxAmount,
                'grand_total' => $grandTotal,
                'payment_terms' => $validated['payment_terms'] ?? '30% T/T Advance, 70% against B/L',
                'shipping_terms' => $validated['shipping_terms'] ?? 'FOB Dhaka (Export)',
                'incoterm' => $validated['incoterm'] ?? 'FOB',
                'delivery_estimate' => $validated['delivery_estimate'] ?? '21–30 Days from Confirmed Payment',
                'valid_until' => !empty($validated['valid_until']) ? Carbon::parse($validated['valid_until']) : Carbon::now()->addDays(30),
                'admin_notes' => $validated['admin_notes'] ?? null,
                'customer_notes' => $validated['customer_notes'] ?? null,
                'document_snapshot' => \App\Services\Documents\DocumentHelper::captureSnapshotData(
                    taxRate: $taxRate,
                    taxAmount: $taxAmount,
                    subtotal: $subtotal,
                    discount: $discountTotal,
                    currency: 'USD',
                    freezeIdentity: false
                ),
                'status' => 'READY',
            ]);

            foreach ($processedItems as $item) {
                QuotationItem::create(array_merge($item, ['quotation_id' => $quoteRecord->id]));
            }

            if ($rfq) {
                $rfq->update(['status' => 'QUOTATION_GENERATED']);
            }

            return $quoteRecord;
        });

        // Dispatch Customer Notification
        $customerUser = $quotation->user_id
            ? User::find($quotation->user_id)
            : User::whereNormalizedEmail($quotation->buyer_email)->first();
        if ($customerUser) {
            $customerUser->notify(new QuotationCreatedNotification($quotation));
        }

        ActivityLogger::log('quotation.created', $quotation, [
            'quotation_number' => $quotation->quotation_number,
            'rfq_id' => $quotation->rfq_id,
            'grand_total' => $quotation->grand_total,
            'currency' => $quotation->currency,
        ]);

        return $this->success(new QuotationResource($quotation->load(['items', 'quote'])), 'Quotation created successfully', 201);
    }

    /**
     * POST /api/v1/quotations/{id}/respond
     * Customer responds to official quotation (accept, reject, request_changes).
     */
    public function respond(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to respond to quotation');
        }

        $query = Quotation::query();
        $quotation = is_numeric($id) ? $query->find((int) $id) : $query->where('quotation_number', $id)->first();

        if (!$quotation) {
            return $this->notFound('Quotation not found');
        }

        // Ownership enforcement: only owner customer or admin can respond
        if (!$user->isAdmin()) {
            if (!$this->customerOwnsQuotation($user, $quotation)) {
                return $this->forbidden('You are not authorized to respond to this quotation');
            }
        }

        $validated = $request->validate([
            'response' => ['required', 'string', 'in:accept,reject,request_changes'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $action = $validated['response'];
        $notes = $validated['notes'] ?? null;

        if ($user->isAdmin()) {
            if ($action === 'accept' && !$this->authorization->can($user, 'quotation.accept')) {
                return $this->forbidden("Forbidden: you do not have the 'quotation.accept' permission to accept quotations.");
            }
            if ($action === 'reject' && !$this->authorization->can($user, 'quotation.reject')) {
                return $this->forbidden("Forbidden: you do not have the 'quotation.reject' permission to reject quotations.");
            }
            if ($action === 'request_changes' && !$this->authorization->can($user, 'quotation.update_status')) {
                return $this->forbidden("Forbidden: you do not have the 'quotation.update_status' permission.");
            }
        }

        DB::transaction(function () use ($quotation, $action, $notes, $user) {
            $year = date('Y');
            $rand = str_pad((string) mt_rand(100000, 999999), 6, '0', STR_PAD_LEFT);

            if ($action === 'accept') {
                $quotation->status = 'ACCEPTED';
                $quotation->proforma_invoice_id = "PI-AYN-{$year}-{$rand}";
                $quotation->save();

                if ($quotation->quote) {
                    $quotation->quote->update(['status' => 'ACCEPTED']);
                }
            } elseif ($action === 'reject') {
                $quotation->status = 'REJECTED';
                $quotation->rejection_reason = $notes ?: 'Buyer rejected quotation terms';
                $quotation->save();

                if ($quotation->quote) {
                    $quotation->quote->update(['status' => 'REJECTED']);
                }
            } elseif ($action === 'request_changes') {
                $quotation->status = 'NEGOTIATION';
                $quotation->admin_notes = ($quotation->admin_notes ? $quotation->admin_notes . "\n" : '') . "Buyer requested changes: " . $notes;
                $quotation->save();

                if ($quotation->quote) {
                    $quotation->quote->update(['status' => 'NEGOTIATION']);
                }
            }
        });

        // Notify active Admins
        $admins = User::where('role', 'admin')
            ->where('status', 'active')
            ->whereNotNull('email')
            ->get();
        if ($admins->isNotEmpty()) {
            \Illuminate\Support\Facades\Notification::send($admins, new QuotationStatusNotification($quotation, $action, $notes));
        }

        ActivityLogger::log('quotation.status_changed', $quotation, [
            'quotation_number' => $quotation->quotation_number,
            'response' => $action,
            'new_status' => $quotation->status,
            'notes' => $notes,
        ]);

        return $this->success(new QuotationResource($quotation->fresh()->load('items')), "Quotation {$action} processed successfully");
    }

    /**
     * GET /api/v1/quotations/{id}/documents/{docType}
     * Generate commercial document (OFFER_SHEET, QUOTATION, PROFORMA_INVOICE) for a quotation.
     */
    public function document(
        Request $request,
        int|string $id,
        string $docType,
        OfferSheetService $offerSheetService,
        ProformaInvoiceService $piService,
        CommercialInvoiceService $ciService
    ): Response|JsonResponse {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to view quotation documents');
        }

        $query = Quotation::with(['items', 'quote']);
        $quotation = is_numeric($id) ? $query->find((int) $id) : $query->where('quotation_number', $id)->first();

        if (!$quotation) {
            return $this->notFound('Quotation not found');
        }

        if (!$user->isAdmin()) {
            if (!$this->customerOwnsQuotation($user, $quotation)) {
                return $this->forbidden('You are not authorized to view commercial documents for this quotation');
            }
        } else {
            if (!$this->authorization->can($user, 'document.view')) {
                return $this->forbidden("Forbidden: you do not have the 'document.view' permission to view commercial documents.");
            }
        }

        $normalizedType = strtoupper(trim($docType));

        if (in_array($normalizedType, ['INVOICE', 'SALES_INVOICE', 'TAX_INVOICE'])) {
            $invoiceService = app(InvoiceService::class);
            $payload = $invoiceService->generateForQuotation($quotation, $user->isAdmin());
        } elseif ($normalizedType === 'COMMERCIAL_INVOICE') {
            $isPaid = in_array(strtoupper($quotation->status ?? ''), ['PAID', 'CONFIRMED'])
                || ($quotation->payment_status === 'paid')
                || ($quotation->convertedOrder && in_array($quotation->convertedOrder->payment_status, ['paid']));
            if (!$isPaid) {
                return $this->error('Commercial Invoice is only available after payment has been marked as PAID', 403, [
                    'is_gated' => true,
                    'status' => $quotation->status,
                    'payment_status' => $quotation->payment_status ?? 'pending',
                ]);
            }
            $payload = $ciService->generateForQuotation($quotation);
        } else {
            $payload = match ($normalizedType) {
                'PROFORMA_INVOICE' => $piService->generateForQuotation($quotation),
                'OFFER_SHEET', 'QUOTATION' => $offerSheetService->generateForQuotation($quotation),
                default => $offerSheetService->generateForQuotation($quotation),
            };
        }

        // Direct PDF binary streaming if format=pdf requested
        if ($request->query('format') === 'pdf' || $request->has('pdf')) {
            $artifactService = app(\App\Services\Documents\CommercialPdfArtifactService::class);
            $artifact = $artifactService->getOrGenerateForQuotation($quotation, $normalizedType, $payload, $user->isAdmin());

            return response($artifact['content'], 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => ($request->query('download') ? 'attachment' : 'inline') . "; filename=\"{$artifact['filename']}\"",
                'Cache-Control' => 'private, max-age=3600',
                'X-PDF-Cache' => $artifact['is_hit'] ? 'HIT' : 'MISS',
                'X-PDF-Hash' => $artifact['hash'],
            ]);
        }

        return $this->success($payload, "Commercial document '{$docType}' generated successfully");
    }

    /**
     * PUT/PATCH /api/v1/admin/quotations/{id}
     * Update quotation values (Admin custom prices, quantities, shipping fee, package breakdown).
     */
    public function update(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Only administrators can update commercial quotations');
        }
        if (!$this->authorization->can($user, 'quotation.edit')) {
            return $this->forbidden("Forbidden: you do not have the 'quotation.edit' permission.");
        }

        $query = Quotation::with('items');
        $quotation = is_numeric($id) ? $query->find((int) $id) : $query->where('quotation_number', $id)->first();
        if (!$quotation) {
            return $this->notFound('Quotation not found');
        }

        if (in_array(strtoupper($quotation->status ?? ''), ['ACCEPTED', 'APPROVED', 'PAID'])) {
            return $this->error('Approved quotation is immutable and cannot be edited.', 422);
        }

        $validated = $request->validate([
            'buyer_name' => ['nullable', 'string', 'max:255'],
            'buyer_email' => ['nullable', 'email'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'shipping_fee' => ['nullable', 'numeric', 'min:0'],
            'discount_total' => ['nullable', 'numeric', 'min:0'],
            'admin_notes' => ['nullable', 'string'],
            'payment_terms' => ['nullable', 'string'],
            'shipping_terms' => ['nullable', 'string'],
            'valid_until' => ['nullable', 'date'],
            'items' => ['nullable', 'array', 'min:1'],
            'items.*.id' => ['nullable'],
            'items.*.product_id' => ['nullable'],
            'items.*.product_name' => ['nullable', 'string'],
            'items.*.quantity' => ['required_with:items', 'integer', 'min:1'],
            'items.*.unit_price' => ['required_with:items', 'numeric', 'min:0'],
            'items.*.discount_amount' => ['nullable', 'numeric', 'min:0'],
            'items.*.package_breakdown' => ['nullable'],
        ]);

        DB::transaction(function () use ($quotation, $validated) {
            $shippingFee = isset($validated['shipping_fee']) ? (float) $validated['shipping_fee'] : (float) $quotation->shipping_fee;
            $discountTotal = isset($validated['discount_total']) ? (float) $validated['discount_total'] : (float) $quotation->discount_total;

            if (!empty($validated['items'])) {
                $quotation->items()->delete();
                $subtotal = 0.0;
                foreach ($validated['items'] as $itemData) {
                    $qty = (int) $itemData['quantity'];
                    $price = (float) $itemData['unit_price'];
                    $discount = isset($itemData['discount_amount']) ? (float) $itemData['discount_amount'] : 0.0;
                    $lineTotal = round(($qty * $price) - $discount, 2);
                    $subtotal += $lineTotal;

                    QuotationItem::create([
                        'quotation_id' => $quotation->id,
                        'product_id' => $itemData['product_id'] ?? null,
                        'product_name' => $itemData['product_name'] ?? 'Product',
                        'quantity' => $qty,
                        'unit_price' => $price,
                        'discount_amount' => $discount,
                        'line_total' => $lineTotal,
                        'package_breakdown' => $itemData['package_breakdown'] ?? null,
                    ]);
                }
                $quotation->subtotal = $subtotal;
                $quotation->grand_total = max(0.0, round($subtotal - $discountTotal + $shippingFee, 2));
            } else {
                $quotation->grand_total = max(0.0, round((float) $quotation->subtotal - $discountTotal + $shippingFee, 2));
            }

            $quotation->shipping_fee = $shippingFee;
            $quotation->discount_total = $discountTotal;
            if (isset($validated['admin_notes'])) $quotation->admin_notes = $validated['admin_notes'];
            if (isset($validated['payment_terms'])) $quotation->payment_terms = $validated['payment_terms'];
            if (isset($validated['shipping_terms'])) $quotation->shipping_terms = $validated['shipping_terms'];
            if (!empty($validated['valid_until'])) $quotation->valid_until = Carbon::parse($validated['valid_until']);
            $quotation->save();
        });

        return $this->success(new QuotationResource($quotation->fresh()->load('items')), 'Quotation updated successfully');
    }

    /**
     * POST /api/v1/admin/quotations/{id}/approve
     * Mark quotation as APPROVED and generate official Proforma Invoice identifier.
     */
    public function approve(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Only administrators can approve commercial quotations');
        }
        if (!$this->authorization->can($user, 'quotation.accept')) {
            return $this->forbidden("Forbidden: you do not have the 'quotation.accept' permission.");
        }

        $query = Quotation::with('quote');
        $quotation = is_numeric($id) ? $query->find((int) $id) : $query->where('quotation_number', $id)->first();
        if (!$quotation) {
            return $this->notFound('Quotation not found');
        }

        $year = date('Y');
        $rand = str_pad((string) mt_rand(100000, 999999), 6, '0', STR_PAD_LEFT);
        $quotation->status = 'APPROVED';
        if (empty($quotation->proforma_invoice_id)) {
            $quotation->proforma_invoice_id = "PI-AYN-{$year}-{$rand}";
        }
        $quotation->save();

        if ($quotation->quote) {
            $quotation->quote->update(['status' => 'QUOTATION_APPROVED']);
        }

        ActivityLogger::log('quotation.approved', $quotation, [
            'quotation_number' => $quotation->quotation_number,
            'approved_by' => $user->id,
            'grand_total' => $quotation->grand_total,
        ]);

        return $this->success(new QuotationResource($quotation->fresh()->load('items')), 'Quotation approved successfully');
    }

    /**
     * POST /api/v1/admin/quotations/{id}/payment
     * Update quotation payment status to PAID or PENDING.
     */
    public function updatePaymentStatus(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user || !$user->isAdmin()) {
            return $this->forbidden('Only administrators can update payment status');
        }
        if (!$this->authorization->can($user, 'payment.receipt.verify') && !$this->authorization->can($user, 'quotation.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to update payment status.");
        }

        $query = Quotation::with('quote');
        $quotation = is_numeric($id) ? $query->find((int) $id) : $query->where('quotation_number', $id)->first();
        if (!$quotation) {
            return $this->notFound('Quotation not found');
        }

        $validated = $request->validate([
            'payment_status' => ['required', 'string', 'in:paid,PAID,pending,PENDING'],
            'note' => ['nullable', 'string'],
        ]);

        $status = strtoupper($validated['payment_status']);
        $quotation->status = $status === 'PAID' ? 'PAID' : $quotation->status;
        $quotation->save();

        if ($quotation->quote) {
            $quotation->quote->update(['status' => $status === 'PAID' ? 'PAID' : $quotation->quote->status]);
        }

        ActivityLogger::log('quotation.payment_status_updated', $quotation, [
            'quotation_number' => $quotation->quotation_number,
            'payment_status' => $status,
        ]);

        return $this->success(new QuotationResource($quotation->fresh()->load('items')), 'Payment status updated successfully');
    }

    /**
     * POST /api/v1/admin/quotations/{id}/generate-document-async
     * Dispatches queued background job to generate and store document asynchronously.
     */
    public function generateDocumentAsync(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if ($user && $user->isAdmin() && !$this->authorization->can($user, 'document.generate')) {
            return $this->forbidden("Forbidden: you do not have the 'document.generate' permission.");
        }

        $quotation = is_numeric($id) ? Quotation::find((int) $id) : Quotation::where('quotation_number', $id)->first();
        if (!$quotation) {
            return $this->notFound('Quotation not found');
        }

        $validated = $request->validate([
            'document_type' => ['required', 'string', 'in:offer-sheet,proforma-invoice,commercial-invoice,offer_sheet,proforma_invoice,commercial_invoice'],
        ]);

        GenerateCommercialDocumentJob::dispatch($quotation->id, $validated['document_type']);

        ActivityLogger::log('document.queued_generation', $quotation, [
            'quotation_number' => $quotation->quotation_number,
            'document_type' => $validated['document_type'],
        ]);

        return $this->success([
            'quotation_id' => $quotation->id,
            'quotation_number' => $quotation->quotation_number,
            'document_type' => $validated['document_type'],
            'status' => 'queued',
        ], 'Commercial document generation queued successfully');
    }

    /**
     * Check whether a customer owns a quotation via user_id or verified email match on an unclaimed quote.
     */
    private function customerOwnsQuotation(User $user, Quotation $quotation): bool
    {
        if ($quotation->user_id !== null && (int) $quotation->user_id === (int) $user->id) {
            return true;
        }

        if ($quotation->user_id === null && $user->hasVerifiedEmail() && !empty($quotation->buyer_email)) {
            return strtolower(trim((string) $quotation->buyer_email)) === strtolower(trim((string) $user->email));
        }

        return false;
    }
}
