# AYAAN CLOTHING (AYC) — Troubleshooting & Maintenance Guide

**Document Purpose**: Diagnostic matrix, root-cause analyses, operational runbooks, and resolution playbooks for common production, development, and architectural issues.
**Audience**: DevOps Engineers, Support Developers, On-Call Operators, AI Coding Assistants.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`) running Ubuntu 24.04 LTS, Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Quick Diagnostic Symptom Matrix

| Symptom / Error | Root Cause | Immediate Diagnostic Step | Remediation Runbook |
| :--- | :--- | :--- | :--- |
| **`EMAIL_VERIFICATION_REQUIRED` (HTTP 403)** | Customer account email is unverified | Check `users.email_verified_at` | [Runbook 1](#issue-1-customer-blocked-at-checkout) |
| **ChunkLoadError / 404 on `_next/static`** | Obsolete client cache after release | Inspect Nginx chunk mirror | [Runbook 2](#issue-2-nextjs-chunkloaderror-404-on-static-assets) |
| **HTTP 502 Bad Gateway** | PHP-FPM socket down or PM2 daemon crashed | Check socket & PM2 status | [Runbook 3](#issue-3-502-bad-gateway-on-api-or-storefront) |
| **Offer Sheet Download Failed** | Missing artifact or Dompdf memory limit | Run CLI pre-generation | [Runbook 4](#issue-4-product-offer-sheet-download-failure) |
| **Transactional Emails Not Sending** | Supervisor worker stopped or SMTP error | Check `worker.log` & Supervisor | [Runbook 5](#issue-5-transactional-emails-not-arriving) |
| **Storefront Featured Products Out of Order** | Cache desync or missing `sort_order ASC` | Check query & flush cache | [Runbook 6](#issue-6-storefront-featured-products-ordering-desynchronization) |
| **Missing Product Serial No. Column** | Responsive CSS or column visibility setting | Inspect `PRODUCT_COLUMNS` | [Runbook 7](#issue-7-missing-product-serial-number-column) |
| **Google Sign-In Callback Error** | `redirect_uri_mismatch` or state error | Check Google Cloud Console URI | [Runbook 8](#issue-8-google-oauth-callback-failure) |
| **Database Connection Refused** | PostgreSQL service stopped or maxed out | `pg_isready` & status check | [Runbook 9](#issue-9-postgresql-connection-refused) |
| **Disk Space Exhaustion** | Unpruned release directories or log buildup | `df -h` & check storage | [Runbook 10](#issue-10-disk-space-exhaustion) |

---

## 2. Issue Resolution Runbooks

### Issue 1: Customer Blocked at Checkout (`EMAIL_VERIFICATION_REQUIRED`)
- **Symptom**: When attempting to checkout, customer sees *"Email verification is required before placing an order."*
- **Root Cause**: The customer account has `email_verified_at = null`. Under AYC security policy, no customer can place orders without verifying their email address through AYC's challenge link.
- **Resolution**:
  1. Guide customer to check their inbox or navigate to the centralized verification screen at `/auth/verify-email`. (Note: The checkout modal strictly checks status and does not dispatch emails directly to prevent SMTP spamming).
  2. For urgent enterprise accounts, an administrator can manually verify via artisan tinker:
     ```bash
     cd /var/www/ayaan/current/backend
     php artisan tinker --execute="App\Models\User::where('email', 'buyer@example.com')->update(['email_verified_at' => now()]);"
     ```

### Issue 2: Next.js ChunkLoadError (404 on Static Assets)
- **Symptom**: Browser console logs `ChunkLoadError: Loading chunk xxx failed` after a new release.
- **Root Cause**: Client had an active tab open referencing hashed script chunks from the previous release.
- **Resolution**:
  - The single-pointer production deployment pipeline (`scripts/deploy-production.sh`) automatically preserves previous chunks in the new release's `.next/static/chunks/` directory.
  - If a manual build bypassed this script, run `./scripts/deploy-production.sh --execute` to properly re-activate with chunk continuity.

### Issue 3: 502 Bad Gateway on API or Storefront
- **Symptom**: Nginx returns HTTP 502 Bad Gateway.
- **Root Cause**: PHP-FPM socket died or PM2 daemons crashed.
- **Diagnostic & Fix**:
  ```bash
  # Check PHP 8.4-FPM
  systemctl status php8.4-fpm
  systemctl restart php8.4-fpm

  # Check PM2 Daemons
  su - ayaan -c "pm2 status"
  su - ayaan -c "pm2 restart ayaan-customer ayaan-admin"
  ```

### Issue 4: Product Offer Sheet Download Failure
- **Symptom**: Downloading an Offer Sheet fails or times out.
- **Root Cause**: Server-side Dompdf generation exceeded execution timeout or disk artifact was purged.
- **Resolution**:
  - Manually regenerate the PDF artifact using the artisan command:
    ```bash
    cd /var/www/ayaan/current/backend
    php artisan offer-sheets:generate --product-id={id}
    ```
  - Verify that permissions on `/var/www/ayaan/shared/storage/app/public/documents/` are `0775` owned by `ayaan:www-data`.

### Issue 5: Transactional Emails Not Arriving
- **Symptom**: Order confirmation or RFQ emails are delayed or not received.
- **Diagnostic & Fix**:
  ```bash
  # Check Supervisor worker
  supervisorctl status ayaan-worker

  # Inspect worker logs
  tail -n 50 /var/www/ayaan/shared/storage/logs/worker.log

  # Check Redis queue depth
  redis-cli LLEN default

  # Restart worker
  supervisorctl restart ayaan-worker
  ```

### Issue 6: Storefront Featured Products Ordering Desynchronization
- **Symptom**: Admin Products page displays custom manual order via Serial No. column, but public storefront Featured Products section shows a different sequence.
- **Root Cause**: Redis catalog cache contains stale featured product query results, or query logic failed to order by `sort_order ASC`.
- **Diagnostic & Fix**:
  - Flush the catalog cache:
    ```bash
    cd /var/www/ayaan/current/backend
    php artisan tinker --execute="App\Services\Cache\CatalogCacheService::invalidateCatalog();"
    ```
  - Re-save order positions from `/ayc/products` using the Three-Dot Menu **"Sort"** modal to trigger automatic cache invalidation.

### Issue 7: Missing Product Serial Number Column
- **Symptom**: The Serial No. column (`1, 2, 3...`) is missing from the admin Products table.
- **Root Cause**: Table column definition or responsive breakpoint hiding the column.
- **Fix**: Verify that `ProductTable.tsx` includes `serial_no` in `PRODUCT_COLUMNS` immediately following the checkbox column, and that responsive styling does not hide `col-serial` on desktop viewports.

### Issue 8: Google OAuth Callback Failure
- **Symptom**: User receives `redirect_uri_mismatch` or 403 when clicking "Continue with Google".
- **Root Cause**: The redirect URI configured in Google Cloud Console does not match `https://ayaanclothing.com/api/v1/auth/google/callback`, or an administrative user attempted to sign in via Google.
- **Resolution**:
  - Verify `GOOGLE_REDIRECT_URI` in `/var/www/ayaan/shared/.env.production`.
  - Ensure administrative users use password login via `/ayc/login` (admin Google login is strictly prohibited).

### Issue 9: PostgreSQL Connection Refused
- **Symptom**: Database queries fail with `SQLSTATE[08006] [7] could not connect to server`.
- **Fix**:
  ```bash
  systemctl status postgresql
  systemctl restart postgresql
  pg_isready -h 127.0.0.1 -p 5432
  ```

### Issue 10: Disk Space Exhaustion
- **Symptom**: File uploads fail; build scripts throw `ENOSPC`.
- **Fix**:
  ```bash
  # Check disk space
  df -h / /var/www/ayaan

  # Prune old release directories (retain 5 newest)
  cd /var/www/ayaan/releases && ls -dt release_* | tail -n +6 | xargs rm -rf

  # Clean temporary Dompdf renders
  find /tmp -type f -name "dompdf_*" -mtime +1 -delete
  ```

---

## 3. Cross-Reference Index

- **Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
- **Deployment & Release**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **Email Verification**: [docs/AUTHENTICATION_AND_VERIFICATION.md](AUTHENTICATION_AND_VERIFICATION.md)
- **Security Architecture**: [docs/SECURITY.md](SECURITY.md)
