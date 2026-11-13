@extends('emails.layout')

@section('content')
    <div style="margin-bottom: 20px;">
        <span class="badge badge-amber" style="background-color: #fffbeb; color: #b45309; border: 1px solid #fde68a; display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 9999px;">
            Password Reset Request
        </span>
    </div>

    <h2 class="headline" style="font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">
        Reset Your Account Password
    </h2>

    <p class="greeting" style="font-size: 15px; color: #334155; margin: 0 0 16px 0;">
        Hello <strong>{{ $recipientName }}</strong>,
    </p>

    <p style="margin: 0 0 16px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        A password reset request was initiated for your <strong>AYAAN CLOTHING</strong> {{ strtolower($accountType) }} account (<code>{{ $recipientEmail }}</code>) by a Super Administrator.
    </p>

    <div class="btn-container" style="text-align: center; margin: 28px 0;">
        <a href="{{ $resetUrl }}" class="btn" style="display: inline-block; background-color: #0f172a; color: #ffffff !important; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 14px; font-weight: 600; letter-spacing: 0.3px; border-bottom: 2px solid #d97706;">
            Reset Password &rarr;
        </a>
    </div>

    <div class="card" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 18px 24px; margin: 24px 0;">
        <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 600; color: #334155;">
            Important Security Notice:
        </p>
        <p style="margin: 0 0 8px 0; font-size: 13px; color: #475569; line-height: 1.5;">
            This single-use password reset link will expire in <strong>{{ $expiresInMinutes }} minutes</strong>. Once used, it cannot be reused.
        </p>
        <p style="margin: 0; font-size: 12px; color: #64748b; word-break: break-all; line-height: 1.5;">
            Having trouble clicking the button? Copy and paste this URL into your browser:<br>
            <a href="{{ $resetUrl }}" style="color: #d97706; text-decoration: underline;">{{ $resetUrl }}</a>
        </p>
    </div>

    <div style="border-top: 1px solid #e2e8f0; padding-top: 18px; margin-top: 24px;">
        <p style="margin: 0 0 10px 0; font-size: 12.5px; color: #64748b;">
            If you did not request or expect this password reset, please contact your Super Administrator immediately.
        </p>
        <p style="margin: 0; font-size: 13px; color: #0f172a;">
            Thank you,<br>
            <strong>AYAAN CLOTHING Security Operations</strong>
        </p>
    </div>
@endsection

