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

    // Layout budgets are tried in order by DocumentPdfService after actual rendering.
    $density = min(3, max(0, (int) ($doc['offer_sheet_density'] ?? 0)));
    $tableFont = [9, 9, 8.5, 8][$density];
    $galleryHeight = [44, 34, 26, 20][$density];
    $cellPadding = [3.5, 2.5, 2, 1.5][$density];
    $titleFont = [15, 14, 13, 12][$density];
    $itemText = \App\Services\Documents\DocumentHelper::normalizeUnicode(json_encode($items, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
    $unicodeFont = preg_match('/[^\x00-\x7F\x{00A0}-\x{00FF}\x{2010}-\x{2027}]/u', $itemText) === 1;
    $fontFamily = $unicodeFont ? 'DejaVu Sans' : 'Helvetica';

    $isMissingVal = function($val) {
        if ($val === null || $val === false) return true;
        $s = trim((string)$val);
        return $s === '' || in_array(strtolower($s), ['—', '-', '–', 'not configured', 'n/a', 'see description', 'in description', 'none']);
    };
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
    <meta charset="UTF-8">
    <title>OFFER SHEET - {{ $docNumber }}</title>
    <style>
        @page { size: a4 portrait; margin: 10mm 10mm 13mm; }
        * { box-sizing: border-box; }
        body, div, p, table, th, td { margin: 0; padding: 0; }
        body { font-family: '{{ $fontFamily }}', sans-serif; font-size: {{ $tableFont }}pt; color: #172237; line-height: 1.2; background: #fff; }
        table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        td, th, .product-title, .product-meta-row, .meta-val { word-wrap: break-word; }
        .os-header-title { font-size: 19pt; font-weight: bold; color: #ea580c; line-height: 1.1; margin-bottom: 3pt; }
        .product-title { font-size: {{ $titleFont }}pt; font-weight: bold; line-height: 1.15; margin-bottom: 4pt; }
        .product-meta-row { font-size: {{ $tableFont }}pt; margin-bottom: 6pt; }
        .product-brand { font-weight: bold; color: #ea580c; margin-right: 10pt; }
        .product-sku { font-weight: bold; }
        .meta-strip { background: #f4f6f9; border: 1px solid #e2e8f0; padding: 5pt 7pt; margin-bottom: 5pt; }
        .meta-label { font-size: 7pt; font-weight: bold; color: #64748b; margin-bottom: 2pt; }
        .meta-val { font-size: 8pt; font-weight: bold; padding-right: 5pt; }
        .meta-val-orange { color: #c2410c; }
        .section-heading { font-size: 9pt; font-weight: bold; margin: 6pt 0 4pt; }
        .gallery-table { border-collapse: separate; border-spacing: 2mm 1.5mm; margin: 0 0 3pt; }
        .gallery-table tr, .spec-table tr, .pricing-table tr { page-break-inside: avoid; }
        .gallery-cell { width: 25%; height: {{ $galleryHeight }}mm; text-align: center; vertical-align: middle; background: #f4f6f9; border: 1px solid #e2e8f0; padding: 1mm; }
        .gallery-cell-empty { width: 25%; background: transparent; border: 0; }
        .gallery-img { max-width: 41mm; max-height: {{ $galleryHeight - 2 }}mm; width: auto; height: auto; vertical-align: middle; }
        .image-unavailable { font-size: 8pt; color: #64748b; }
        .spec-table { border: 1px solid #e2e8f0; }
        .spec-table tr:nth-child(odd) { background: #f8fafc; }
        .spec-label, .spec-val { padding: {{ $cellPadding }}pt 6pt; font-size: {{ $tableFont }}pt; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
        .spec-label { width: 27%; font-weight: bold; }
        .spec-val { width: 73%; }
        .pricing-table thead { display: table-header-group; }
        .pricing-table th { background: #0f172a; color: #fff; font-size: 8pt; font-weight: bold; padding: {{ $cellPadding + 1 }}pt 5pt; text-align: left; vertical-align: middle; }
        .pricing-table td { padding: {{ $cellPadding + 1 }}pt 5pt; font-size: {{ $tableFont }}pt; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
        .pricing-table td.tier-name { font-weight: bold; }
        .pricing-table th.text-right, .pricing-table td.text-right { text-align: right; }
        .price-basis { font-size: 8pt; color: #64748b; margin-top: 5pt; }
        .page-break { page-break-before: always; }
    </style>
</head>
<body>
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

            $rawImages = $item['product_images'] ?? (!empty($item['product_image_url']) ? [$item['product_image_url']] : []);
            $images = array_slice(array_values($rawImages), 0, \App\Services\Documents\OfferSheetService::MAX_PRODUCT_IMAGES);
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

            // Keep genuinely configured extra specifications; never invent missing values.
            foreach ((is_array($item['specifications'] ?? null) ? $item['specifications'] : []) as $key => $spec) {
                $label = is_array($spec) ? ($spec['label'] ?? $spec['name'] ?? $key) : $key;
                $value = is_array($spec) ? ($spec['value'] ?? '') : $spec;
                if (is_string($label) && is_scalar($value) && !$isMissingVal($value) && !array_key_exists($label, $validSpecs)) {
                    $validSpecs[$normalize($label)] = $normalize((string) $value);
                }
            }

            $tiers = $item['pricing_tiers'] ?? [
                [
                    'tierName' => 'Standard',
                    'quantityBasis' => ($item['quantity'] ?? 100) . '+ pcs (Minimum Order)',
                    'unitPrice' => $item['unit_price'] ?? 2.50,
                    'totalPrice' => ($item['unit_price'] ?? 2.50) * ($item['quantity'] ?? 100),
                ]
            ];

            $galleryRows = array_chunk($images, 4);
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

        {{-- First eight gallery images only. Specifications and pricing share this same page. --}}
        @if(count($images) > 0)
            <div class="section-heading">PRODUCT GALLERY</div>
            <table class="gallery-table">
                @foreach($galleryRows as $row)
                    <tr>
                        @foreach($row as $rawImgUrl)
                            @php
                                $imgSrc = \App\Services\Documents\DocumentHelper::resolvePdfImageSource($rawImgUrl);
                            @endphp
                            <td class="gallery-cell">
                                @if($imgSrc)
                                    <img src="{{ $imgSrc }}" class="gallery-img" alt="Product" />
                                @else
                                    <span class="image-unavailable">Image unavailable</span>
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
        <div class="price-basis">Prices in USD. FOB Dhaka (Port / Airport); freight quoted separately.</div>

    @endforeach

    {{-- Compact footer matching reference: "Offer Reference | Issue Date | Page Number" --}}
    <script type="text/php">
    if (isset($pdf)) {
        $pdf->page_script(function ($PAGE_NUM, $PAGE_COUNT, $pdf, $fontMetrics) {
            $text = "{{ $docNumber }}  |  {{ $issueDate }}  |  Page {{ $doc['offer_sheet_page'] ?? 1 }} of {{ $doc['offer_sheet_pages'] ?? 1 }}";
            $font = $fontMetrics->getFont("Helvetica", "normal");
            $pdf->text(28.0, 822.0, $text, $font, 7.0, [0.392, 0.443, 0.522]);
        });
    }
    </script>

</body>
</html>

