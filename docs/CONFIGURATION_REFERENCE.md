# AYAAN CLOTHING (AYC) — Configuration Reference

**Document Purpose**: Comprehensive technical reference for all application environment variables, configuration parameters, default values, and operational impacts across frontend, backend, VPS, and CI/CD pipelines.
**Audience**: DevOps Engineers, System Administrators, Backend Developers, Security Auditors, and Site Reliability Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Configuration Governance & Security Standards

1. **Zero Secrets in Version Control**: `.env`, `.env.local`, and `.env.production` files are strictly excluded via `.gitignore` and must never be committed to git.
2. **Persistent Storage in Shared Layout**:
   - In production, environment files reside in the persistent directory `/var/www/ayaan/shared/`:
     - `/var/www/ayaan/shared/.env.production` (Frontend production environment)
     - `/var/www/ayaan/shared/.env.local` (Frontend local overrides)
     - `/var/www/ayaan/shared/backend.env` (Laravel backend environment, symlinked to `backend/.env`)
   - Releases symlink to these files during deployment, ensuring zero downtime and byte-for-byte configuration preservation.
3. **Configuration Caching Invariant**:
   - On the backend, modifying environment variables requires executing:
     ```bash
     cd /var/www/ayaan/current/backend
     php artisan config:cache && php artisan route:cache
     sudo supervisorctl restart ayaan-worker
     ```
4. **Frontend Build Embedding Invariant**:
   - Next.js `NEXT_PUBLIC_*` variables are embedded into client bundles at build time. Changing these variables requires triggering a new production build.

---

## 2. Backend Environment Variables (`backend.env`)

### A. Core Application & Routing
| Variable Name | Required | Default | Description & Operational Impact |
| :--- | :---: | :--- | :--- |
| `APP_NAME` | Yes | `"AYAAN CLOTHING"` | Organization title rendered in document headers and transactional emails. |
| `APP_ENV` | Yes | `production` | Environment mode (`local`, `production`, `testing`). Enables security hardening. |
| `APP_KEY` | Yes | — | 32-character AES-256-CBC application encryption key. |
| `APP_DEBUG` | Yes | `false` | Must be `false` in production to prevent stack trace leaks. |
| `APP_URL` | Yes | `https://ayaanclothing.com` | Authoritative backend root URL. |
| `FRONTEND_URL` | Yes | `https://ayaanclothing.com` | Base URL used for email verification redirect links. |
| `TRUSTED_PROXIES` | No | `""` | Comma-separated list of trusted upstream proxy CIDRs. Empty array (`[]`) enforces local Nginx trust only. |

### B. Database Configuration (PostgreSQL 16)
| Variable Name | Required | Default | Description & Operational Impact |
| :--- | :---: | :--- | :--- |
| `DB_CONNECTION` | Yes | `pgsql` | Primary database driver. Must be `pgsql` for PostgreSQL 16. |
| `DB_HOST` | Yes | `127.0.0.1` | Database server host. |
| `DB_PORT` | Yes | `5432` | PostgreSQL listening port. |
| `DB_DATABASE` | Yes | `ayaan_production`| Primary PostgreSQL database name (`ayaan_testing` in test suites). |
| `DB_USERNAME` | Yes | `ayaan` | Dedicated non-root database user. |
| `DB_PASSWORD` | Yes | — | Secure database user password. |

### C. In-Memory Store, Cache & Queues (Redis 7.x)
| Variable Name | Required | Default | Description & Operational Impact |
| :--- | :---: | :--- | :--- |
| `REDIS_CLIENT` | Yes | `phpredis` | Native PHP C-extension Redis client. |
| `REDIS_HOST` | Yes | `127.0.0.1` | Local Redis service address. |
| `REDIS_PORT` | Yes | `6379` | Redis port. |
| `CACHE_STORE` | Yes | `redis` | Directs application caching to Redis DB 0. |
| `QUEUE_CONNECTION` | Yes | `redis` | Directs background queue jobs to Redis DB 1. |
| `SESSION_DRIVER` | Yes | `redis` | Session storage engine. |

### D. Authentication & Verification
| Variable Name | Required | Default | Description & Operational Impact |
| :--- | :---: | :--- | :--- |
| `AUTH_VERIFICATION_ENABLED` | No | `true` | Enables mandatory email verification gate for commercial checkout. |
| `AUTH_VERIFICATION_EXPIRE` | No | `1440` | Challenge token validity lifetime in minutes (default: 24 hours). |
| `SANCTUM_STATEFUL_DOMAINS` | No | `ayaanclothing.com` | Domains that receive stateful cookie authentication. |

