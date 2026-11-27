@php
    $exporter = $doc['exporter'] ?? [];
    $companyName = strtoupper($exporter['company_name'] ?? ($exporter['name'] ?? 'AYAAN CLOTHING'));
    $tagline = $exporter['business_type'] ?? ($exporter['tagline'] ?? 'Original-Branded Garments Manufacturer & Exporter • Est. 2010');
    $address = $exporter['address'] ?? ($exporter['office_address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh');
    $countryOfOrigin = $exporter['country_of_origin'] ?? ($exporter['country'] ?? 'Bangladesh');
    $exporterEmail = $exporter['contact_email'] ?? ($exporter['email'] ?? 'sales@ayaanclothing.com');
    $exporterWhatsapp = $exporter['whatsapp_display'] ?? ($exporter['whatsapp'] ?? ($exporter['phone'] ?? '+880 1620-853502'));
    $exporterReg = $exporter['reg_number'] ?? 'TRAD/DNCC/012458/2022';

    $buyer = $doc['buyer'] ?? [];
    $buyerName = $buyer['company_name'] ?? ($buyer['name'] ?? ($doc['companyName'] ?? ($doc['buyerName'] ?? 'Valued Customer')));
    $buyerAttn = $buyer['name'] ?? ($doc['buyerName'] ?? 'Authorized Buyer');
    $buyerAddress = $buyer['address'] ?? ($doc['buyerAddress'] ?? 'Destination Address');
    $buyerCity = trim((string)($buyer['city'] ?? ($doc['shipping_city'] ?? '')));
    $buyerPostal = trim((string)($buyer['postal_code'] ?? ($doc['shipping_postal_code'] ?? '')));
    $buyerCountry = trim((string)($buyer['country'] ?? ($doc['buyerCountry'] ?? 'US')));
    $buyerLocationParts = array_filter([$buyerCity, $buyerPostal, $buyerCountry]);
    $buyerCityStateCountry = !empty($buyerLocationParts) ? implode(', ', $buyerLocationParts) : ($buyerCountry ?: 'International');
    $buyerEmail = $buyer['email'] ?? ($doc['buyerEmail'] ?? 'N/A');
    $buyerPhone = $buyer['phone'] ?? ($doc['buyerPhone'] ?? 'N/A');

    $fin = $doc['financials'] ?? [];
    $invNumber = $doc['docNumber'] ?? ($doc['doc_number'] ?? 'INV-' . ($doc['orderNumber'] ?? '000000'));
    $orderNumber = $doc['orderNumber'] ?? ($doc['order_number'] ?? 'ORD-000000');
    $issueDate = date('M d, Y', strtotime($doc['date'] ?? now()));

    $items = $doc['items'] ?? [];
    $totalQty = 0;
    foreach ($items as $it) {
        $totalQty += (int) ($it['quantity'] ?? 1);
    }

    $currency = strtoupper($fin['currency'] ?? ($doc['currency'] ?? 'USD'));
    $currPrefix = match ($currency) {
        'EUR' => '€',
        'GBP' => '£',
        'BDT' => '৳',
        default => '$',
    };

    $subtotal = (float) ($fin['subtotal'] ?? ($fin['goods_value'] ?? ($doc['subtotal'] ?? 0)));
    $shipping = (float) ($fin['shipping_fee'] ?? ($fin['shipping_charge'] ?? ($doc['shipping'] ?? 0)));
    $couponDiscount = (float) ($fin['coupon_discount_amount'] ?? ($doc['coupon_discount'] ?? 0));
    $manualDiscount = (float) ($fin['manual_discount_amount'] ?? ($doc['manual_discount'] ?? 0));
    $discount = (float) ($fin['discount_amount'] ?? ($doc['discount'] ?? ($couponDiscount + $manualDiscount)));
    $netMerchandise = max(0, round($subtotal - $discount, 2));

    $tax = (float) ($fin['tax_amount'] ?? ($fin['tax'] ?? ($doc['tax_amount'] ?? ($doc['tax'] ?? 0))));
    // CORRECTION A: Never infer a 5% historical tax rate from a positive tax amount alone.
    // $taxRate is strictly null when neither fin nor doc snapshots carry an explicit rate.
    $taxRateRaw = $fin['tax_rate'] ?? ($doc['tax_rate'] ?? 'MISSING');
    $taxRate = ($taxRateRaw === 'MISSING') ? null : (float) $taxRateRaw;
    if ($tax > 0.0001 && ($taxRate === null || $taxRate <= 0.0001)) {
        $taxLabel = 'Tax';
    } else {
        $taxLabel = $fin['tax_label'] ?? ($doc['tax_label'] ?? ($taxRate !== null ? sprintf('Tax (%.2f%%)', $taxRate) : 'Tax'));
        if ($tax > 0.0001 && preg_match('/^Tax\s*\(\s*0(\.0+)?%\s*\)$/i', (string) $taxLabel)) {
            $taxLabel = 'Tax';
        }
    }

    // Authoritative CI Total Payable reconciles with order snapshot and PI:
    // CI Total Payable = Net Merchandise Value + Tax Amount + Admin-Confirmed Shipping Fee
    $grandTotal = (float) ($fin['grand_total'] ?? ($fin['total_payable'] ?? max(0, round($netMerchandise + $tax + $shipping, 2))));
    $collectibleTotal = (float) ($fin['customer_collectible_total'] ?? ($doc['customer_collectible_total'] ?? max(0, round($netMerchandise + $tax, 2))));

    $paidAmount = (float) ($fin['commercial_invoice_amount_paid'] ?? ($fin['paid_amount'] ?? ($doc['amount_paid'] ?? ($doc['paid_amount'] ?? 0))));
    $balanceDue = (float) ($fin['commercial_invoice_balance_due'] ?? ($fin['balance_due'] ?? max(0.0, round($grandTotal - $paidAmount, 2))));
    $isPaid = (bool) ($fin['is_paid'] ?? ($balanceDue <= 0.0001));
    $paymentStatus = (string) ($fin['commercial_invoice_payment_status'] ?? ($fin['payment_status'] ?? ($isPaid ? 'PAID' : ($paidAmount > 0 ? 'PARTIAL' : 'PAYMENT PENDING'))));

    $paymentMethod = $doc['payment_details']['payment_method'] ?? ($doc['paymentTerms'] ?? ($doc['payment_terms'] ?? 'Bank Wire Transfer (T/T Advance)'));
    $paymentTerms = $doc['paymentTerms'] ?? ($doc['payment_terms'] ?? ($isPaid ? '100% Confirmed Settlement' : 'Bank Wire Transfer (T/T Advance)'));

    // Authoritative Shipment Summary (Total CBM & Total Gross Weight)
    $shipment = $doc['shipment_summary'] ?? ($doc['estimated_shipping_data'] ?? []);
    $totalCbmFormatted = $shipment['total_cbm_formatted'] ?? (isset($shipment['total_cbm']) && (float)$shipment['total_cbm'] > 0 ? number_format((float)$shipment['total_cbm'], 4) . ' m³' : 'Pending Package Profile');
    $totalGrossWeightFormatted = $shipment['total_gross_weight_formatted'] ?? (isset($shipment['gross_weight']) && (float)$shipment['gross_weight'] > 0 ? (floor((float)$shipment['gross_weight']) == (float)$shipment['gross_weight'] ? number_format((float)$shipment['gross_weight'], 0) : number_format((float)$shipment['gross_weight'], 1)) . ' kg' : 'Pending Package Profile');

    // Buyer Payment Details
    $buyerPay = $doc['buyer_payment'] ?? ($doc['payment_details'] ?? []);
    $payerName = !empty($buyerPay['payer_name']) ? $buyerPay['payer_name'] : null;
    $payerBankName = !empty($buyerPay['payer_bank_name']) ? $buyerPay['payer_bank_name'] : (!empty($buyerPay['bank_name']) ? $buyerPay['bank_name'] : null);
    $transactionId = !empty($buyerPay['transaction_id']) ? $buyerPay['transaction_id'] : null;

    // Beneficiary Bank Wire Details
    $bank = $doc['bank_details'] ?? ($doc['bankDetails'] ?? []);
    $bankName = $bank['bank_name'] ?? 'Pubali Bank Limited';
    $accountTitle = $bank['account_name'] ?? 'M/S AYAAN CLOTHING';
    $accountNo = $bank['account_no'] ?? ($bank['account_number'] ?? '1788-901-044316');
    $swiftCode = $bank['swift_code'] ?? 'PUBABDDH210';
    $bankAddress = !empty($bank['branch']) ? ($bank['branch'] . ', Dhaka, Bangladesh') : 'Nawabpur Road Branch., 125 Nawabpur Road., Dhaka-1100., Bangladesh';
    $hasBank = !empty($bankName) || !empty($accountNo);
    $showBanking = $hasBank;

    $generatedDate = date('Y-m-d', strtotime($doc['date'] ?? now()));
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>COMMERCIAL INVOICE - {{ $invNumber }}</title>
    <style>
        @page {
            size: a4 portrait;
            margin: 14mm 14mm 16mm 14mm;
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
            font-size: 8.8pt;
            color: #1e293b;
            line-height: 1.38;
            background: #ffffff;
        }
        table {
            width: 100%;
            border-collapse: collapse;
        }
        /* Header Banner */
        .header-banner {
            background-color: #0f172a;
            color: #ffffff;
            padding: 11px 13px;
            border-radius: 4px;
            margin-bottom: 8px;
        }
        .company-title {
            font-size: 15.5pt;
            font-weight: bold;
            letter-spacing: 0.5px;
            color: #ffffff;
            line-height: 1.15;
        }
        .company-meta {
            font-size: 8.8pt;
            color: #cbd5e1;
            margin-top: 2px;
            line-height: 1.35;
        }
        .ci-badge-box {
            width: 195px;
            height: 56px;
            background-color: #1e3a8a;
            border-radius: 4px;
            text-align: center;
            vertical-align: middle;
            padding: 10px 8px;
        }
        .ci-badge-title {
            font-size: 10.5pt;
            font-weight: bold;
            color: #ffffff;
            letter-spacing: 0.4px;
            text-align: center;
            line-height: 1.1;
        }
        .ci-badge-sub {
            font-size: 8pt;
            color: #e2e8f0;
            margin-top: 4px;
            text-align: center;
        }
        /* Two-Column Parties */
        .parties-table {
            width: 100%;
            table-layout: fixed;
        }
        .party-card {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 8px 10px;
            font-size: 8.8pt;
            min-height: 98px;
        }
        .card-label {
            font-size: 8.5pt;
            font-weight: bold;
            color: #64748b;
            margin-bottom: 3px;
            text-transform: uppercase;
        }
        .card-name {
            font-size: 10pt;
            font-weight: bold;
            color: #0f172a;
            margin-bottom: 3px;
        }
        .card-text {
            font-size: 8.8pt;
            color: #475569;
            line-height: 1.42;
        }
        /* Metadata Strip */
        .meta-strip {
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            padding: 6px 10px;
            margin-top: 7px;
            margin-bottom: 8px;
        }
        .meta-label {
            font-size: 8.2pt;
            font-weight: bold;
            color: #64748b;
            text-transform: uppercase;
            margin-bottom: 2px;
        }
        .meta-val {
            font-size: 9.0pt;
            font-weight: bold;
            color: #0f172a;
        }
        .status-badge {
            display: inline-block;
            font-weight: bold;
            padding: 1px 6px;
            border-radius: 2px;
            text-transform: uppercase;
        }
        /* Goods Table */
        .goods-table {
            width: 100%;
            margin-bottom: 8px;
            border-collapse: collapse;
            table-layout: fixed;
        }
        .goods-table th {
            background-color: #1e293b;
            color: #ffffff;
            font-size: 9.0pt;
            font-weight: bold;
            padding: 6px 4px;
            text-align: left;
        }
        .goods-table td {
            font-size: 8.8pt;
            padding: 5px 4px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: middle;
        }
        .goods-table tr.alt {
            background-color: #f8fafc;
        }
        .goods-price {
            font-size: 10.5pt;
            font-family: 'Courier New', Courier, monospace;
        }
        .goods-amount {
            font-size: 10.5pt;
            font-weight: bold;
            font-family: 'Courier New', Courier, monospace;
        }
        .text-center { text-align: center; }
        .text-right { text-align: right; }
        .font-bold { font-weight: bold; }
        .font-mono { font-family: 'Courier New', Courier, monospace; }

        /* Summary & Settlement Layout */
        .card-header {
            font-size: 8.5pt;
            font-weight: bold;
            color: #64748b;
            margin-bottom: 6px;
            text-transform: uppercase;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 4px;
        }
        .settlement-card {
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            padding: 8px 10px;
            page-break-inside: avoid;
        }
        .totals-card {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 8px 12px;
            page-break-inside: avoid;
        }
        .totals-line {
            font-size: 8.8pt;
            padding: 2.5px 0;
        }
        .totals-num {
            font-size: 10.0pt;
            font-family: 'Courier New', Courier, monospace;
            font-weight: bold;
            white-space: nowrap;
        }
        .totals-divider {
            border-top: 1px solid #cbd5e1;
            margin: 5px 0;
        }
        .totals-grand {
            font-size: 9.5pt;
            font-weight: bold;
            padding-top: 3px;
            white-space: nowrap;
        }
        .totals-grand-num {
            font-size: 11.5pt;
            font-weight: bold;
            font-family: 'Courier New', Courier, monospace;
            color: #1e3a8a;
            white-space: nowrap;
        }
    </style>
</head>
<body>

    {{-- SECTION A: HEADER BANNER --}}
    <div class="header-banner">
        <table>
            <tr>
                <td style="width: 65%; vertical-align: middle;">
                    <div class="company-title">{{ $companyName }}</div>
                    <div class="company-meta">{{ $tagline }}</div>
                    <div class="company-meta">{{ $address }} • Origin: {{ $countryOfOrigin }}</div>
                    <div class="company-meta">Email: {{ $exporterEmail }} • WhatsApp: {{ $exporterWhatsapp }} • Reg: {{ $exporterReg }}</div>
                </td>
                <td style="width: 35%; text-align: right; vertical-align: middle;">
                    <table style="width: auto; margin-left: auto;">
                        <tr>
                            <td class="ci-badge-box">
                                <div class="ci-badge-title">COMMERCIAL INVOICE</div>
                                <div class="ci-badge-sub">PAYMENT STATUS: {{ $paymentStatus }}</div>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </div>

    {{-- SECTION B: PARTIES (EXPORTER & BUYER) --}}
    <table class="parties-table">
        <tr>
            <td style="width: 49.2%; vertical-align: top;">
                <div class="party-card">
                    <div class="card-label">EXPORTER / SHIPPER:</div>
                    <div class="card-name">{{ $companyName }}</div>
                    <div class="card-text">{{ $address }}</div>
                    <div class="card-text">Country of Origin: {{ $countryOfOrigin }}</div>
                    <div class="card-text">Email: {{ $exporterEmail }}</div>
                    <div class="card-text">WhatsApp / Mobile: {{ $exporterWhatsapp }}</div>
                    <div class="card-text">Trade Reg: {{ $exporterReg }}</div>
                </div>
            </td>
            <td style="width: 1.6%;"></td>
            <td style="width: 49.2%; vertical-align: top;">
                <div class="party-card">
                    <div class="card-label">BUYER / CONSIGNEE:</div>
                    <div class="card-name">{{ $buyerName }}</div>
                    <div class="card-text">Attn: {{ $buyerAttn }}</div>
                    <div class="card-text">{{ $buyerAddress }}</div>
                    <div class="card-text">{{ $buyerCityStateCountry }}</div>
                    <div class="card-text">Email: {{ $buyerEmail }}</div>
                    <div class="card-text">Phone: {{ $buyerPhone }}</div>
                </div>
            </td>
        </tr>
    </table>

    {{-- SECTION C: DOCUMENT PARAMETERS / COMMERCIAL IDENTIFICATION --}}
    <div class="meta-strip">
        <table>
            <tr>
                <td style="width: 33.33%; padding: 2px 4px 4px 0;">
                    <div class="meta-label">INVOICE NUMBER</div>
                    <div class="meta-val">{{ $invNumber }}</div>
                </td>
                <td style="width: 33.33%; padding: 2px 4px 4px 4px;">
                    <div class="meta-label">ORDER REFERENCE</div>
                    <div class="meta-val">{{ $orderNumber }}</div>
                </td>
                <td style="width: 33.33%; padding: 2px 0 4px 4px;">
                    <div class="meta-label">ISSUE DATE</div>
                    <div class="meta-val">{{ $issueDate }}</div>
                </td>
            </tr>
            <tr>
                <td style="width: 33.33%; padding: 4px 4px 2px 0;">
                    <div class="meta-label">PAYMENT STATUS</div>
                    <div class="meta-val">
                        <span class="status-badge" style="font-size: 8.0pt; {{ $isPaid ? 'background: #dcfce7; color: #15803d;' : ($paymentStatus === 'PARTIAL' ? 'background: #e0e7ff; color: #3730a3;' : 'background: #fef3c7; color: #b45309;') }}">
                            {{ $paymentStatus }}
                        </span>
                    </div>
                </td>
                {{-- AUTHORITATIVE SHIPMENT SUMMARY --}}
                <td style="width: 33.33%; padding: 4px 4px 2px 4px;">
                    <div class="meta-label">SHIPMENT SUMMARY</div>
                    <div class="meta-val" style="font-size: 8.2pt; line-height: 1.3;">
                        <div>TOTAL CBM: <span class="font-mono font-bold">{{ $totalCbmFormatted }}</span></div>
                        <div>TOTAL GROSS WEIGHT: <span class="font-mono font-bold">{{ $totalGrossWeightFormatted }}</span></div>
                    </div>
                </td>
                <td style="width: 33.33%; padding: 4px 0 2px 4px;">
                    <div class="meta-label">PAYMENT TERMS</div>
                    <div class="meta-val">{{ $paymentTerms }}</div>
                </td>
            </tr>
        </table>
    </div>

    {{-- SECTION D: GOODS TABLE --}}
    <table class="goods-table">
        <thead>
            <tr>
                <th style="width: 4%;" class="text-center">#</th>
                <th style="width: 35%;">Description of Goods</th>
                <th style="width: 20%; white-space: nowrap;">SKU / Style</th>
                <th style="width: 11%; text-align: right; white-space: nowrap; padding-right: 4px;">Quantity</th>
                <th style="width: 14%; text-align: center; white-space: nowrap;">Unit Price</th>
                <th style="width: 16%; text-align: center; white-space: nowrap;">Amount ({{ $currency }})</th>
            </tr>
        </thead>
        <tbody>
            @foreach($items as $idx => $item)
                @php
                    $qty = (int) ($item['quantity'] ?? 1);
                    $uPrice = (float) ($item['unit_price'] ?? 0);
                    $lTotal = (float) ($item['line_total'] ?? ($uPrice * $qty));
                    $stdPkg = $item['standard_package'] ?? null;
                @endphp
                <tr class="{{ $idx % 2 === 1 ? 'alt' : '' }}">
                    <td class="text-center" style="color: #64748b;">{{ $idx + 1 }}</td>
                    <td>
                        <div class="font-bold" style="color: #0f172a; font-size: 9.0pt;">{{ $item['product_name'] ?? ($item['description'] ?? 'Garment Item') }}</div>
                        @if(!empty($stdPkg))
                            <div style="font-size: 8.0pt; color: #64748b; margin-top: 2px;">{{ $stdPkg }}</div>
                        @endif
                        @if(($fin['shipping_pricing_model'] ?? null) === 'per_piece_product' && isset($item['shipping_rate_per_piece_usd']) && $item['shipping_rate_per_piece_usd'] !== null)
                            @php
                                $ciItemMethodRaw = strtolower((string)($item['shipping_method'] ?? ($fin['shipping_delivery_mode'] ?? 'door_to_door')));
                                $ciItemMethodLabel = $ciItemMethodRaw === 'fob' ? 'FOB' : ($ciItemMethodRaw === 'sea_cargo' ? 'Sea Cargo' : 'Door-to-Door');
                            @endphp
                            <div style="font-size: 7.4pt; color: #475569; margin-top: 2px;">
                                Shipping ({{ $ciItemMethodLabel }}@if(!empty($item['shipping_country_code'])) → {{ strtoupper((string)$item['shipping_country_code']) }}@endif): {{ str_replace('$', $currPrefix, \App\Services\Documents\DocumentHelper::formatPrecisionUsd($item['shipping_rate_per_piece_usd'])) }}/pc &times; {{ number_format($qty) }} = {{ $currPrefix }}{{ number_format((float)($item['shipping_line_total_usd'] ?? ((float)$item['shipping_rate_per_piece_usd'] * $qty)), 2) }}
                            </div>
                        @endif
                    </td>
                    <td class="font-bold" style="color: #0f172a; font-size: 8.8pt; white-space: nowrap;">{{ $item['sku'] ?? 'AYN-SKU' }}</td>
                    <td class="text-right font-bold" style="white-space: nowrap; font-size: 8.8pt; padding-right: 4px;">{{ number_format($qty) }} pcs</td>
                    <td class="text-right goods-price" style="color: #0f172a; white-space: nowrap; padding-right: 14px;">{{ $currPrefix }}{{ number_format($uPrice, 2) }}</td>
                    <td class="text-right goods-amount" style="color: #0f172a; white-space: nowrap; padding-right: 10px;">{{ $currPrefix }}{{ number_format($lTotal, 2) }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    {{-- PART B: SIDE-BY-SIDE PAYMENT & SETTLEMENT DETAILS AND BENEFICIARY BANK WIRE INSTRUCTIONS --}}
    <table style="width: 100%; table-layout: fixed; margin-bottom: 8px;" class="table-side-by-side">
        <tr>
            {{-- Left Column: PAYMENT & SETTLEMENT DETAILS --}}
            <td style="width: 49.2%; vertical-align: top;">
                <div class="settlement-card" style="min-height: 120px;">
                    <div class="card-header">PAYMENT &amp; SETTLEMENT DETAILS</div>
                    <table style="width: 100%;">
                        <tr>
                            <td style="width: 44%; padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Payment Method:</strong></td>
                            <td style="width: 56%; padding: 2px 0; font-size: 8.4pt; color: #0f172a;">{{ $paymentMethod }}</td>
                        </tr>
                        <tr>
                            <td style="padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Payment Status:</strong></td>
                            <td style="padding: 2px 0;">
                                <span class="status-badge" style="font-size: 7.5pt; {{ $isPaid ? 'background: #dcfce7; color: #15803d;' : ($paymentStatus === 'PARTIAL' ? 'background: #e0e7ff; color: #3730a3;' : 'background: #fef3c7; color: #b45309;') }}">
                                    {{ $paymentStatus }}
                                </span>
                            </td>
                        </tr>
                        <tr>
                            <td style="padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Payer / Account Name:</strong></td>
                            <td style="padding: 2px 0; font-size: 8.4pt; color: #0f172a;">{{ $payerName ?: '—' }}</td>
                        </tr>
                        <tr>
                            <td style="padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Payer Bank Name:</strong></td>
                            <td style="padding: 2px 0; font-size: 8.4pt; color: #0f172a;">{{ $payerBankName ?: '—' }}</td>
                        </tr>
                        <tr>
                            <td style="padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Transaction / Reference ID:</strong></td>
                            <td style="padding: 2px 0; font-size: 8.4pt; color: #0f172a;"><span class="font-mono font-bold">{{ $transactionId ?: '—' }}</span></td>
                        </tr>
                    </table>
                </div>
            </td>

            <td style="width: 1.6%;"></td>

            {{-- Right Column: BENEFICIARY BANK WIRE INSTRUCTIONS --}}
            <td style="width: 49.2%; vertical-align: top;">
                <div class="settlement-card" style="min-height: 120px;">
                    <div class="card-header">BENEFICIARY BANK WIRE INSTRUCTIONS</div>
                    @if($showBanking)
                        <table style="width: 100%;">
                            <tr>
                                <td style="width: 36%; padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Bank Name:</strong></td>
                                <td style="width: 64%; padding: 2px 0; font-size: 8.4pt; color: #0f172a;">{{ $bankName }}</td>
                            </tr>
                            <tr>
                                <td style="padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Account Title:</strong></td>
                                <td style="padding: 2px 0; font-size: 8.4pt; color: #0f172a;">{{ $accountTitle }}</td>
                            </tr>
                            <tr>
                                <td style="padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>Account Number:</strong></td>
                                <td style="padding: 2px 0; font-size: 8.4pt; color: #0f172a;"><span class="font-mono font-bold">{{ $accountNo }}</span></td>
                            </tr>
                            <tr>
                                <td style="padding: 2px 0; font-size: 8.4pt; color: #475569;"><strong>SWIFT / BIC:</strong></td>
                                <td style="padding: 2px 0; font-size: 8.4pt; color: #0f172a;"><span class="font-bold">{{ $swiftCode }}</span></td>
                            </tr>
                            <tr>
                                <td style="padding: 2px 0; font-size: 8.4pt; color: #475569; vertical-align: top;"><strong>Bank Address:</strong></td>
                                <td style="padding: 2px 0; font-size: 8.0pt; color: #64748b; line-height: 1.25;">{{ $bankAddress }}</td>
                            </tr>
                        </table>
                    @else
                        <div style="font-size: 8.4pt; color: #64748b; padding: 10px 0;">Beneficiary bank wire instructions available upon request.</div>
                    @endif
                </div>
            </td>
        </tr>
    </table>

    {{-- PART C & E: FINANCIAL SUMMARY (SEPARATE ALIGNED BLOCK) --}}
    <table style="width: 100%; table-layout: fixed; margin-bottom: 8px;">
        <tr>
            <td style="width: 49.2%;"></td>
            <td style="width: 1.6%;"></td>
            <td style="width: 49.2%; vertical-align: top;">
                <div class="totals-card">
                    <div class="card-header">FINANCIAL SUMMARY</div>
                    <table style="width: 100%;">
                        <tr>
                            <td class="totals-line" style="color: #475569;">Goods Value / Subtotal:</td>
                            <td class="totals-line text-right totals-num" style="color: #0f172a;">{{ $currPrefix }}{{ number_format($subtotal, 2) }}</td>
                        </tr>
                        @if($couponDiscount > 0)
                            <tr>
                                <td class="totals-line" style="color: #15803d;">Coupon Discount:</td>
                                <td class="totals-line text-right totals-num" style="color: #15803d;">-{{ $currPrefix }}{{ number_format($couponDiscount, 2) }}</td>
                            </tr>
                        @endif
                        @if($manualDiscount > 0)
                            <tr>
                                <td class="totals-line" style="color: #15803d;">Admin Discount:</td>
                                <td class="totals-line text-right totals-num" style="color: #15803d;">-{{ $currPrefix }}{{ number_format($manualDiscount, 2) }}</td>
                            </tr>
                        @elseif($discount > 0 && $couponDiscount <= 0)
                            <tr>
                                <td class="totals-line" style="color: #15803d;">Discount Applied:</td>
                                <td class="totals-line text-right totals-num" style="color: #15803d;">-{{ $currPrefix }}{{ number_format($discount, 2) }}</td>
                            </tr>
                        @endif
                        <tr>
                            <td class="totals-line" style="color: #475569; font-weight: bold;">Net Merchandise Value:</td>
                            <td class="totals-line text-right totals-num" style="color: #0f172a; font-weight: bold;">{{ $currPrefix }}{{ number_format($netMerchandise, 2) }}</td>
                        </tr>
                        <tr>
                            <td class="totals-line" style="color: #475569;">{{ $taxLabel }}:</td>
                            <td class="totals-line text-right totals-num" style="color: #0f172a;">{{ $currPrefix }}{{ number_format($tax, 2) }}</td>
                        </tr>
                        {{-- EXPLICIT ADMIN-CONFIRMED OR WEIGHT-BASED SHIPPING FEE ROW --}}
                        @php
                            $ciPricingModel = $fin['shipping_pricing_model'] ?? ($doc['shipping_pricing_model'] ?? null);
                            $ciDeliveryMode = $doc['shipping_delivery_mode'] ?? ($fin['shipping_delivery_mode'] ?? null);
                            $ciCountryCode = $fin['shipping_country_code'] ?? ($doc['shipping_country_code'] ?? null);
                            $ciRatePerKg = $fin['shipping_rate_per_kg_usd'] ?? ($doc['shipping_rate_per_kg_usd'] ?? null);
                            $ciWeightKg = $fin['shipping_weight_kg'] ?? ($doc['shipping_weight_kg'] ?? null);
                        @endphp
                        <tr>
                            <td class="totals-line" style="color: #475569;">
                                Shipping Fee:
                                @if($ciPricingModel === 'per_piece_product' && ($ciDeliveryMode !== 'fob' || $shipping > 0))
                                    <span style="font-size: 7.5pt; color: #64748b;">({{ $ciDeliveryMode === 'fob' ? 'FOB' : ($ciDeliveryMode === 'sea_cargo' ? 'Sea Cargo' : 'Door-to-Door') }}@if($ciCountryCode) — {{ strtoupper($ciCountryCode) }}@endif, per-piece)</span>
                                @elseif($ciDeliveryMode === 'door_to_door' && $ciWeightKg !== null && $ciRatePerKg !== null)
                                    <span style="font-size: 7.5pt; color: #64748b;">({{ rtrim(rtrim(number_format((float)$ciWeightKg, 2, '.', ''), '0'), '.') }} kg @ ${{ number_format((float)$ciRatePerKg, 2) }}/kg)</span>
                                @elseif($ciDeliveryMode === 'fob' && $shipping <= 0)
                                    <span style="font-size: 7.5pt; color: #64748b;">(FOB)</span>
                                @endif
                            </td>
                            @if (($ciPricingModel === 'per_piece_product' && ($ciDeliveryMode !== 'fob' || $shipping > 0)) || $shipping > 0)
                                <td class="totals-line text-right totals-num" style="color: #0f172a;">{{ $currPrefix }}{{ number_format($shipping, 2) }}</td>
                            @elseif($ciDeliveryMode === 'fob')
                                <td class="totals-line text-right totals-num" style="color: #475569; font-weight: bold;">{{ $currPrefix }}0.00 (FOB)</td>
                            @else
                                <td class="totals-line text-right totals-num" style="color: #475569; font-weight: bold;">Excluded</td>
                            @endif
                        </tr>
                        <tr>
                            <td colspan="2"><div class="totals-divider"></div></td>
                        </tr>
                        <tr>
                            <td class="totals-grand" style="color: #0f172a;">TOTAL PAYABLE:</td>
                            <td class="totals-grand text-right totals-grand-num">{{ $currPrefix }}{{ number_format($grandTotal, 2) }} {{ $currency }}</td>
                        </tr>
                        <tr>
                            <td class="totals-line" style="color: #475569; padding-top: 4px;">Amount Paid:</td>
                            <td class="totals-line text-right totals-num" style="color: #0f172a; padding-top: 4px;">{{ $currPrefix }}{{ number_format($paidAmount, 2) }}</td>
                        </tr>
                        {{-- BALANCE DUE ROW: STRICTLY OMITTED WHEN BALANCE IS ZERO --}}
                        @if(($balanceDue ?? 0.0) > 0.0001)
                            <tr>
                                <td class="totals-line" style="font-weight: bold; color: #b91c1c;">Balance Due:</td>
                                <td class="totals-line text-right totals-num" style="font-weight: bold; color: #b91c1c;">{{ $currPrefix }}{{ number_format($balanceDue, 2) }}</td>
                            </tr>
                        @endif
                    </table>
                </div>
            </td>
        </tr>
    </table>

    {{-- CANVAS SCRIPT: FOOTER ON EVERY PAGE --}}
    <script type="text/php">
    if (isset($pdf)) {
        $pdf->page_script(function ($PAGE_NUM, $PAGE_COUNT, $pdf, $fontMetrics) {
            $text = "AYAAN CLOTHING • Commercial Invoice Ref: {{ $invNumber }} • Generated on {{ $generatedDate }} • Page {$PAGE_NUM} of {$PAGE_COUNT}";
            $font = $fontMetrics->getFont("Helvetica Neue, Helvetica, Arial", "normal");
            $pdf->text(39.68, 814.0, $text, $font, 7.8, [0.58, 0.64, 0.72]);
        });
    }
    </script>

</body>
</html>
