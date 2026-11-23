# AYAAN CLOTHING (AYC) — CUSTOMER LOGIN & REGISTRATION UI SIMPLIFICATION REPORT
## MINIMAL AUTHENTICATION DESIGN, BLURRED BACKGROUND & NON-INTERACTIVE HEADER

**Document Type:** Production Engineering & Verification Report  
**Authoritative Status:** Active Production Architectural Directive  
**Target Repository:** `ayaanclproject26-max/ayaan`  
**Production Domain:** `https://ayaanclothing.com`  
**Production Hostinger VPS:** `200.97.169.230`  
**Active Release:** `release_20261123_194855_9a36200`  
**Git Commit SHA:** [`9a36200`](https://github.com/ayaanclproject26-max/ayaan/commit/9a36200)  
**Technology Stack:** Next.js 16.3.2 (Turbopack, App Router, React 19), Laravel 13.x (PHP 8.4), PostgreSQL 16, Tailwind CSS v4, Redis 7.x  

---

## 1. Executive Summary & Objectives

The AYAAN CLOTHING customer authentication interface has been completely redesigned into a clean, minimal, distraction-free authentication experience based on authoritative production UX requirements.

### Core Objectives Delivered:
1. **Customer Login Page Simplification (`src/app/login/page.tsx`)**:
   - **Header & Branding**: Centered official brand wordmark (`BrandName` with `#EA580C` orange accent initials).
   - **Concise Title**: Replaced verbose "Welcome Back" heading with clean, authoritative "Login".
   - **Removed Marketing Subtitle**: Completely eliminated promotional descriptions ("Sign in to access your orders, track purchases, and manage your profile.") and redundant text.
   - **One-Click Google Authentication**: Prominent "Continue with Google" OAuth button.
   - **Minimal Divider**: Clean horizontal hairline divider with centered "Or".
   - **Streamlined Inputs**: "Email or phone number" input, "Password" input with visibility toggle (Eye/EyeOff), and "Forgot Password?" recovery link.
   - **Prominent Orange Call-to-Action**: High-visibility `bg-amber-600 hover:bg-amber-700` "Sign In" button.
   - **Bottom Navigation**: Minimal text "Don't have an account? Create Account" preserving query parameters.
   - **Safe Dismissal**: Dedicated Close button (X) and backdrop click listener safely navigating back or returning to the previous page/cart.
2. **Customer Registration Page Simplification (`src/app/signup/page.tsx` & `src/app/register/page.tsx`)**:
   - **Header & Subtitle**: Centered `BrandName`, "Create Account" heading, and exact onboarding subtitle: *"Join AYAAN CLOTHING to track orders, manage purchases, and enjoy fast checkout."*
   - **Required Fields**: Full Name, Email Address, and Password with visibility toggle.
   - **Security Guarantee**: ShieldCheck icon with *"Secure encryption & privacy guarantee"*.
   - **Prominent Orange Call-to-Action**: `bg-amber-600 hover:bg-amber-700` "Create Account" button.
   - **Bottom Navigation**: Minimal text "Already have an account? Sign In".
   - **Complete Elimination of Admin Portal Link**: Strictly removed the *"Administrator? Admin Portal"* link and the *"Admin Sign In"* option from the customer registration conflict notice. Admin routes (`/ayc/*`) remain completely isolated.
3. **Blurred Background & Non-Interactive Header (`src/components/layout/StorefrontShell.tsx`)**:
   - When on `/login`, `/signup`, `/register`, or `/forgot-password`, the storefront background is rendered with a 6px blur (`backdrop-blur-[6px]` and `blur-[6px] opacity-40`) and a dimming overlay (`bg-black/60`).
   - The Storefront Header, search bars, shopping cart buttons, navigation links, and Footer are completely non-interactive (`pointer-events-none select-none`), inaccessible to keyboard navigation (`inert={true}`), and hidden from assistive technology (`aria-hidden="true"`).
   - Clicking the Close button (X), clicking the dim backdrop outside the card, or pressing `Escape` immediately closes the authentication view and restores full interactivity to the storefront.
4. **Guest-First Checkout Compatibility**:
   - Preserved guest-first checkout state. When opened from `/cart?openCheckout=true`, closing or completing authentication safely returns the customer to `/cart?openCheckout=true` with all draft details restored.

---

## 2. Architectural Flow & Interaction Architecture

```mermaid
flowchart TD
    Storefront[Storefront Pages / Cart / Header] -->|User clicks Login or Create Account| AuthOverlay[Full-Viewport Overlay: bg-black/60 backdrop-blur-6px]
    
    subgraph Background [Storefront Shell Underneath]
        Header[Storefront Header & Cart] -->|inert=true aria-hidden=true pointer-events-none| BlurredHeader[Blurred 6px & Dimmed 40% Opacity]
        Footer[Storefront Footer] -->|inert=true aria-hidden=true pointer-events-none| BlurredFooter[Blurred 6px & Dimmed 40% Opacity]
    end
    
    subgraph MinimalAuthCard [Crisp Centered Modal Card]
        Brand[BrandName AYAAN CLOTHING]
        CloseBtn[Close Button X]
        Heading[Login OR Create Account]
        GoogleAuth[Continue with Google]
        Divider[Or]
        FormFields[Inputs: Email/Phone, Password, Name]
        ActionBtn[Orange Sign In / Create Account Button]
        SwitchLink[Don't have an account? Create Account / Already have an account? Sign In]
    end

    AuthOverlay --> MinimalAuthCard
    CloseBtn -->|Click X or Backdrop or Press Escape| RestoreStorefront[Restores Previous Page / Cart Draft / Home]
    ActionBtn -->|Success| Redirect[Redirects to Intended Target or /dashboard]
```

---

## 3. Modified Files & Component Breakdown

| File | Type | Summary of Changes |
| :--- | :--- | :--- |
| `src/app/login/page.tsx` | Page | Redesigned into minimal modal card. Replaced "Welcome Back" with simple "Login". Removed promotional subtitle. Added (X) close button, backdrop click handler, Escape key listener, and body scroll lock. Streamlined Google OAuth button, minimal "Or" divider, email or phone input, password visibility toggle, forgot password link, orange Sign In button, and "Don't have an account? Create Account" bottom switch. |
| `src/app/signup/page.tsx` | Page | Implemented exact "Create Account" heading and subtitle: *"Join AYAAN CLOTHING to track orders, manage purchases, and enjoy fast checkout."* Added (X) close button, backdrop click handler, Escape listener, and body scroll lock. **Completely eliminated "Administrator? Admin Portal" link** and "Admin Sign In" conflict link. Added security guarantee badge and orange "Create Account" button. |
| `src/app/register/page.tsx` | Page | Re-exports `SignUpPage`, ensuring 100% feature and visual parity. |
| `src/app/forgot-password/page.tsx` | Page | Wrapped with matching 6px backdrop blur overlay, added (X) close button, and completely removed "Admin Portal" / "Admin Sign In" links. |
| `src/components/layout/StorefrontShell.tsx` | Layout | Detected `isAuthPage`. Wrapped `<Header />` and `<Footer />` in containers with `pointer-events-none select-none blur-[6px] opacity-40`, `inert={true}`, and `aria-hidden="true"` during customer authentication. |
| `src/components/auth/AuthModal.tsx` | Component | Aligned modal headings to "Login" / "Create Account", added matching 6px backdrop blur, minimal "Or" divider, and removed admin links. |
| `tests/customer-minimal-auth-ui.test.ts` | Test Suite | 10 comprehensive unit tests covering DOM elements, heading text, removal of "Welcome Back", absence of "Admin Portal", close button handlers, and header inertness. |
| `scripts/browser-customer-auth-acceptance.mjs` | Acceptance | Puppeteer browser automation verifying desktop (1280x800) and mobile (390x844) viewports across 7 scenarios. |

---

## 4. Verification Evidence & Browser Acceptance Screenshots

All scenarios were verified in headless Chrome across desktop and mobile viewports, saving screenshots to `docs/screenshots/customer-auth/` and the artifact directory.

````carousel
![01 Customer Login Desktop](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/01_customer_login_desktop.png)
<!-- slide -->
![02 Customer Login Mobile](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/02_customer_login_mobile.png)
<!-- slide -->
![03 Customer Create Account Desktop](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/03_customer_signup_desktop.png)
<!-- slide -->
![04 Customer Create Account Mobile](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/04_customer_signup_mobile.png)
<!-- slide -->
![05 Customer Register Desktop](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/05_customer_register_desktop.png)
<!-- slide -->
![06 Customer Login Guest Return](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/06_customer_login_guest_return.png)
<!-- slide -->
![07 Storefront Restored After Close](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/07_storefront_restored_after_close.png)
<!-- slide -->
![08 Customer Forgot Password Desktop](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/08_customer_forgot_password_desktop.png)
````

### Detailed Screenshot Manifest

| Screenshot | Resolution | Key Verified Attributes |
| :--- | :--- | :--- |
| [`01_customer_login_desktop.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/01_customer_login_desktop.png) | 1280x800 | Simple "Login" heading, BrandName at top, Continue with Google button, minimal "Or" divider, Email or phone input, Password with toggle, Forgot Password link, orange Sign In button, "Don't have an account? Create Account", Close button (X), non-interactive blurred header. |
| [`02_customer_login_mobile.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/02_customer_login_mobile.png) | 390x844 | Responsive mobile layout on iPhone 14, touch-friendly inputs, visible close button, no horizontal overflow. |
| [`03_customer_signup_desktop.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/03_customer_signup_desktop.png) | 1280x800 | "Create Account" heading, exact onboarding subtitle, Full Name, Email, Password, Security Guarantee badge, orange button, "Already have an account? Sign In", **strictly zero "Admin Portal" link**. |
| [`04_customer_signup_mobile.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/04_customer_signup_mobile.png) | 390x844 | Responsive mobile registration layout with touch-friendly fields and visible close button. |
| [`05_customer_register_desktop.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/05_customer_register_desktop.png) | 1280x800 | Route `/register` re-exports `SignUpPage` with identical minimal design. |
| [`06_customer_login_guest_return.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/06_customer_login_guest_return.png) | 1280x800 | Login page loaded with `returnUrl=/cart?openCheckout=true`. |
| [`07_storefront_restored_after_close.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/07_storefront_restored_after_close.png) | 1280x800 | Clicking close button (X) safely restores user to `/cart?openCheckout=true` with full header interactivity restored. |
| [`08_customer_forgot_password_desktop.png`](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/08_customer_forgot_password_desktop.png) | 1280x800 | Customer forgot password page with 6px blurred backdrop, close button, and strictly no Admin Portal link. |

---

## 5. Automated Test Suites & Regression Safety

1. **New Customer Auth UI Unit Test Suite**:
   - `tests/customer-minimal-auth-ui.test.ts`: **10/10 tests passed** in 133ms.
2. **Mandatory Deployment Release Safety Gate**:
   - `node --test tests/deploy-production-script.test.mjs`: **75/75 safety assertions passed** in 53.1s.
3. **Product Sorting & Reconciliation Suites**:
   - `tests/product-serial-number-and-position-sorting.test.ts`: **20/20 passed**.
   - `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7/7 passed**.
   - `tests/storefront-featured-products-ordering-cases.test.ts`: **10/10 passed**.
   - `tests/admin-drag-drop-reorder.test.ts`: **14/14 passed**.
4. **TypeScript & Production Build Verification**:
   - `npx tsc --noEmit`: **0 errors**.
   - `npm run build`: **71/71 routes compiled** successfully.

---

## 6. Production Deployment Verification

The implementation was merged into `main` at commit `9a36200` and deployed to the production VPS via the atomic single-pointer deployment pipeline.

- **Production VPS:** `200.97.169.230`
- **Active Release Identifier:** `release_20261123_194855_9a36200`
- **Active Pointer:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_194855_9a36200`
- **Production Health Probe:**
  ```json
  {
    "success": true,
    "message": "API is healthy",
    "data": {
      "status": "ok",
      "app_name": "AYAAN CLOTHING",
      "environment": "production",
      "api_version": "v1",
      "commit_sha": "9a36200",
      "release_id": "release_20261123_194855_9a36200",
      "services": {
        "database": "ok",
        "cache": "ok",
        "queue": "ok"
      },
      "database": "ok",
      "redis": "ok",
      "timestamp": "2026-11-23T19:51:29+00:00"
    }
  }
  ```
- **Live Route Verification**:
  - `GET https://ayaanclothing.com/login` &rarr; `200 OK` (Title: `Sign In | AYAAN CLOTHING | Ayaan Clothing`)
  - `GET https://ayaanclothing.com/signup` &rarr; `200 OK` (Title: `Create Account | AYAAN CLOTHING | Ayaan Clothing`)
