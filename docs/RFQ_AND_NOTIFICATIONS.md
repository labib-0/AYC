# AYAAN CLOTHING (AYC) — RFQ & Notifications Architecture

**Document Purpose**: Definitive technical specification for the OEM Request for Quotation (RFQ) manufacturing pipeline, customer quotation requests, tech pack ingestion, and the transactional notification subsystem (in-app PostgreSQL notifications and asynchronous queued email delivery).
**Audience**: Merchandisers, Full-Stack Developers, DevOps Engineers, Quality Assurance Testers.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Release on Hostinger VPS `srv2010990` (`200.97.169.230`) using Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Request for Quotation (RFQ) Business Model

While the public catalog and ready-stock inventory (`WH-UTTARA-01`) manage export overruns and factory surplus lots ready for immediate dispatch, overseas fashion brands, retail chains, and uniform importers frequently require **Custom OEM Garment Manufacturing**.

This bespoke pipeline allows buyers to commission custom production runs with proprietary fabrics, custom colorways, private brand labeling, custom packaging, and specific size curves via the **Request for Quotation (RFQ)** system:

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Overseas Retail Buyer
    participant UI as RFQ Portal (/rfq)
    participant Nginx as Nginx Proxy
    participant API as Laravel RfqController
    participant Svc as RfqNotificationService
    participant DB as PostgreSQL 16
    actor Merch as AYC Senior Merchandiser (/ayc/rfq)
    participant Queue as Redis Queue (ayaan-worker)

    Buyer->>UI: Fills garment tech specs, target quantity, and uploads tech pack
    UI->>Nginx: POST /api/v1/rfq (Multipart form payload)
    Nginx->>API: Route to RfqController::store
    API->>API: Validate tech specs, target date, and file attachments

    rect rgb(240, 248, 255)
        Note over API, DB: Atomic Database Transaction
        API->>DB: Insert quote record (reference: QT-YYYYMM-XXXX, status: 'pending')
        API->>DB: Insert quote_items (quantities, target FOB, specs)
        API->>DB: Persist tech pack files to shared storage
        API->>DB: Insert internal notification for merchandising team
    end

    API->>Queue: Dispatch RfqSubmittedEmailJob to buyer & internal team
    API-->>UI: HTTP 201 Created (Quote Reference & Confirmation)
    UI-->>Buyer: Renders RFQ Submission Confirmation

    Merch->>API: Reviews RFQ in /ayc/rfq, consults factory knitting & dyeing costs
    Merch->>API: Issues formal commercial quote with price breakdown & terms
    API->>DB: Update quote status = 'quoted', total_quoted_amount
    API->>Queue: Dispatch RfqQuotedEmailJob (with attached formal Offer Sheet)
    Buyer->>UI: Reviews quote and accepts/negotiates terms
```

---

## 2. RFQ Technical Specifications & Schemas

### A. Customer Submission Interface (`/rfq`)
Wholesale buyers provide detailed garment manufacturing parameters:
- **Garment Classification**: Knitwear (T-Shirts, Polos, Hoodies), Woven Shirts, Denim Pants/Jackets, Activewear, Underwear.
- **Fabric Construction**: Yarn count, composition (e.g. 100% Combed Ring-Spun Cotton, 95/5 Cotton/Elastane), fabric weight (GSM range, e.g. 180–320 GSM).
- **Dye & Finish Requirements**: Reactive dye, pigment garment wash, enzyme silicon wash, acid wash.
- **Embellishment Details**: Screen print (water-base, discharge, rubber), embroidery, heat transfer labels.
- **Target Quantities**: High-volume custom manufacturing requires standard factory minimums (typically 500 to 1,000 pieces per style/colorway).
- **Target Commercial Terms**: Target FOB price per unit in USD, target dispatch port (default: Chittagong Sea Port BDCGP or Hazrat Shahjalal International Airport DAC), target in-warehouse delivery date.
- **Tech Pack Uploads**: Ingestion of vector artwork (AI, PDF), measurement spec sheets (XLSX, PDF), and reference photos (JPEG, PNG up to 20 MB).

### B. Database Schema (`quotes` and `quote_items`)
Stored in PostgreSQL 16:
- **`quotes`**:
  - `id`: BigInt primary key.
  - `quote_number`: Unique human-readable reference (e.g. `QT-202610-8912`).
  - `user_id`: Optional FK to `users` (guests can submit with contact details).
  - `company_name`, `contact_name`, `email`, `phone`, `country`: Consignee contact data.
  - `status`: Enum (`pending`, `under_review`, `quoted`, `accepted`, `declined`, `converted_to_order`).
  - `target_delivery_date`: Date.
  - `target_terms`: IncoTerms (`FOB`, `CIF`, `CFR`, `EXW`).
  - `created_at`, `updated_at`: Timestamps.
- **`quote_items`**:
  - `quote_id`: FK to `quotes.id`.
  - `category`: Garment classification.
  - `target_quantity`: Units requested.
  - `target_unit_price`: USD budget per piece.
  - `specifications`: JSONB text blob containing fabric, color curve, and print details.
  - `attachment_path`: Relative path in shared storage.

---

## 3. Asynchronous Transactional Notification Subsystem

AYC utilizes a dual-channel notification architecture to ensure zero dropped messages and robust buyer communication:

```mermaid
flowchart TD
    Trigger["System Event Triggered<br/>(OrderPlaced, PaymentVerified, RfqQuoted)"] --> Dispatcher["Laravel Event Dispatcher"]

    Dispatcher --> InAppChannel["1. In-App Notification Channel"]
    Dispatcher --> MailChannel["2. Transactional Mail Channel"]

    InAppChannel --> DBInsert["Insert into PostgreSQL 'notifications' table<br/>UUID key, polymorphic notifiable, unread badge"]
    DBInsert --> StorefrontBell["Rendered on Buyer Dashboard & Admin Activity Bell"]

    MailChannel --> QueueJob["Push Job to Redis Queue ('default')"]
    QueueJob --> Worker["Supervisor Daemon: ayaan-worker<br/>(php artisan queue:work redis)"]

    Worker --> SMTPGate{"SMTP Connection Available?"}
    SMTPGate -- Yes --> SendMail["Deliver via Outgoing SMTP Relay<br/>(Hostinger / Corporate Mail Server)"]
    SMTPGate -- No / Timeout --> FallbackLog["Log warning to laravel.log<br/>Preserve in-app notification<br/>Zero buyer request disruption"]
