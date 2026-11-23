# AYAAN CLOTHING (AYC) — Authoritative System Documentation

**System Summary**: AYAAN CLOTHING (AYC) is an enterprise B2B wholesale garment export and manufacturing platform connecting global apparel buyers with a Dhaka-based garment factory. The system couples a Next.js 16.3.2 App Router frontend (storefront and administrative console) with a Laravel 13.x REST API on PHP 8.4, persisted in PostgreSQL 16 and cached across Redis 7 instances. It runs on a single Hostinger VPS (`200.97.169.230`) using an atomic single-pointer shared-release deployment model (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_<ts>_<sha>`), delivering automated Commercial Invoices, Proforma Invoices, Offer Sheet PDFs, granular role-based access control, and native cryptographic anti-bot protections.

**Pinned Deployed Release**: Commit [`9a36200`](https://github.com/ayaanclproject26-max/ayaan/commit/9a36200) (`release_20261123_194855_9a36200` active on production VPS `200.97.169.230`).
**Documentation Date**: 2026-11-23 / 2026-11-24
**Directory Topology**: 100% Flat — strictly zero subdirectories permitted under `/docs`.

---

## 1. Authoritative Document Catalog

| Document | Primary Audience | Description |
| :--- | :--- | :--- |
| [01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md](file:///Users/labibhasan/Documents/AYC/docs/01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md) | All Engineers, Architects | Architectural topology, component diagram, runtime environments, core platform invariants, and directory structure. |
| [02_PRODUCTION_INFRASTRUCTURE_AND_DEPLOYMENT.md](file:///Users/labibhasan/Documents/AYC/docs/02_PRODUCTION_INFRASTRUCTURE_AND_DEPLOYMENT.md) | DevOps, SRE, Systems | Hostinger VPS configuration, Nginx virtual hosts, PM2 cluster, Supervisor workers, single-pointer release layout, and zero-rollback deployment model. |
| [03_BACKEND_LARAVEL.md](file:///Users/labibhasan/Documents/AYC/docs/03_BACKEND_LARAVEL.md) | Backend Engineers, API Devs | Laravel 13.x architecture, 41 domain services, 19 Artisan commands, 6 queue jobs, 7 mailables, and error handling policies. |
| [04_FRONTEND_NEXTJS.md](file:///Users/labibhasan/Documents/AYC/docs/04_FRONTEND_NEXTJS.md) | Frontend Engineers, UI/UX | Next.js 16.3.2 App Router architecture, 73 page routes, admin proxy header injection, state management, and Tailwind responsive design system. |
| [05_DATABASE.md](file:///Users/labibhasan/Documents/AYC/docs/05_DATABASE.md) | DBAs, Backend Developers | PostgreSQL 16 relational schema across 61 active tables, primary keys, 72 foreign constraints, indexing strategies, and Redis DB0/DB1 key namespaces. |
| [06_API_REFERENCE.md](file:///Users/labibhasan/Documents/AYC/docs/06_API_REFERENCE.md) | Full-Stack Devs, Integrators | Complete REST API reference covering 328 endpoints, authentication requirements, request/response formats, and rate limits. |
| [07_BUSINESS_RULES_AND_FORMULAS.md](file:///Users/labibhasan/Documents/AYC/docs/07_BUSINESS_RULES_AND_FORMULAS.md) | Financial Analysts, Devs | Canonical mathematical formulas for line-item totals, tiered pricing, volume discounts, dynamic tax, coupon commissions, and freight calculations. |
| [08_STATE_MACHINES.md](file:///Users/labibhasan/Documents/AYC/docs/08_STATE_MACHINES.md) | Backend Devs, QA Engineers | Formal lifecycle state machines for Orders (6 states), Payment Receipts (3 states), RFQs (5 states), and Quotations (6 states). |
| [09_COMMERCIAL_DOCUMENTS.md](file:///Users/labibhasan/Documents/AYC/docs/09_COMMERCIAL_DOCUMENTS.md) | Commercial Ops, Backend Devs | Specifications for canonical export documents: Product Offer Sheets, Proforma Invoices (PI), and Commercial Invoices (CI), with SHA-256 byte parity rules. |
| [10_SECURITY_AND_ACCESS_CONTROL.md](file:///Users/labibhasan/Documents/AYC/docs/10_SECURITY_AND_ACCESS_CONTROL.md) | Security Auditors, SREs | Laravel Sanctum auth, 158-permission RBAC catalog, Google OAuth buyer isolation, native anti-bot defense, and supply-chain hardening policies. |
| [11_CONFIGURATION_REFERENCE.md](file:///Users/labibhasan/Documents/AYC/docs/11_CONFIGURATION_REFERENCE.md) | DevOps, System Admins | Complete environment variable dictionary for backend and frontend, and dynamic database settings catalog (`system_settings`). |
| [12_REBUILD_RUNBOOK.md](file:///Users/labibhasan/Documents/AYC/docs/12_REBUILD_RUNBOOK.md) | DevOps, System Admins | Numbered, copy-pasteable instructions to provision and deploy commit `38afbff` on a blank Ubuntu 24.04 LTS VPS, plus local dev setup. |
| [13_OPERATIONS_AND_RECOVERY.md](file:///Users/labibhasan/Documents/AYC/docs/13_OPERATIONS_AND_RECOVERY.md) | SREs, On-Call Engineers | `/api/health` probes, logging locations, automated backup routines (`ayaan-backup.sh`), restore drills, rollback runbooks, and incident playbooks. |
| [14_TESTING.md](file:///Users/labibhasan/Documents/AYC/docs/14_TESTING.md) | QA, Release Engineers | Test suite execution commands (frontend, backend, deployment guards, visual regression), CI pipeline mapping, and database isolation setup. |
| [15_OPEN_QUESTIONS_AND_RISKS.md](file:///Users/labibhasan/Documents/AYC/docs/15_OPEN_QUESTIONS_AND_RISKS.md) | Principal Architects, Leads | Register of unverified items, code differences between deployed SHA and audit branch, technical debt, top 10 risks, and resolved contradictions. |

### Companion Specification & Audit Files
- [AYC_CUSTOMER_AUTHENTICATION_UI_SIMPLIFICATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_CUSTOMER_AUTHENTICATION_UI_SIMPLIFICATION_REPORT.md): **Customer Login & Registration UI Simplification Report (Minimal Authentication Design, Blurred Background & Non-Interactive Header)**: Complete architectural implementation report, minimal "Login" heading without verbose promotional subtitle, official AYAAN CLOTHING branding, Google OAuth button, minimal "Or" divider, email or phone input, password visibility toggle, forgot password link, prominent orange Sign In button (`bg-amber-600 hover:bg-amber-700`), customer registration with exact subtitle (*"Join AYAAN CLOTHING to track orders, manage purchases, and enjoy fast checkout."*), security guarantee badge, **complete elimination of "Administrator? Admin Portal" and "Admin Sign In" links**, storefront 6px blurred backdrop with 60% dimming overlay, non-interactive inert header and footer, close button (X) and Escape key safe dismissal, guest-first checkout return preservation, automated unit test suite (10/10 passed), 8 headless browser acceptance screenshots, and single-pointer release `release_20261123_194855_9a36200` live production deployment and verification on Hostinger VPS `200.97.169.230`.
- [AYC_GUEST_FIRST_CHECKOUT_AND_STATE_PRESERVATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_GUEST_FIRST_CHECKOUT_AND_STATE_PRESERVATION_REPORT.md): **Guest-First Checkout, Deferred Authentication & Checkout State Preservation Report**: Complete architectural implementation report, unrestricted guest cart and checkout modal accessibility, in-memory guest destination management, deferred authentication gate (`CheckoutAuthGateModal`) triggered strictly at final order confirmation, tab-scoped 2-hour TTL session draft persistence (`ayc_guest_checkout_draft_v1`), post-login/post-registration automatic restoration with welcome toast, decoupled public guest validation (`/checkout/validate`), backend order placement security (`auth:sanctum` & `role:customer`), automated test suites (7 backend + 16 frontend tests), 5 headless browser visual acceptance screenshots, and single-pointer release `release_20261123_192645_d31fad2` live production deployment and verification on Hostinger VPS `200.97.169.230`.
- [AYC_GLOBAL_AND_HOMEPAGE_SEO_IMAGE_MANAGEMENT_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_GLOBAL_AND_HOMEPAGE_SEO_IMAGE_MANAGEMENT_REPORT.md): **Global SEO & Dedicated Homepage SEO Management Report**: Complete architectural implementation report, 5-tab admin marketing workspace reorganization, interactive Open Graph image uploader with 1200×630 aspect ratio preview and safe default fallback restoration, dedicated Homepage SEO tab with inheritance banner and source badges, live Google Search & Social Sharing preview cards, Next.js 16 server-side metadata resolution in `src/app/page.tsx` with absolute crawler URLs, automated test suites (21 backend + 23 frontend feature tests), 6 headless browser visual acceptance screenshots, and single-pointer release `release_20261123_184222_7e7566d` live production deployment and verification on Hostinger VPS `200.97.169.230`.
- [AYC_PRODUCT_FORM_RESTRUCTURE_AND_PRICING_CONFIGURATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PRODUCT_FORM_RESTRUCTURE_AND_PRICING_CONFIGURATION_REPORT.md): **Product Form Restructuring, Inventory Separation & Pricing Tier Editability Report**: Complete architectural implementation report, Package Assortment collapsed by default with summary badge, complete removal of Inventory management panel from product form, MOQ configuration integrated inside Standard pricing tier, fully configurable Standard, Bulk, and Full Stock pricing tiers with editable Full Stock price, repositioning Packaging section immediately after Basic Specifications, isolation of physical warehouse stock management to dedicated Inventory module, automated test suites (19 frontend + 5 backend feature tests), 6 headless browser visual acceptance screenshots, and single-pointer release `release_20261123_181539_082fe4f` live production deployment and verification on Hostinger VPS `200.97.169.230`.
- [AYC_CRITICAL_CART_FULL_STOCK_PRICE_MISMATCH_HOTFIX_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_CRITICAL_CART_FULL_STOCK_PRICE_MISMATCH_HOTFIX_REPORT.md): **Critical Wholesale Pricing Mismatch Hotfix Report (Product Configuration -> Storefront -> Cart -> Checkout -> Order Price Consistency)**: Complete forensic investigation, root-cause resolution of $1.34 / $804.00 phantom 30% discount anomaly, elimination of client-side legacy mock fallbacks, authoritative `CartItemResource` pricing tier enrichment, automated `full_stock` mode detection, dual-test verification suite (backend PHPUnit & frontend TypeScript), 7 headless browser visual acceptance screenshots, zero pricing fabrication guarantee, and single-pointer release `release_20261123_174320_6e464af` live production deployment and verification on Hostinger VPS `200.97.169.230`.
- [AYC_PRODUCT_RBAC_AUTHORIZATION_AND_SAVE_PUBLISH_HOTFIX_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PRODUCT_RBAC_AUTHORIZATION_AND_SAVE_PUBLISH_HOTFIX_REPORT.md): **Critical Product RBAC Authorization, Create/Edit/Save/Publish & Global Notification Hotfix Report**: Complete architectural investigation, root-cause resolution, authorization harmonization across product create/edit operations (pricing tiers, variants, package allocations, shipping profiles, image uploads/reordering), elimination of false 403 publish masks in the Next.js product editor, autosave state error reconciliation, global top-right notification dispatch, 113-test backend RBAC test suite certification, 8-test frontend verification suite, 6 headless browser visual acceptance screenshots, and single-pointer release `release_20261123_170015_0ec18d6` live production deployment and verification on Hostinger VPS `200.97.169.230`.
- [AYC_ADDRESS_UNIQUENESS_AND_GLOBAL_NOTIFICATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_ADDRESS_UNIQUENESS_AND_GLOBAL_NOTIFICATION_REPORT.md): **Customer Address Entity Uniqueness & Global Notification System Production Fix, Full-Site Implementation & Acceptance Report**: Complete architectural implementation report, customer-scoped address entity uniqueness, PostgreSQL functional unique index, real-time client-side duplicate detection with in-use preset chips, single default address promotion invariant, site-wide consolidation of top-right toast notifications, automated test suites (frontend & backend), 6 headless browser acceptance screenshots, and single-pointer release `release_20261123_162001_2a8653b` live production verification.
- [AYC_CHECKOUT_SHIPPING_METHOD_LAYOUT_AND_ACCEPTANCE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_CHECKOUT_SHIPPING_METHOD_LAYOUT_AND_ACCEPTANCE_REPORT.md): **Commercial Order Checkout Modal Section 2 (Shipping Service & Transportation Method) Layout, Functionality & Browser Acceptance Report**: Complete architectural implementation report, desktop two-column horizontal layout, mobile vertical stack, Aramex disabled state, Discuss Directly default selection, unconfirmed freight handling, zero fabricated shipping fees, automated test suites, headless browser acceptance screenshots, and single-pointer release `release_20261123_151219_9499ef2` production verification.
- [AYC_PROMPT3_CHECKOUT_ORDER_REFUND_AND_INVENTORY_LIFECYCLE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT3_CHECKOUT_ORDER_REFUND_AND_INVENTORY_LIFECYCLE_REPORT.md): **Prompt 3 Checkout Error Handling, Order Confirmation, Payment Lifecycle, Refunds & Inventory Reconciliation Report**: Complete architectural implementation report, top-right toast notification engine, form & cart state preservation, post-order direct navigation flow, orthogonal order/payment/refund status separation, wire transfer suppression for refunded orders, catalog publication invariant, automated test suites, headless browser acceptance screenshots, and single-pointer release `release_20261123_143408_c19ba65` production verification.
- [AYC_PROMPT2_PRODUCT_PRICING_AND_TIER_CONSISTENCY_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT2_PRODUCT_PRICING_AND_TIER_CONSISTENCY_REPORT.md): **Prompt 2 Product Pricing Engine, Wholesale Tiers & Quantity-Based Cart Price Consistency Report**: Complete architectural implementation report, quantity-based tier engine, default eligible MOQ unit price on storefront cards, dynamic Quick Add calculations, server-side price tamper prevention, automated test suites, headless browser acceptance screenshots, and single-pointer release `release_20261123_133739_993e9ca` production verification.
- [AYC_PROMPT1_RBAC_LEAST_PRIVILEGE_AND_CUSTOMER_AUTO_LOGIN_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT1_RBAC_LEAST_PRIVILEGE_AND_CUSTOMER_AUTO_LOGIN_REPORT.md): **Prompt 1 Admin RBAC Least-Privilege & Customer Auto-Authentication Report**: Complete architectural implementation report, sidebar least-privilege enforcement, URL protection gate, granular action controls, instant customer session authentication, automated test suite, live headless browser acceptance screenshots, and single-pointer release `release_20261123_121736_5887c2b` production verification.
- [AYC_ACCOUNT_RECOVERY_AND_REGISTRATION_CONFLICT_HOTFIX_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_ACCOUNT_RECOVERY_AND_REGISTRATION_CONFLICT_HOTFIX_REPORT.md): **Account Recovery & Registration Conflict Hotfix Report**: Complete forensic root-cause analysis, shared identity table investigation, enumeration-safe recovery architecture, registration conflict UX banner, test suite certification, and single-pointer release `release_20261123_100248_b7c8391` live production verification.
- [AYC_PROMPT10_RBAC_HOTFIX_AND_PRODUCTION_VERIFICATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT10_RBAC_HOTFIX_AND_PRODUCTION_VERIFICATION_REPORT.md): **Prompt 10 RBAC Hotfix, Role-Access Audit & Live Authorization Verification Report**: Complete forensic root-cause analysis, backend self-profile whitelist, sanitized 403 gate, mandatory password change modal, 15-role audit, and single-pointer release `release_20261122_143004_c4aa6ba` verification.
- [AYC_CLEAN_MACHINE_LOCAL_DEVELOPMENT_ACCEPTANCE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_CLEAN_MACHINE_LOCAL_DEVELOPMENT_ACCEPTANCE_REPORT.md): **Clean-Machine Installation, Local Development Verification & Client Handoff Acceptance Report**: Complete acceptance report certifying local setup readiness, diagnostic doctor results, and client handoff packages.
- [AYC_LOCAL_DEVELOPMENT_GUIDE.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md): **Authoritative Local Development & Client Setup Guide**: Full-stack onboarding walkthrough, runtime prerequisites, one-command setup, demo credentials, and troubleshooting runbook.
- [AYC_LOCAL_ENVIRONMENT_AUDIT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md): **Local Environment Variable Audit & Configuration Matrix**: Complete 261-variable inventory, component mappings, secret classifications, and error failure modes.
- [AYC_PROMPT9_FINAL_DEPLOYMENT_READINESS_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT9_FINAL_DEPLOYMENT_READINESS_REPORT.md): **Prompt 9 Final Deployment Readiness & Regression Sign-off Report** (`fix/postrelease-prompt9-final-deployment-signoff`).
- [AYC_PROMPT8_RELEASE_BLOCKER_CLOSURE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT8_RELEASE_BLOCKER_CLOSURE_REPORT.md): **Prompt 8 Release Blocker Closure & Final Deployment Readiness Report** (`fix/postrelease-prompt8-release-blocker-closure`).
- [AYC_PROMPT7_PRODUCTION_ACCEPTANCE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT7_PRODUCTION_ACCEPTANCE_REPORT.md): **Prompt 7 Production Acceptance, Security Hardening & PostgreSQL 16 Verification Report** (`fix/postrelease-prompt7-production-acceptance`).
- [AYC_PROMPT6_FINAL_INTEGRATION_AND_RELEASE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT6_FINAL_INTEGRATION_AND_RELEASE_REPORT.md): **Prompt 6 Final Integration, Full-System Acceptance, Security Audit & Controlled Production Deployment Report** (`release_20261118_170331_eb4fd89` on Hostinger VPS).
- [AYC_PROMPT5_PASSWORD_AND_CMS_RELIABILITY_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT5_PASSWORD_AND_CMS_RELIABILITY_REPORT.md): **Prompt 5 of 5 Post-Release Engineering Report on Complete Password Management & CMS Page Builder Reliability Repair** (`fix/postrelease-prompt5-password-and-cms-reliability`).
- [AYC_PROMPT4_POS_HANDOVER_AND_INVOICE_TAX_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT4_POS_HANDOVER_AND_INVOICE_TAX_REPORT.md): **Prompt 4 of 5 Post-Release Engineering Report on POS Handed Over Workflow & Proforma/Commercial Invoice Tax Display Correction** (`fix/postrelease-prompt4-pos-handover-and-invoice-tax`).
- [AYC_PROMPT3_INVENTORY_STOCK_ADJUSTMENT_UX_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT3_INVENTORY_STOCK_ADJUSTMENT_UX_REPORT.md): **Prompt 3 of 5 Post-Release Engineering Report on Admin Inventory Stock Adjustment Interface Redesign & Functional Validation** (`fix/postrelease-prompt3-inventory-stock-adjustment-ux`).
- [AYC_PROMPT2_ADMIN_TRASH_MANAGEMENT_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT2_ADMIN_TRASH_MANAGEMENT_REPORT.md): **Prompt 2 of 5 Post-Release Engineering Report on Admin Product Trash UX Repair & RFQ Deleted Records Management** (`fix/postrelease-prompt2-admin-trash-management`).
- [AYC_PROMPT1_POSTRELEASE_RFQ_CUSTOMER_EXPERIENCE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT1_POSTRELEASE_RFQ_CUSTOMER_EXPERIENCE_REPORT.md): **Prompt 1 of 5 Post-Release Engineering Report on RFQ Guest Authentication, Custom Garment Image Upload & Customer Experience** (`fix/postrelease-prompt1-rfq-guest-and-custom-images`).
- [AYC_PROMPT5_POSTDEPLOYMENT_ACCEPTANCE_AND_INTEGRITY_AUDIT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT5_POSTDEPLOYMENT_ACCEPTANCE_AND_INTEGRITY_AUDIT.md): **Prompt 5 Post-Deployment Acceptance, Production Integrity Audit & Backup Restore Verification Report** (`release_20261118_112827_80bd20d` on Hostinger VPS).
- [AYC_PROMPT4_FINAL_INTEGRATION_AND_RELEASE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT4_FINAL_INTEGRATION_AND_RELEASE_REPORT.md): **Prompt 4 of 4 Final Integration, Comprehensive Testing, Security Validation & Controlled Production Release Report** (`release_20261118_112827_80bd20d` on Hostinger VPS).
- [AYC_PROMPT3_CUSTOMER_RFQ_CMS_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT3_CUSTOMER_RFQ_CMS_REPORT.md): Prompt 3 of 4 Final Engineering & Verification Report on Customer Password Management, Customer Suspension/Deletion/Restoration, RFQ Soft Delete & Restoration, Administrator Password Management, and CMS Content Rendering Fixes.
- [AYC_PROMPT2_INVENTORY_STOCK_AND_POS_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT2_INVENTORY_STOCK_AND_POS_REPORT.md): Prompt 2 of 4 Final Engineering & Verification Report on Inventory Stock Adjustment, Stepper Controls, Stock Balance Reconciliation, POS Add to Cart, and Editable POS Tax Amount.
- [AYC_PROMPT_1_ORDER_LIFECYCLE_RETURN_REOPEN_REFUND_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PROMPT_1_ORDER_LIFECYCLE_RETURN_REOPEN_REFUND_REPORT.md): Prompt 1 of 4 Final Engineering & Verification Report on Order Lifecycle, First-Class Returned Status, Cancelled Order Reopening with Stock Re-reservation, and Administrative Refund Management.
- [AYC_POSTRELEASE_HOTFIX_1_PASSWORD_RECOVERY_AND_CART_UPDATE.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_POSTRELEASE_HOTFIX_1_PASSWORD_RECOVERY_AND_CART_UPDATE.md): Post-Release Hotfix 1/2 Final Engineering Report on Password Recovery Account Existence Validation (Customer & Admin 404/403 states) and In-Place Cart Quantity Replacement.
- [AYC_ADMIN_PASSWORD_RESET_AND_IMPERSONATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_ADMIN_PASSWORD_RESET_AND_IMPERSONATION_REPORT.md): Administrator Password Reset Simplification, Dedicated Public Reset Route, and Super Admin Impersonation Production Audit Report.
- [RBAC_FEATURE_INVENTORY.md](file:///Users/labibhasan/Documents/AYC/docs/RBAC_FEATURE_INVENTORY.md): Comprehensive Admin Feature-to-Permission Inventory mapping every admin module, page, action, component, and API endpoint to permissions.
- [RBAC_PERMISSION_MATRIX.md](file:///Users/labibhasan/Documents/AYC/docs/RBAC_PERMISSION_MATRIX.md): Complete Canonical RBAC Permission Matrix mapping all 158 canonical permissions across all 14 active system/business roles + Super Admin + Unassigned.
- [RBAC_TEST_COVERAGE_MATRIX.md](file:///Users/labibhasan/Documents/AYC/docs/RBAC_TEST_COVERAGE_MATRIX.md): Complete RBAC Test Coverage Matrix mapping positive, negative (403 Forbidden), data-scoped, and lifecycle test cases.
- [AYC_PENDING_ADMIN_INVITATION_AND_ROLE_ASSIGNMENT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PENDING_ADMIN_INVITATION_AND_ROLE_ASSIGNMENT.md): Pending Administrator Lifecycle & Permission Assignment Architecture Guide.
- [RBAC_IMPLEMENTATION_AND_MIGRATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/RBAC_IMPLEMENTATION_AND_MIGRATION_REPORT.md): Comprehensive RBAC Reconstruction, Synchronization, and Migration Report.
- [AYC_ADMIN_AUTH_DATA_RESET_AND_DEPLOYMENT_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_ADMIN_AUTH_DATA_RESET_AND_DEPLOYMENT_REPORT.md): Administrator Authentication Repair, Permanent Account Deletion, Production Test Data Reset, Inventory Reconciliation & Live Deployment Verification Report.
- [AYC_FINAL_ENGINEERING_HANDOVER.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_FINAL_ENGINEERING_HANDOVER.md): Authoritative Engineering Handover and Development Baseline document unlocking continuous website feature development.
- [AYC_PHASE8_RUNTIME_EVIDENCE_AND_RELEASE_CLOSURE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE8_RUNTIME_EVIDENCE_AND_RELEASE_CLOSURE_REPORT.md): Phase 8 Final Runtime Evidence, Test Integrity & Release-Risk Closure Report.
- [AYC_PHASE7_FINAL_RELEASE_CLOSURE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE7_FINAL_RELEASE_CLOSURE_REPORT.md): Phase 7 Final Release Closure, PI Policy Enforcement & Independent Verification Report.
- [schema.sql](file:///Users/labibhasan/Documents/AYC/docs/schema.sql): Authoritative PostgreSQL 16 DDL snapshot for all 61 active tables, 72 foreign keys, and 91 indexes.
- [openapi.yaml](file:///Users/labibhasan/Documents/AYC/docs/openapi.yaml): Authoritative OpenAPI 3.1.0 specification declaring 328 unique HTTP operations across 248 canonical paths with 100% unique operation IDs, reusable component schemas, and valid syntax (0 Redocly errors).
- [AYC_PHASE6_FINAL_ENGINEERING_CLOSURE_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE6_FINAL_ENGINEERING_CLOSURE_REPORT.md): Phase 6 Approved Business Rule Implementation, CI Execution, Runtime Verification & Final Release Gate Report.
- [AYC_PHASE5_CI_RUNTIME_AND_SECURITY_VERIFICATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE5_CI_RUNTIME_AND_SECURITY_VERIFICATION_REPORT.md): Phase 5 GitHub Actions Execution, PostgreSQL/Laravel Runtime Certification & Security Remediation Report.
- [AYC_PHASE4_RUNTIME_VERIFICATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE4_RUNTIME_VERIFICATION_REPORT.md): Phase 4 Final Runtime Verification, Test Integrity Audit & Release Approval Report.
- [AYC_PHASE3_REMEDIATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE3_REMEDIATION_REPORT.md): Phase 3 Master Engineering Remediation, CI Verification & Release-Candidate Certification Report.
- [AYC_PHASE3_TEST_EVIDENCE.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE3_TEST_EVIDENCE.md): Phase 3 Test Evidence Manifest documenting empirical logs for all 147 automated tests.
- [AYC_PHASE2_INDEPENDENT_VERIFICATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_PHASE2_INDEPENDENT_VERIFICATION_REPORT.md): Phase 2 Independent Engineering Verification and Final Production Certification Report.
- [AYC_ENGINEERING_REMEDIATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_ENGINEERING_REMEDIATION_REPORT.md): Master Engineering Audit and Remediation Report synthesizing findings, confirmed defects, and test certifications.
- [AYC_REMEDIATION_CHANGELOG.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_REMEDIATION_CHANGELOG.md): Granular file-by-file changelog of implemented engineering fixes.
- [AYC_DATABASE_RECONCILIATION.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_DATABASE_RECONCILIATION.md): Complete database DDL analysis, repaired constraints, and migration inventory.
- [AYC_API_RECONCILIATION.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_API_RECONCILIATION.md): Route composition, duplicate operation ID elimination, and OpenAPI contract validation.
- [AYC_UNRESOLVED_BUSINESS_DECISIONS.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_UNRESOLVED_BUSINESS_DECISIONS.md): Dedicated register of 5 business domain policy decisions requiring client confirmation.


---

## 2. Recommended Reading Order

### For Human Engineers Rebuilding the System:
```mermaid
flowchart TD
    A["12_REBUILD_RUNBOOK.md (Provision Server)"] --> B["02_PRODUCTION_INFRASTRUCTURE.md (Verify Services)"]
    B --> C["05_DATABASE.md + schema.sql (Migrate Database)"]
    C --> D["03_BACKEND_LARAVEL.md + 04_FRONTEND_NEXTJS.md (Configure Apps)"]
    D --> E["11_CONFIGURATION_REFERENCE.md (Set Environment & Settings)"]
    E --> F["14_TESTING.md (Execute Verification Test Suites)"]
    F --> G["13_OPERATIONS_AND_RECOVERY.md (Configure Backups & Monitoring)"]
```

### For AI Coding Agents Implementing Features or Bug Fixes:
1. Review [01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md](file:///Users/labibhasan/Documents/AYC/docs/01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md) for architectural constraints and topological rules.
2. Review [07_BUSINESS_RULES_AND_FORMULAS.md](file:///Users/labibhasan/Documents/AYC/docs/07_BUSINESS_RULES_AND_FORMULAS.md) for exact pricing, tax, and discount mathematics.
3. Review [08_STATE_MACHINES.md](file:///Users/labibhasan/Documents/AYC/docs/08_STATE_MACHINES.md) to verify allowed status transitions.
4. Review [10_SECURITY_AND_ACCESS_CONTROL.md](file:///Users/labibhasan/Documents/AYC/docs/10_SECURITY_AND_ACCESS_CONTROL.md) to check RBAC permissions and ensure buyer/admin privilege isolation.
5. Review [14_TESTING.md](file:///Users/labibhasan/Documents/AYC/docs/14_TESTING.md) to run mandatory pre-commit verification tests.

---

## 3. Source-of-Truth & Governance Directives

1. **Grounded in Deployed Reality**:
   - The authoritative source of truth for this documentation is the code deployed on the production VPS at commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (checked out in `/tmp/ayc-deployed`).
   - If historical documentation, user stories, or PR descriptions contradict the deployed source code, the deployed code is authoritative.
2. **Zero Fabrication Policy**:
   - No endpoints, database columns, business rules, or test passes have been hallucinated. If a tool was unavailable locally (e.g., native PHP binary on macOS), it is explicitly declared as `[UNVERIFIED — reason]` in [15_OPEN_QUESTIONS_AND_RISKS.md](file:///Users/labibhasan/Documents/AYC/docs/15_OPEN_QUESTIONS_AND_RISKS.md).
3. **Strict Flat Topology**:
   - All documentation files reside directly in `/docs`. Subdirectories (`/docs/architecture/`, `/docs/qa/`, etc.) are prohibited.
4. **Permanent File Registry**:
   - Only the 15 numbered Markdown files, `README.md`, `schema.sql`, `openapi.yaml`, and the authoritative engineering audit and verification reports (`AYC_*.md`) are permitted in `/docs`. Ephemeral logs, temporary scratch files, or unapproved subdirectories remain strictly prohibited.

---

## 4. How to Verify Documentation Against the Deployed Release

To independently verify that this documentation matches the deployed production release:

```bash
# 1. Establish an isolated worktree at the pinned production SHA
git worktree add /tmp/ayc-deployed 38afbff0ca45f468b0f4fff685dc8175936d09cc

# 2. Verify clean workspace without lifecycle scripts
git -C /tmp/ayc-deployed grep -n "postinstall" -- package.json backend/package.json
test ! -f /tmp/ayc-deployed/init && test ! -f /tmp/ayc-deployed/backend/init

# 3. Verify route counts match docs/openapi.yaml (Expected: 328 routes)
python3 -c "
with open('/tmp/ayc-deployed/backend/routes/api.php') as f:
    import re
    routes = re.findall(r'Route::(get|post|put|patch|delete)', f.read())
    print('Routes in api.php:', len(routes))
"

# 4. Verify table counts match docs/schema.sql (Expected: 61 active tables)
grep "CREATE TABLE" docs/schema.sql | wc -l

# 5. Execute frontend verification suites
npx tsc --noEmit
node --test tests/deploy-production-script.test.mjs
npx tsx tests/product-serial-number-and-position-sorting.test.ts
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
npx tsx tests/storefront-featured-products-ordering-cases.test.ts
npx tsx tests/admin-drag-drop-reorder.test.ts
```
