AYAAN CLOTHING — PAYMENT REVIEW UPDATE

Payment Verification Update

Hello {{ $customerName }},

Our accounts team has reviewed the payment proof submitted for order {{ $order->order_number }}.
Unfortunately, we were unable to verify this transaction with the information or documentation provided.

--------------------------------------------------
VERIFICATION NOTE
--------------------------------------------------
{{ $rejectionReason }}

Please double-check your payment receipt or transfer slip. Ensure that the beneficiary bank account number, wire transaction reference, date, and transfer amount match the details on your Proforma Invoice (PI).

--------------------------------------------------
ORDER INFORMATION
--------------------------------------------------
Order Reference: {{ $order->order_number }}
Order Total:     {{ $currency }} {{ number_format($totalAmount, 2) }}
Payment Status:  Verification Required

--------------------------------------------------
SUBMIT UPDATED PAYMENT PROOF
--------------------------------------------------
{{ $orderPaymentUrl }}

--------------------------------------------------
WHATSAPP EXPORT & BILLING SUPPORT
--------------------------------------------------
{{ $whatsappDisplay }} ({{ $whatsappUrl }})

Thank you,
AYAAN CLOTHING
Ready-made Garments Manufacturer & Exporter
https://ayaanclothing.com