### E. Google OAuth 2.0 (Socialite)
| Variable Name | Required | Default | Description & Operational Impact |
| :--- | :---: | :--- | :--- |
| `GOOGLE_CLIENT_ID` | Yes | — | Google Cloud Console OAuth 2.0 Client ID. |
| `GOOGLE_CLIENT_SECRET` | Yes | — | Google Cloud Console OAuth 2.0 Client Secret. |
| `GOOGLE_REDIRECT_URI` | Yes | `https://ayaanclothing.com/api/v1/auth/google/callback` | OAuth redirect callback endpoint. |

### F. Transactional Email & SMTP
| Variable Name | Required | Default | Description & Operational Impact |
| :--- | :---: | :--- | :--- |
| `MAIL_MAILER` | Yes | `smtp` | Mail transport driver (`smtp`, `log`). |
| `MAIL_HOST` | Yes | — | SMTP mail server hostname. |
| `MAIL_PORT` | Yes | `587` | SMTP port (`587` for TLS, `465` for SSL). |
| `MAIL_USERNAME` | Yes | — | SMTP account username. |
| `MAIL_PASSWORD` | Yes | — | SMTP account password / application secret. |
| `MAIL_ENCRYPTION` | Yes | `tls` | Transport encryption (`tls`, `ssl`). |
| `MAIL_FROM_ADDRESS` | Yes | `export@ayaanclothing.com` | Sender email address on outgoing messages. |
| `MAIL_FROM_NAME` | Yes | `"AYAAN CLOTHING"` | Sender display name. |

---

## 3. Frontend Environment Variables (`.env.production`, `.env.local`)

| Variable Name | Required | Default | Description & Operational Impact |
| :--- | :---: | :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | Yes | `https://ayaanclothing.com` | Canonical site origin for canonical meta tags and sitemaps. |
| `NEXT_PUBLIC_API_URL` | Yes | `https://ayaanclothing.com/api/v1` | Public backend REST API base URL. |
| `NEXT_PUBLIC_STORAGE_URL` | Yes | `https://ayaanclothing.com/storage` | Base URL for static media assets served via Nginx. |
| `NEXT_PUBLIC_GTM_ID` | No | `GTM-XXXXXXX` | Google Tag Manager container ID for conversion tracking. |
| `PORT` | No | `3000` | Port on which `ayaan-customer` listens under PM2. |
| `ADMIN_PROXY_PORT` | No | `3001` | Port on which `ayaan-admin` gateway listens under PM2. |

---

## 4. Deployment Pipeline Configuration (`scripts/deploy-production.sh`)

| Parameter / Variable | Default Value | Description & Operational Impact |
| :--- | :--- | :--- |
| `DEPLOY_APP_DIR` | `/var/www/ayaan` | Base directory on VPS for release and shared directories. |
| `RELEASES_DIR` | `${DEPLOY_APP_DIR}/releases` | Directory hosting immutable versioned releases. |
| `SHARED_DIR` | `${DEPLOY_APP_DIR}/shared` | Directory hosting persistent storage and environment files. |
| `CURRENT_LINK` | `${DEPLOY_APP_DIR}/current` | Atomic symlink pointing to the active release directory. |
| `LOCK_FILE` | `${DEPLOY_APP_DIR}/.deploy.lock` | Mutex lock preventing concurrent deployments. |
| `MAX_KEPT_RELEASES` | `5` | Retention policy: keeps current release, previous rollback baseline, and 3 previous releases. |
| `DEFAULT_BRANCH` | `main` | Production deployment branch. |

---

## 5. GitHub Actions Secrets Configuration

The following repository secrets are configured in `ayaanclproject26-max/ayaan` for automated CI/CD deployments:

| Secret Name | Description & Security Boundaries |
| :--- | :--- |
| `SSH_PRIVATE_KEY` | Ed25519 or RSA deployment SSH private key authorized for user `ayaan` on `200.97.169.230`. |
| `VPS_HOST` | Production server IP address (`200.97.169.230`). |
| `VPS_USER` | Non-root production user with sudoers privileges (`ayaan`). |
| `KNOWN_HOSTS` | Pre-computed SSH host key fingerprint to prevent man-in-the-middle attacks. |

*Note: Zero real secret values or credentials are documented here; this table serves as an architectural index of required configuration keys.*
