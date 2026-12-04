# AYC — VPS Infrastructure Hardening & CI/CD Pipeline Report (Phases 10 & 11)

**Date**: 2026-12-04  
**Branch**: `remediation/full-platform-hardening-20261204`

---

## 1. Infrastructure & Edge Hardening Templates Produced (`OPS-01`)

> **Live VPS Safety Constraint**: Zero mutations were performed against live Hostinger VPS `srv2010990` (`200.97.169.230`). Every runtime VPS change is documented in checked-in repo templates below and gated on explicit operator execution (`OWNER_DECISIONS_AND_LIVE_ACTIONS_REQUIRED.md`).

| Hardening Domain | Repo Artifact / Template | Problem Remediated | Verification |
| --- | --- | --- | --- |
| Nginx Security Header Inheritance & SVG Sandbox | [`backend/security/nginx-virtual-host.conf`](file:///Users/labibhasan/Documents/AYC/backend/security/nginx-virtual-host.conf) | `location /_next/static/` & nested `.svg` blocks omitted server-level security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `HSTS`) | Updated + verified against `admin-storefront-preview-access.test.ts` & `admin-efg27-route-migration.test.ts` |
| Cloudflare Real-IP Restoration | [`scripts/ops/cloudflare-realip.conf`](file:///Users/labibhasan/Documents/AYC/scripts/ops/cloudflare-realip.conf) | Prevents Nginx rate limits (`$binary_remote_addr`) from throttling Cloudflare PoP IPs | Checked in |
| UFW Origin Lockdown | [`scripts/ops/ufw-cloudflare-hardening.sh`](file:///Users/labibhasan/Documents/AYC/scripts/ops/ufw-cloudflare-hardening.sh) | Defaults to safe `[DRY-RUN]`; locks `80/443` strictly to Cloudflare IPv4/IPv6 ranges and rate-limits SSH (`--apply` for operator) | `bash -n` PASS; dry-run executed |
| SSHD Hardening | [`scripts/ops/sshd-99-ayc-hardening.conf`](file:///Users/labibhasan/Documents/AYC/scripts/ops/sshd-99-ayc-hardening.conf) | Enforces `PermitRootLogin no`, `PasswordAuthentication no`, `X11Forwarding no`, `MaxAuthTries 4`, `AllowUsers ayaan` | Checked in |
| Fail2Ban Brute-Force Jails | [`scripts/ops/fail2ban-jail-ayaan.local`](file:///Users/labibhasan/Documents/AYC/scripts/ops/fail2ban-jail-ayaan.local) | Enables `sshd`, `nginx-limit-req`, and `nginx-botsearch` jails | Checked in |
| PHP 8.4 FPM + OPcache + Supervisor | [`scripts/ops/php-fpm-www.conf`](file:///Users/labibhasan/Documents/AYC/scripts/ops/php-fpm-www.conf), [`php-opcache-ayaan.ini`](file:///Users/labibhasan/Documents/AYC/scripts/ops/php-opcache-ayaan.ini), [`supervisor-ayaan-worker.conf`](file:///Users/labibhasan/Documents/AYC/scripts/ops/supervisor-ayaan-worker.conf) | Right-sizes `pm.max_children=12` (`256M`) for `3.8 GiB` `0`-swap host and caps queue worker RAM (`--memory=256`, `--timeout=240`) | Checked in |
| Redis AOF Persistence & Cron Pointer | [`scripts/ops/redis-durability.conf`](file:///Users/labibhasan/Documents/AYC/scripts/ops/redis-durability.conf), [`crontab-ayaan`](file:///Users/labibhasan/Documents/AYC/scripts/ops/crontab-ayaan) | Enables `appendonly yes` (`maxmemory 256mb`, `noeviction`) and points Laravel scheduler cron to `/var/www/ayaan/current/backend` | Checked in |

---

## 2. GitHub Actions CI/CD Hardening (`CI-01`)

Synchronized [`verify-ci.yml`](file:///Users/labibhasan/Documents/AYC/.github/workflows/verify-ci.yml) and [`deploy-production.yml`](file:///Users/labibhasan/Documents/AYC/.github/workflows/deploy-production.yml) while preserving strict two-branch deployment isolation and 40-char commit SHA action pinning:

1. **Production Dependency Audits Added**:
   - `npm audit --omit=dev --audit-level=high` inside `validate-frontend` (both workflows).
   - `composer audit --locked --no-interaction` inside `validate-backend` (both workflows).
2. **Closed OpenAPI & Shell Validation Gaps in `validate-backend` / `validate-frontend`**:
   - Added SHA-pinned `actions/setup-node` (`node-version: 20`) + `npm ci` inside `validate-backend` prior to `node scripts/verify-openapi-route-contract.mjs`, eliminating the historical `Cannot find package 'js-yaml'` failure.
   - Added `bash -n` validation for all `scripts/ops/*.sh` and `scripts/backup/*.sh` scripts.
3. **Closed Coverage Asymmetry Across Workflows**:
   - Synchronized the 4 missing financial/concurrency/PDF TSX tests (`financial-precision`, `inventory-concurrency`, `offer-sheet`, `proforma-invoice-7-day`) and the 3 PostgreSQL concurrency/arithmetic PHPUnit tests into `deploy-production.yml`.
   - Added **complete `./vendor/bin/phpunit` execution on PostgreSQL `16`** to both `verify-ci.yml` and `deploy-production.yml` so future PRs cannot hide regressions outside targeted test steps.
4. **Guardrail Re-Verification**:
   - `ruby -ryaml` YAML parse (`verify-ci.yml`, `deploy-production.yml`): **`YAML_OK`**.
   - `node --test tests/deploy-production-script.test.mjs tests/release-gate-client-ip.test.mjs`: **`80 / 80` passed** (confirming Test #77 SHA pinning + two-branch trigger isolation intact).
