# 11. Configuration Reference

**Purpose**: Complete catalog of environment variables, runtime parameters, and database-backed dynamic system settings for the AYC platform.  
**Audience**: DevOps engineers, site reliability engineers, backend architects, full-stack developers, AI coding agents.  
**Pinned SHA**: `38afbff0ca45f468b0f4fff685dc8175936d09cc`  
**Prerequisites**: Familiarity with [01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md](file:///Users/labibhasan/Documents/AYC/docs/01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md) and [02_PRODUCTION_INFRASTRUCTURE_AND_DEPLOYMENT.md](file:///Users/labibhasan/Documents/AYC/docs/02_PRODUCTION_INFRASTRUCTURE_AND_DEPLOYMENT.md).

---

## 1. Environment Variables Catalog

The application uses two distinct environment variable contexts:
1. **Backend Environment** (`backend/.env` symlinked to `/var/www/ayaan/shared/.env`).
2. **Frontend Environment** (`.env.production` / runtime environment injected by PM2 ecosystem config).

### 1.1 Backend & System Environment Variables

| Variable Name | Default Value | Allowed Values | Required in Prod | Secret | Component | Operational Effect |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `APP_NAME` | `"AYAAN CLOTHING"` | string | Yes | No | Laravel | Application name displayed in emails and headers |
| `APP_ENV` | `production` | `production`, `development`, `testing` | Yes | No | Laravel | Environment mode; disables debug error screens in prod |
| `APP_KEY` | *(None)* | 32-byte base64 | Yes | **Yes** | Laravel | Master encryption key for cookies, tokens, and HMACs |
| `APP_DEBUG` | `false` | `true`, `false` | Yes | No | Laravel | Detailed stack traces; must be `false` in production |
| `APP_URL` | `https://ayaanclothing.com` | valid URL | Yes | No | Laravel | Base URL for API and console-generated links |
| `FRONTEND_URL` | `https://ayaanclothing.com` | valid URL | Yes | No | Laravel | Storefront origin for CORS and password reset links |
| `CUSTOMER_FRONTEND_URL`| `https://ayaanclothing.com` | valid URL | No | No | Laravel | Customer storefront origin override |
| `INTERNAL_API_SECRET` | *(None)* | min 16 chars | Yes | **Yes** | Full-Stack | Shared secret for server-to-server loopback API bypass |
| `DB_CONNECTION` | `pgsql` | `pgsql`, `sqlite` | Yes | No | Laravel | Database driver; strictly `pgsql` in production |
| `DB_HOST` | `127.0.0.1` | IP or hostname | Yes | No | Laravel | PostgreSQL server host (loopback interface) |
| `DB_PORT` | `5432` | integer | Yes | No | Laravel | PostgreSQL server port |
| `DB_DATABASE` | `ayaan_production` | string | Yes | No | Laravel | PostgreSQL database name |
| `DB_USERNAME` | `ayaan_user` | string | Yes | No | Laravel | PostgreSQL database username |
| `DB_PASSWORD` | *(None)* | string | Yes | **Yes** | Laravel | PostgreSQL database password |
| `CACHE_STORE` | `redis` | `redis`, `array`, `file` | Yes | No | Laravel | Default cache repository; Redis DB 0 |
| `QUEUE_CONNECTION` | `redis` | `redis`, `sync` | Yes | No | Laravel | Asynchronous queue driver; Redis DB 1 |
| `SESSION_DRIVER` | `cookie` | `cookie`, `redis`, `file` | Yes | No | Laravel | HTTP session driver; unencrypted stateless cookie |
| `REDIS_HOST` | `127.0.0.1` | IP or hostname | Yes | No | Laravel | Redis server host |
| `REDIS_PORT` | `6379` | integer | Yes | No | Laravel | Redis server port |
| `REDIS_PASSWORD` | `null` | string | No | **Yes** | Laravel | Redis authentication password (if configured) |
| `REDIS_DB` | `0` | integer (`0-15`) | Yes | No | Laravel | Redis database index for application cache |
| `REDIS_QUEUE_DB` | `1` | integer (`0-15`) | Yes | No | Laravel | Redis database index for queue jobs |
| `MAIL_MAILER` | `resend` | `resend`, `smtp`, `log`| Yes | No | Laravel | Outbound mailer driver; Resend API in production |
| `RESEND_API_KEY` | *(None)* | string (`re_...`) | Yes | **Yes** | Laravel | Resend API key for transactional emails |
| `MAIL_FROM_ADDRESS` | `orders@ayaanclothing.com`| valid email | Yes | No | Laravel | Default outbound sender email address |
| `MAIL_FROM_NAME` | `"Ayaan Clothing"` | string | Yes | No | Laravel | Default outbound sender display name |
| `GOOGLE_CLIENT_ID` | *(None)* | string (`*.apps.googleusercontent.com`)| Yes | No | Laravel | Google OAuth 2.0 Web Client ID |
| `GOOGLE_CLIENT_SECRET` | *(None)* | string | Yes | **Yes** | Laravel | Google OAuth 2.0 Web Client Secret |
| `GOOGLE_REDIRECT_URI` | `https://ayaanclothing.com/api/v1/auth/google/callback` | valid URL | Yes | No | Laravel | Authoritative OAuth redirect callback URL |
| `LOCATION_MAXMIND_PATH`| `maxmind/GeoLite2-Country.mmdb` | relative/abs path | Yes | No | Laravel | Path to local MaxMind GeoLite2 binary database |

---

### 1.2 Frontend Environment Variables

| Variable Name | Default Value | Allowed Values | Required in Prod | Secret | Component | Operational Effect |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `NODE_ENV` | `production` | `production`, `development` | Yes | No | Next.js | Node environment; optimizes React bundle |
| `PORT` | `3000` | integer | Yes | No | Next.js | Port for Next.js HTTP server |
| `ADMIN_PORT` | `3001` | integer | Yes | No | Proxy | Port for `scripts/admin-proxy.js` |
| `NEXT_PUBLIC_APP_ENV` | `production` | `production`, `development` | Yes | No | Next.js | Client-side environment indicator |
| `NEXT_PUBLIC_SITE_URL` | `https://ayaanclothing.com` | valid URL | Yes | No | Next.js | Canonical storefront site URL |
| `NEXT_PUBLIC_API_URL` | `https://ayaanclothing.com/api` | valid URL | Yes | No | Next.js | Public API endpoint URL |
| `NEXT_PUBLIC_ADMIN_APP_URL`| `https://ayaanclothing.com/ayc` | valid URL | Yes | No | Next.js | Administrative portal base URL |
| `NEXT_PUBLIC_WHATSAPP_NUMBER`| `+8801712345678` | phone string | No | No | Next.js | Default WhatsApp contact number |
| `NEXT_PUBLIC_WHATSAPP_DISPLAY`| `+880 1712-345678` | string | No | No | Next.js | Formatted WhatsApp display string |
| `INTERNAL_API_URL` | `http://127.0.0.1:8000/api` | valid URL | Yes | No | Next.js SSR | Direct internal SSR communication URL |

---

### 1.3 Test Harness & Deployment Control Variables (CI/CD Only)

*These variables are strictly used during test suite execution or deployment gating, never in production runtime configuration:*

| Variable Name | Purpose |
| :--- | :--- |
| `ENABLE_PRODUCTION_DEPLOYMENT` | Repository variable required to authorize GitHub Actions deployment to VPS |
| `DEPLOY_EXPECTED_COMMIT` | Injected into deployment script to verify git tree matches workflow event SHA |
| `DEPLOY_EXPECTED_RELEASE_ID` | Injected release timestamp/SHA identifier |
| `SKIP_NGINX_GATE` | Test flag to bypass live Nginx verification in container tests |
| `SKIP_PM2_GATE` | Test flag to bypass PM2 process verification in container tests |
| `SKIP_WORKER_GATE` | Test flag to bypass queue worker verification in container tests |
| `ADMIN_TEST_TOKEN` | Injected mock token for isolated admin API test suites |

---

## 2. Dynamic Database Settings (`system_settings`)

The `system_settings` table allows administrators to modify business rules, tax rates, export declarations, and branding without redeploying code.

### 2.1 Complete Key Catalog

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          SYSTEM SETTINGS SCHEMA                             │
├───────────────────┬──────────────┬───────────────┬──────────────────────────┤
│ KEY               │ TYPE         │ GROUP         │ DESCRIPTION              │
├───────────────────┼──────────────┼───────────────┼──────────────────────────┤
│ tax_is_enabled    │ boolean      │ tax           │ Master toggle for tax    │
│ tax_rate_percent  │ float        │ tax           │ Tax rate percentage      │
│ default_incoterm  │ string       │ export        │ Default shipping term    │
│ aramex_enabled    │ boolean      │ shipping      │ Courier gateway toggle   │
└───────────────────┴──────────────┴───────────────┴──────────────────────────┘
```

| Setting Key | Type | Default Value | Group | Description & Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `company_name` | `string` | `Ayaan Clothing Ltd.` | `company` | Commercial manufacturer name on invoices |
| `company_legal_name` | `string` | `Ayaan Sourcing Ltd.` | `company` | Legal entity name for banking and customs |
| `company_tagline` | `string` | `Wholesale Garments Manufacturer` | `company` | Brand tagline rendered on headers |
| `business_email` | `string` | `info@ayaanclothing.com` | `company` | Official business contact email |
| `business_phone` | `string` | `+880 2 9876543` | `company` | Official business phone number |
| `business_website` | `string` | `https://ayaanclothing.com` | `company` | Official commercial website URL |
| `office_address_formatted`| `string` | `Dhaka, Bangladesh` | `company` | Multi-line physical address on PDF documents |
| `tin_number` | `string` | `*(Configured)*` | `compliance` | Tax Identification Number for Bangladesh |
| `bin_number` | `string` | `*(Configured)*` | `compliance` | Business Identification Number (VAT) |
| `erc_number` | `string` | `*(Configured)*` | `compliance` | Export Registration Certificate number |
| `irc_number` | `string` | `*(Configured)*` | `compliance` | Import Registration Certificate number |
| `bgmea_reg` | `string` | `*(Configured)*` | `compliance` | Bangladesh Garment Manufacturers association ID |
| `bank_name` | `string` | `*(Configured)*` | `banking` | Beneficiary banking institution |
| `bank_account_name`| `string` | `Ayaan Sourcing Ltd.` | `banking` | Beneficiary account legal name |
| `bank_account_number`| `string` | `*(Configured)*` | `banking` | International bank account number |
| `bank_swift_code` | `string` | `*(Configured)*` | `banking` | SWIFT / BIC code for international wire |
| `bank_routing_number`| `string` | `*(Configured)*` | `banking` | Local clearing routing number |
| `bank_branch` | `string` | `Gulshan Branch, Dhaka` | `banking` | Bank branch physical name and city |
| `bank_currency` | `string` | `USD` | `banking` | Settlement currency code |
| `tax_is_enabled` | `boolean` | `false` | `tax` | Master tax calculation toggle |
| `tax_rate_percent` | `float` | `0.00` | `tax` | Percentage applied to Net Merchandise Value |
| `tax_display_name` | `string` | `VAT` | `tax` | Display label on cart and commercial invoices |
| `default_incoterm` | `string` | `FOB` | `export` | International Commercial Terms (FOB, CIF, EXW) |
| `default_port_of_loading`| `string`| `Chattogram, Bangladesh`| `export` | Default sea freight departure port |
| `default_air_port_of_loading`| `string`| `Hazrat Shahjalal Int'l Airport (DAC)`| `export` | Default air freight departure airport |
| `country_of_origin`| `string` | `Bangladesh` | `export` | Canonical country of origin for customs |
| `default_declaration_text`| `string`| `We certify that the goods described...` | `export` | Mandatory customs export legal declaration |
| `default_payment_terms`| `string`| `100% T/T Advance` | `export` | Commercial payment requirement terms |
| `pi_validity_days` | `integer` | `7` | `export` | Days a newly issued Proforma Invoice is valid (Approved: 7 days) |
| `hot_sale_visible` | `boolean` | `true` | `storefront` | Customer storefront Hot Sale section toggle |
| `bangladesh_storefront_block_enabled`| `boolean`| `false` | `security` | Restricts BD visitors from public storefront |
| `aramex_enabled` | `boolean` | `false` | `shipping` | Enables automated Aramex shipping integration |
| `google_search_console_verification`| `string`| `null` | `seo` | Google site verification HTML meta content |
| `google_tag_head_code`| `string` | `null` | `seo` | GTM or Google Analytics head snippet |
| `google_tag_body_code`| `string` | `null` | `seo` | GTM noscript body snippet |
| `whatsapp_number` | `string` | `+8801712345678` | `marketing` | Official WhatsApp sales inquiry number |

### 2.2 Access & Cache Invalidation Policy
- **Read Path**: Accessed via `SystemSetting::get('key', $default)`.
- **Type Coercion**: Handled automatically via model getter (`boolean`, `integer`, `float`, `json`, `string`).
- **Cache Invalidation**: Updating any setting via administrative APIs immediately invalidates:
  - Cache tag or key `settings:<key>`.
  - Full catalog cache `CatalogCacheService::invalidateAll()` when catalog-affecting settings change (`bangladesh_storefront_block_enabled`, `tax_*`, `hot_sale_visible`).

---

## Source files
- [SystemSetting.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/SystemSetting.php)
- [app.php](file:///Users/labibhasan/Documents/AYC/backend/config/app.php)
- [database.php](file:///Users/labibhasan/Documents/AYC/backend/config/database.php)
- [sanctum.php](file:///Users/labibhasan/Documents/AYC/backend/config/sanctum.php)
- [mail.php](file:///Users/labibhasan/Documents/AYC/backend/config/mail.php)
- [services.php](file:///Users/labibhasan/Documents/AYC/backend/config/services.php)
- [deploy-production.sh](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh)

## Evidence
- `backend/app/Models/SystemSetting.php` (complete accessor methods and type-casting logic)
- `backend/database/migrations/2026_03_01_000000_create_system_settings_table.php`
- `backend/config/services.php` (Google OAuth, Resend, and Internal secrets)
- `tests/whatsapp-authoritative-settings.test.ts`
- `tests/admin-hot-sale-visibility-control.test.ts`
