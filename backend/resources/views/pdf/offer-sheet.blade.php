@php
    $docNumber = $doc['doc_number'] ?? ($doc['docNumber'] ?? ($docNumber ?? ($doc_number ?? 'OS-AYN-OFFER')));
    $issueDate = date('Y-m-d', strtotime($doc['date'] ?? ($date ?? now())));
    // Permanently fixed authoritative validity: 7 Days from date of issuance
    $validityText = \App\Services\Documents\OfferSheetService::VALIDITY_TEXT;

    $generatedDate = date('Y-m-d', strtotime($doc['date'] ?? ($date ?? now())));
    $items = $doc['items'] ?? ($items ?? []);
    $totalItems = count($items);
    $exporter = $doc['exporter'] ?? [];
    $companyName = strtoupper($exporter['company_name'] ?? ($exporter['name'] ?? 'AYAAN CLOTHING'));

    $isMissingVal = function($val) {
        if ($val === null || $val === false) return true;
        $s = trim((string)$val);
        return empty($s) || in_array(strtolower($s), ['—', '-', '–', 'not configured', 'n/a', 'see description', 'in description', 'none']);
    };
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
    <meta charset="UTF-8">
    <title>OFFER SHEET - {{ $docNumber }}</title>
    <style>
        @page {
            size: a4 portrait;
            margin: 9.88mm 9.88mm 12mm 9.88mm; /* ~28pt margins matching reference */
        }
        * {
            box-sizing: border-box;
        }
        body, div, p, table, th, td {
            margin: 0;
            padding: 0;
        }
        body {
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
            font-size: 9pt;
            color: #172237;
            line-height: 1.25;
            background: #ffffff;
        }
        table {
            width: 100%;
            border-collapse: collapse;
        }
        /* Top-Left Heading: Orange, 22pt, Bold, Prominent */
        .os-header-title {
            font-size: 22pt;
            font-weight: bold;
            color: #ea580c;
            letter-spacing: 0.5px;
            line-height: 1.1;
            text-align: left;
            margin-bottom: 4px;
        }
        /* Product Title: 17pt, Bold, Dark Navy */
        .product-title {
            font-size: 17pt;
            font-weight: bold;
            color: #172237;
            line-height: 1.15;
            margin-bottom: 4px;
            text-transform: uppercase;
        }
        /* Brand & SKU Row */
        .product-meta-row {
            font-size: 9.5pt;
            margin-bottom: 8px;
            line-height: 1.2;
        }
        .product-brand {
            font-size: 10pt;
            font-weight: bold;
            color: #ea580c;
            margin-right: 12px;
            text-transform: uppercase;
        }
        .product-sku {
            font-size: 9pt;
            font-weight: bold;
            color: #172237;
        }
        /* Metadata Strip: Light grey rounded panel */
        .meta-strip {
            background: #f4f6f9;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 6px 12px;
            margin-bottom: 12px;
        }
        .meta-label {
            font-size: 7pt;
            font-weight: bold;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            margin-bottom: 2px;
        }
        .meta-val {
            font-size: 9pt;
            font-weight: bold;
            color: #172237;
        }
        .meta-val-orange {
            color: #ea580c;
        }
        /* Section Headings */
        .section-heading {
            font-size: 11pt;
            font-weight: bold;
            color: #172237;
            margin-top: 10px;
            margin-bottom: 7px;
            text-transform: uppercase;
            letter-spacing: 0.3px;
        }

        /* 4:5 Portrait Gallery Cards (Storefront Parity: Width:Height = 4:5) */
        .gallery-table {
            width: 100%;
            border-collapse: separate;
            border-spacing: 2.5mm 2.5mm;
            table-layout: fixed;
            margin-bottom: 8px;
            page-break-inside: auto;
        }
        .gallery-table tr {
            page-break-inside: avoid;
        }
        /* Modest vertical spacing increase for 3-row layout on Page 1 to balance vertical space */
        .gallery-table-p1-3rows {
            border-spacing: 2.5mm 4.5mm;
            margin-bottom: 4px;
        }
        /* Continuation gallery table (up to 4 rows per continuation page) */
        .gallery-table-continuation {
            border-spacing: 2.5mm 3.0mm;
            margin-bottom: 6px;
        }
        .gallery-cell {
            width: 25%;
            height: 55.5mm;
            max-height: 55.5mm;
            text-align: center;
            vertical-align: middle;
            background: #f4f6f9;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 1mm;
            overflow: hidden;
        }
        .gallery-cell-empty {
            width: 25%;
            height: 55.5mm;
            border: none;
            background: transparent;
        }
        .gallery-img {
            max-width: 100%;
            max-height: 53.5mm;
            width: auto;
            height: auto;
            display: inline-block;
            vertical-align: middle;
        }
        .continuation-bar {
            background: #f4f6f9;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 5px 10px;
            margin-bottom: 8px;
        }
        /* Specifications Table */
        .spec-section {
            margin-bottom: 8px;
            page-break-inside: avoid;
        }
        .spec-table {
            width: 100%;
            border: 1px solid #e2e8f0;
            border-collapse: collapse;
            table-layout: fixed;
        }
        .spec-table tr {
            page-break-inside: avoid;
            height: 21pt;
        }
        .spec-table tr:nth-child(odd) {
            background-color: #f8fafc;
        }
        .spec-table tr:nth-child(even) {
            background-color: #ffffff;
        }
        .spec-label {
            width: 32%;
            padding: 3.5px 10px;
            font-size: 9pt;
            font-weight: bold;
            color: #172237;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: middle;
        }
        .spec-val {
            width: 68%;
            padding: 3.5px 10px;
            font-size: 9pt;
            color: #172237;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: middle;
        }

        /* Compact Specs for 3-row gallery */
        .spec-compact tr {
            height: 18pt;
        }
        .spec-compact .spec-label {
            padding: 2.5px 8px;
            font-size: 8.5pt;
        }
        .spec-compact .spec-val {
            padding: 2.5px 8px;
            font-size: 8.5pt;
        }

        /* Pricing Table */
        .pricing-section {
            margin-top: 6px;
            margin-bottom: 6px;
            page-break-inside: avoid;
        }
        .pricing-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
        }
        .pricing-table thead {
            display: table-header-group;
        }
        .pricing-table thead th {
            background-color: #0f172a;
            color: #ffffff;
            font-size: 8.5pt;
            font-weight: bold;
            padding: 5px 8px;
            text-align: left;
            letter-spacing: 0.4px;
            vertical-align: middle;
            border: none;
        }
        .pricing-table th.text-right {
            text-align: right;
        }
        .pricing-table tr {
            page-break-inside: avoid;
        }
        .pricing-table td {
            font-size: 9pt;
            padding: 5px 8px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: middle;
            color: #172237;
        }
        .pricing-table td.tier-name {
            font-weight: bold;
        }
        .pricing-table td.text-right {
            text-align: right;
        }

        /* Compact Pricing for 3-row gallery */
        .pricing-compact thead th {
            padding: 4px 6px;
            font-size: 8pt;
        }
        .pricing-compact td {
            padding: 4px 6px;
            font-size: 8.5pt;
        }
        .text-right { text-align: right; }
        .font-mono { font-family: 'Courier New', Courier, monospace; }
        .font-bold { font-weight: bold; }
        .page-break {
            page-break-before: always;
        }
    </style>
