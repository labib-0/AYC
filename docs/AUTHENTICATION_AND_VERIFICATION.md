# AYAAN CLOTHING (AYC) — Authentication & Email Verification

**Document Purpose**: Definitive technical specification for the customer authentication lifecycle, Laravel Sanctum token management, cryptographic email verification challenges, cross-browser challenge recovery, and the mandatory verified-only checkout security gate.
**Audience**: Security Engineers, Backend Developers, Frontend Developers, QA Automation Engineers, Compliance Auditors.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Release on Hostinger VPS `srv2010990` (`200.97.169.230`) using Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Authentication Lifecycle Overview

The platform uses **Laravel Sanctum** token-based authentication on Laravel 13 running on PHP 8.4-FPM. Users are partitioned into two strictly separated roles:
* **`customer`**: International wholesale buyers and RFQ negotiators. Allowed to browse catalog, manage wishlists, submit RFQs, and—once verified—place commercial orders.
* **`admin`**: Factory operators, sales merchandisers, warehouse staff, and system administrators. Granted granular administrative permissions; strictly prohibited from using customer storefront checkout.

```mermaid
sequenceDiagram
    autonumber
    actor User as Buyer (Customer)
    participant UI as Next.js Storefront
    participant API as Laravel API (AuthController)
    participant VerifySvc as EmailVerificationService
    participant DB as PostgreSQL 16 (users / email_verification_tokens)
    participant Mail as Transactional Mail (SMTP)

    User->>UI: Submits Registration Form (Name, Email, Password)
    UI->>API: POST /api/v1/auth/register
    API->>DB: Create User (role: customer, status: active, email_verified_at: null)
    API->>VerifySvc: createChallenge($user)
    VerifySvc->>VerifySvc: Generate 256-bit cryptosecure secret & compute SHA-256 hash
    VerifySvc->>DB: Insert token record (token_hash, expires_at: now + 60m)
    VerifySvc->>Mail: Dispatch CustomerVerifyEmailNotification
    API-->>UI: HTTP 201 Created (requires_verification: true)
    UI-->>User: Immediate redirect to /auth/verify-email?pending=1

    Note over User, Mail: Buyer receives branded verification email
    User->>UI: Clicks signed verification link in email (/auth/verify-email?id=...&token=...&signature=...)
    UI->>API: GET /api/v1/auth/email/verify/{id}/{token}?expires=...&signature=...
    API->>VerifySvc: verify($request, $id, $token)
    VerifySvc->>DB: Query token by SHA-256 hash & active unexpired scope
    VerifySvc->>DB: Update user: email_verified_at = now()
    VerifySvc->>DB: Mark token: used_at = now() (Replay Prevention)
    API-->>UI: HTTP 200 OK (verified: true)
    UI-->>User: Verification Success! Checkout is now unlocked.
```

---

## 2. The Mandatory Verified-Only Ordering Invariant

### Core Business Rule
> **No customer can place an order until they have verified their email address through AYAAN CLOTHING's own email verification challenge, regardless of how they created their account.**

This rule applies universally and without exception to:
1. Standard email and password registrations.
2. Google OAuth / Socialite registrations.
3. Pre-existing customer accounts that remain unverified.

**External OAuth Verification Does NOT Bypass AYC Verification**: Google Sign-In success alone does NOT verify an AYC account. Even if Google reports that the user's Gmail is verified, the user must click AYAAN CLOTHING's own email verification link before their account is permitted to place orders.

---

## 3. Defense-in-Depth Enforcement Points

Verification is enforced across multiple software layers so that no API bypass is possible:

### Layer 1: Route Middleware (`verified`)
Defined in `backend/bootstrap/app.php` and implemented in `App\Http\Middleware\EnsureEmailIsVerified`:
```php
public function handle(Request $request, Closure $next): Response
{
    $user = $request->user();
    if ($user && ! $user->hasVerifiedEmail()) {
        if ($request->expectsJson() || $request->is('api/*')) {
            return response()->json([
                'success' => false,
                'error_code' => 'EMAIL_VERIFICATION_REQUIRED',
                'message' => 'Email verification is required before placing an order. Please verify your email address through the link sent to your inbox, or request a new verification link.',
                'email' => $user->email,
            ], 403);
        }
        return redirect()->away(config('app.frontend_url') . '/auth/verify-email?status=unverified');
    }
    return $next($request);
}
```

### Layer 2: Controller Checks (`OrderController::store` & `calculateCheckout`)
Even within controller logic, an explicit guard verifies the customer's verification timestamp:
```php
if (! $user->hasVerifiedEmail()) {
    return response()->json([
        'success' => false,
        'error_code' => 'EMAIL_VERIFICATION_REQUIRED',
        'message' => 'Email verification is required before placing an order. Please verify your email address through the link sent to your inbox, or request a new verification link.',
        'email' => $user->email,
    ], 403);
}
```

