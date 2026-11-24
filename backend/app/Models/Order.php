<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;
use App\Services\Documents\DocumentHelper;
use App\Services\Cache\CatalogCacheService;

class Order extends Model
{
    use HasFactory, SoftDeletes;

    public const CUSTOMER_STATUS_ORDER_PLACED = 'ORDER_PLACED';
    public const CUSTOMER_STATUS_PAYMENT_PENDING = 'PAYMENT_PENDING';
    public const CUSTOMER_STATUS_WAITING_FOR_APPROVAL = 'WAITING_FOR_APPROVAL';
    public const CUSTOMER_STATUS_ORDER_CONFIRMED = 'ORDER_CONFIRMED';
    public const CUSTOMER_STATUS_ON_SHIPMENT = 'ON_SHIPMENT';
    public const CUSTOMER_STATUS_DELIVERED = 'DELIVERED';
    public const CUSTOMER_STATUS_CANCELLED = 'CANCELLED';
    public const CUSTOMER_STATUS_RETURNED = 'RETURNED';
    public const CUSTOMER_STATUS_REFUNDED = 'REFUNDED';

    protected static function booted(): void
    {
        static::deleting(function (Order $order) {
            // Guard: Direct soft-delete or hard-delete of an already delivered order is strictly blocked.
            // Delivered orders represent completed commercial export transactions and cannot disappear.
            // Any physical return or cancellation must be executed by a Super Admin through the
            // approved delivered-order return workflow with mandatory physical receipt certification.
            if ($order->status === 'delivered') {
                throw new \DomainException(
                    "Delivered order #{$order->order_number} cannot be deleted. Delivered orders must be processed via the Super Admin return/cancellation workflow with physical receipt verification."
                );
            }

            // Safely restore physical inventory if previously deducted and not yet restored
            $effectiveUser = auth()->id() ?? User::where('role', 'admin')->value('id') ?? $order->user_id;
            $order->restoreInventory($effectiveUser, "Order #{$order->order_number} deleted, stock restored");
        });
    }

    protected $appends = [
        'customer_status',
        'delivery_summary',
    ];

    protected $fillable = [
        'order_number',
        'user_id',
        'coupon_id',
        'coupon_code',
        'status',
        'payment_status',
        'fulfillment_status',
        'currency',
        'subtotal',
        'shipping_cost',
        'tax_rate',
        'tax_amount',
        'other_charges',
        'discount_amount',
        'coupon_discount_amount',
        'coupon_manager_user_id',
        'coupon_manager_name',
        'coupon_manager_email',
        'coupon_manager_commission_type',
        'coupon_manager_commission_value',
        'coupon_manager_commission_piece_quantity',
        'coupon_commissionable_amount',
        'coupon_manager_commission_amount',
        'manual_discount_amount',
        'manual_discount_type',
        'manual_discount_value',
        'manual_discount_reason',
        'total_amount',
        'paid_amount',
        'balance_due',
        'email',
        'shipping_name',
        'shipping_phone',
        'shipping_address1',
        'shipping_address2',
        'shipping_city',
        'shipping_region',
        'shipping_postal_code',
        'shipping_country_code',
        'shipping_method',
        'carrier',
        'tracking_number',
        'shipment_id',
        'shipment_reference',
        'shipment_label_url',
        'carrier_status',
        'last_carrier_update',
        'last_shipment_error',
        'shipping_quote_id',
        'shipping_snapshot',
        'document_snapshot',
        'billing_address',
        'payment_method',
        'payment_proof_url',
        'payment_details',
        'payment_confirmed_at',
        'payment_confirmed_by',
        'notes',
        'placed_at',
        'is_demo',
        'order_source',
        'created_by_admin_id',
    ];

    protected $casts = [
        'subtotal' => 'decimal:2',
        'shipping_cost' => 'decimal:2',
        'tax_rate' => 'decimal:2',
        'tax_amount' => 'decimal:2',
        'other_charges' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'coupon_discount_amount' => 'decimal:2',
        'coupon_manager_user_id' => 'integer',
        'coupon_manager_commission_value' => 'decimal:4',
        'coupon_manager_commission_piece_quantity' => 'integer',
        'coupon_commissionable_amount' => 'decimal:2',
        'coupon_manager_commission_amount' => 'decimal:2',
        'manual_discount_amount' => 'decimal:2',
        'manual_discount_value' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'paid_amount' => 'decimal:2',
        'balance_due' => 'decimal:2',
        'billing_address' => 'array',
        'shipping_snapshot' => 'array',
        'document_snapshot' => 'array',
        'payment_details' => 'array',
        'payment_confirmed_at' => 'datetime',
        'last_carrier_update' => 'datetime',
        'placed_at' => 'datetime',
        'is_demo' => 'boolean',
        'coupon_id' => 'integer',
        'created_by_admin_id' => 'integer',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function createdByAdmin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_admin_id');
    }

    public function isPos(): bool
    {
        return $this->order_source === 'pos';
    }

    public function coupon(): BelongsTo
    {
        return $this->belongsTo(Coupon::class);
    }

