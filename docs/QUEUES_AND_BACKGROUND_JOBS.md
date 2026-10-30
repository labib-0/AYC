# AYAAN CLOTHING (AYC) — Queues & Background Jobs Architecture

**Document Purpose**: Definitive technical specification for the asynchronous background job architecture, Redis 7 queue broker, Supervisor daemon management, queue loop heartbeats, retry/backoff policies, and after-commit transactional dispatching.
**Audience**: DevOps Engineers, Backend Developers, System Administrators, Site Reliability Engineers.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`) running Ubuntu 24.04 LTS, Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Queue Architecture Overview

To guarantee low latency on customer-facing HTTP requests, CPU-intensive operations (PDF pre-generation and compression, WebP image transcoding, MIME assembly, and external SMTP delivery) are offloaded to background workers:

```mermaid
graph TD
    API["Laravel HTTP Request<br/>(Publish Product / Place Order)"] --> QueueDispatch["Job::dispatch(...)->afterCommit()"]

    subgraph Storage ["Redis Queue Storage"]
        QueueDispatch --> Redis["Redis 7.0.15<br/>Key: queues:default"]
    end

    subgraph WorkerDaemon ["Supervisor Queue Consumer (ayaan-worker)"]
        Redis --> Worker["php /var/www/ayaan/current/backend/artisan queue:work redis<br/>--sleep=3 --tries=3 --max-time=3600 --timeout=180"]
        Worker --> ProcessJob{"Execute Job Payload"}
        ProcessJob -- Success --> RemoveRedis["Acknowledge & Remove from Redis"]
        ProcessJob -- Failure --> RetryBackoff{"Retry Count < 3?"}
        RetryBackoff -- Yes --> DelayQueue["Re-queue with Exponential Backoff<br/>[30s, 90s, 180s]"]
        RetryBackoff -- No --> FailedTable["Log to PostgreSQL failed_jobs<br/>Record in order_email_dispatches"]
    end
```

---

## 2. Supervisor Configuration & Operational Daemon

The queue worker executes as a system daemon managed by Supervisor:

- **Config Path**: `/etc/supervisor/conf.d/ayaan-worker.conf`
- **Service Identifier**: `ayaan-worker`
- **Active Service Definition**:
  ```ini
  [program:ayaan-worker]
  process_name=%(program_name)s_%(process_num)02d
  command=php /var/www/ayaan/current/backend/artisan queue:work redis --sleep=3 --tries=3 --max-time=3600 --timeout=180
  autostart=true
  autorestart=true
  user=ayaan
  numprocs=1
  redirect_stderr=true
  stdout_logfile=/var/www/ayaan/shared/storage/logs/worker.log
  stopwaitsecs=3600
  ```

### Operational Invariants:
1. **Single-Pointer Path Resolution**: The command strictly invokes `/var/www/ayaan/current/backend/artisan`. Whenever a new release is activated via the atomic symlink swap, restarting the worker (`supervisorctl restart ayaan-worker`) immediately spawns a new PHP process running the active release code.
2. **Persistent Log Path**: Standard output and error logs stream directly to `/var/www/ayaan/shared/storage/logs/worker.log`, surviving release deployments.
3. **Memory Leak Mitigation**: `--max-time=3600` ensures worker processes gracefully terminate and recycle every 60 minutes, freeing memory accumulated during heavy PDF and image processing.
4. **Non-Root Execution**: Runs strictly as user `ayaan`, maintaining file permission security across shared directories.

---

## 3. Queue Loop Heartbeat & Observability

To prevent silent worker stalling and provide proactive monitoring, the worker subsystem emits periodic queue loop heartbeat records:

- **Log Channel**: Recorded in `/var/www/ayaan/shared/storage/logs/laravel.log`.
- **Heartbeat Signature**:
  ```text
  [2026-10-30 20:30:00] production.INFO: ayaan-worker queue loop alive. Queue: default. Pending jobs: 0.
  ```
- **Verification Command**:
  ```bash
  # Check worker status
  supervisorctl status ayaan-worker

  # Inspect recent worker heartbeats
  grep "queue loop alive" /var/www/ayaan/shared/storage/logs/laravel.log | tail -n 10
  ```

---

## 4. After-Commit Transactional Invariant

To eliminate race conditions where a queued worker attempts to process an entity before the initiating PostgreSQL transaction has committed:

```php
// Standard Pattern across AYC Controllers & Services
SendOrderConfirmationEmailJob::dispatch($order)->afterCommit();
```

- **Guaranteed Consistency**: The job is pushed to Redis **only after** PostgreSQL successfully executes `COMMIT`.
- **Zero Phantom Records**: If an unhandled exception rolls back the database transaction, the queue job is never pushed to Redis, preventing phantom email notifications or premature stock decrements.

---

## 5. Background Jobs Inventory

| Job Class | Queue | Description & Execution Time |
| :--- | :---: | :--- |
| `GenerateProductOfferSheetJob` | `default` | Compresses product gallery photos and renders high-resolution 4-page Dompdf offer sheet. (~1.2s) |
| `SendOrderConfirmationEmailJob` | `default` | Assembles order items, attaches Proforma Invoice, and delivers via SMTP. (~800ms) |
| `SendPaymentProofReceivedEmailJob`| `default` | Notifies buyer that uploaded bank slip is undergoing finance review. (~500ms) |
| `SendOrderConfirmedEmailJob` | `default` | Confirms payment verification and provides tracking information. (~600ms) |
| `SendOrderShippedEmailJob` | `default` | Delivers carrier tracking links (Aramex AWB) to customer. (~500ms) |

---

## 6. Cross-Reference Index

- **Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
- **Deployment Pipeline**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **Email & Notifications**: [docs/RFQ_AND_NOTIFICATIONS.md](RFQ_AND_NOTIFICATIONS.md)
- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