### Layer 3: Frontend Checkout Modal Guard (`CheckoutModal.tsx`)
- Before submitting an order, the frontend checks `user.email_verified_at`.
- If an unverified user reaches checkout, their cart, quantities, and consignee details are 100% preserved.
- The modal displays an informative verification banner and a non-dispatching **"Check Verification Status"** action.
- **Resend Removal from Checkout**: The checkout modal NEVER automatically sends or resends a verification email. Historical buttons such as `VERIFY EMAIL TO PLACE ORDER (RESEND LINK)` have been completely removed. Customers are directed to the dedicated verification screen (`/auth/verify-email`) if they require a fresh email dispatch.

---

## 4. Cryptographic Challenge Architecture

Token generation and verification are encapsulated in [`EmailVerificationService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Auth/EmailVerificationService.php):

### A. Token Generation & Storage
1. **Raw Secret**: Generated using `bin2hex(random_bytes(32))` (256-bit cryptosecure entropy).
2. **Hash-at-Rest**: The raw secret is **never stored in the database**. Only its SHA-256 hash is persisted in `email_verification_tokens.token_hash`.
3. **Challenge Expiration**: Configured via `auth.verification.expire` (default: **60 minutes**).
4. **Replay Prevention**: Upon successful verification, `used_at` is immediately timestamped. Used tokens can never be reused.
5. **Challenge Invalidation**: When a user requests a new verification email, all previously pending unused challenges for that user are marked `used_at = now()`, immediately invalidating old links.

### B. Same-Browser Binding (Optional Hardening)
- Controlled by configuration `auth.verification.same_browser_required` (default: `false` for enterprise international buyer convenience).
- When enabled, a secure HTTP-only cookie (`ayc_reg_binding`) is set during registration, and its SHA-256 hash is bound to the token challenge to ensure the email is verified from the exact same browser session.

### C. Cross-Browser Challenge Recovery (`verify-with-credentials`)
- If a customer opens their verification link in a different browser or device when browser binding is active, the API returns status `different_browser` (HTTP 403).
- The landing page (`/auth/verify-email`) displays a password challenge, prompting the buyer to enter their account credentials.
- The frontend submits:
  `POST /api/v1/auth/email/verify-with-credentials` (`{ id, token, password }`).
- Upon validating the account password and unexpired token hash, the account is verified successfully without requiring the original browser cookie.

---

## 5. Token Resend & Throttling Controls

To eliminate duplicate verification emails, prevent email spamming, and protect SMTP delivery quotas:
- **Centralized Location**: Verification email resending is centralized exclusively on the dedicated verification-pending screen (`/auth/verify-email`).
- **Endpoint**: `POST /api/v1/auth/email/verification-notification`
- **Route Rate Limit**: `throttle:verification-resend` configured at `Limit::perMinute(1)` in `AppServiceProvider`.
- **Authoritative Server-Side Cooldown**: `EmailVerificationController::resend()` inspects `email_verification_tokens` for tokens created within the last 60 seconds (`created_at >= now()->subSeconds(60)`). If a token was generated within 60 seconds (at registration or previous resend), it immediately rejects with HTTP 429 and `VERIFICATION_RESEND_COOLDOWN` containing `seconds_remaining`.
- **Already-Verified Suppression**: If an account is already verified, `resend()` returns HTTP 200 with `already_verified: true` and dispatches zero emails.
- **Frontend Usability Cooldown**: The verification page displays a 60-second visual countdown disabling the resend control and showing `Resend in {seconds}s`.
- **Verification Status Query**: `GET /api/v1/auth/email/verification-status` allows checking verification status without dispatching any email.

---

## 6. Failure Modes & Error Codes

| Scenario | HTTP Status | Response Payload | User Remediation |
| :--- | :---: | :--- | :--- |
| **Unverified user attempts checkout** | `403` | `{"error_code": "EMAIL_VERIFICATION_REQUIRED", ...}` | User is prompted to check inbox or navigate to `/auth/verify-email`. |
| **Resend inside 60s cooldown** | `429` | `{"error_code": "VERIFICATION_RESEND_COOLDOWN", "seconds_remaining": 45}` | Wait for visual countdown to expire before requesting again. |
| **Resend for verified account** | `200` | `{"data": {"already_verified": true}}` | Account is already verified; user proceeds to checkout or dashboard. |
| **Expired token link clicked (>60m)** | `403` | `{"message": "The verification link is invalid or has expired."}` | Landing page prompts user to enter email for a fresh verification link. |
| **Already-used token link clicked** | `200` | `{"data": {"already_verified": true}}` | User is directed to continue shopping or checkout. |
| **Tampered / invalid signature** | `403` | `{"message": "The verification link is invalid or has expired."}` | Link was corrupted; user requests a new link on `/auth/verify-email`. |

---

## 7. Cross-Reference Index

- **OAuth Authentication**: [docs/GOOGLE_OAUTH.md](GOOGLE_OAUTH.md)
- **Checkout Pipeline**: [docs/ORDERS_AND_CHECKOUT.md](ORDERS_AND_CHECKOUT.md)
- **Security Boundaries**: [docs/SECURITY.md](SECURITY.md)
- **Database Architecture**: [docs/DATABASE.md](DATABASE.md)
