@extends('emails.layout')

@section('content')
    <div style="margin-bottom: 20px;">
        <span class="badge badge-indigo" style="background-color: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe; display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 9999px;">
            New Administrator Account
        </span>
    </div>

    <h2 class="headline" style="font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">
        Welcome to AYAAN CLOTHING Administration
    </h2>

    <p class="greeting" style="font-size: 15px; color: #334155; margin: 0 0 16px 0;">
        Hello <strong>{{ $recipientName }}</strong>,
    </p>

    <p style="margin: 0 0 16px 0; color: #334155; font-size: 14.5px; line-height: 1.6;">
        An administrative account has been provisioned for you on the <strong>AYAAN CLOTHING</strong> management portal. Please activate your account and set your secure password to complete onboarding.
    </p>

    <div class="card" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 18px 24px; margin: 20px 0;">
        <div class="card-title" style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; margin-bottom: 10px;">
            Account Credentials Summary
        </div>
        <div class="info-row" style="margin-bottom: 8px; font-size: 13.5px;">
            <span class="info-label" style="color: #64748b; font-weight: 500; display: inline-block; width: 140px;">Registered Email:</span>
            <span class="info-value" style="color: #0f172a; font-weight: 600; font-family: monospace;">{{ $recipientEmail }}</span>
        </div>
        <div class="info-row" style="margin-bottom: 8px; font-size: 13.5px;">
            <span class="info-label" style="color: #64748b; font-weight: 500; display: inline-block; width: 140px;">Access Level:</span>
            <span class="info-value" style="color: #0f172a; font-weight: 600;">{{ $accessLevel }}</span>
        </div>
        @if(!empty($assignedRoles))
        <div class="info-row" style="margin-bottom: 8px; font-size: 13.5px;">
            <span class="info-label" style="color: #64748b; font-weight: 500; display: inline-block; width: 140px;">Assigned Roles:</span>
            <span class="info-value" style="color: #0f172a; font-weight: 600;">{{ implode(', ', $assignedRoles) }}</span>
        </div>
        @endif
        <div class="info-row" style="margin-bottom: 0; font-size: 13.5px;">
            <span class="info-label" style="color: #64748b; font-weight: 500; display: inline-block; width: 140px;">Admin Portal URL:</span>
            <span class="info-value" style="color: #0f172a; font-weight: 600;"><a href="{{ $adminPortalUrl }}" style="color: #d97706; text-decoration: underline;">{{ $adminPortalUrl }}</a></span>
        </div>
    </div>

    <div class="btn-container" style="text-align: center; margin: 28px 0;">
        <a href="{{ $setupUrl }}" class="btn" style="display: inline-block; background-color: #0f172a; color: #ffffff !important; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 14px; font-weight: 600; letter-spacing: 0.3px; border-bottom: 2px solid #d97706;">
            Complete Account Setup &rarr;
        </a>
    </div>

    <div class="alert-box alert-amber" style="background-color: #fffbeb; border-left: 4px solid #d97706; color: #92400e; border-radius: 6px; padding: 14px 18px; margin: 24px 0; font-size: 13px; line-height: 1.5;">
        <strong>Important Security Notice:</strong><br>
        This single-use setup link will expire in <strong>{{ $expiresInMinutes }} minutes</strong>. Never share your administrative login credentials with anyone. AYAAN CLOTHING system administrators will never ask for your password.
    </div>

    <p style="margin: 0 0 8px 0; font-size: 12px; color: #64748b; word-break: break-all; line-height: 1.5;">
        Having trouble with the button? Copy and paste this URL into your browser:<br>
        <a href="{{ $setupUrl }}" style="color: #d97706; text-decoration: underline;">{{ $setupUrl }}</a>
    </p>

    <div style="border-top: 1px solid #e2e8f0; padding-top: 18px; margin-top: 24px;">
        <p style="margin: 0 0 10px 0; font-size: 12.5px; color: #64748b;">
            If this invitation has expired, or if you did not expect an administrative account to be created, please contact your Super Administrator.
        </p>
        <p style="margin: 0; font-size: 13px; color: #0f172a;">
            Thank you,<br>
            <strong>AYAAN CLOTHING Security Operations</strong>
        </p>
    </div>
@endsection