```

### Channel 1: In-App Database Notifications (`notifications` Table)
- Stored as standard Laravel polymorphic database notifications:
  - `id`: UUID v4 string.
  - `type`: Notification class name (e.g. `App\Notifications\OrderConfirmedNotification`).
  - `notifiable_type`: `App\Models\User`.
  - `notifiable_id`: User primary key.
  - `data`: JSONB payload with order reference, message summary, and action link URL.
  - `read_at`: Timestamp (null when unread).
- The customer portal and admin panel poll `GET /api/v1/notifications` to update the notification bell badge with zero external network dependencies.

### Channel 2: Transactional Emails (Laravel Mailables)
Core transactional emails implemented in the platform:
1. **`OrderPlacedMailable`**: Dispatches immediate order placement acknowledgment with banking SWIFT remittance coordinates and attached Proforma Invoice.
2. **`PaymentProofReceivedMailable`**: Acknowledges buyer's wire receipt upload and notifies that the finance department is reconciling the deposit.
3. **`PaymentVerifiedMailable`**: Confirms bank deposit reconciliation, notifies that inventory has been locked, and unlocks export Commercial Invoice downloads.
4. **`PaymentRejectedMailable`**: Informs buyer of unmatched or invalid bank slips and provides guidance on submitting corrected wire proof.
5. **`OrderShippedMailable`**: Dispatches bill of lading or Aramex Air Waybill (AWB) tracking number with carrier track-and-trace links.
6. **`RfqSubmittedNotification` / `RfqQuotedNotification`**: Delivers RFQ commercial quotations and formal Offer Sheets.

---

## 4. Background Queue Worker & Supervisor Daemon

All email dispatches and PDF background generations run asynchronously on Redis:

- **Supervisor Daemon**: `ayaan-worker` configured at `/etc/supervisor/conf.d/ayaan-worker.conf`.
- **Command**:
  ```bash
  php /var/www/ayaan/current/backend/artisan queue:work redis --sleep=3 --tries=3 --max-time=3600
  ```
- **Queue Loop Heartbeat**: Logged periodically to confirm daemon liveness:
  ```text
  [2026-10-30 20:30:00] production.INFO: ayaan-worker queue loop alive. Queue: default. Pending jobs: 0.
  ```
- **Supervisor Operational Commands**:
  ```bash
  # Check worker status
  supervisorctl status ayaan-worker

  # Restart queue worker after code release
  supervisorctl restart ayaan-worker
  ```

---

## 5. Defensive SMTP Delivery & Fallback Resilience

To prevent slow external mail servers from degrading checkout performance or blocking HTTP API responses:
1. **Strict Asynchronous Execution**: All emails implement `ShouldQueue` and are processed out-of-band by Redis workers.
2. **Graceful Degradation**: If the SMTP relay experiences connectivity timeouts, the queue worker retries up to 3 times before logging to `laravel.log`. The buyer's in-app notification remains completely intact.
3. **Zero Impact on Transactions**: A failure to dispatch an email never rolls back an order creation, payment approval, or inventory decrement.

---

## 6. Cross-Reference Index

- **Order Lifecycle**: [docs/ORDERS_AND_CHECKOUT.md](ORDERS_AND_CHECKOUT.md)
- **Payment Verification**: [docs/PAYMENTS_AND_INVENTORY.md](PAYMENTS_AND_INVENTORY.md)
- **Background Jobs**: [docs/QUEUES_AND_BACKGROUND_JOBS.md](QUEUES_AND_BACKGROUND_JOBS.md)
- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
