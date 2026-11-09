# AYAAN CLOTHING (AYC) — Canonical Technical Documentation Master Index

**Document Purpose**: Definitive master index, navigation guide, reading pathways, and architectural source-of-truth matrix for the AYAAN CLOTHING enterprise platform.
**Audience**: Software Engineers, System Architects, DevOps Operators, Database Administrators, Security Auditors, and AI Coding Agents.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230` (`srv2010990`), Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 🏛️ Master Source-of-Truth Matrix

This matrix establishes which implementation file, service, or configuration governs each critical domain workflow across the platform. Future developers and AI agents must refer to these authoritative classes rather than implementing ad-hoc alternatives:

| Domain Workflow | Authoritative Backend Service / Controller | Primary Frontend Component / Service | Authoritative Storage / Database Entity | Key Automated Tests |
| :--- | :--- | :--- | :--- | :--- |
| **Product Position Sorting & Serial Numbers** | [`App\Http\Controllers\Api\V1\ProductController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php) (`reorder()`) | [`src/components/admin/ProductTable.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductTable.tsx), [`src/components/admin/ProductSortModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductSortModal.tsx) | PostgreSQL `products` (`sort_order`, `is_pinned`), Redis Cache | `tests/product-serial-number-and-position-sorting.test.ts`, `tests/Feature/Catalog/CatalogPersistentReorderingTest.php` |
| **Storefront Featured Sequence** | [`App\Http\Controllers\Api\V1\HomepageController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/HomepageController.php) (`featuredProducts()`) | [`src/components/home/FeaturedProducts.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/home/FeaturedProducts.tsx), [`src/services/product.service.ts`](file:///Users/labibhasan/Documents/AYC/src/services/product.service.ts) | PostgreSQL `homepage_featured_products`, Redis `homepage_featured_products` cache | `tests/admin-storefront-featured-ordering-reconciliation.test.ts`, `tests/storefront-featured-products-ordering-cases.test.ts` |
| **Customer Registration & Login** | [`App\Http\Controllers\Api\V1\AuthController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/AuthController.php) | [`src/components/auth/AuthModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/auth/AuthModal.tsx), [`src/app/login/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/login/page.tsx) | PostgreSQL `users`, `personal_access_tokens` | `tests/Feature/Auth/CustomerAuthWorkflowTest.php` |
| **Email Verification Lifecycle** | [`App\Services\Auth\EmailVerificationService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Auth/EmailVerificationService.php) | [`src/app/auth/verify-email/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/auth/verify-email/page.tsx) | PostgreSQL `email_verification_tokens` (SHA-256 hashed) | `tests/Feature/Auth/EmailVerificationDeliveryTest.php` |
| **Google OAuth Customer Sign-In** | [`App\Http\Controllers\Api\V1\GoogleAuthController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/GoogleAuthController.php) | [`src/components/auth/AuthModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/auth/AuthModal.tsx) | PostgreSQL `users` (`google_id`), Session state | `tests/Feature/Auth/GoogleCustomerAuthenticationWorkflowTest.php` |
| **Order Checkout & Idempotency** | [`App\Http\Controllers\Api\V1\OrderController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php) | [`src/components/cart/CheckoutModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/CheckoutModal.tsx) | PostgreSQL `orders`, `order_items`, `order_idempotency_keys` | `tests/Feature/Order/OrderCreationIdempotencyTest.php` |
| **Checkout Verification Gate** | [`App\Http\Middleware\EnsureEmailIsVerified`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Middleware/EnsureEmailIsVerified.php) | [`src/components/cart/CheckoutModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/CheckoutModal.tsx) | PostgreSQL `users` (`email_verified_at`) | `tests/Feature/Order/VerifiedCustomerOrderingEnforcementTest.php` |
| **Product Offer Sheet Pre-Generation** | [`App\Services\Documents\ProductOfferSheetService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/ProductOfferSheetService.php) | [`src/services/product.service.ts`](file:///Users/labibhasan/Documents/AYC/src/services/product.service.ts) | PostgreSQL `product_offer_sheets`, Disk `/var/www/ayaan/shared/storage/app/product_offer_sheets/` | `tests/Feature/Documents/ProductOfferSheetPreGenerationTest.php` |
| **Multi-Product Offer Sheet Merge** | [`App\Services\Documents\PdfMergerService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/PdfMergerService.php) | [`src/components/cart/CheckoutModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/CheckoutModal.tsx) | Shared Disk `storage/app/documents_cache/order_{id}/` | `tests/Feature/Documents/OfferSheetMergeIntegrityTest.php` |
| **Proforma Invoice (PI) Generation** | [`App\Services\Documents\ProformaInvoiceService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/ProformaInvoiceService.php) | [`src/services/order.service.ts`](file:///Users/labibhasan/Documents/AYC/src/services/order.service.ts) | Shared Disk `storage/app/documents_cache/order_{id}/` | `tests/Feature/Documents/CommercialDocumentParityTest.php` |
| **Point-of-Sale (POS) Operations** | [`App\Services\Order\AdminPosSaleService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Order/AdminPosSaleService.php) | [`src/app/ayc/pos/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/ayc/pos/page.tsx) | PostgreSQL `orders`, `inventories`, `coupon_admin_bindings` | `tests/Feature/Pos/AdminPosSaleWorkflowTest.php` |
| **Custom Manufacturing RFQ Pipeline** | [`App\Http\Controllers\Api\V1\RfqController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/RfqController.php) | [`src/app/dashboard/rfq/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/dashboard/rfq/page.tsx) | PostgreSQL `quotes`, `quote_items`, `quotations`, `rfq_messages` | `tests/Feature/Rfq/RfqWorkflowTest.php` |
| **CI/CD & VPS Deployment** | [`deploy-production.yml`](file:///Users/labibhasan/Documents/AYC/.github/workflows/deploy-production.yml), [`scripts/deploy-production.sh`](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh) | Gated production deploy (`ENABLE_PRODUCTION_DEPLOYMENT=true`), Next.js release symlink `/var/www/ayaan/current` | Filesystem `/var/www/ayaan/releases/` and `/var/www/ayaan/shared/` | `tests/deploy-production-script.test.mjs` (55 tests passing) |
| **Health & Worker Observability** | [`App\Http\Controllers\Api\V1\HealthController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/HealthController.php) | Monitoring probes & deployment release gates | Redis worker registry `active_workers`, heartbeats | `tests/deploy-production-script.test.mjs` (Heartbeat tests #43–#51) |

---

## 📚 Complete Technical Documentation Directory

### 1. Architectural Strategy & Repository Layout
* **[`SYSTEM_OVERVIEW.md`](SYSTEM_OVERVIEW.md)**: Business scope, wholesale export model, customer and admin user journeys, core component topology.
* **[`ARCHITECTURE.md`](ARCHITECTURE.md)**: Full-stack infrastructure topology, single-pointer release filesystem layout, network routing, process model.
* **[`APPLICATION_MODULES.md`](APPLICATION_MODULES.md)**: Functional inventory of storefront, administrative suite, POS terminal, and backend modules.
* **[`CODEBASE_GUIDE.md`](CODEBASE_GUIDE.md)**: Repository directory tree walkthrough, conventions, naming patterns, file mappings.
* **[`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md)**: Executive project summary, stack versions, timeline, and platform capabilities.
* **[`architecture/documentation-inventory.md`](architecture/documentation-inventory.md)**: Master audit, classification, and status register for all 111 project documentation files.
* **[`architecture/documentation-reconstruction-report.md`](architecture/documentation-reconstruction-report.md)**: Project reconstruction completion report and verification ledger.

### 2. Backend Architecture, APIs & Data Models
* **[`BACKEND.md`](BACKEND.md)**: Laravel 13.x service layers, controllers, requests, models, and console commands.
* **[`API_REFERENCE.md`](API_REFERENCE.md)**: Complete REST API catalog, routes, schemas, headers, status codes, auth gates.
* **[`DATABASE.md`](DATABASE.md)**: PostgreSQL 16 schema, migrations, relations, indexes, data integrity, safe migration rules.
* **[`DATABASE_AND_DATA_MODEL.md`](DATABASE_AND_DATA_MODEL.md)**: Detailed entity-relationship dictionary, field definitions, lifecycle states.
* **[`CONFIGURATION_REFERENCE.md`](CONFIGURATION_REFERENCE.md)**: Exhaustive environment variable reference for frontend, backend, VPS, and CI/CD (zero secrets).

### 3. Frontend Architecture & User Interfaces
* **[`FRONTEND.md`](FRONTEND.md)**: Next.js 16 App Router, React 19, Tailwind CSS 4, UI design tokens, client state, chunk optimization.
* **[`CUSTOMER_STOREFRONT.md`](CUSTOMER_STOREFRONT.md)**: Storefront catalog discovery, hero banners, featured products ordering, cart, checkout, responsive layouts.
* **[`CUSTOMERS_AND_ADMINISTRATION.md`](CUSTOMERS_AND_ADMINISTRATION.md)**: Customer portal, Admin portal (`/ayc`), POS terminal, role-based access control.
* **[`ADMIN_POS_AND_PERMISSIONS.md`](ADMIN_POS_AND_PERMISSIONS.md)**: Point-of-Sale (POS) operations, walk-in customer creation, inventory deductions, RBAC matrix.
* **[`SEO_AND_SOCIAL_SHARING.md`](SEO_AND_SOCIAL_SHARING.md)**: Open Graph meta tags, Twitter/X cards, JSON-LD Schema.org structured data, sitemaps.

### 4. Commercial Workflows & Trade Documentation
* **[`COMMERCIAL_DOCUMENTS.md`](COMMERCIAL_DOCUMENTS.md)**: International export trade documents overview (Offer Sheets, Proforma Invoices, Commercial Invoices, Packing Lists).
* **[`PRODUCT_OFFER_SHEETS.md`](PRODUCT_OFFER_SHEETS.md)**: Pre-generation pipeline, image compression ($\le 1.5$ MB target, 2.0 MB limit), caching, pure PHP merger, order merge sequence.
* **[`PROFORMA_INVOICES.md`](PROFORMA_INVOICES.md)**: Order-specific PI generation, banking coordinates, calculations, email attachments.
* **[`DOCUMENT_STORAGE_AND_DELIVERY.md`](DOCUMENT_STORAGE_AND_DELIVERY.md)**: Disk storage hierarchy, atomic file writes, caching layers, 100% SHA-256 byte parity.
* **[`PRODUCTS_AND_CATALOG.md`](PRODUCTS_AND_CATALOG.md)**: Catalog lifecycle, 3-tier wholesale pricing, MOQ, serial numbers, manual position sorting, pinned hierarchy.
* **[`PRODUCT_CATALOG_AND_INVENTORY.md`](PRODUCT_CATALOG_AND_INVENTORY.md)**: Detailed catalog specifications and inventory management.
* **[`ORDERS_AND_CHECKOUT.md`](ORDERS_AND_CHECKOUT.md)**: Checkout pipeline, order state machine, idempotency protection, Order Placed confirmation modal.
* **[`ORDERS_PAYMENTS_AND_RECEIPTS.md`](ORDERS_PAYMENTS_AND_RECEIPTS.md)**: Order states, wire transfer receipts, payment verification, stock reservation.
* **[`PAYMENTS_AND_INVENTORY.md`](PAYMENTS_AND_INVENTORY.md)**: Payment methods, wire transfers, receipt proof upload, inventory deductions and restorations.
* **[`RFQ_AND_NOTIFICATIONS.md`](RFQ_AND_NOTIFICATIONS.md)**: Custom RFQ submission, tech-pack attachments, quote negotiation rounds, administrative quote builder.

### 5. Identity, Security & Access Control
* **[`AUTHENTICATION_AND_VERIFICATION.md`](AUTHENTICATION_AND_VERIFICATION.md)**: Sanctum token management, cryptographic verification tokens, token expiry, mandatory verified-only checkout gate.
* **[`GOOGLE_OAUTH.md`](GOOGLE_OAUTH.md)**: Google Socialite integration, customer-only boundary, account linking, verification rules.
* **[`SECURITY.md`](SECURITY.md)**: Dual-layer rate limiting (Nginx + Laravel), proxy trust rules, token protection, header stripping, upload restrictions.
* **[`CONFIGURATION_AND_SECURITY.md`](CONFIGURATION_AND_SECURITY.md)**: Operational security runbook, server hardening, file upload constraints.

### 6. Deployment, Operations & Runtime Maintenance
* **[`DEPLOYMENT.md`](DEPLOYMENT.md)**: Single-pointer zero-downtime deployment script, symlinks, release gates, rollback runbook.
* **[`DEPLOYMENT_AND_ROLLBACK.md`](DEPLOYMENT_AND_ROLLBACK.md)**: Dedicated emergency release rollback runbook, pointer restoration, process synchronization.
* **[`deployment/github-actions-vps-cicd.md`](deployment/github-actions-vps-cicd.md)**: GitHub Actions CI/CD guide, tri-tier separation, `ENABLE_PRODUCTION_DEPLOYMENT` repository variable gating, branch rules, and SSH deployment secrets.
* **[`deployment/production-infrastructure-migration.md`](deployment/production-infrastructure-migration.md)**: Migration runbook for transition from in-place directory to single-pointer shared-release layout.
* **[`deployment/shared-release-infrastructure-migration-runbook.md`](deployment/shared-release-infrastructure-migration-runbook.md)**: Companion runbook for shared-release architecture verification.
* **[`OPERATIONS_RUNBOOK.md`](OPERATIONS_RUNBOOK.md)**: Daily operations, maintenance commands, log locations, incident response.
* **[`PRODUCTION_OPERATIONS.md`](PRODUCTION_OPERATIONS.md)**: Production SOPs, health check API `/api/v1/health`, worker heartbeat monitoring.
* **[`PRODUCTION_STATE_AUDIT.md`](PRODUCTION_STATE_AUDIT.md)**: Live production VPS forensic audit report, runtime stack, schema introspection, business state ledger.
* **[`BACKUP_AND_RECOVERY.md`](BACKUP_AND_RECOVERY.md)**: PostgreSQL dumps, Redis snapshots, media backups, disaster recovery.
* **[`QUEUES_AND_BACKGROUND_JOBS.md`](QUEUES_AND_BACKGROUND_JOBS.md)**: Redis queues, Supervisor daemon configuration, worker jobs, worker heartbeat monitoring.
* **[`CACHING_AND_PERFORMANCE.md`](CACHING_AND_PERFORMANCE.md)**: Redis caching, filesystem PDF caching, query optimizations, memory management.
* **[`STORAGE_CLEANUP_INCIDENT_RECOVERY.md`](STORAGE_CLEANUP_INCIDENT_RECOVERY.md)**: Storage cleanup incident post-mortem, recovery runbook, media deduplication.
* **[`LOCAL_DEVELOPMENT.md`](LOCAL_DEVELOPMENT.md)**: Local prerequisites, environment seeding, and full-stack development workflow.

### 7. Quality Assurance, Testing & Troubleshooting
* **[`TESTING.md`](TESTING.md)**: Automated test suites (TypeScript, PHPUnit on PostgreSQL 16, 55 deployment safety tests), CI checks.
* **[`TESTING_AND_QUALITY.md`](TESTING_AND_QUALITY.md)**: Comprehensive test matrix, test data isolation, CI/CD pipeline checks.
* **[`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)**: Diagnostic runbooks for common operational failures and fixes.
* **[`GLOSSARY_AND_BUSINESS_RULES.md`](GLOSSARY_AND_BUSINESS_RULES.md)**: Authoritative business invariants, MOQ guidelines, trade terms, sorting rules.
* **[`KNOWN_ISSUES_AND_OPEN_WORK.md`](KNOWN_ISSUES_AND_OPEN_WORK.md)**: Technical debt log, ongoing infrastructure investigations, verified upstream notes.
* **[`CHANGELOG.md`](CHANGELOG.md)**: Chronological record of major architectural updates, migrations, and current baseline.

### 8. Historical QA Audits & Hotfix Suites (`qa/`)
*All 59 files in `docs/qa/` are preserved as immutable verification evidence, documenting hotfix cycles #15–#22, #23–#30, #31–#38, responsive audits, offer sheet recovery, and language system refactoring. Full catalog available in [`docs/architecture/documentation-inventory.md`](architecture/documentation-inventory.md).*
* **[`qa/2026-11-04-offersheet-exact-moq-production-verification.md`](qa/2026-11-04-offersheet-exact-moq-production-verification.md)**: Production verification of Offer Sheet Standard MOQ exact quantity display (PR #20).

### 9. Transactional Email System & Deliverability Audits (`email-audit/`)
* **[`email-audit/01_EMAIL_SYSTEM_ARCHITECTURE.md`](email-audit/01_EMAIL_SYSTEM_ARCHITECTURE.md)**: End-to-end transactional email subsystem architecture.
* **[`email-audit/02_EMAIL_TRIGGER_AND_TEMPLATE_MATRIX.md`](email-audit/02_EMAIL_TRIGGER_AND_TEMPLATE_MATRIX.md)**: Master matrix of 13 transactional triggers and templates.
* **[`email-audit/03_EMAIL_INFRASTRUCTURE_AND_DNS_AUDIT.md`](email-audit/03_EMAIL_INFRASTRUCTURE_AND_DNS_AUDIT.md)**: SMTP, TLS, and DNS records (SPF, DKIM, DMARC) audit.
* **[`email-audit/04_EMAIL_QUEUE_AND_FAILURE_HANDLING.md`](email-audit/04_EMAIL_QUEUE_AND_FAILURE_HANDLING.md)**: Outbox pattern, idempotency, retry mechanisms, and rate limits.
* **[`email-audit/05_COMMERCIAL_DOCUMENT_EMAIL_ATTACHMENT_MATRIX.md`](email-audit/05_COMMERCIAL_DOCUMENT_EMAIL_ATTACHMENT_MATRIX.md)**: Attachment compilation, size caps, and byte parity.
* **[`email-audit/06_EMAIL_TEMPLATE_QA_REPORT.md`](email-audit/06_EMAIL_TEMPLATE_QA_REPORT.md)**: Template design system, typography, responsive QA.
* **[`email-audit/07_EMAIL_END_TO_END_TEST_RESULTS.md`](email-audit/07_EMAIL_END_TO_END_TEST_RESULTS.md)**: Transactional test suite verification.
* **[`email-audit/08_PRODUCTION_MAIL_DELIVERY_VERIFICATION.md`](email-audit/08_PRODUCTION_MAIL_DELIVERY_VERIFICATION.md)**: Initial production mail deliverability audit.
* **[`email-audit/09_EMAIL_SECURITY_AND_PRIVACY_AUDIT.md`](email-audit/09_EMAIL_SECURITY_AND_PRIVACY_AUDIT.md)**: Security, credential protection, and privacy boundary audit.
* **[`email-audit/10_EMAIL_SYSTEM_GAP_AND_REMEDIATION_REGISTER.md`](email-audit/10_EMAIL_SYSTEM_GAP_AND_REMEDIATION_REGISTER.md)**: Remediation tracker for email subsystem.
* **[`email-audit/11_EMAIL_AUDIT_EXECUTIVE_REPORT.md`](email-audit/11_EMAIL_AUDIT_EXECUTIVE_REPORT.md)**: Master executive audit summary and scorecards.
* **[`email-audit/12_PRODUCTION_EMAIL_RECOVERY_AND_VERIFICATION.md`](email-audit/12_PRODUCTION_EMAIL_RECOVERY_AND_VERIFICATION.md)**: Production credential recovery and failed jobs forensic audit.
* **[`email-audit/13_PRODUCTION_EMAIL_AUTHENTICATION_AND_DELIVERY_RECOVERY.md`](email-audit/13_PRODUCTION_EMAIL_AUTHENTICATION_AND_DELIVERY_RECOVERY.md)**: Final SMTP credential verification, Hostinger session check, and recovery blueprint.

### 10. Security Architecture & Access Control Specifications (`security/`)
* **[`security/admin-storefront-preview-access/01_ARCHITECTURE_AUDIT_AND_IMPLEMENTATION_PLAN.md`](security/admin-storefront-preview-access/01_ARCHITECTURE_AUDIT_AND_IMPLEMENTATION_PLAN.md)**: Complete production architecture audit and secure implementation plan for Administrator Storefront Preview Access under regional geo-blocking.
* **[`security/admin-storefront-preview-access/02_IMPLEMENTATION_AND_TEST_REPORT.md`](security/admin-storefront-preview-access/02_IMPLEMENTATION_AND_TEST_REPORT.md)**: Implementation and test verification report for Administrator Storefront Preview Access under regional geo-blocking.
* **[`security/admin-storefront-preview-access/03_PRODUCTION_DEPLOYMENT_AND_LIVE_VERIFICATION.md`](security/admin-storefront-preview-access/03_PRODUCTION_DEPLOYMENT_AND_LIVE_VERIFICATION.md)**: Production deployment, edge Nginx hardening, and live behavioral verification report for Administrator Storefront Preview Access.
* **[`security/admin-storefront-preview-access/04_POST_DEPLOYMENT_HARDENING_AND_BROWSER_VERIFICATION.md`](security/admin-storefront-preview-access/04_POST_DEPLOYMENT_HARDENING_AND_BROWSER_VERIFICATION.md)**: Post-deployment security hardening, infrastructure fail-closed protections, and real headless browser E2E verification report.
* **[`security/admin-storefront-preview-access/05_API_ROUTE_POLICY_MATRIX.md`](security/admin-storefront-preview-access/05_API_ROUTE_POLICY_MATRIX.md)**: Exhaustive route-by-route security policy matrix, country enforcement rules, and preview grant permissions for all API route clusters.

---

## 🔒 Documentation Governance Rules

1. **Code & Server As Ground Truth**: The active source code, database migrations, and verified server state take absolute precedence over historical text or assumptions.
2. **Zero Fabrication**: Documentation must never invent planned features or speculative configurations. Unverified behaviors must be explicitly tagged `[Unverified]`.
3. **Flat Directory Invariant**: Core technical documentation files reside directly in `docs/` for seamless cross-linking and AI agent indexing.
4. **Zero Secret Exposure**: Passwords, private keys, API secrets, customer personal data, and payment receipt files must never be committed to git or printed in documentation.
