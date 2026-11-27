AYAAN CLOTHING — ORDER PLACED & PAYMENT PENDING

Your order has been placed

Hello {{ $customerName }},

Thank you for placing your order with AYAAN CLOTHING.

Your order {{ $order->order_number }} has been placed and is currently awaiting payment.

Please review the attached Proforma Invoice (PI) and Offer Sheet document(s), then follow the payment instructions provided in your PI or your account's order/payment page.

After making payment, open your order to submit the required payment details. You may also upload payment proof to help our team verify your payment.

If you need help with payment or shipping arrangements, contact our export team through WhatsApp.

VIEW ORDER & SUBMIT PAYMENT:
{{ $orderPaymentUrl }}

--------------------------------------------------
COMMERCIAL ATTACHMENTS SUMMARY
--------------------------------------------------
Proforma Invoice: {{ $piFilename }}
Offer Sheet:      {{ $offerFilename }}

--------------------------------------------------
ORDER FINANCIAL SUMMARY
--------------------------------------------------
Merchandise Subtotal: {{ $currency }} {{ number_format($order->subtotal, 2) }}
@if((float)($order->discount_amount ?? 0) > 0)
Coupon Discount {{ $order->coupon_code ? "({$order->coupon_code})" : "" }}: -{{ $currency }} {{ number_format($order->discount_amount, 2) }}
Net Merchandise Total: {{ $currency }} {{ number_format(max(0, $order->subtotal - $order->discount_amount), 2) }}
@endif
@php
    $shipMethodSuffixText = '';
    $isFobModeText = strtolower((string) ($order->shipping_delivery_mode ?? '')) === 'fob';
    $isFobDiscussText = $isFobModeText && !(bool) ($order->shipping_included_in_payable ?? false) && (float) ($order->shipping_cost ?? 0) <= 0;
    if ($isFobDiscussText) {
        $shipCountryText = $order->shipping_country_code ? ' - ' . strtoupper($order->shipping_country_code) : '';
        $shipMethodSuffixText = ' (FOB' . $shipCountryText . ')';
    } elseif ($order->shipping_pricing_model === 'per_piece_product') {
        $shipModeLowerText = strtolower((string) ($order->shipping_delivery_mode ?? ''));
        $shipMethodLabelText = $isFobModeText ? 'FOB' : ($shipModeLowerText === 'sea_cargo' ? 'Sea Cargo' : 'Door-to-Door');
        $shipCountryText = $order->shipping_country_code ? ' - ' . strtoupper($order->shipping_country_code) : '';
        $shipMethodSuffixText = ' (' . $shipMethodLabelText . $shipCountryText . ')';
    }
@endphp
Shipping & Delivery{{ $shipMethodSuffixText }}: @if($isFobDiscussText)Buyer Arranged Freight ($0.00 Excluded)@elseif($order->shipping_pricing_model === 'per_piece_product' || (float)($order->shipping_cost ?? 0) > 0){{ $currency }} {{ number_format($order->shipping_cost ?? 0, 2) }}@else Excluded (Arranged via WhatsApp / Email)@endif
@if((float)($order->tax_amount ?? 0) > 0)
@if($order->tax_rate !== null && (float)$order->tax_rate > 0)Tax ({{ number_format((float)$order->tax_rate, 2) }}%):@else Tax:@endif {{ $currency }} {{ number_format($order->tax_amount, 2) }}
@endif
@if((float)($order->other_charges ?? 0) > 0)
Other Logistics Charges: {{ $currency }} {{ number_format($order->other_charges, 2) }}
@endif
Total Payable Amount: {{ $currency }} {{ number_format($order->total_amount, 2) }}

--------------------------------------------------
BANK WIRE REMITTANCE INSTRUCTIONS ({{ $currency }})
--------------------------------------------------
Beneficiary:    {{ $bankDetails['beneficiary_name'] ?? ($bankDetails['account_title'] ?? 'M/S AYAAN CLOTHING') }}
Bank Name:      {{ $bankDetails['bank_name'] ?? 'Pubali Bank Limited' }}
@if(!empty($bankDetails['branch_name']))
Branch:         {{ $bankDetails['branch_name'] }}
@endif
Account No:     {{ $bankDetails['account_number'] ?? '1788-901-044316' }}
@if(!empty($bankDetails['swift_code']))
SWIFT / BIC:    {{ $bankDetails['swift_code'] }}
@endif
@if(!empty($bankDetails['routing_number']))
Routing No:     {{ $bankDetails['routing_number'] }}
@endif
Remittance Ref: {{ $order->order_number }}

--------------------------------------------------
WHATSAPP EXPORT SUPPORT
--------------------------------------------------
{{ $whatsappDisplay }} ({{ $whatsappUrl }})

Thank you,
AYAAN CLOTHING
Ready-made Garments Manufacturer & Exporter
https://ayaanclothing.com
