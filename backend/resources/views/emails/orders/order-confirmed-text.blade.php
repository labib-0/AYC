AYAAN CLOTHING — ORDER CONFIRMED

Your order is confirmed

Hello {{ $customerName }},

Good news! Your order {{ $order->order_number }} has been confirmed by the AYAAN CLOTHING team.

Thank you for your order. You can view the latest order details and follow any subsequent updates through your customer account.

If you need assistance with shipping arrangements, contact our export team through WhatsApp.

VIEW CONFIRMED ORDER:
{{ $orderUrl }}

--------------------------------------------------
CONFIRMED ORDER & PAYMENT DETAILS
--------------------------------------------------
Order Reference:  {{ $order->order_number }}
Order Total:      {{ $currency }} {{ number_format($totalAmount, 2) }}
Amount Paid:      {{ $currency }} {{ number_format($amountPaid, 2) }}
Balance Due:      {{ $balanceDue <= 0.0001 ? "Paid in Full ({$currency} 0.00)" : "{$currency} " . number_format($balanceDue, 2) }}
Payment Status:   {{ $balanceDue <= 0.0001 ? 'Verified & Paid in Full' : 'Partial Payment Verified' }}
Item Lines:       {{ $itemsCount }} line item(s)
Attached Invoice: {{ $ciFilename }}

--------------------------------------------------
COMMERCIAL INVOICE ATTACHED
--------------------------------------------------
Your official Commercial Invoice ({{ $ciFilename }}) has been generated and attached to this email.

--------------------------------------------------
WHATSAPP EXPORT SUPPORT
--------------------------------------------------
{{ $whatsappDisplay }} ({{ $whatsappUrl }})

Thank you,
AYAAN CLOTHING
Ready-made Garments Manufacturer & Exporter
https://ayaanclothing.com
