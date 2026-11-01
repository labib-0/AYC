@extends('emails.layout')

@section('content')
    <div style="margin-bottom: 20px;">
        <span class="badge badge-rose" style="background-color: #fff1f2; color: #be123c; border: 1px solid #fecdd3; display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 9999px;">
            Payment Review Update &bull; Action Required
        </span>
    </div>

    <h2 class="headline" style="font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">
        Payment Verification Update
    </h2>

    <p class="greeting" style="font-size: 15px; color: #334155; margin: 0 0 16px 0;">
        Hello <strong>{{ $customerName }}</strong>,
    </p>

    <p style="margin: 0 0 14px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        Our accounts team has reviewed the payment proof submitted for order <strong>{{ $order->order_number }}</strong>.
        Unfortunately, we were unable to verify this transaction with the information or documentation provided.
    </p>

    <!-- Review Reason / Details Box -->
    <div class="alert-box alert-rose" style="background-color: #fff1f2; border-left: 4px solid #f43f5e; color: #9f1239; border-radius: 6px; padding: 14px 18px; margin: 20px 0; font-size: 13.5px; line-height: 1.5;">
        <strong style="display: block; margin-bottom: 4px; font-size: 14px;">Verification Note:</strong>
        {{ $rejectionReason }}
    </div>

    <p style="margin: 0 0 14px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        Please double-check your payment receipt or transfer slip. Ensure that the beneficiary bank account number, wire transaction reference, date, and transfer amount match the details on your Proforma Invoice (PI).
    </p>

    <!-- Order Summary Card -->
    <div class="card" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px 20px; margin: 20px 0;">
        <div class="card-title" style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; margin: 0 0 12px 0;">
            Order Information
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
                <td style="padding: 4px 0; font-weight: 500; color: #64748b;">Payment Status:</td>
                <td style="padding: 4px 0; font-weight: 600; color: #e11d48;">Verification Required</td>
            </tr>
        </table>
    </div>

    <p style="margin: 0 0 20px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        You can submit a corrected or updated payment slip directly through your order page using the link below:
    </p>

    <!-- CTA Button -->
    <div class="btn-container" style="text-align: center; margin: 28px 0;">
        <a href="{{ $orderPaymentUrl }}" class="btn" style="display: inline-block; background-color: #0f172a; color: #ffffff !important; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 14px; font-weight: 600; letter-spacing: 0.3px; border-bottom: 2px solid #d97706;">
            Update Payment Proof &rarr;
        </a>
    </div>

    <!-- WhatsApp Support Box -->
    <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; padding: 16px 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0; font-size: 13.5px; font-weight: 600; color: #065f46;">
            Need Export or Billing Assistance?
        </p>
        <p style="margin: 0; font-size: 13.5px; color: #047857; line-height: 1.5;">
            If you need assistance resolving this issue, please connect directly with our export and accounts team on WhatsApp: 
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
