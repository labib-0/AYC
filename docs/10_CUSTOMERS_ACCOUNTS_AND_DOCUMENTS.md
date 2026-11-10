# 10 — Customers, Accounts & Documents

## 1. Wholesale Customer Lifecycle & B2B Vetting

Wholesale buyers represent corporate enterprises requiring commercial verification, tax compliance validation, and payment term approvals before executing large-scale apparel consignments.

```mermaid
stateDiagram-v2
    [*] --> Registered : Sign Up (Email & Password or Google OAuth)
    Registered --> VerificationPending : Verification Email Sent
    VerificationPending --> EmailVerified : Buyer Clicks Verification Link
    EmailVerified --> UnderReview : Profile & Corporate Tax ID Submitted
    UnderReview --> B2BApproved : Admin Vetting Passed (b2b_approval_status: 'approved')
    UnderReview --> B2BRejected : Incomplete Corporate Credentials
    B2BApproved --> CommercialBuyer : Full Access to MOQ Volume Tiers & Wire Checkout
```

---

## 2. Customer Profile & Corporate Credentials

Managed via `src/app/dashboard/company/page.tsx` and `src/app/dashboard/settings/page.tsx`:
- **Corporate Entity Name**: Legal business or trading entity.
- **Tax & Customs Identifiers**: Corporate VAT, EIN, or TRN number for international export customs documentation.
- **WhatsApp / Primary Business Phone**: Phone number formatted with country dial code for urgent logistics communications.
- **Payment Terms**: Assigned commercial credit terms (`'none'`, `'net_30'`, `'net_60'`).

---

## 3. Corporate Address Management

Buyers manage multiple international shipping and billing addresses in `addresses`:
- **Address Types**: Explicitly partitioned into `'shipping'` and `'billing'`.
- **Default Flag**: Each address type maintains an authoritative default address (`is_default: true`).
- **Logistics Coordinates**: Street address, city, state/province, postal code, and ISO 3166-1 alpha-2 country code.
- **Checkout Injection**: The default shipping address pre-populates the checkout freight calculator.

---

## 4. Export Document Center (`/dashboard/documents`)

The Customer Document Center aggregates all commercial documentation generated across the buyer's order history:

```mermaid
graph LR
    subgraph DocumentSources["Commercial Document Sources"]
        OrderDocs["Wholesale Orders"]
        CatalogDocs["Catalog Styles"]
        QuoteDocs["Sales Quotations"]
    end

    subgraph DocCenter["Customer Document Center (/dashboard/documents)"]
        PI["Proforma Invoices (PI)"]
        CI["Commercial Invoices (CI)"]
        PL["Packing Lists"]
        OS["Product Offer Sheets"]
    end

    subgraph Actions["Buyer Actions"]
        ViewPDF["View in Secure Browser Tab"]
        DownloadPDF["Download Cryptographic PDF"]
        ShareWhatsApp["Share Link via WhatsApp"]
    end

    OrderDocs --> PI
    OrderDocs --> CI
    OrderDocs --> PL
    CatalogDocs --> OS
    QuoteDocs --> PI

    PI --> ViewPDF
    CI --> DownloadPDF
    OS --> ShareWhatsApp
```

- **Proforma Invoices (PI)**: Downloadable immediately upon order placement for international bank wire transfer initiation.
  - **Validity**: Strictly **7 calendar days** from generation date (`pi_expiry_at = pi_issue_at + 7 days`).
  - **Canonical Filename**: `AYC_Proforma_Invoice_{piNumber}.pdf` (e.g. `AYC_Proforma_Invoice_PI-2026-EKGUQI.pdf`), free of duplicate `PI_PI-` prefixes.
  - **Consignee Location**: Country names are dynamically resolved from standard ISO 3166-1 alpha-2 codes (e.g. `BD` -> `Bangladesh`) via `DocumentHelper::resolveCountryName()`.
  - **Financial Breakdown**: Itemizes Merchandise Subtotal, Coupon Discounts, Net Merchandise Total, Shipping (Excluded / Arranged via WhatsApp), Export Duties & Taxes (5%), and Final Payable Amount.
- **Commercial Invoices (CI) & Packing Lists**: Available once the consignment is packed and marked `shipped`.
- **Product Offer Sheets**: High-resolution, multi-page specification brochures for every style contained within the buyer's active orders.

---

## 5. Customer Order Management & Wire Receipt Upload

### 5.1 Order Details Hub (`/dashboard/orders/[id]`)
- Comprehensive overview of items ordered, size/color variant breakdown, unit prices, discounts, and freight fees.
- Real-time fulfillment progress tracker showing current state (`pending_payment` -> `processing` -> `shipped` -> `delivered`).
- Freight carrier tracking links when assigned by export logistics managers.

### 5.2 Direct Order Access (`/order-access/[reference]`)
- Allows buyers clicking transactional email links to view order status and upload wire slips without requiring prior password login, protected by unique cryptographic order access tokens.

### 5.3 Payment Wire Slip Upload Modal
- Buyers submit proof of payment (SWIFT wire transfer receipt) directly from the order page.
- Supports JPEG, PNG, and PDF files up to 5MB. Images are automatically compressed to WebP format.

---

## 6. Wishlist & Style Bookmarking (`/dashboard/wishlist` & `/wishlist`)

- **4-Column Responsive Grid**: Enforces a dense, high-efficiency 4-column layout on desktop (`grid-cols-2 md:grid-cols-3 lg:grid-cols-4`).
- **Synchronized State**: Wishlist items maintain real-time synchronization between client localStorage and the backend `wishlists` table for authenticated buyers.
- **Direct Add-to-Cart**: Allows buyers to configure target quantities and transfer bookmarked styles directly into the active commercial cart.

---

## 7. Account Security & Data Boundaries

- **Password Change Security**: Requires explicit input and verification of the current password before accepting a new password.
- **Strict Data Isolation**: Multi-tenant database queries strictly enforce `WHERE user_id = :auth_id` across all customer order, address, and document controllers. Buyers can never inspect or download another customer's commercial records.
