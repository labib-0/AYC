@extends('emails.layout')

@section('content')
    <div style="margin-bottom: 20px;">
        <span class="badge badge-green" style="background-color: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 9999px;">
            Order Confirmed &bull; Payment Verified
        </span>
    </div>

    <h2 class="headline" style="font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">
        Your order is confirmed
    </h2>

    <p class="greeting" style="font-size: 15px; color: #334155; margin: 0 0 16px 0;">
        Hello <strong>{{ $customerName }}</strong>,
    </p>

    <p style="margin: 0 0 14px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        Good news! Your order <strong>{{ $order->order_number }}</strong> has been confirmed by the AYAAN CLOTHING team.
    </p>

    <p style="margin: 0 0 14px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        Thank you for your order. You can view the latest order details and follow any subsequent updates through your customer account.
    </p>

    <p style="margin: 0 0 20px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        If you need assistance with shipping arrangements, contact our export team through WhatsApp.
    </p>

    <!-- Confirmed Order Summary -->
    <div class="card" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px 20px; margin: 20px 0;">
        <div class="card-title" style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; margin: 0 0 12px 0;">
            Confirmed Order & Payment Details
        </div>
        <table width="100%" cellpadding="0" cellspacing="0" style="font-size: 13.5px; color: #0f172a;">
            <tr>
                <td style="padding: 4px 0; font-weight: 500; color: #64748b; width: 160px;">Order Reference:</td>
                <td style="padding: 4px 0; font-weight: 700; color: #0f172a;">{{ $order->order_number }}</td>
            </tr>
            <tr>
                <td style="padding: 4px 0; font-weight: 500; color: #64748b;">Order Total:</td>
                <td style="padding: 4px 0; font-weight: 700; color: #0f172a;">{{ $currency }} {{ number_format($totalAmount, 2) }}</td>
            </tr>
            <tr>
                <td style="padding: 4px 0; font-weight: 500; color: #64748b;">Amount Paid:</td>
                <td style="padding: 4px 0; font-weight: 700; color: #059669;">{{ $currency }} {{ number_format($amountPaid, 2) }}</td>
            </tr>
            <tr>
                <td style="padding: 4px 0; font-weight: 500; color: #64748b;">Balance Due:</td>
                <td style="padding: 4px 0; font-weight: 700; color: {{ $balanceDue <= 0.0001 ? '#059669' : '#d97706' }};">
                    @if($balanceDue <= 0.0001)
                        Paid in Full ({{ $currency }} 0.00)
                    @else
                        {{ $currency }} {{ number_format($balanceDue, 2) }}
                    @endif
                </td>
            </tr>
            <tr>
                <td style="padding: 4px 0; font-weight: 500; color: #64748b;">Payment Status:</td>
                <td style="padding: 4px 0; font-weight: 600; color: #059669;">
                    {{ $balanceDue <= 0.0001 ? 'Verified & Paid in Full' : 'Partial Payment Verified' }}
                </td>
            </tr>
            @if(!empty($itemsCount))
            <tr>
                <td style="padding: 4px 0; font-weight: 500; color: #64748b;">Item Lines:</td>
                <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">{{ $itemsCount }} line item(s)</td>
            </tr>
            @endif
            @if(!empty($ciFilename))
            <tr>
                <td style="padding: 4px 0; font-weight: 500; color: #64748b;">Attached Invoice:</td>
                <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">{{ $ciFilename }}</td>
            </tr>
            @endif
        </table>
    </div>

    <!-- Commercial Invoice Attached Box -->
    <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 14px 18px; margin: 20px 0;">
        <p style="margin: 0 0 6px 0; font-size: 13.5px; font-weight: 700; color: #166534;">
            Commercial Invoice Attached (PDF)
        </p>
        <p style="margin: 0; font-size: 13px; color: #15803d; line-height: 1.5;">
            Your official Commercial Invoice (<strong>{{ $ciFilename }}</strong>) is attached to this email for customs clearance, banking, and accounting records.
        </p>
    </div>

    <!-- CTA Button -->
    <div class="btn-container" style="text-align: center; margin: 28px 0;">
        <a href="{{ $orderUrl }}" class="btn" style="display: inline-block; background-color: #0f172a; color: #ffffff !important; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 14px; font-weight: 600; letter-spacing: 0.3px; border-bottom: 2px solid #d97706;">
            View Confirmed Order &rarr;
        </a>
    </div>

    <!-- WhatsApp Support Box -->
    <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; padding: 16px 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0; font-size: 13.5px; font-weight: 600; color: #065f46;">
            Export & Shipping Assistance
        </p>
        <p style="margin: 0; font-size: 13.5px; color: #047857; line-height: 1.5;">
            If you need assistance with shipping arrangements or documentation, contact our export team through WhatsApp: 
            <a href="{{ $whatsappUrl }}" style="font-weight: 700; color: #047857; text-decoration: underline;" target="_blank" rel="noopener noreferrer">
                {{ $whatsappDisplay }}
            </a>
        </p>
    </div>

    <div style="margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 20px;">
        <p style="margin: 0 0 4px 0; font-size: 14px; font-weight: 600; color: #0f172a;">
            Thank you,
        </p>
        <p style="margin: 0; font-size: 13.5px; color: #64748b;">
            <strong>AYAAN CLOTHING</strong><br>
            Ready-made Garments Manufacturer & Exporter
        </p>
    </div>
@endsection
