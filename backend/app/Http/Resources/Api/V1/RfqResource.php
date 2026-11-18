<?php

namespace App\Http\Resources\Api\V1;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RfqResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     */
    public function toArray(Request $request): array
    {
        $items = $this->whenLoaded('items', function () {
            return $this->items->map(function ($it) {
                // Resolve customer reference attachments
                $attachments = $it->relationLoaded('attachments') ? $it->attachments : $it->attachments()->get();
                $refImages = [];

                if ($attachments && $attachments->isNotEmpty()) {
                    $refImages = $attachments->map(function ($att) {
                        return [
                            'id' => (string) $att->id,
                            'url' => "/api/v1/rfq/attachments/{$att->id}",
                            'path' => $att->storage_path,
                            'filename' => $att->filename,
                            'originalFilename' => $att->original_filename ?: $att->filename,
                            'original_filename' => $att->original_filename ?: $att->filename,
                            'mimeType' => $att->mime_type,
                            'mime_type' => $att->mime_type,
                            'size' => $att->file_size ? (int) $att->file_size : null,
                            'displayOrder' => (int) $att->display_order,
                            'display_order' => (int) $att->display_order,
                            'createdAt' => $att->created_at?->toISOString(),
                        ];
                    })->values()->all();
                } elseif (!empty($it->reference_images) && is_array($it->reference_images)) {
                    $refImages = array_map(function ($r, $idx) use ($it) {
                        $rawId = is_array($r) && isset($r['id']) ? (string) $r['id'] : null;
                        $url = is_array($r) ? ($r['url'] ?? '') : (string) $r;
                        $resolvedUrl = (!empty($rawId) && is_numeric($rawId)) ? "/api/v1/rfq/attachments/{$rawId}" : $url;
                        return [
                            'id' => $rawId ?: "att_{$it->id}_{$idx}",
                            'url' => $resolvedUrl,
                            'path' => is_array($r) ? ($r['path'] ?? $r['storage_path'] ?? '') : '',
                            'filename' => is_array($r) ? ($r['filename'] ?? basename($url)) : basename($url),
                            'originalFilename' => is_array($r) ? ($r['original_filename'] ?? $r['originalFilename'] ?? basename($url)) : basename($url),
                            'original_filename' => is_array($r) ? ($r['original_filename'] ?? $r['originalFilename'] ?? basename($url)) : basename($url),
                            'mimeType' => is_array($r) ? ($r['mime_type'] ?? $r['mimeType'] ?? null) : null,
                            'mime_type' => is_array($r) ? ($r['mime_type'] ?? $r['mimeType'] ?? null) : null,
                            'size' => is_array($r) && isset($r['file_size']) ? (int) $r['file_size'] : (is_array($r) && isset($r['size']) ? (int) $r['size'] : null),
                            'displayOrder' => is_array($r) && isset($r['display_order']) ? (int) $r['display_order'] : $idx,
                            'display_order' => is_array($r) && isset($r['display_order']) ? (int) $r['display_order'] : $idx,
                        ];
                    }, $it->reference_images, array_keys($it->reference_images));
                } elseif (!empty($it->image_url) && str_contains($it->image_url, 'rfq/reference-images/')) {
                    // Legacy single custom reference image
                    $refImages = [
                        [
                            'id' => "legacy_{$it->id}",
                            'url' => $it->image_url,
                            'path' => str_replace('/storage/', '', parse_url($it->image_url, PHP_URL_PATH) ?? $it->image_url),
                            'filename' => basename($it->image_url),
                            'originalFilename' => basename($it->image_url),
                            'original_filename' => basename($it->image_url),
                            'displayOrder' => 0,
                            'display_order' => 0,
                        ],
                    ];
                }

                // Resolve catalog product image
                $catalogImg = null;
                if ($it->relationLoaded('product') && $it->product) {
                    $catalogImg = $it->product->relationLoaded('images') && $it->product->images->isNotEmpty()
                        ? $it->product->images->first()->url
                        : ($it->product->image_url ?: null);
                }

                // If image_url was explicitly a catalog product image (not under rfq/reference-images/)
                if (!$catalogImg && !empty($it->image_url) && !str_contains($it->image_url, 'rfq/reference-images/')) {
                    $catalogImg = $it->image_url;
                }

                return [
                    'id' => (string) $it->id,
                    'productId' => $it->product_id ? (string) $it->product_id : null,
                    'product_id' => $it->product_id ? (string) $it->product_id : null,
                    'productName' => $it->product_name,
                    'product_name' => $it->product_name,
                    'productSlug' => $it->product_slug,
                    'product_slug' => $it->product_slug,
                    'brand' => $it->brand,
                    'sku' => $it->sku,
                    'catalogImage' => $catalogImg,
                    'catalog_image' => $catalogImg,
                    'referenceImages' => $refImages,
                    'reference_images' => $refImages,
                    'hasCustomImages' => !empty($refImages),
                    'has_custom_images' => !empty($refImages),
                    'image' => !empty($refImages) ? $refImages[0]['url'] : ($catalogImg ?: '/placeholder.jpg'),
                    'image_url' => !empty($refImages) ? $refImages[0]['url'] : ($catalogImg ?: '/placeholder.jpg'),
                    'selectedColor' => $it->selected_color,
                    'selected_color' => $it->selected_color,
                    'selectedSize' => $it->selected_size,
                    'selected_size' => $it->selected_size,
                    'quantity' => (int) $it->quantity,
                    'moq' => (int) ($it->moq ?: 1),
                    'unitPrice' => $it->unit_price !== null ? (float) $it->unit_price : null,
                    'unit_price' => $it->unit_price !== null ? (float) $it->unit_price : null,
                    'targetPrice' => $it->target_price !== null ? (float) $it->target_price : null,
                    'target_price' => $it->target_price !== null ? (float) $it->target_price : null,
                    'buyerNotes' => $it->buyer_notes,
                    'buyer_notes' => $it->buyer_notes,
                ];
            });
        });

        $messages = $this->whenLoaded('messages', function () {
            return RfqMessageResource::collection($this->messages);
        });

        $approvalNote = null;
        $approvedBy = null;
        $approvedAt = null;

        $isApproved = in_array(strtoupper((string) $this->status), [
            'APPROVED', 'ACCEPTED', 'QUOTATION_GENERATED', 'QUOTATION_APPROVED', 'QUOTATION_PREPARED', 'SENT_TO_BUYER', 'PAID'
        ]);

        if ($isApproved) {
            $approvalActivity = \App\Models\Activity::where('subject_type', \App\Models\Quote::class)
                ->where('subject_id', (string) $this->id)
                ->where('action', 'rfq.status_changed')
                ->whereJsonContains('metadata->new_status', 'APPROVED')
                ->latest()
                ->first();

            if ($approvalActivity) {
                $approvalNote = $approvalActivity->metadata['note'] ?? null;
                $approvedBy = $approvalActivity->user?->name ?? 'Administrator';
                $approvedAt = $approvalActivity->created_at?->toISOString();
            }

            if (!$approvalNote) {
                $adminMsg = $this->relationLoaded('messages')
                    ? $this->messages->where('sender_role', 'admin')->last()
                    : $this->messages()->where('sender_role', 'admin')->latest()->first();

                if ($adminMsg) {
                    $cleaned = preg_replace('/^(Approval Note:\s*|Status changed to APPROVED\.\s*)/', '', $adminMsg->message);
                    $approvalNote = $cleaned ?: null;
                    $approvedBy = $approvedBy ?? $adminMsg->sender_name ?? 'Administrator';
                    $approvedAt = $approvedAt ?? $adminMsg->created_at?->toISOString();
                }
            }

            if (!$approvedAt) {
                $approvedAt = $this->updated_at?->toISOString();
            }
            if (!$approvedBy) {
                $approvedBy = 'Administrator';
            }
        }

        return [
            'id' => (string) $this->id,
            'rfqNumber' => $this->rfq_number,
            'rfq_number' => $this->rfq_number,
            'userId' => $this->user_id ? (string) $this->user_id : null,
            'user_id' => $this->user_id ? (string) $this->user_id : null,
            'buyerName' => $this->buyer_name,
            'buyer_name' => $this->buyer_name,
            'buyerEmail' => $this->buyer_email,
            'buyer_email' => $this->buyer_email,
            'buyerPhone' => $this->buyer_phone,
            'buyer_phone' => $this->buyer_phone,
            'companyName' => $this->company_name,
            'company_name' => $this->company_name,
            'businessType' => $this->business_type,
            'business_type' => $this->business_type,
            'website' => $this->website,
            'taxNumber' => $this->tax_number,
            'tax_number' => $this->tax_number,
            'destinationCountry' => $this->destination_country,
            'destination_country' => $this->destination_country,
            'destinationCity' => $this->destination_city,
            'destination_city' => $this->destination_city,
            'shippingPort' => $this->shipping_port,
            'shipping_port' => $this->shipping_port,
            'targetDeliveryDate' => $this->target_delivery_date,
            'target_delivery_date' => $this->target_delivery_date,
            'requestTitle' => $this->request_title ?: "RFQ — {$this->items->count()} Items",
            'request_title' => $this->request_title ?: "RFQ — {$this->items->count()} Items",
            'generalNotes' => $this->general_notes,
            'general_notes' => $this->general_notes,
            'status' => $this->status,
            'approvalNote' => $approvalNote,
            'approval_note' => $approvalNote,
            'approvedBy' => $approvedBy,
            'approved_by' => $approvedBy,
            'approvedAt' => $approvedAt,
            'approved_at' => $approvedAt,
            'items' => $items,
            'messages' => $messages,
            'quotationId' => $this->whenLoaded('latestQuotation', fn () => $this->latestQuotation?->id ? (string) $this->latestQuotation->id : null),
            'createdAt' => $this->created_at?->toISOString(),
            'created_at' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
            'deletedAt' => $this->deleted_at?->toISOString(),
            'deleted_at' => $this->deleted_at?->toISOString(),
        ];
    }
}