    /**
     * Designated coupon manager receiving commission attribution snapshot for this order.
     */
    public function couponManager(): BelongsTo
    {
        return $this->belongsTo(User::class, 'coupon_manager_user_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function statusEvents(): HasMany
    {
        return $this->hasMany(OrderStatusEvent::class)->orderBy('created_at', 'asc');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function refunds(): HasMany
    {
        return $this->hasMany(OrderRefund::class)->orderBy('created_at', 'desc');
    }

    public function paymentConfirmedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'payment_confirmed_by');
    }

    public function emailDispatches(): HasMany
    {
        return $this->hasMany(OrderEmailDispatch::class);
    }

    /**
     * Scope query to qualifying orders attributed to coupons bound to the given admin.
     * Enforces strict server-side scoping:
     * - Resolves bound coupon IDs from CouponAdminBindingService.
     * - If admin is not Super Admin, filters strictly to coupon_id IN (boundCouponIds).
     * - If admin has no bound coupons and is not Super Admin, returns an empty set.
     */
    public function scopeForCouponSalesAdmin(
        Builder $query,
        User $adminUser,
        ?int $filterCouponId = null,
        ?int $filterAdminId = null
    ): Builder {
        $bindingService = app(\App\Services\Coupon\CouponAdminBindingService::class);
        $boundIds = $bindingService->getBoundCouponIds($adminUser);

        if (!$adminUser->isSuperAdmin()) {
            // Normal Admin is strictly restricted to their own bound coupons
            if (empty($boundIds)) {
                return $query->whereRaw('1 = 0');
            }

            if ($filterCouponId !== null) {
                // Reject/clamp any requested coupon outside the admin's bound scope
                if (!in_array($filterCouponId, $boundIds, true)) {
                    return $query->whereRaw('1 = 0');
                }
                return $query->where('coupon_id', $filterCouponId);
            }

            return $query->whereIn('coupon_id', $boundIds);
        }

        // Super Admin / Privileged View:
        // 1. If filtering by a specific admin's bindings:
        if ($filterAdminId !== null) {
            $targetAdmin = User::find($filterAdminId);
            if (!$targetAdmin || !$targetAdmin->isAdmin()) {
                return $query->whereRaw('1 = 0');
            }

            $targetBoundIds = $bindingService->getBoundCouponIds($targetAdmin);
            if (empty($targetBoundIds)) {
                return $query->whereRaw('1 = 0');
            }

            if ($filterCouponId !== null) {
                if (!in_array($filterCouponId, $targetBoundIds, true)) {
                    return $query->whereRaw('1 = 0');
                }
                return $query->where('coupon_id', $filterCouponId);
            }

            return $query->whereIn('coupon_id', $targetBoundIds);
        }

        // 2. Global coupon filter:
        if ($filterCouponId !== null) {
            return $query->where('coupon_id', $filterCouponId);
        }

        return $query->whereNotNull('coupon_id');
    }

    /**
     * Scope query to canonical completed/qualifying sales.
     * Excludes cancelled, refunded, soft-deleted, and unconfirmed pending orders.
     */
    public function scopeQualifyingSales(Builder $query): Builder
    {
        return $query->whereNull('deleted_at')
            ->whereNotIn('status', ['cancelled', 'returned'])
            ->where('payment_status', '!=', 'refunded')
            ->where(function (Builder $q) {
                $q->whereIn('status', ['confirmed', 'processing', 'shipped', 'delivered'])
                  ->orWhere('payment_status', 'paid');
            });
    }

    /**
     * Check if this order is a canonical qualifying sale for earned commission reporting.
     * Excludes cancelled, returned, refunded, soft-deleted, and unconfirmed pending orders.
     */
    public function isQualifyingSale(): bool
    {
        if ($this->deleted_at !== null) {
            return false;
        }

        if (in_array($this->status, ['cancelled', 'returned'], true) || $this->payment_status === 'refunded') {
            return false;
        }

        return in_array($this->status, ['confirmed', 'processing', 'shipped', 'delivered'], true)
            || $this->payment_status === 'paid';
    }

    /**
     * Check if this order is eligible for Admin Aramex shipment creation
     */
    public function canCreateAramexShipment(): bool
    {
        if (!empty($this->tracking_number)) {
            return false; // Already created
        }

        if (in_array($this->status, ['cancelled', 'returned'], true)) {
            return false;
        }

        // Allow when order is paid, confirmed, processing, or approved B2B terms
        $isPaid = $this->payment_status === 'paid';
        $isTerms = in_array($this->payment_method, ['net_30', 'net_60', 'terms']);
        $isConfirmedOrProcessing = in_array($this->status, ['confirmed', 'processing']);

        return ($isPaid || $isTerms || $isConfirmedOrProcessing) && $this->fulfillment_status !== 'shipped';
    }

    /**
     * Get direct tracking URL on carrier portal
     */
    public function getDirectTrackingUrl(): ?string
    {
        if (empty($this->tracking_number)) {
            return null;
        }

        $encoded = urlencode(trim($this->tracking_number));
        if (strtolower($this->carrier ?? '') === 'aramex') {
            return "https://www.aramex.com/us/en/track/shipments?ShipmentNumber={$encoded}";
        }

        return "https://www.aramex.com/us/en/track/shipments?ShipmentNumber={$encoded}";
    }

    /**
     * Generate standardized Commercial Document (PI, Order Sheet, Commercial Invoice, Packing List)
     * strictly from the immutable order and shipping snapshot.
     */
    public function getCommercialDocument(string $docType): array
    {
        $normalizedType = strtoupper(str_replace('-', '_', trim($docType)));
        $snapshot = $this->shipping_snapshot ?? [];

        $docTitle = match ($normalizedType) {
            'INVOICE', 'SALES_INVOICE', 'TAX_INVOICE' => 'SALES INVOICE',
            'PROFORMA_INVOICE' => 'PROFORMA INVOICE',
            'OFFER_SHEET', 'ORDER_SHEET' => 'COMMERCIAL OFFER SHEET',
            'COMMERCIAL_INVOICE' => 'COMMERCIAL INVOICE',
            'PACKING_LIST' => 'COMMERCIAL PACKING LIST',
            'CHALAN' => 'DELIVERY CHALAN / GATE PASS',
            default => 'COMMERCIAL ORDER DOCUMENT',
        };

        $prefix = match ($normalizedType) {
            'INVOICE', 'SALES_INVOICE', 'TAX_INVOICE' => 'INV',
            'PROFORMA_INVOICE' => 'PI',
            'OFFER_SHEET', 'ORDER_SHEET' => 'ORD',
            'COMMERCIAL_INVOICE' => 'INV',
            'PACKING_LIST' => 'PL',
            default => 'DOC',
        };

        $year = date('Y', strtotime($this->created_at ?: now()));
        $docSuffix = substr($this->order_number, -6);
        $docNumber = "{$prefix}-{$year}-{$docSuffix}";
        $invNumber = "INV-{$year}-{$docSuffix}";
        $piNumber = "PI-{$year}-{$docSuffix}";
        $ordNumber = "ORD-{$year}-{$docSuffix}";
        $plNumber = "PL-{$year}-{$docSuffix}";
        $docDefaults = \App\Services\Documents\DocumentHelper::getDocumentDefaults();
        $currency = $this->currency ?: 'USD';
        $bankDetails = \App\Services\Documents\DocumentHelper::getBankDetails($currency);

        $isPaid = in_array($this->payment_status, ['paid'])
            || in_array($this->status, ['processing', 'shipped', 'delivered', 'confirmed'])
            || in_array($this->payment_method, ['net_30', 'net_60', 'terms']);

        $isGated = in_array($normalizedType, ['COMMERCIAL_INVOICE', 'PACKING_LIST']) && !$isPaid;

        $items = $this->items->map(function ($item, $idx) {
            $hsCode = \App\Services\Documents\DocumentHelper::resolveHsCode($item->product_name);

            $product = $item->product_id ? \App\Models\Product::with('images')->find($item->product_id) : null;
            $gallery = \App\Services\Documents\DocumentHelper::getProductGallery($product, $item->product_image_url);

            return [
                'id' => (string) $item->id,
                'item_no' => $idx + 1,
                'product_id' => (string) $item->product_id,
                'product_name' => $item->product_name,
                'description' => $item->product_name . ($item->size ? " (Size: {$item->size})" : " (Assorted Package)"),
                'sku' => $item->sku ?: "AYN-SKU-" . str_pad($item->id, 3, '0', STR_PAD_LEFT),
                'hs_code' => $hsCode,
                'marks_and_numbers' => "AYN/{$this->order_number}/ITEM-" . ($idx + 1),
                'product_image_url' => $gallery[0] ?? $item->product_image_url ?: '/placeholder.jpg',
                'product_images' => $gallery,
                'size' => $item->size,
                'color' => $item->color,
                'package_breakdown' => $item->package_breakdown,
                'quantity' => (int) $item->quantity,
                'unit_price' => (float) $item->unit_price,
                'line_total' => (float) $item->line_total,
                'details' => $item->variant_title,
            ];
        })->toArray();

        $allGalleryImages = [];
        foreach ($items as $it) {
            foreach ($it['product_images'] ?? [] as $g) {
                if (!in_array($g, $allGalleryImages)) {
                    $allGalleryImages[] = $g;
                }
            }
        }

        $cartonCount = (int) ($snapshot['carton_count'] ?? 1);
        $grossWeight = (float) ($snapshot['gross_weight'] ?? 20.0);
        $netWeight = isset($snapshot['net_weight']) ? (float) $snapshot['net_weight'] : round($grossWeight * 0.9, 2);
        $cbm = (float) ($snapshot['cbm'] ?? $snapshot['total_cbm'] ?? 0.072);
        $dims = $snapshot['carton_dimensions'] ?? ['length' => 60, 'width' => 40, 'height' => 30, 'unit' => 'cm'];

        // Itemized Cartons Schedule for Packing List
        $packingCartons = [];
        $pcsPerCarton = $cartonCount > 0 ? (int) ceil($this->items->sum('quantity') / $cartonCount) : $this->items->sum('quantity');
        for ($c = 1; $c <= $cartonCount; $c++) {
            $packingCartons[] = [
                'carton_no' => sprintf('CTN #%02d/%02d', $c, $cartonCount),
                'marks_and_numbers' => "AYN/{$this->order_number}/C-{$c}",
                'description' => $this->items->pluck('product_name')->join(', '),
                'quantity_pcs' => $c === $cartonCount ? ($this->items->sum('quantity') - ($pcsPerCarton * ($cartonCount - 1))) : $pcsPerCarton,
                'packaging' => 'Master Export Carton (5-Ply Corrugated)',
                'dimensions' => "{$dims['length']}x{$dims['width']}x{$dims['height']} {$dims['unit']}",
                'gross_weight' => round($grossWeight / $cartonCount, 2),
                'net_weight' => round($netWeight / $cartonCount, 2),
                'cbm' => round($cbm / $cartonCount, 4),
            ];
        }

        $isSea = ($snapshot['mode'] ?? '') === 'sea' 
            || ($snapshot['provider'] ?? '') === 'akij' 
            || stripos($this->carrier ?: '', 'Akij') !== false 
            || stripos($this->shipping_method ?: '', 'Sea') !== false;

        $carrierName = $isSea ? 'Akij Logistics' : ($this->carrier ?: 'Aramex');
        $shippingMethodName = $isSea 
            ? ($this->shipping_method ?: 'Akij LCL Ocean Container Freight') 
            : ($this->shipping_method ?: 'Aramex Priority Parcel Express');

        return [
            'id' => "doc_{$normalizedType}_{$this->id}",
            'order_id' => (string) $this->id,
            'order_number' => $this->order_number,
            'doc_number' => $docNumber,
            'doc_type' => $normalizedType,
            'document_type' => strtolower($normalizedType),
            'title' => $docTitle,
            'date' => date('Y-m-d', strtotime($this->created_at ?: now())),
            'valid_until' => in_array($normalizedType, ['PROFORMA_INVOICE', 'PI'])
                ? date('Y-m-d', strtotime('+' . \App\Services\Documents\ProformaInvoiceService::getValidityDays() . ' days', strtotime($this->created_at ?: now())))
                : date('Y-m-d', strtotime('+30 days', strtotime($this->created_at ?: now()))),
            'related_invoice_number' => $invNumber,
            'pi_number' => $piNumber,
            'order_sheet_number' => $ordNumber,
            'packing_list_number' => $plNumber,
            'is_payment_verified' => $isPaid,
            'is_gated' => $isGated,
            'payment_status' => $this->payment_status,
            'fulfillment_status' => $this->fulfillment_status,
            'exporter' => DocumentHelper::getExporterProfile(),
            'buyer' => [
                'name' => $this->shipping_name,
                'company_name' => $this->user?->company_name ?? $this->shipping_name,
                'email' => $this->email,
                'phone' => $this->shipping_phone,
                'address1' => $this->shipping_address1,
                'address2' => $this->shipping_address2,
                'city' => $this->shipping_city,
                'region' => $this->shipping_region,
                'postal_code' => $this->shipping_postal_code,
                'country_code' => DocumentHelper::resolveCountryCode($this->shipping_country_code) ?: $this->shipping_country_code,
                'country_name' => DocumentHelper::resolveCountryName($this->shipping_country_code),
                'country' => DocumentHelper::resolveCountryName($this->shipping_country_code),
            ],
            'notify_party' => [
                'name' => $this->shipping_name,
                'company_name' => $this->user?->company_name ?? $this->shipping_name,
                'address' => $this->shipping_address1 . ($this->shipping_address2 ? ', ' . $this->shipping_address2 : ''),
                'city' => $this->shipping_city,
                'country' => DocumentHelper::resolveCountryName($this->shipping_country_code),
                'contact' => "Email: {$this->email} | Phone: " . ($this->shipping_phone ?: 'N/A'),
            ],
            'logistics' => [
                'country_of_origin' => $docDefaults['country_of_origin'] ?? 'Bangladesh',
                'place_of_receipt' => $isSea ? ($docDefaults['sea_port_of_loading'] ?? 'Chattogram Sea Port / Dhaka Hub, Bangladesh') : ($docDefaults['place_of_receipt'] ?? 'Uttara Office / Dhaka Hub, Bangladesh'),
                'port_of_loading' => $isSea
                    ? ($docDefaults['sea_port_of_loading'] ?? 'Chattogram Sea Port (CGP), Bangladesh')
                    : ($docDefaults['air_port_of_loading'] ?? 'Hazrat Shahjalal International Airport (DAC), Dhaka'),
                'port_of_discharge' => ($this->shipping_city ?: 'Destination City') . ($isSea ? ' Sea Port' : ' Airport / Port'),
                'final_destination' => ($this->shipping_city ?: 'Destination') . ($this->shipping_country_code ? ', ' . DocumentHelper::resolveCountryName($this->shipping_country_code) : ''),
                'terms_of_delivery' => ($docDefaults['incoterm'] ?? 'DAP') . ' (Delivered at Place, Incoterms 2020)',
                'mode_of_shipment' => $isSea
                    ? 'Ocean Freight Vessel (Akij Logistics LCL Container)'
                    : 'Air Cargo Express (Aramex Priority Express)',
                'carrier' => $carrierName,
                'provider' => $isSea ? 'akij' : 'aramex',
                'awb_number' => $this->tracking_number,
                'carrier_status' => $this->carrier_status ?: 'Pending Dispatch',
            ],
            'shipping_snapshot' => [
                'provider' => $isSea ? 'akij' : ($snapshot['provider'] ?? 'aramex'),
                'shipping_method' => $shippingMethodName,
                'carrier' => $carrierName,
                'tracking_number' => $this->tracking_number,
                'carton_count' => $cartonCount,
                'carton_dimensions' => $dims,
                'gross_weight' => $grossWeight,
                'net_weight' => $netWeight,
                'weight_unit' => $snapshot['weight_unit'] ?? 'kg',
                'cbm' => $cbm,
                'chargeable_weight' => isset($snapshot['chargeable_weight']) ? (float) $snapshot['chargeable_weight'] : ($isSea ? $cbm * 1000 : $grossWeight),
                'is_provisional' => (bool) ($snapshot['is_provisional'] ?? false),
                'quote_reference_id' => $this->shipping_quote_id ?? $snapshot['quote_reference_id'] ?? null,
                'quoted_at' => $snapshot['quoted_at'] ?? $this->created_at?->toIso8601String(),
                'port_of_loading' => $isSea ? 'Chattogram Sea Port (CGP), Bangladesh' : 'Hazrat Shahjalal International Airport (DAC), Dhaka',
                'notes' => $snapshot['notes'] ?? null,
            ],
            'financials' => [
                'currency' => $this->currency ?: 'USD',
                'goods_value' => (float) $this->subtotal,
                'subtotal' => (float) $this->subtotal,
                'shipping_charge' => (float) $this->shipping_cost,
                'tax_amount' => (float) $this->tax_amount,
                'other_charges' => (float) $this->other_charges,
                'discount_amount' => (float) $this->discount_amount,
                'coupon_code' => $this->coupon_code,
                'coupon_discount_amount' => (float) ($this->coupon_discount_amount ?? max(0, (float) $this->discount_amount - (float) ($this->manual_discount_amount ?? 0))),
                'manual_discount_amount' => (float) ($this->manual_discount_amount ?? 0),
                'manual_discount_type' => $this->manual_discount_type,
                'manual_discount_value' => $this->manual_discount_value !== null ? (float) $this->manual_discount_value : null,
                'manual_discount_reason' => $this->manual_discount_reason,
                'paid_amount' => (float) ($this->paid_amount ?? ($this->payment_status === 'paid' ? $this->total_amount : 0)),
                'balance_due' => (float) max(0, round($this->total_amount - ($this->paid_amount ?? ($this->payment_status === 'paid' ? $this->total_amount : 0)), 2)),
                'total_payable' => (float) $this->total_amount,
                'grand_total' => (float) $this->total_amount,
                'amount_in_words' => self::numberToWords((float) $this->total_amount, $currency),
            ],
            'items' => $items,
            'product_gallery' => $allGalleryImages,
            'packing_cartons' => $packingCartons,
            'totals_summary' => [
                'total_quantity' => $this->items->sum('quantity'),
                'total_cartons' => $cartonCount,
                'total_gross_weight' => $grossWeight,
                'total_net_weight' => $netWeight,
                'total_cbm' => $cbm,
                'weight_unit' => 'KG',
            ],
            'payment_terms' => match ($this->payment_method) {
                'net_30' => 'Commercial Credit Net 30',
                'card' => 'Prepaid Credit/Debit Card (Full In Advance)',
                'cash' => 'Cash on Counter',
                'pos' => 'POS Terminal / Counter Sale',
                'bank_transfer' => 'Bank Wire Transfer (T/T Advance)',
                default => $this->payment_method ? ucwords(str_replace('_', ' ', $this->payment_method)) : 'Bank Wire Transfer (T/T Advance)',
            },
            'shipping_terms' => $isSea ? 'Ocean Container Freight (DAP / CIF)' : ($docDefaults['shipping_terms'] ?? 'Express Air Freight (DAP / DDP)'),
            'incoterm' => $docDefaults['incoterm'] ?? 'DAP',
            'notes' => $this->notes ?: ($docDefaults['ci_notes'] ?? 'Commercial Wholesale Export Order. Ready-made Garments Manufactured in Bangladesh.'),
            'bank_details' => $normalizedType === 'PACKING_LIST' ? null : $bankDetails,
            'bankDetails' => $normalizedType === 'PACKING_LIST' ? null : $bankDetails,
            'payment_details' => [
                'payment_status' => $this->payment_status === 'paid' ? 'PAID' : strtoupper($this->payment_status ?: 'PENDING'),
                'payment_method' => match ($this->payment_method) {
                    'net_30' => 'Commercial Credit Net 30',
                    'card' => 'Prepaid Credit/Debit Card',
                    'cash' => 'Cash',
                    'pos' => 'POS Terminal / Counter',
                    'bank_transfer' => 'Bank Wire Transfer (T/T Advance)',
                    default => $this->payment_method ? ucwords(str_replace('_', ' ', $this->payment_method)) : 'Bank Wire Transfer (T/T Advance)',
                },
                'transaction_id' => $this->payment_reference ?: ($this->payments()->whereIn('status', ['confirmed', 'succeeded'])->latest()->value('transaction_id') ?? null),
                'payer_name' => $this->shipping_name ?: ($this->user?->name ?? 'Valued Customer'),
                'bank_name' => $bankDetails['bank_name'] ?? config('business.banking.bank_name', 'Pubali Bank Limited'),
                'payment_date' => $this->payment_confirmed_at?->format('Y-m-d') ?? ($this->payment_status === 'paid' ? date('Y-m-d', strtotime($this->updated_at)) : date('Y-m-d', strtotime($this->created_at ?: now()))),
                'amount_paid' => (float) ($this->paid_amount ?? ($this->payment_status === 'paid' ? $this->total_amount : 0)),
                'payment_amount' => (float) ($this->payment_details['payment_amount'] ?? $this->paid_amount ?? ($this->payment_status === 'paid' ? $this->total_amount : 0)),
                'balance_due' => (float) max(0, round($this->total_amount - ($this->paid_amount ?? ($this->payment_status === 'paid' ? $this->total_amount : 0)), 2)),
                'receipt_reference' => $this->payment_reference ?: ($this->payments()->latest()->value('receipt_original_name') ?? null),
            ],
            'document_defaults' => $docDefaults,
            'signatory_name' => $docDefaults['signatory_name'] ?? 'Authorized Representative',
            'signatory_title' => $docDefaults['signatory_title'] ?? 'Managing Director / Commercial Head',
            'signatory_division' => $docDefaults['signatory_division'] ?? 'Ayaan Clothing Export Division',
        ];
    }

    /**
     * Convert currency amount to official written words with currency support
     */
    public static function numberToWords(float $amount, ?string $currency = 'USD'): string
    {
        return \App\Services\Documents\DocumentHelper::numberToWords($amount, $currency);
    }

    private static function convertIntegerToWords(int $number): string
    {
        if ($number === 0) {
            return 'Zero';
        }

        if ($number < 0) {
            return 'Negative ' . self::convertIntegerToWords(abs($number));
        }

        $units = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
            'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
        $tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

        $words = '';

        if ($number >= 1000000) {
            $millions = (int) ($number / 1000000);
            $words .= self::convertIntegerToWords($millions) . ' Million ';
            $number %= 1000000;
        }

        if ($number >= 1000) {
            $thousands = (int) ($number / 1000);
            $words .= self::convertIntegerToWords($thousands) . ' Thousand ';
            $number %= 1000;
        }

        if ($number >= 100) {
            $hundreds = (int) ($number / 100);
            $words .= $units[$hundreds] . ' Hundred ';
            $number %= 100;
        }

        if ($number > 0) {
            if ($number < 20) {
                $words .= $units[$number] . ' ';
            } else {
                $t = (int) ($number / 10);
                $u = $number % 10;
                $words .= $tens[$t] . ($u > 0 ? '-' . $units[$u] : '') . ' ';
            }
        }

        return trim($words);
    }

    /**
     * Get official deterministic Invoice Number (e.g., INV-2026-000123)
     */
    public function getInvoiceNumberAttribute(): string
    {
        $year = date('Y', strtotime($this->created_at ?: now()));
        $docSuffix = substr($this->order_number, -6);
        return "INV-{$year}-{$docSuffix}";
    }

    /**
     * Get official deterministic Proforma Invoice Number (e.g., PI-2026-000123)
     */
    public function getProformaInvoiceNumberAttribute(): string
    {
        $year = date('Y', strtotime($this->created_at ?: now()));
        $docSuffix = substr($this->order_number, -6);
        return "PI-{$year}-{$docSuffix}";
    }

    /**
     * Authoritative customer-facing canonical order lifecycle status.
     * Maps all internal / historical statuses to canonical customer states:
     * ORDER_PLACED -> PAYMENT_PENDING -> WAITING_FOR_APPROVAL -> ORDER_CONFIRMED -> ON_SHIPMENT -> DELIVERED (or CANCELLED)
     */
    public function getCustomerStatusAttribute(): string
    {
        $status = strtolower((string) $this->status);
        $fulfillment = strtolower((string) $this->fulfillment_status);

        // 0. RETURNED: Dedicated delivered order return state (preserves delivery & payment history)
        if ($status === 'returned' || $fulfillment === 'returned' || (!empty($this->payment_details['delivered_return_confirmed']) && $status !== 'pending')) {
            return self::CUSTOMER_STATUS_RETURNED;
        }

        // 0.5. REFUNDED: Terminal full refund state
        if ($status === 'refunded' || strtolower((string) $this->payment_status) === 'refunded') {
            return self::CUSTOMER_STATUS_REFUNDED;
        }

        // 1. CANCELLED: Terminal cancellation state
        if (in_array($status, ['cancelled', 'void', 'canceled'], true)) {
            return self::CUSTOMER_STATUS_CANCELLED;
        }

        // 2. DELIVERED: Terminal delivery confirmation state
        if ($status === 'delivered' || $fulfillment === 'delivered') {
            return self::CUSTOMER_STATUS_DELIVERED;
        }

        // 3. ON SHIPMENT: actual shipment/fulfillment transition in transit
        $isShipment = in_array($fulfillment, ['shipped', 'fulfilled', 'partially_shipped', 'partial'], true)
            || in_array($status, ['shipped', 'completed', 'partially_shipped', 'on_shipment'], true)
            || (!empty($this->tracking_number) && !empty($this->carrier_status));

        if ($isShipment) {
            return self::CUSTOMER_STATUS_ON_SHIPMENT;
        }

        // 4. ORDER CONFIRMED: payment approved or confirmed by admin
        $isConfirmed = strtolower((string) $this->payment_status) === 'paid'
            || $this->payment_confirmed_at !== null
            || in_array($status, ['confirmed', 'in_production', 'ready_to_ship', 'order_confirmed'], true)
            || ($status === 'processing' && (strtolower((string) $this->payment_status) === 'paid' || in_array(strtolower((string) $this->payment_method), ['net_30', 'net_60', 'terms'], true)));

        if ($isConfirmed) {
            return self::CUSTOMER_STATUS_ORDER_CONFIRMED;
        }

        // 5. WAITING FOR APPROVAL: payment proof uploaded, awaiting admin review
        $isWaitingApproval = strtolower((string) $this->payment_status) === 'payment_submitted'
            || (!empty($this->payment_proof_url) && !in_array(strtolower((string) $this->payment_status), ['paid', 'failed'], true))
            || ($this->relationLoaded('payments') && $this->payments->contains('status', 'submitted'));

        if ($isWaitingApproval) {
            return self::CUSTOMER_STATUS_WAITING_FOR_APPROVAL;
        }

        // 6. ORDER PLACED: initial order creation state
        if (in_array($status, ['order_placed', 'placed'], true)) {
            return self::CUSTOMER_STATUS_ORDER_PLACED;
        }

        // 7. PAYMENT PENDING: default for newly placed orders awaiting payment submission or re-submission
        return self::CUSTOMER_STATUS_PAYMENT_PENDING;
    }

    /**
     * Authoritative calculation of order financial totals.
     * netMerchandise = max(0, subtotal - discount)
     * totalPayable = max(0, round(netMerchandise + tax + shipping_cost, 2))
     *
     * @param float|null $shippingFee If provided, overrides/confirms the shipping fee.
     * @return array{
     *     subtotal: float,
     *     discount_amount: float,
     *     net_merchandise: float,
     *     tax_amount: float,
     *     shipping_cost: float,
     *     total_amount: float
     * }
     */
    public function calculateAuthoritativeTotal(?float $shippingFee = null): array
    {
        $subtotal = (float) $this->subtotal;
        $discount = (float) $this->discount_amount;
        $netMerchandise = max(0.0, round($subtotal - $discount, 2));

        $taxRate = isset($this->tax_rate) && $this->tax_rate !== null ? (float) $this->tax_rate : null;
        $taxAmount = (float) ($this->tax_amount ?? ($taxRate !== null ? round($netMerchandise * ($taxRate / 100.0), 2) : 0.0));

        $shipping = $shippingFee !== null ? max(0.0, round($shippingFee, 2)) : (float) ($this->shipping_cost ?? 0.0);
        $collectibleTotal = max(0.0, round($netMerchandise + $taxAmount, 2));
        $commercialInvoiceTotal = max(0.0, round($netMerchandise + $taxAmount + $shipping, 2));

        return [
            'subtotal' => $subtotal,
            'discount_amount' => $discount,
            'net_merchandise' => $netMerchandise,
            'tax_amount' => $taxAmount,
            'shipping_cost' => $shipping,
            'customer_collectible_total' => $collectibleTotal,
            'total_amount' => $collectibleTotal,
            'commercial_invoice_total' => $commercialInvoiceTotal,
        ];
    }

    /**
     * Computed delivery summary distinguishing distinct product lines and physical unit quantities.
     */
    public function getDeliverySummaryAttribute(): array
    {
        $items = $this->relationLoaded('items') ? $this->items : $this->items()->get();
        $totalLines = $items->count();
        $deliveredLines = $items->filter(fn ($item) => ($item->fulfillment_status ?? null) === 'delivered')->count();
        $shippedLines = $items->filter(fn ($item) => ($item->fulfillment_status ?? null) === 'shipped')->count();
        $unshippedLines = $items->filter(fn ($item) => !in_array($item->fulfillment_status ?? null, ['shipped', 'delivered'], true))->count();
        $remainingLines = max(0, $totalLines - $deliveredLines);

        $totalUnits = (int) $items->sum('quantity');
        $deliveredUnits = (int) $items->filter(fn ($item) => ($item->fulfillment_status ?? null) === 'delivered')->sum('quantity');
        $remainingUnits = max(0, $totalUnits - $deliveredUnits);

        $canMarkAllDelivered = $totalLines > 0 && $unshippedLines === 0 && $remainingLines > 0;

        return [
            // Backward-compatible distinct line / style counts
            'total_items' => $totalLines,
            'delivered_items' => $deliveredLines,
            'remaining_items' => $remainingLines,
            // Explicit style line counts
            'total_lines' => $totalLines,
            'delivered_lines' => $deliveredLines,
            'shipped_lines' => $shippedLines,
            'unshipped_lines' => $unshippedLines,
            'remaining_lines' => $remainingLines,
            // Physical piece / unit quantities
            'total_units' => $totalUnits,
            'delivered_units' => $deliveredUnits,
            'remaining_units' => $remainingUnits,
            // Lifecycle flags (guaranteed false for empty-item orders)
            'is_partially_delivered' => $deliveredLines > 0 && $remainingLines > 0,
            'all_delivered' => $totalLines > 0 && $deliveredLines === $totalLines,
            'has_unshipped_items' => $unshippedLines > 0,
            'can_mark_all_delivered' => $canMarkAllDelivered,
        ];
    }

    /**
     * Synchronize child line items to shipped state when parent order reaches shipment.
     */
    public function syncItemFulfillmentStates(): void
    {
        $isShipped = in_array(strtolower((string) $this->status), ['shipped', 'fulfilled'], true)
            || in_array(strtolower((string) $this->fulfillment_status), ['shipped', 'fulfilled'], true);

        if ($isShipped) {
            $this->items()->where('fulfillment_status', 'unfulfilled')->update([
                'fulfillment_status' => 'shipped',
            ]);
        }
    }

    /**
     * Dispatch an authoritative, non-duplicating customer notification for lifecycle transitions.
     */
    public function notifyCustomerOfLifecycleTransition(string $stage, ?string $customMessage = null): void
    {
        $user = $this->user ?: ($this->user_id ? User::find($this->user_id) : null);
        if (!$user) {
            return;
        }

        $canonicalMessages = [
            self::CUSTOMER_STATUS_ORDER_PLACED => "Your order has been placed.",
            self::CUSTOMER_STATUS_PAYMENT_PENDING => "Please complete payment and submit your payment proof.",
            self::CUSTOMER_STATUS_WAITING_FOR_APPROVAL => "Your payment proof has been submitted and is waiting for approval.",
            self::CUSTOMER_STATUS_ORDER_CONFIRMED => "Your payment has been approved and your order is confirmed.",
            self::CUSTOMER_STATUS_ON_SHIPMENT => "Your order has been shipped.",
            self::CUSTOMER_STATUS_DELIVERED => "Your order has been delivered and signed by consignee.",
            self::CUSTOMER_STATUS_CANCELLED => "Your order has been cancelled.",
            self::CUSTOMER_STATUS_RETURNED => "Your delivered order has been returned and processed at warehouse.",
            self::CUSTOMER_STATUS_REFUNDED => "A refund has been processed for your order.",
        ];

        $message = $customMessage ?: ($canonicalMessages[$stage] ?? "Your order status has been updated.");

        // Idempotency check: Guarantee that duplicate transitions/clicks do not produce duplicate notifications
        $existing = $user->notifications()
            ->where('type', \App\Notifications\OrderLifecycleNotification::class)
            ->where('data', 'like', '%"order_id":"' . $this->id . '"%')
            ->get();

        $alreadySent = $existing->contains(function ($item) use ($stage, $message) {
            $data = $item->data;
            if (!is_array($data)) {
                return false;
            }
            return (string) ($data['order_id'] ?? '') === (string) $this->id
                && ($data['stage'] ?? '') === $stage
                && ($data['message'] ?? '') === $message;
        });

        if (!$alreadySent) {
            $user->notify(new \App\Notifications\OrderLifecycleNotification($this, $stage, $message));
        }
    }

    /**
     * Authoritative atomic inventory decrement.
     * Decrements physical stock ONLY upon Admin payment approval.
     * Idempotent: repeated calls will safely no-op without double-decrementing.
     *
     * @param int|null $adminUserId The ID of the administrator approving payment
     * @param string|null $reason Audit reason for inventory adjustment
     * @return bool True if inventory was decremented, false if already decremented (idempotent)
     * @throws \RuntimeException If inventory cannot be safely deducted due to insufficient stock.
     */
    public function decrementInventory(?int $adminUserId = null, ?string $reason = null, ?int $warehouseId = null): bool
    {
        $details = is_array($this->payment_details) ? $this->payment_details : (json_decode($this->payment_details, true) ?: []);
        if (!empty($details['inventory_decremented'])) {
            return false;
        }

        $this->loadMissing(['items']);

        // First pass: verify sufficient stock availability for all items with pessimistic locking
        foreach ($this->items as $item) {
            $qty = (int) $item->quantity;
            if ($qty <= 0) {
                continue;
            }

            $product = $item->product_id ? Product::find($item->product_id) : null;
            if ($product?->is_preorder) {
                continue;
            }

            $packageBreakdown = $item->package_breakdown;
            if (is_string($packageBreakdown)) {
                $packageBreakdown = json_decode($packageBreakdown, true);
            }

            if (!empty($packageBreakdown) && is_array($packageBreakdown)) {
                foreach ($packageBreakdown as $entry) {
                    $subQty = (int) ($entry['quantity'] ?? $entry['qty'] ?? 0);
                    if ($subQty <= 0) continue;
                    $vId = $entry['product_variant_id'] ?? $entry['variant_id'] ?? null;
                    if ($vId) {
                        $variant = ProductVariant::where('id', $vId)->lockForUpdate()->first();
                        if ($variant && (int) $variant->stock < $subQty) {
                            throw new \RuntimeException("Insufficient stock for variant '{$variant->sku}'. Available: {$variant->stock}, required: {$subQty}");
                        }
                    }
                }
            } elseif ($item->product_variant_id) {
                $variant = ProductVariant::where('id', $item->product_variant_id)->lockForUpdate()->first();
                if ($variant && (int) $variant->stock < $qty) {
                    throw new \RuntimeException("Insufficient stock for variant '{$variant->sku}'. Available: {$variant->stock}, required: {$qty}");
                }
            } elseif ($item->product_id) {
                $variants = ProductVariant::where('product_id', $item->product_id)->lockForUpdate()->get();
                if ($variants->count() === 1) {
                    $v = $variants->first();
                    if ($v && (int) $v->stock < $qty) {
                        throw new \RuntimeException("Insufficient stock for product '{$item->product_name}'. Available: {$v->stock}, required: {$qty}");
                    }
                } elseif ($variants->count() > 1) {
                    $inv = Inventory::where('product_id', $item->product_id)->lockForUpdate()->first();
                    if ($inv && (int) $inv->quantity < $qty) {
                        throw new \RuntimeException("Insufficient stock for product '{$item->product_name}'. Available: {$inv->quantity}, required: {$qty}");
                    }
                } else {
                    if ($product && $product->stock !== null && (int) $product->stock < $qty) {
                        throw new \RuntimeException("Insufficient stock for product '{$item->product_name}'. Available: {$product->stock}, required: {$qty}");
                    }
                    $inv = Inventory::where('product_id', $item->product_id)->lockForUpdate()->first();
                    if ($inv && (int) $inv->quantity < $qty) {
                        throw new \RuntimeException("Insufficient stock for product '{$item->product_name}'. Available: {$inv->quantity}, required: {$qty}");
                    }
                }
            }
        }

        $targetWarehouseId = $warehouseId
            ?: (!empty($details['warehouse_id']) ? (int) $details['warehouse_id'] : null);

        $canonicalWarehouse = ($targetWarehouseId ? Warehouse::find($targetWarehouseId) : null)
            ?: Warehouse::firstOrCreate(
                ['code' => 'WH-UTTARA-01'],
                [
                    'name' => 'Uttara Warehouse',
                    'address' => 'House #33 (2nd floor), Road #12, Sector #11, Uttara',
                    'city' => 'Dhaka',
                    'country_code' => 'BD',
                    'is_active' => true,
                ]
            );

        $auditReason = $reason ?: "Order #{$this->order_number} payment approved";

        $effectiveAdminId = $adminUserId
            ?: (auth()->id() ?? User::where('role', 'admin')->value('id') ?? User::where('is_super_admin', true)->value('id') ?? ($this->user_id ?? User::first()?->id));

        $affectedProducts = [];

        // Second pass: atomically decrement physical inventory and record audit trail
        foreach ($this->items as $item) {
            $qty = (int) $item->quantity;
            if ($qty <= 0) {
                continue;
            }

            $product = $item->product_id ? Product::find($item->product_id) : null;
            if ($product?->is_preorder) {
                continue;
            }

            if ($product) {
                $affectedProducts[$product->id] = $product;
            }

            $packageBreakdown = $item->package_breakdown;
            if (is_string($packageBreakdown)) {
                $packageBreakdown = json_decode($packageBreakdown, true);
            }

            if (!empty($packageBreakdown) && is_array($packageBreakdown)) {
                foreach ($packageBreakdown as $entry) {
                    $subQty = (int) ($entry['quantity'] ?? $entry['qty'] ?? 0);
                    if ($subQty <= 0) continue;
                    $vId = $entry['product_variant_id'] ?? $entry['variant_id'] ?? null;
                    if ($vId) {
                        $variant = ProductVariant::where('id', $vId)->lockForUpdate()->first();
                        if ($variant) {
                            $variant->decrement('stock', $subQty);

                            $invQuery = Inventory::where('product_variant_id', $variant->id)->lockForUpdate();
                            $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                            if (!$inv) {
                                $inv = $invQuery->first();
                            }
                            if (!$inv && $canonicalWarehouse) {
                                $inv = Inventory::firstOrCreate(
                                    ['product_variant_id' => $variant->id, 'warehouse_id' => $canonicalWarehouse->id],
                                    ['quantity' => (int) $variant->fresh()->stock + $subQty]
                                );
                            }

                            if ($inv) {
                                $prevQty = (int) $inv->quantity;
                                $actualDeduct = min($prevQty, $subQty);
                                $inv->decrement('quantity', $actualDeduct);
                                $newQty = (int) $inv->fresh()->quantity;

                                if ($effectiveAdminId) {
                                    AdminInventoryAdjustment::create([
                                        'inventory_id' => $inv->id,
                                        'admin_user_id' => $effectiveAdminId,
                                        'previous_quantity' => $prevQty,
                                        'adjustment_amount' => -$actualDeduct,
                                        'resulting_quantity' => $newQty,
                                        'reason' => $auditReason,
                                    ]);
                                }
                            }
                        }
                    }
                }
                if ($product && $product->stock !== null) {
                    $product->decrement('stock', min((int) $product->stock, $qty));
                }
            } elseif ($item->product_variant_id) {
                $variant = ProductVariant::where('id', $item->product_variant_id)->lockForUpdate()->first();
                if ($variant) {
                    $variant->decrement('stock', $qty);

                    $invQuery = Inventory::where('product_variant_id', $variant->id)->lockForUpdate();
                    $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                    if (!$inv) {
                        $inv = $invQuery->first();
                    }
                    if (!$inv && $canonicalWarehouse) {
                        $inv = Inventory::firstOrCreate(
                            ['product_variant_id' => $variant->id, 'warehouse_id' => $canonicalWarehouse->id],
                            ['quantity' => (int) $variant->fresh()->stock + $qty]
                        );
                    }

                    if ($inv) {
                        $prevQty = (int) $inv->quantity;
                        $actualDeduct = min($prevQty, $qty);
                        $inv->decrement('quantity', $actualDeduct);
                        $newQty = (int) $inv->fresh()->quantity;

                        if ($effectiveAdminId) {
                            AdminInventoryAdjustment::create([
                                'inventory_id' => $inv->id,
                                'admin_user_id' => $effectiveAdminId,
                                'previous_quantity' => $prevQty,
                                'adjustment_amount' => -$actualDeduct,
                                'resulting_quantity' => $newQty,
                                'reason' => $auditReason,
                            ]);
                        }
                    }
                }
                if ($product && $product->stock !== null) {
                    $product->decrement('stock', min((int) $product->stock, $qty));
                }
            } elseif ($item->product_id) {
                $variants = ProductVariant::where('product_id', $item->product_id)->lockForUpdate()->get();
                if ($variants->count() === 1) {
                    $v = $variants->first();
                    $v->decrement('stock', $qty);

                    $invQuery = Inventory::where('product_variant_id', $v->id)->lockForUpdate();
                    $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                    if (!$inv) {
                        $inv = $invQuery->first();
                    }
                    if (!$inv && $canonicalWarehouse) {
                        $inv = Inventory::firstOrCreate(
                            ['product_variant_id' => $v->id, 'warehouse_id' => $canonicalWarehouse->id],
                            ['quantity' => (int) $v->fresh()->stock + $qty]
                        );
                    }

                    if ($inv) {
                        $prevQty = (int) $inv->quantity;
                        $actualDeduct = min($prevQty, $qty);
                        $inv->decrement('quantity', $actualDeduct);
                        $newQty = (int) $inv->fresh()->quantity;

                        if ($effectiveAdminId) {
                            AdminInventoryAdjustment::create([
                                'inventory_id' => $inv->id,
                                'admin_user_id' => $effectiveAdminId,
                                'previous_quantity' => $prevQty,
                                'adjustment_amount' => -$actualDeduct,
                                'resulting_quantity' => $newQty,
                                'reason' => $auditReason,
                            ]);
                        }
                    }

                    if ($product && $product->stock !== null) {
                        $product->decrement('stock', min((int) $product->stock, $qty));
                    }
                } else {
                    $invQuery = Inventory::where('product_id', $item->product_id)->lockForUpdate();
                    $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                    if (!$inv) {
                        $inv = $invQuery->first();
                    }
                    if (!$inv && $canonicalWarehouse) {
                        $inv = Inventory::firstOrCreate(
                            ['product_id' => $item->product_id, 'warehouse_id' => $canonicalWarehouse->id],
                            ['quantity' => (int) ($product?->stock ?? 0) + $qty]
                        );
                    }

                    if ($inv) {
                        $prevQty = (int) $inv->quantity;
                        $actualDeduct = min($prevQty, $qty);
                        $inv->decrement('quantity', $actualDeduct);
                        $newQty = (int) $inv->fresh()->quantity;

                        if ($effectiveAdminId) {
                            AdminInventoryAdjustment::create([
                                'inventory_id' => $inv->id,
                                'admin_user_id' => $effectiveAdminId,
                                'previous_quantity' => $prevQty,
                                'adjustment_amount' => -$actualDeduct,
                                'resulting_quantity' => $newQty,
                                'reason' => $auditReason,
                            ]);
                        }
                    }

                    if ($product && $product->stock !== null) {
                        $product->decrement('stock', min((int) $product->stock, $qty));
                    }
                }
            }

            if ($product && $product->fresh()->getTotalAvailableStock() <= 0) {
                $product->update(['is_sold_out' => true]);
            }
        }

        // Invalidate storefront and catalog caches after DB commit to prevent stale-cache race conditions.
        $productsToInvalidateOnDecrement = $affectedProducts;
        \Illuminate\Support\Facades\DB::afterCommit(function () use ($productsToInvalidateOnDecrement) {
            foreach ($productsToInvalidateOnDecrement as $affectedProduct) {
                CatalogCacheService::invalidateProduct($affectedProduct);
            }
        });

        $details['inventory_decremented'] = true;
        $details['inventory_decremented_at'] = now()->toIso8601String();
        if ($canonicalWarehouse) {
            $details['inventory_warehouse_id'] = $canonicalWarehouse->id;
        }
        $this->payment_details = $details;
        $this->save();

        return true;
    }

    /**
     * Authoritative atomic inventory restoration.
     * Restores physical stock ONLY when order actually had inventory decremented
     * and has not already been restored.
     * Idempotent: repeated calls safely no-op without double-restoring stock.
     *
     * Supports backwards-compatible polymorphic parameter passing:
     * - restoreInventory(?int $adminUserId = null, ?string $reason = null, bool $isDeliveredReturn = false)
     * - restoreInventory(bool $isDeliveredReturn)
     * - restoreInventory(?int $adminUserId, bool $isDeliveredReturn)
     *
     * @param int|bool|null $adminUserId The ID of the administrator or customer cancelling/deleting, or boolean flag
     * @param string|bool|null $reason Audit reason for inventory adjustment, or boolean flag
     * @param bool $isDeliveredReturn Explicitly certified delivered-order return
     * @return bool True if inventory was restored, false if already restored, never decremented, or uncertified delivered return
     */
    public function restoreInventory(
        int|bool|null $adminUserId = null,
        string|bool|null $reason = null,
        bool $isDeliveredReturn = false,
        string $disposition = 'restock_sellable'
    ): bool {
        // Polymorphic parameter resolution
        if (is_bool($adminUserId)) {
            $isDeliveredReturn = $adminUserId;
            $adminUserId = null;
        } elseif (is_bool($reason)) {
            $isDeliveredReturn = $reason;
            $reason = null;
        }

        $disposition = in_array(strtolower($disposition), ['restock_sellable', 'quarantine_damaged', 'inspection_pending'], true)
            ? strtolower($disposition)
            : 'restock_sellable';
        $shouldRestockSellable = $disposition === 'restock_sellable';

        // Strict Invariant: Delivered orders CANNOT restore inventory via general cancellation.
        // They strictly require an authorized Super Admin return certification ($isDeliveredReturn = true).
        if ($this->status === 'delivered' && !$isDeliveredReturn) {
            return false;
        }

        // Strict Invariant: Shipped orders (goods in transit) CANNOT restore inventory via general cancellation.
        // Goods in transit must not be made sellable before physical arrival and return certification.
        if ($this->status === 'shipped' && !$isDeliveredReturn) {
            return false;
        }

        $details = is_array($this->payment_details) ? $this->payment_details : (json_decode($this->payment_details, true) ?: []);

        // Guard: If inventory was never decremented, safely no-op (idempotent).
        // Note: We allow re-entry when only partially restored (inventory_partially_restored = true)
        // so that a subsequent physical return of shipped goods can still complete the restoration.
        // Full restoration (inventory_restored = true) is strictly idempotent.
        if (empty($details['inventory_decremented'])) {
            return false;
        }
        if (!empty($details['inventory_restored'])) {
            return false;
        }

        // For partial restoration idempotency: collect already-restored item IDs so we do
        // not double-restore any item that was successfully restored in a prior partial call.
        $alreadyRestoredItemIds = !empty($details['restored_item_ids']) && is_array($details['restored_item_ids'])
            ? $details['restored_item_ids']
            : [];

        $this->loadMissing(['items']);

        $canonicalWarehouseId = !empty($details['inventory_warehouse_id']) ? (int) $details['inventory_warehouse_id'] : null;
        $canonicalWarehouse = ($canonicalWarehouseId ? Warehouse::find($canonicalWarehouseId) : null)
            ?: Warehouse::where('is_active', true)->first();

        $auditReason = $reason ?: "Order #{$this->order_number} cancelled, stock restored";

        $effectiveAdminId = $adminUserId
            ?: (auth()->id() ?? User::where('role', 'admin')->value('id') ?? User::where('is_super_admin', true)->value('id') ?? ($this->user_id ?? User::first()?->id));

        $affectedProducts = [];
        $restoredItemCount = 0;
        $skippedShippedCount = 0;
        $newlyRestoredItemIds = [];
        $quarantineLedger = !empty($details['quarantine_ledger']) && is_array($details['quarantine_ledger'])
            ? $details['quarantine_ledger']
            : [];

        // Atomically restore physical inventory and record audit trail with pessimistic locking
        foreach ($this->items as $item) {
            $qty = (int) $item->quantity;
            if ($qty <= 0) {
                continue;
            }

            // Skip items that were already restored in a prior partial restoration call.
            if (in_array($item->id, $alreadyRestoredItemIds, true)) {
                continue;
            }

            // Case D / Shipped safeguard: If an individual item is in transit ('shipped') or already 'delivered',
            // it physically left the warehouse and cannot be returned to warehouse inventory without certified return receipt.
            if (!$isDeliveredReturn && in_array($item->fulfillment_status, ['shipped', 'delivered'], true)) {
                $skippedShippedCount++;
                continue;
            }

            $product = $item->product_id ? Product::find($item->product_id) : null;
            if ($product?->is_preorder) {
                continue;
            }

            if ($product && $shouldRestockSellable) {
                $affectedProducts[$product->id] = $product;
            }

            $restoredItemCount++;
            $newlyRestoredItemIds[] = $item->id;

            $invRecordForAudit = null;

            $packageBreakdown = $item->package_breakdown;
            if (is_string($packageBreakdown)) {
                $packageBreakdown = json_decode($packageBreakdown, true);
            }

            if (!empty($packageBreakdown) && is_array($packageBreakdown)) {
                foreach ($packageBreakdown as $entry) {
                    $subQty = (int) ($entry['quantity'] ?? $entry['qty'] ?? 0);
                    if ($subQty <= 0) continue;
                    $vId = $entry['product_variant_id'] ?? $entry['variant_id'] ?? null;
                    if ($vId) {
                        $variant = ProductVariant::where('id', $vId)->lockForUpdate()->first();
                        if ($variant) {
                            if ($shouldRestockSellable) {
                                $variant->increment('stock', $subQty);
                            }

                            $invQuery = Inventory::where('product_variant_id', $variant->id)->lockForUpdate();
                            $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                            if (!$inv) {
                                $inv = $invQuery->first();
                            }
                            if (!$inv && $canonicalWarehouse) {
                                $inv = Inventory::firstOrCreate(
                                    ['product_variant_id' => $variant->id, 'warehouse_id' => $canonicalWarehouse->id],
                                    ['quantity' => 0]
                                );
                            }

                            if ($inv) {
                                $invRecordForAudit = $inv;
                                $prevQty = (int) $inv->quantity;
                                if ($shouldRestockSellable) {
                                    $inv->increment('quantity', $subQty);
                                }
                                $newQty = (int) $inv->fresh()->quantity;

                                if ($effectiveAdminId) {
                                    $adjReason = $shouldRestockSellable
                                        ? $auditReason
                                        : "Physical return quarantined ({$disposition}) [Order: #{$this->order_number}, Item: {$item->id}, Product: {$item->product_id}, Variant: {$variant->id}, Warehouse: {$inv->warehouse_id}, Qty: {$subQty}]: {$auditReason}";

                                    AdminInventoryAdjustment::create([
                                        'inventory_id' => $inv->id,
                                        'admin_user_id' => $effectiveAdminId,
                                        'previous_quantity' => $prevQty,
                                        'adjustment_amount' => $shouldRestockSellable ? $subQty : 0,
                                        'resulting_quantity' => $newQty,
                                        'reason' => \Illuminate\Support\Str::limit($adjReason, 250, '...'),
                                    ]);
                                }
                            }
                        }
                    }
                }
                if ($shouldRestockSellable && $product && $product->stock !== null) {
                    $product->increment('stock', $qty);
                }
            } elseif ($item->product_variant_id) {
                $variant = ProductVariant::where('id', $item->product_variant_id)->lockForUpdate()->first();
                if ($variant) {
                    if ($shouldRestockSellable) {
                        $variant->increment('stock', $qty);
                    }

                    $invQuery = Inventory::where('product_variant_id', $variant->id)->lockForUpdate();
                    $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                    if (!$inv) {
                        $inv = $invQuery->first();
                    }
                    if (!$inv && $canonicalWarehouse) {
                        $inv = Inventory::firstOrCreate(
                            ['product_variant_id' => $variant->id, 'warehouse_id' => $canonicalWarehouse->id],
                            ['quantity' => 0]
                        );
                    }

                    if ($inv) {
                        $invRecordForAudit = $inv;
                        $prevQty = (int) $inv->quantity;
                        if ($shouldRestockSellable) {
                            $inv->increment('quantity', $qty);
                        }
                        $newQty = (int) $inv->fresh()->quantity;

                        if ($effectiveAdminId) {
                            $adjReason = $shouldRestockSellable
                                ? $auditReason
                                : "Physical return quarantined ({$disposition}) [Order: #{$this->order_number}, Item: {$item->id}, Product: {$item->product_id}, Variant: {$variant->id}, Warehouse: {$inv->warehouse_id}, Qty: {$qty}]: {$auditReason}";

                            AdminInventoryAdjustment::create([
                                'inventory_id' => $inv->id,
                                'admin_user_id' => $effectiveAdminId,
                                'previous_quantity' => $prevQty,
                                'adjustment_amount' => $shouldRestockSellable ? $qty : 0,
                                'resulting_quantity' => $newQty,
                                'reason' => \Illuminate\Support\Str::limit($adjReason, 250, '...'),
                            ]);
                        }
                    }
                }
                if ($shouldRestockSellable && $product && $product->stock !== null) {
                    $product->increment('stock', $qty);
                }
            } elseif ($item->product_id) {
                $variants = ProductVariant::where('product_id', $item->product_id)->lockForUpdate()->get();
                if ($variants->count() === 1) {
                    $v = $variants->first();
                    if ($shouldRestockSellable) {
                        $v->increment('stock', $qty);
                    }

                    $invQuery = Inventory::where('product_variant_id', $v->id)->lockForUpdate();
                    $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                    if (!$inv) {
                        $inv = $invQuery->first();
                    }
                    if (!$inv && $canonicalWarehouse) {
                        $inv = Inventory::firstOrCreate(
                            ['product_variant_id' => $v->id, 'warehouse_id' => $canonicalWarehouse->id],
                            ['quantity' => 0]
                        );
                    }

                    if ($inv) {
                        $invRecordForAudit = $inv;
                        $prevQty = (int) $inv->quantity;
                        if ($shouldRestockSellable) {
                            $inv->increment('quantity', $qty);
                        }
                        $newQty = (int) $inv->fresh()->quantity;

                        if ($effectiveAdminId) {
                            $adjReason = $shouldRestockSellable
                                ? $auditReason
                                : "Physical return quarantined ({$disposition}) [Order: #{$this->order_number}, Item: {$item->id}, Product: {$item->product_id}, Variant: {$v->id}, Warehouse: {$inv->warehouse_id}, Qty: {$qty}]: {$auditReason}";

                            AdminInventoryAdjustment::create([
                                'inventory_id' => $inv->id,
                                'admin_user_id' => $effectiveAdminId,
                                'previous_quantity' => $prevQty,
                                'adjustment_amount' => $shouldRestockSellable ? $qty : 0,
                                'resulting_quantity' => $newQty,
                                'reason' => \Illuminate\Support\Str::limit($adjReason, 250, '...'),
                            ]);
                        }
                    }

                    if ($shouldRestockSellable && $product && $product->stock !== null) {
                        $product->increment('stock', $qty);
                    }
                } else {
                    $invQuery = Inventory::where('product_id', $item->product_id)->lockForUpdate();
                    $inv = $canonicalWarehouse ? (clone $invQuery)->where('warehouse_id', $canonicalWarehouse->id)->first() : null;
                    if (!$inv) {
                        $inv = $invQuery->first();
                    }
                    if (!$inv && $canonicalWarehouse) {
                        $inv = Inventory::firstOrCreate(
                            ['product_id' => $item->product_id, 'warehouse_id' => $canonicalWarehouse->id],
                            ['quantity' => 0]
                        );
                    }

                    if ($inv) {
                        $invRecordForAudit = $inv;
                        $prevQty = (int) $inv->quantity;
                        if ($shouldRestockSellable) {
                            $inv->increment('quantity', $qty);
                        }
                        $newQty = (int) $inv->fresh()->quantity;

                        if ($effectiveAdminId) {
                            $adjReason = $shouldRestockSellable
                                ? $auditReason
                                : "Physical return quarantined ({$disposition}) [Order: #{$this->order_number}, Item: {$item->id}, Product: {$item->product_id}, Variant: none, Warehouse: {$inv->warehouse_id}, Qty: {$qty}]: {$auditReason}";

                            AdminInventoryAdjustment::create([
                                'inventory_id' => $inv->id,
                                'admin_user_id' => $effectiveAdminId,
                                'previous_quantity' => $prevQty,
                                'adjustment_amount' => $shouldRestockSellable ? $qty : 0,
                                'resulting_quantity' => $newQty,
                                'reason' => \Illuminate\Support\Str::limit($adjReason, 250, '...'),
                            ]);
                        }
                    }

                    if ($shouldRestockSellable && $product && $product->stock !== null) {
                        $product->increment('stock', $qty);
                    }
                }
            }

            if (!$shouldRestockSellable) {
                $quarantineLedger[] = [
                    'order_id' => $this->id,
                    'order_number' => $this->order_number,
                    'order_item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'product_variant_id' => $item->product_variant_id,
                    'product_name' => $item->product_name ?? ($product?->name),
                    'warehouse_id' => $invRecordForAudit?->warehouse_id ?? $canonicalWarehouse?->id,
                    'warehouse_name' => $invRecordForAudit?->warehouse?->name ?? $canonicalWarehouse?->name,
                    'quantity' => $qty,
                    'disposition' => $disposition,
                    'admin_user_id' => $effectiveAdminId,
                    'certified_at' => now()->toIso8601String(),
                    'reason' => (string) $auditReason,
                ];
            }

            // If product was sold out, recheck available stock and restore purchasability
            if ($shouldRestockSellable && $product && $product->is_sold_out && $product->fresh()->getTotalAvailableStock() > 0) {
                $product->update(['is_sold_out' => false]);
            }
        }

        // If no items were eligible to be restored (e.g. all items were shipped/in-transit and uncertified),
        // safely abort restoration so inventory_restored is not falsely flagged.
        if ($restoredItemCount === 0 && !$isDeliveredReturn) {
            return false;
        }

        // Invalidate storefront and catalog caches after DB commit to prevent stale-cache race conditions.
        // Using DB::afterCommit ensures the cache is only cleared once the transaction has fully committed.
        $productsToInvalidate = $affectedProducts;
        \Illuminate\Support\Facades\DB::afterCommit(function () use ($productsToInvalidate) {
            foreach ($productsToInvalidate as $affectedProduct) {
                CatalogCacheService::invalidateProduct($affectedProduct);
            }
        });

        // Accumulate all restored item IDs (prior + newly restored in this call)
        $allRestoredItemIds = array_values(array_unique(array_merge($alreadyRestoredItemIds, $newlyRestoredItemIds)));

        // -----------------------------------------------------------------------
        // PARTIAL vs FULL RESTORATION STATE — the critical correctness invariant.
        //
        // If some items were skipped (in transit / shipped) but others were restored:
        //   → Set inventory_partially_restored = true.
        //   → Do NOT set inventory_restored = true (order still has shipped goods
        //     that may require a later physical return certification).
        //   → Do NOT set inventory_decremented = false (shipped items are still
        //     "out" — they haven't come back to the warehouse).
        //
        // If ALL items were restored (none skipped, or this is a certified delivered return):
        //   → Set inventory_restored = true (fully reconciled).
        //   → Set inventory_decremented = false (complete accounting closure).
        // -----------------------------------------------------------------------
        if ($skippedShippedCount > 0 && !$isDeliveredReturn) {
            // Partial restoration: some items in transit remain
            $details['inventory_partially_restored'] = true;
            $details['inventory_partially_restored_at'] = now()->toIso8601String();
            $details['restored_item_ids'] = $allRestoredItemIds;
            $details['restored_items_count'] = count($allRestoredItemIds);
            $details['skipped_shipped_items_count'] = $skippedShippedCount;
            // inventory_decremented remains true — shipped goods are still unaccounted
            // inventory_restored remains unset — restoration is incomplete
        } else {
            // Full restoration: all eligible items were restored or quarantined
            $details['inventory_decremented'] = false;
            $details['inventory_restored'] = true;
            $details['inventory_restored_at'] = now()->toIso8601String();
            $details['restored_items_count'] = count($allRestoredItemIds);
            $details['restored_item_ids'] = $allRestoredItemIds;
            $details['inventory_disposition'] = $disposition;
            if (!$shouldRestockSellable) {
                $details['inventory_quarantined'] = true;
                $details['quarantine_ledger'] = $quarantineLedger;
            }
            if ($isDeliveredReturn) {
                $details['delivered_return_confirmed'] = true;
                $details['delivered_return_restored_at'] = now()->toIso8601String();
                unset($details['inventory_partially_restored']); // clear partial flag on certified full return
            }
        }

        if ($effectiveAdminId) {
            $details['inventory_restored_by'] = $effectiveAdminId;
        }
        $this->payment_details = $details;
        $this->save();

        return true;
    }

    /**
     * Check if this order is in a partially restored inventory state.
     */
    public function isPartiallyRestored(): bool
    {
        $details = is_array($this->payment_details) ? $this->payment_details : (json_decode($this->payment_details, true) ?: []);
        return !empty($details['inventory_partially_restored']);
    }

    /**
     * Check if order has any unreconciled shipped/delivered items that were skipped during cancellation.
     */
    public function hasUnreconciledShippedItems(): bool
    {
        $details = is_array($this->payment_details) ? $this->payment_details : (json_decode($this->payment_details, true) ?: []);
        $restoredIds = !empty($details['restored_item_ids']) && is_array($details['restored_item_ids'])
            ? $details['restored_item_ids']
            : [];

        return $this->items()
            ->whereIn('fulfillment_status', ['shipped', 'delivered'])
            ->where(function ($q) use ($restoredIds) {
                if (!empty($restoredIds)) {
                    $q->whereNotIn('id', $restoredIds);
                }
            })
            ->exists();
    }

    /**
     * Accessor ensuring backwards-compatible 2-decimal string formatting for standard rates (e.g. 5.00)
     * while preserving 4-decimal precision for fractional rates (e.g. 0.0010).
     */
    protected function couponManagerCommissionValue(): Attribute
    {
        return Attribute::make(
            get: function ($value) {
                if ($value === null) {
                    return null;
                }
                $floatVal = (float) $value;
                $valStr = (string) $value;
                $parts = explode('.', $valStr);
                if (isset($parts[1]) && strlen(rtrim($parts[1], '0')) > 2) {
                    return number_format($floatVal, 4, '.', '');
                }
                return number_format($floatVal, 2, '.', '');
            }
        );
    }
}

