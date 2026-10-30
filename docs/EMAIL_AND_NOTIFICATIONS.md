# AYAAN CLOTHING (AYC) — Transactional Email & Notifications Architecture

**Document Purpose**: Definitive technical specification for the transactional email engine, shared responsive templates, attachment assembly, queue worker dispatching, diagnostic test commands, and fallback resilience.
**Audience**: DevOps Engineers, Email Deliverability Specialists, Backend Engineers, Site Reliability Engineers.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`), Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Transactional Email Infrastructure

Transactional email delivery is handled by the Laravel Mail component running through asynchronous Redis queues:

* **Sender Display Name**: `AYAAN CLOTHING` (configured in `config/mail.php` via `MAIL_FROM_NAME`).
* **From Address**: `export@ayaanclothing.com` (or `orders@ayaanclothing.com` via `MAIL_FROM_ADDRESS`).
* **Queue Worker**: Asynchronous queue execution via `ayaan-worker` under Supervisor running `php /var/www/ayaan/current/backend/artisan queue:work redis`.
* **Delivery Driver**: Configured via `MAIL_MAILER` (SMTP in production, `log` in development/testing).
* **Queue Loop Heartbeat**: Logged periodically in `/var/www/ayaan/shared/storage/logs/laravel.log`.

```mermaid
graph TD
    AppEvent["Application Event<br/>(Order Created / Verification Challenge)"] --> DispatchJob["Dispatch Background Job<br/>(e.g. SendOrderConfirmationEmailJob)"]

    DispatchJob --> AfterCommit{"DB Transaction Committed?<br/>afterCommit() enforcement"}
    AfterCommit -- Yes --> RedisQueue["Redis Queue (default)<br/>Payload serialized to Redis DB 1"]

    RedisQueue --> SupervisorWorker["Supervisor Daemon (ayaan-worker)<br/>php /var/www/ayaan/current/backend/artisan queue:work redis"]

    subgraph JobExecution ["Worker Job Processing"]
        SupervisorWorker --> LoadOrder["Load Order & Customer Record"]
        LoadOrder --> SuppressCheck{"Synthetic POS Email?<br/>ends_with(@ayaan.local)"}
        SuppressCheck -- Yes --> Suppress["Mark as skipped in order_email_dispatches"]
        SuppressCheck -- No --> FetchPDFs["Fetch Cached PDFs from disk<br/>PI + Merged Offer Sheets"]
        FetchPDFs --> ValidateSize{"Total Attachment Size <= 20 MB?"}
        ValidateSize -- Yes --> BuildMime["Assemble MIME Message with Attachments"]
        ValidateSize -- Fail --> LogFail["Record failure in order_email_dispatches"]
        BuildMime --> SendSMTP["Send via SMTP Gateway"]
        SendSMTP --> RecordSuccess["Update order_email_dispatches (status: sent)"]
    end
```

---

## 2. Supported Email Workflows

| Lifecycle Workflow | Trigger Event | Mailable / Notification Class | Attached Documents |
| :--- | :--- | :--- | :--- |
| **Account Email Verification** | Customer Registration / Google Sign-Up / Resend | `App\Notifications\CustomerVerifyEmailNotification` | None (Cryptographic Link) |
| **Password Reset** | Forgotten Password Form | `Illuminate\Auth\Notifications\ResetPassword` | None (Reset Link) |
| **Order Placement Confirmation** | Customer Order Checkout (`POST /orders`) | `App\Mail\CustomerOrderConfirmationMail` | **PI (`AYC_PI_*.pdf`) + Offer Sheets (`AYC_Offer_Sheet_*.pdf`)** |
| **Payment Proof Received** | Wire Receipt Uploaded (`POST /payment-proof`) | `App\Mail\CustomerPaymentProofReceivedMail` | None (Status Notification) |
| **Payment Confirmed / Processing**| Admin Verifies Payment (`POST /verify`) | `App\Mail\CustomerOrderConfirmedMail` | **Commercial Invoice (`AYC_CI_*.pdf`)** |
| **Consignment Dispatched** | Order Marked Shipped | `App\Mail\CustomerOrderShippedMail` | None (Tracking Links & AWB) |
| **RFQ Commercial Quotation** | Merchandiser Submits Quote | `App\Notifications\RfqQuotedNotification` | **Formal Offer Sheet** |

---

## 3. Order Confirmation Email & Attachment Parity

The order confirmation email (`SendOrderConfirmationEmailJob`) attaches official trade documentation so international buyers can immediately present documents to their foreign exchange bank:

### A. Attachment Assembly Pipeline
1. **Proforma Invoice**: Retrieved via `CommercialPdfArtifactService::getOrGenerateForOrder($order, 'PROFORMA_INVOICE', ...)`.
2. **Product Offer Sheets**: Retrieved via `CommercialPdfArtifactService::getOrGenerateForOrder($order, 'OFFER_SHEET', ...)`.
3. **100% Byte Parity**: The files attached to the email are the exact same PDF binaries downloaded via the customer dashboard, read directly from `/var/www/ayaan/shared/storage/app/public/documents/`.
4. **Attachment Size Limit**: Strict 20 MB ceiling. If attachments exceed 20 MB, the system attaches direct download links instead to ensure delivery compliance with international enterprise corporate mail filters.

---

## 4. Synthetic Walk-In Account Email Suppression

Orders executed at the showroom counter via `/ayc/pos` create synthetic walk-in customer accounts (`POS_XXXXXX@ayaan.local`). To prevent SMTP delivery failures:
- `SendOrderConfirmationEmailJob` inspects the buyer's email domain:
  ```php
  if (str_ends_with($order->customer_email, '@ayaan.local')) {
      Log::info("Suppressing transactional email for synthetic POS walk-in buyer: {$order->customer_email}");
      return;
  }
  ```
- The email job completes immediately, logging `skipped` in `order_email_dispatches`.

---

## 5. Defensive SMTP Delivery & Fallback Resilience

To prevent external network issues from blocking transactional application flows:
1. **Asynchronous Execution**: All transactional emails implement `ShouldQueue` and execute out-of-band on Redis.
2. **Worker Retries & Exponential Backoff**: The queue worker retries failed email jobs up to 3 times with exponential backoff delays (30s, 90s, 180s).
3. **Graceful Fallback**: If upstream SMTP connectivity fails entirely, the error is caught and logged to `laravel.log`. In-app PostgreSQL database notifications (`notifications` table) remain 100% intact, and the customer's web transaction succeeds without interruption.

---

## 6. Diagnostic Test Commands

```bash
# 1. Send test transactional email via artisan
cd /var/www/ayaan/current/backend
php artisan mail:test recipient@example.com

# 2. Inspect recent worker logs
tail -n 50 /var/www/ayaan/shared/storage/logs/worker.log

# 3. Check failed job records in PostgreSQL
php artisan queue:failed
```

---

## 7. Cross-Reference Index

- **RFQ & Notifications**: [docs/RFQ_AND_NOTIFICATIONS.md](RFQ_AND_NOTIFICATIONS.md)
- **Background Queues**: [docs/QUEUES_AND_BACKGROUND_JOBS.md](QUEUES_AND_BACKGROUND_JOBS.md)
- **Authentication & Verification**: [docs/AUTHENTICATION_AND_VERIFICATION.md](AUTHENTICATION_AND_VERIFICATION.md)
- **Commercial Documents**: [docs/COMMERCIAL_DOCUMENTS.md](COMMERCIAL_DOCUMENTS.md)