</head>
<body>
    @if(!empty($doc['order_summary']))
        @php
            $ordSum = $doc['order_summary'];
            $ordCurrency = $ordSum['currency'] ?? ($doc['currency'] ?? 'USD');
            $ordCurrPrefix = ($ordCurrency === 'EUR') ? '€' : (($ordCurrency === 'GBP') ? '£' : '$');
            $ordMode = $ordSum['delivery_mode'] ?? 'discuss_directly';
            $ordWeight = $ordSum['shipping_weight_kg'] ?? null;
            $ordRate = $ordSum['shipping_rate_per_kg_usd'] ?? null;
            $ordShipCost = (float) ($ordSum['shipping_cost'] ?? 0);
            $ordIncludeShip = (bool) ($ordSum['shipping_included_in_payable'] ?? false);
            $ordLines = $ordSum['line_items'] ?? [];
            $summaryOnly = !empty($doc['summary_only_cover']) && empty($items);
        @endphp
        <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px 14px; margin-bottom: 12px; background: #ffffff;">
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
                <tr>
                    <td style="vertical-align: top;">
                        <div style="font-size: 13pt; font-weight: bold; color: #0f172a; letter-spacing: 0.3px;">ORDER COMMERCIAL OFFER SUMMARY</div>
                        <div style="font-size: 8.5pt; color: #475569; margin-top: 2px;">Order Ref: <strong>{{ $ordSum['order_number'] ?? ($doc['orderNumber'] ?? '') }}</strong> &bull; Doc Ref: <strong>{{ $doc['doc_number'] ?? '' }}</strong></div>
                    </td>
                    <td style="text-align: right; vertical-align: top; font-size: 8.5pt; color: #334155;">
                        <div><strong>Shipping Mode:</strong>
                            @if($ordMode === 'door_to_door')
                                Door-to-Door Weight-Based
                            @elseif($ordMode === 'fob')
                                FOB (Buyer Arranges Shipping)
                            @else
                                Discuss Directly
                            @endif
                        </div>
                        @if($ordWeight !== null)
                            <div><strong>Total Shipment Weight:</strong> {{ rtrim(rtrim(number_format((float)$ordWeight, 4, '.', ''), '0'), '.') }} KG @if($ordRate !== null && $ordMode === 'door_to_door') (&times; ${{ number_format((float)$ordRate, 2) }}/kg) @endif</div>
                        @endif
                    </td>
                </tr>
            </table>
            <table class="pricing-table" style="width: 100%; margin-bottom: 8px;">
                <thead>
                    <tr>
                        <th>Product</th>
                        <th>SKU</th>
                        <th class="text-right">Qty</th>
                        <th class="text-right">Unit Weight</th>
                        <th class="text-right">Line Weight</th>
                        <th class="text-right">Unit Price</th>
                        <th class="text-right">Line Total</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach($ordLines as $ol)
                        <tr>
                            <td class="font-bold">{{ $ol['product_name'] ?? '' }}</td>
                            <td class="font-mono" style="font-size: 8pt;">{{ $ol['sku'] ?? '' }}</td>
                            <td class="text-right font-mono">{{ number_format((int)($ol['quantity'] ?? 0)) }} pcs</td>
                            <td class="text-right font-mono">{{ isset($ol['unit_weight_kg']) && $ol['unit_weight_kg'] !== null ? rtrim(rtrim(number_format((float)$ol['unit_weight_kg'], 4, '.', ''), '0'), '.') . ' kg' : '—' }}</td>
                            <td class="text-right font-mono">{{ isset($ol['line_weight_kg']) && $ol['line_weight_kg'] !== null ? rtrim(rtrim(number_format((float)$ol['line_weight_kg'], 4, '.', ''), '0'), '.') . ' kg' : '—' }}</td>
                            <td class="text-right font-mono">{{ $ordCurrPrefix }}{{ number_format((float)($ol['unit_price'] ?? 0), 2) }}</td>
                            <td class="text-right font-mono font-bold">{{ $ordCurrPrefix }}{{ number_format((float)($ol['line_total'] ?? 0), 2) }}</td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
            <table style="width: 48%; margin-left: auto; border-collapse: collapse; font-size: 8.8pt;">
                <tr>
                    <td style="padding: 2px 4px; color: #475569;">Merchandise Subtotal:</td>
                    <td class="text-right font-mono" style="padding: 2px 4px;">{{ $ordCurrPrefix }}{{ number_format((float)($ordSum['subtotal'] ?? 0), 2) }}</td>
                </tr>
                @if((float)($ordSum['discount_amount'] ?? 0) > 0)
                    <tr>
                        <td style="padding: 2px 4px; color: #15803d;">Discount:</td>
                        <td class="text-right font-mono" style="padding: 2px 4px; color: #15803d;">-{{ $ordCurrPrefix }}{{ number_format((float)$ordSum['discount_amount'], 2) }}</td>
                    </tr>
                @endif
                @if((float)($ordSum['tax_amount'] ?? 0) > 0)
                    <tr>
                        <td style="padding: 2px 4px; color: #475569;">Tax:</td>
                        <td class="text-right font-mono" style="padding: 2px 4px;">{{ $ordCurrPrefix }}{{ number_format((float)$ordSum['tax_amount'], 2) }}</td>
                    </tr>
                @endif
                <tr>
                    <td style="padding: 2px 4px; color: #475569;">Shipping:</td>
                    <td class="text-right font-mono" style="padding: 2px 4px;">
                        @if($ordIncludeShip || $ordShipCost > 0)
                            {{ $ordCurrPrefix }}{{ number_format($ordShipCost, 2) }}
                        @elseif($ordMode === 'fob')
                            {{ $ordCurrPrefix }}0.00 (FOB)
                        @else
                            Excluded
                        @endif
                    </td>
                </tr>
                <tr style="border-top: 1px solid #cbd5e1; font-weight: bold; font-size: 9.8pt;">
                    <td style="padding: 4px 4px 0 4px; color: #0f172a;">Total Order Payable:</td>
                    <td class="text-right font-mono" style="padding: 4px 4px 0 4px; color: #0f172a;">{{ $ordCurrPrefix }}{{ number_format((float)($ordSum['total_payable'] ?? 0), 2) }} {{ $ordCurrency }}</td>
                </tr>
            </table>
        </div>
        @if(!$summaryOnly && count($items) > 0)
            <div class="page-break"></div>
        @endif
    @endif

    @foreach($items as $itemIdx => $item)
        @php
            // Normalization helper for Unicode compatibility (NFKC)
            $normalize = function (?string $val) {
                if ($val === null || $val === '') return '';
                if (class_exists(\Normalizer::class)) {
                    $norm = \Normalizer::normalize($val, \Normalizer::FORM_KC);
                    if ($norm !== false && $norm !== null) return trim($norm);
                }
                return trim($val);
            };

            $rawImages = $item['product_images'] ?? ($item['product_image_url'] ? [$item['product_image_url']] : []);
            $images = $rawImages;
            $brandName = $normalize($item['brand'] ?? '');
            $sku = $normalize($item['sku'] ?? 'AYN-SKU');
            $productName = $normalize($item['product_name'] ?? 'Garment Product');
            $rawDescription = trim((string)($item['product_description'] ?? ($item['description'] ?? '')));
            $designType = $normalize($item['design_type'] ?? '');
            $material = $normalize($item['material'] ?? ($item['fabric'] ?? ''));
            $sizeDesc = $normalize($item['size_description'] ?? '');
            $colourDesc = $normalize($item['colour_description'] ?? '');
            $cbmMoq = $item['cbm_moq'] ?? '';
            $gwMoq = $item['gross_weight_moq'] ?? '';
            $packageAssortment = $normalize($item['package_assortment_message'] ?? ($product->package_assortment_message ?? ''));

            // Helper to strip redundant field prefixes
            $stripPrefix = function ($val, $prefixPatterns) {
                if (empty($val) || !is_string($val)) return $val;
                $cleaned = $val;
                foreach ((array) $prefixPatterns as $pat) {
                    while (preg_match('/^' . $pat . '\s*:\s*/i', $cleaned)) {
                        $cleaned = preg_replace('/^' . $pat . '\s*:\s*/i', '', $cleaned);
                    }
                }
                return trim($cleaned);
            };

            // Collect authoritative specifications matching reference structure
            $validSpecs = [];
            if (!empty($productName)) {
                $validSpecs['Item'] = $productName;
            }
            if (!$isMissingVal($brandName)) {
                $validSpecs['Brand'] = $normalize($stripPrefix($brandName, ['Brand']));
            }

            // ── SOURCING QUANTITY (STRICTLY FULL-STOCK QUANTITY, NEVER MOQ) ──
            $fullStockQty = null;

            // 1. Direct explicit full_stock_quantity on item payload
            if (isset($item['full_stock_quantity']) && is_numeric($item['full_stock_quantity'])) {
                $fullStockQty = (int) $item['full_stock_quantity'];
            }

            // 2. Derive from pricing tiers (Full Stock tier)
            if ($fullStockQty === null) {
                $pricingTiers = $item['pricing_tiers'] ?? [];
                foreach ($pricingTiers as $tier) {
                    $tName = strtolower(trim((string) ($tier['tierName'] ?? '')));
                    if ($tName === 'full stock' || str_contains($tName, 'full stock')) {
                        if (isset($tier['quantity']) && is_numeric($tier['quantity'])) {
                            $fullStockQty = (int) $tier['quantity'];
                            break;
                        }
                        if (!empty($tier['quantityBasis']) && preg_match('/^([0-9,]+)\s*pcs/i', trim($tier['quantityBasis']), $matches)) {
                            $parsed = (int) str_replace(',', '', $matches[1]);
                            if ($parsed >= 0) {
                                $fullStockQty = $parsed;
                                break;
                            }
                        }
                    }
                }
            }

            // 3. Fallback to product model if loaded in context
            if ($fullStockQty === null && isset($product) && is_object($product)) {
                $fullStockQty = \App\Services\Documents\OfferSheetService::resolveFullStockQuantity($product);
            }

            // Output Quantity specification strictly when authoritative full-stock quantity exists
            // Label must remain EXACTLY 'Quantity' (never renamed to Stock, MOQ, etc.)
            // Zero-stock products: explicitly show Quantity: 0 pcs when stock is known to be zero, omit if untracked/null.
            if ($fullStockQty !== null && $fullStockQty >= 0) {
                $validSpecs['Quantity'] = number_format($fullStockQty) . ' pcs';
            }

            if (!$isMissingVal($colourDesc)) {
                $validSpecs['Colours'] = $normalize($stripPrefix($colourDesc, ['Colours?', 'Colors?']));
            }
            if (!$isMissingVal($sizeDesc)) {
                $validSpecs['Available Sizes'] = $normalize($stripPrefix($sizeDesc, ['(?:Available\s+)?Sizes?']));
            }
            if (!$isMissingVal($material)) {
                $cleanMat = $stripPrefix($material, ['Fabric\s*\/\s*Composition', 'Materials?', 'Fabric']);
                $validSpecs['Fabric / Composition'] = $normalize($cleanMat);
            }
            if (!$isMissingVal($designType)) {
                $validSpecs['Design Type'] = $normalize($stripPrefix($designType, ['Design\s*Type', 'Design']));
            }
            $fitStyle = $item['fit'] ?? ($item['style'] ?? ($item['fit_style'] ?? ''));
            if (!$isMissingVal($fitStyle)) {
                $validSpecs['Fit / Style'] = $normalize($stripPrefix($fitStyle, ['Fit\s*\/\s*Style', 'Fit', 'Style']));
            }
            if (!$isMissingVal($packageAssortment)) {
                $validSpecs['Package Assortment'] = $normalize($stripPrefix($packageAssortment, ['Package\s*Assortment', 'Assortment']));
            }

            $tiers = $item['pricing_tiers'] ?? [
                [
                    'tierName' => 'Standard',
                    'quantityBasis' => ($item['quantity'] ?? 100) . '+ pcs (Minimum Order)',
                    'unitPrice' => $item['unit_price'] ?? 2.50,
                    'totalPrice' => ($item['unit_price'] ?? 2.50) * ($item['quantity'] ?? 100),
                ]
            ];

            // Multi-page gallery pagination policy:
            // Page 1: Maximum 3 rows (up to 12 images)
            // Continuation pages: Maximum 4 rows (up to 16 images per page)
            $p1Images = array_slice($images, 0, 12);
            $p1Chunks = array_chunk($p1Images, 4);
            $p1RowCount = count($p1Chunks);

            $remainingImages = array_slice($images, 12);
            $continuationPages = [];
            if (!empty($remainingImages)) {
                // Chunk into continuation pages of up to 16 images (4 rows of 4 each)
                $continuationPageImages = array_chunk($remainingImages, 16);
                foreach ($continuationPageImages as $cPageImgs) {
                    $continuationPages[] = array_chunk($cPageImgs, 4);
                }
            }

            // Determine whether Specifications & Pricing need a page break:
            // 1. If no continuation gallery pages exist:
            //    - If Page 1 has 3 rows (9-12 images), Specs & Pricing MUST break to Page 2.
            //    - If Page 1 has 1-2 rows (1-8 images), Specs & Pricing fit on Page 1.
            // 2. If continuation gallery pages exist:
            //    - If the last continuation page has >= 3 rows (3 or 4 rows), Specs & Pricing break to next page.
            //    - If the last continuation page has <= 2 rows (1 or 2 rows), Specs & Pricing fit on that same page!
            $specsNeedPageBreak = false;
            if (empty($continuationPages)) {
                if ($p1RowCount >= 3) {
                    $specsNeedPageBreak = true;
                }
            } else {
                $lastContPage = end($continuationPages);
                if (count($lastContPage) >= 3) {
                    $specsNeedPageBreak = true;
                }
            }
        @endphp

        @if($itemIdx > 0)
            <div class="page-break"></div>
        @endif

        {{-- 1. Prominent Orange Title with Exporter Company Name --}}
        <table style="width: 100%; margin-bottom: 4px;">
            <tr>
                <td style="vertical-align: top;">
                    <div class="os-header-title">OFFER SHEET</div>
                </td>
                <td style="text-align: right; vertical-align: top; font-size: 10pt; font-weight: bold; color: #172237; text-transform: uppercase;">
                    {{ $companyName }}
                </td>
            </tr>
        </table>

        {{-- 2. Dark Navy Product Name --}}
        <div class="product-title">{{ $productName }}</div>

        {{-- 3. Orange Brand & Navy SKU --}}
        <div class="product-meta-row">
            @if(!empty($brandName))
                <span class="product-brand">{{ mb_strtoupper($brandName, 'UTF-8') }}</span>
            @endif
            <span class="product-sku">SKU: {{ $sku }}</span>
        </div>

        {{-- 4. Light Grey Rounded Information Panel --}}
        <div class="meta-strip">
            <table style="width: 100%; table-layout: fixed;">
                <tr>
                    <td style="width: 35%; vertical-align: middle;">
                        <div class="meta-label">OFFER REFERENCE</div>
                        <div class="meta-val">{{ $docNumber }}</div>
                    </td>
                    <td style="width: 30%; vertical-align: middle;">
                        <div class="meta-label">DATE OF ISSUE</div>
                        <div class="meta-val">{{ $issueDate }}</div>
                    </td>
                    <td style="width: 35%; vertical-align: middle;">
                        <div class="meta-label">VALIDITY</div>
                        <div class="meta-val meta-val-orange">{{ $validityText }}</div>
                    </td>
                </tr>
            </table>
        </div>

        {{-- 5. Product Gallery: Page 1 (Up to 3 Rows with Storefront 4:5 Portrait Ratio) --}}
        @if(count($p1Images) > 0)
            <div class="section-heading">PRODUCT GALLERY</div>
            <table class="gallery-table {{ $p1RowCount >= 3 ? 'gallery-table-p1-3rows' : '' }}">
                @foreach($p1Chunks as $row)
                    <tr>
                        @foreach($row as $rawImgUrl)
                            @php
                                $imgSrc = \App\Services\Documents\DocumentHelper::resolvePdfImageSource($rawImgUrl);
                            @endphp
                            <td class="gallery-cell">
                                @if($imgSrc)
                                    <img src="{{ $imgSrc }}" class="gallery-img" alt="Product" />
                                @endif
                            </td>
                        @endforeach
                        @for($k = count($row); $k < 4; $k++)
                            <td class="gallery-cell-empty"></td>
                        @endfor
                    </tr>
                @endforeach
            </table>
        @endif

        {{-- 5b. Subsequent Continuation Gallery Pages (Max 4 Rows per Page) --}}
        @foreach($continuationPages as $contPageIdx => $contRows)
            <div class="page-break"></div>
            <div class="section-heading" style="margin-top: 4px;">PRODUCT GALLERY</div>
            <table class="gallery-table gallery-table-continuation">
                @foreach($contRows as $row)
                    <tr>
                        @foreach($row as $rawImgUrl)
                            @php
                                $imgSrc = \App\Services\Documents\DocumentHelper::resolvePdfImageSource($rawImgUrl);
                            @endphp
                            <td class="gallery-cell">
                                @if($imgSrc)
                                    <img src="{{ $imgSrc }}" class="gallery-img" alt="Product" />
                                @endif
                            </td>
                        @endforeach
                        @for($k = count($row); $k < 4; $k++)
                            <td class="gallery-cell-empty"></td>
                        @endfor
                    </tr>
                @endforeach
            </table>
        @endforeach

        {{-- Explicit clean page break when required by printable dimensions --}}
        @if($specsNeedPageBreak)
            <div class="page-break"></div>
        @endif

        {{-- 6. Specifications: Two-Column Table with Alternating Light-Grey Rows --}}
        @if(count($validSpecs) > 0)
            <div class="spec-section">
                <div class="section-heading">SPECIFICATIONS</div>
                <table class="spec-table">
                    <tbody>
                        @foreach($validSpecs as $sLabel => $sVal)
                            <tr>
                                <td class="spec-label">{{ $sLabel }}</td>
                                <td class="spec-val">{{ $sVal }}</td>
                            </tr>
                        @endforeach
                    </tbody>
                </table>
            </div>
        @endif

        {{-- 7. Pricing Table: Dark Navy Header, Exact Reference Columns --}}
        <div class="pricing-section">
            <div class="section-heading">PRICING</div>
            <table class="pricing-table">
                <colgroup>
                    <col style="width: 22%;">
                    <col style="width: 36%;">
                    <col style="width: 18%;">
                    <col style="width: 24%;">
                </colgroup>
                <thead>
                    <tr>
                        <th>TIER</th>
                        <th>MINIMUM ORDER</th>
                        <th>UNIT PRICE</th>
                        <th class="text-right">TOTAL AT MINIMUM ORDER</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach($tiers as $tIdx => $tier)
                        @php
                            $tName = $tier['tierName'] ?? 'Standard';
                            $qBasis = $tier['quantityBasis'] ?? ($tier['minimum_order'] ?? (($tier['min_qty'] ?? 100) . '+ pcs'));
                            // Standard is an exact MOQ quantity, not an open-ended quantity range.
                            // Normalize legacy values while preserving genuine bounded ranges.
                            if (
                                strcasecmp((string) $tName, 'Standard') === 0
                                && !preg_match('/[0-9]\s*[-–—]\s*[0-9]/u', (string) $qBasis)
                                && preg_match('/^\s*([0-9,]+)/', (string) $qBasis, $moqMatches)
                            ) {
                                $qBasis = number_format((int) str_replace(',', '', $moqMatches[1])) . ' pcs (Minimum Order)';
                            }
                            $uPrice = (float)($tier['unitPrice'] ?? ($tier['unit_price'] ?? 0));
                            $totPrice = isset($tier['totalPrice']) && $tier['totalPrice'] !== null 
                                ? (float)$tier['totalPrice'] 
                                : (isset($tier['total_price']) && $tier['total_price'] !== null ? (float)$tier['total_price'] : null);
                        @endphp
                        <tr>
                            <td class="tier-name">{{ $tName }}</td>
                            <td>{{ $qBasis }}</td>
                            <td>${{ number_format($uPrice, 2) }} / pc</td>
                            <td class="text-right">
                                @if($totPrice !== null && $totPrice > 0)
                                    ${{ number_format($totPrice, 2) }} USD
                                @else
                                    —
                                @endif
                            </td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        </div>

    @endforeach

    {{-- Compact footer matching reference: "Offer Reference | Issue Date | Page Number" --}}
    <script type="text/php">
    if (isset($pdf)) {
        $pdf->page_script(function ($PAGE_NUM, $PAGE_COUNT, $pdf, $fontMetrics) {
            $text = "{{ $docNumber }}  |  {{ $issueDate }}  |  Page {$PAGE_NUM} of {$PAGE_COUNT}";
            $font = $fontMetrics->getFont("Helvetica Neue, Helvetica, Arial", "normal");
            $pdf->text(28.0, 822.0, $text, $font, 7.0, [0.392, 0.443, 0.522]);
        });
    }
    </script>

</body>
</html>
