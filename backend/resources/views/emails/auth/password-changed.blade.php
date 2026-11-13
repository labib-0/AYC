@extends('emails.layout')

@section('content')
    <div style="margin-bottom: 20px;">
        <span class="badge badge-amber" style="background-color: #fffbeb; color: #b45309; border: 1px solid #fde68a; display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 9999px;">
            Security Notice
        </span>
    </div>

    <h2 class="headline" style="font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">
        Your Account Password Was Changed
    </h2>

    <p class="greeting" style="font-size: 15px; color: #334155; margin: 0 0 16px 0;">
        Hello <strong>{{ $recipientName }}</strong>,
    </p>

    <p style="margin: 0 0 16px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        The password for your <strong>AYAAN CLOTHING</strong> {{ strtolower($accountType) }} account (<code>{{ $recipientEmail }}</code>) was administratively updated by a Super Administrator on <strong>{{ $timestamp }}</strong>.
    </p>

    @if($passwordChangeRequired)
    <div class="alert-box alert-amber" style="background-color: #fffbeb; border-left: 4px solid #d97706; color: #92400e; border-radius: 6px; padding: 14px 18px; margin: 20px 0; font-size: 13.5px; line-height: 1.5;">
        <strong>Password Change Required:</strong><br>
        For security purposes, you will be required to choose a new, private password the next time you sign in.
    </div>
    @endif

    <div class="btn-container" style="text-align: center; margin: 28px 0;">
        <a href="{{ $loginUrl }}" class="btn" style="display: inline-block; background-color: #0f172a; color: #ffffff !important; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 14px; font-weight: 600; letter-spacing: 0.3px; border-bottom: 2px solid #d97706;">
            Sign In to Your Account &rarr;
        </a>
    </div>

    <div class="card" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 18px 24px; margin: 20px 0;">
        <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 600; color: #334155;">
            Did not request or expect this change?
        </p>
        <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.5;">
            If you did not authorize or expect this password update, please contact your Super Administrator or AYAAN CLOTHING security desk immediately at <a href="mailto:security@ayaanclothing.com" style="color: #d97706; text-decoration: underline;">security@ayaanclothing.com</a>.
        </p>
    </div>

    <div style="border-top: 1px solid #e2e8f0; padding-top: 18px; margin-top: 24px;">
        <p style="margin: 0; font-size: 13px; color: #0f172a;">
            Thank you,<br>
            <strong>AYAAN CLOTHING Security Operations</strong>
        </p>
    </div>
@endsection

