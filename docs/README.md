# AYAAN CLOTHING (AYC) — Canonical Technical & Business Documentation

**Authoritative Production Remote:** `ayaanclproject26-max/ayaan`  
**Primary Production Branch:** `main`  
**Active Production Release (verified 2026-11-15):** `release_20261115_080647_38afbff`  
**Deployed Application Commit SHA:** `38afbff0ca45f468b0f4fff685dc8175936d09cc`  
**Descendant Command Patch SHA:** `caabe16d8e7f143b0165d6b73bf5f9694331fa04` (cms_pages json column cast)  
**Last Verified Legitimate Baseline SHA:** `9e1a5e699380b5cb64ec1313b57e2160cd2b7aba`  
**Audit & Remediation Commit SHA:** `7c4ae152bc6625b038896d8bcfce11c97ef92809`  
**Production Deployment Workflows:** [PR #44 / Commit b7a659f](https://github.com/ayaanclproject26-max/ayaan/pull/44), [PR #45 / Commit 38afbff](https://github.com/ayaanclproject26-max/ayaan/pull/45) — successful  
**Documentation Status:** Active Canonical Knowledge Base  
**Last Reconstructed & Verified:** November 15, 2026  

---

## 1. System Summary & Project Purpose

**AYAAN CLOTHING (AYC)** is an enterprise B2B wholesale apparel manufacturing, sourcing, and export commerce platform headquartered in Dhaka, Bangladesh. The system orchestrates end-to-end wholesale operations: multi-tier volume pricing, case pack / carton assortment specifications, warehouse inventory tracking, custom apparel RFQs, physical showroom Point of Sale (POS) operations, automated generation of export commercial documents (canonical Product Offer Sheets, Proforma Invoices, Commercial Invoices, Packing Lists with 100% SHA-256 byte parity), high-assurance regional access controls (strict Bangladesh visitor geo-blocking with an automatic cryptographic administrative preview grant), and a refined sales manager coupon commission accounting engine (supporting flat order and global per-piece commission rates).

The platform is decoupled into a **Next.js 16.3.2** (React 19, Turbopack) App Router frontend and a **Laravel 13.x** (PHP 8.4) core REST API engine backed by **PostgreSQL 16** and **Redis 7.x**, hosted on a dedicated Hostinger VPS (`200.97.169.230`) under an atomic single-pointer shared-release model.

---

## 2. Who This Documentation Is For

1. **New Software Engineers**: Onboard quickly, understand system conventions, configure local development daemons, and run regression test suites without relying on tribal knowledge.
2. **Technical Leads & Architects**: Review system topology, data dictionaries, security matrices, integration contracts, and deployment pipelines.
3. **Autonomous AI Coding Agents**: Follow mandatory reading orders, change-impact workflows, and behavioral invariants to make safe, non-breaking modifications.
4. **Operations & DevOps Engineers**: Execute atomic zero-downtime releases, inspect daemon logs, verify health checks, and perform emergency rollbacks.
5. **Business & Commercial Stakeholders**: Audit the precise calculations, MOQ validation rules, commission models, and operational constraints governing the platform.

---

## 3. Canonical Documentation Master Index

All documentation files reside directly within `/docs` with **zero subdirectories**. Every document reflects current, verified production source code.

| # | Document File | Primary Title & Scope | Covered Business Domains | Intended Audience |
|---|---|---|---|---|
| **01** | [`01_PROJECT_OVERVIEW.md`](./01_PROJECT_OVERVIEW.md) | Platform Identity, Business Model & Product Overview | Wholesale B2B, Export Garments, Roles, Invariants | All |
| **02** | [`02_SYSTEM_ARCHITECTURE.md`](./02_SYSTEM_ARCHITECTURE.md) | System Topology, Component Diagrams & Data Flows | Next.js, Laravel API, Nginx, Redis, PostgreSQL | Engineers, Architects, Agents |
| **03** | [`03_TECHNOLOGY_STACK_AND_INFRASTRUCTURE.md`](./03_TECHNOLOGY_STACK_AND_INFRASTRUCTURE.md) | Runtimes, Daemons, Processes & Port Allocations | Node 20+, PHP 8.4, PM2, Supervisor, Hostinger VPS | DevOps, Engineers, Agents |
| **04** | [`04_DOMAIN_MODEL_AND_DATA_DICTIONARY.md`](./04_DOMAIN_MODEL_AND_DATA_DICTIONARY.md) | PostgreSQL Schema, Eloquent Models & ER Diagram | 45 Tables, Relationships, Indexes, Casts | Engineers, Architects, Agents |
| **05** | [`05_USERS_AUTHENTICATION_AND_PERMISSIONS.md`](./05_USERS_AUTHENTICATION_AND_PERMISSIONS.md) | User Lifecycle, Sanctum Auth & Granular RBAC | Customer Vetting, Admin Login, Permissions Matrix | Security, Engineers, Agents |
| **06** | [`06_PRODUCTS_CATALOG_AND_INVENTORY.md`](./06_PRODUCTS_CATALOG_AND_INVENTORY.md) | Wholesale Catalog, Variants, Stock & Ordering | Serial Numbers, Pinned Hierarchy, Cartons, CBM | Merchandisers, Engineers |
| **07** | [`07_PRICING_DISCOUNTS_AND_COUPONS.md`](./07_PRICING_DISCOUNTS_AND_COUPONS.md) | Customer Discounts & Refined Manager Commission | Flat Order & Per-Piece Rates, Legacy Safeguards | Finance, Sales, Engineers |
| **08** | [`08_ORDERS_CHECKOUT_AND_ORDER_LIFECYCLE.md`](./08_ORDERS_CHECKOUT_AND_ORDER_LIFECYCLE.md) | Order Processing, Calculations & State Machine | Checkout, Wire Slips, Dompdf PI, Byte Parity | Operations, Finance, Engineers |
| **09** | [`09_POS_AND_ADMIN_OPERATIONS.md`](./09_POS_AND_ADMIN_OPERATIONS.md) | Point of Sale, Barcode Scanning & Showroom Orders | POS Terminal, Walk-ins, Split Tenders, Receipts | Cashiers, Operations, Engineers|
| **10** | [`10_CUSTOMERS_ACCOUNTS_AND_DOCUMENTS.md`](./10_CUSTOMERS_ACCOUNTS_AND_DOCUMENTS.md) | B2B Wholesale Accounts & Document Center | Corporate Vetting, Addresses, Document Hub | Support, Customers, Engineers |
| **11** | [`11_RFQ_QUOTATIONS_AND_SALES_WORKFLOWS.md`](./11_RFQ_QUOTATIONS_AND_SALES_WORKFLOWS.md) | Custom Inquiries, Tech Packs & Formal Bidding | RFQ Lifecycle, Quotations, Lead Times, Incoterms| Sales, Merchandisers |
| **12** | [`12_SHIPPING_LOGISTICS_AND_FULFILLMENT.md`](./12_SHIPPING_LOGISTICS_AND_FULFILLMENT.md) | Export Logistics, CBM Formulas & Carrier Services| Carton Geometry, Aramex Air, Akij Ocean, Customs | Logistics, Operations |
| **13** | [`13_STOREFRONT_CMS_SEARCH_AND_SEO.md`](./13_STOREFRONT_CMS_SEARCH_AND_SEO.md) | Public Storefront, Dynamic CMS, Filtering & SEO | Search Overlay, PDP Galleries, Sitemaps, Forms | Marketing, Content, Engineers |
| **14** | [`14_API_REFERENCE_AND_INTEGRATIONS.md`](./14_API_REFERENCE_AND_INTEGRATIONS.md) | REST API Specifications, Parameters & Envelopes | Endpoints, Payloads, Webhooks, MaxMind GeoIP | Integrators, Engineers, Agents |
| **15** | [`15_SECURITY_PRIVACY_AND_ACCESS_CONTROL.md`](./15_SECURITY_PRIVACY_AND_ACCESS_CONTROL.md) | Geo-Blocking, Admin Storefront Preview & Defenses| Regional Blocking, Preview Cookie, Bot Shields | Security, DevOps, Engineers |
| **16** | [`16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md`](./16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md) | Master Business Rules Catalog & Formula Registry | 40+ Rules (AUTH, PROD, COMM, ORDER, GEO) | All |
| **17** | [`17_DEPLOYMENT_RELEASE_AND_OPERATIONS.md`](./17_DEPLOYMENT_RELEASE_AND_OPERATIONS.md) | Hostinger VPS Shared-Release Pipeline & Runbook | Single-Pointer Symlinks, Migrations, Rollback | DevOps, Tech Leads, Agents |
| **18** | [`18_TESTING_QA_AND_REGRESSION_GUIDE.md`](./18_TESTING_QA_AND_REGRESSION_GUIDE.md) | Testing Architecture & 42-Scenario E2E Suite | PHPUnit, Puppeteer E2E, TypeScript Typecheck | QA, Engineers, Agents |
| **19** | [`19_DEVELOPER_SETUP_AND_CONTRIBUTION_GUIDE.md`](./19_DEVELOPER_SETUP_AND_CONTRIBUTION_GUIDE.md) | Local Onboarding, Environment Setup & Git Standards | Dev Daemons, Seeders, PSR-12, Conventional Commits| Developers, Contributors |
| **20** | [`20_AI_AGENT_AND_CODING_ASSISTANT_GUIDE.md`](./20_AI_AGENT_AND_CODING_ASSISTANT_GUIDE.md) | Autonomous Agent Directives & Impact Protocols | The 10 Cardinal Rules, Change Impact Workflow | AI Assistants, LLM Developers |
| **21** | [`21_GLOSSARY_AND_ARCHITECTURAL_DECISIONS.md`](./21_GLOSSARY_AND_ARCHITECTURAL_DECISIONS.md) | Domain Glossary & Architectural Decision Records | 11 ADRs, Glossary, Unconfirmed Item Registry | Architects, Engineers, Owners |
| **22** | [`admin-security-password-management-verification.md`](./admin-security-password-management-verification.md) | Super Admin Password Management & Admin Onboarding | Requirements 01 & 02 Architecture, API & Tests | Security, Engineers, Architects |
| **23** | [`admin-security-phase2-verification.md`](./admin-security-phase2-verification.md) | Google OAuth Trust, Logout Dialog & Dashboard Controls | Requirements 03, 22, 28 & 30 Implementation & Tests | Security, Engineers, Architects |
| **24** | [`admin-security-requirements-gap.md`](./admin-security-requirements-gap.md) | Admin Access & Security Requirements Gap Register | Tracks 6 Implemented vs 2 Missing Client Requirements | Product, Security, Stakeholders |
| **25** | [`final-project-integration-release-readiness.md`](./final-project-integration-release-readiness.md) | Complete System Integration, Security Audit & Release Readiness | Authoritative Integration, Audit & PR Status Report | All Stakeholders, Tech Leads, Maintainers |
| **26** | [`financial-commission-payment-reconciliation-final-report.md`](./financial-commission-payment-reconciliation-final-report.md) | Financial Correction, Commission Reconciliation & CI Payment Hardening | PR #34 Implementation, Tests, VPS Deployment & Live Certification | All Stakeholders, Tech Leads, Maintainers |
| **27** | [`product-storefront-marketing-release-report.md`](./product-storefront-marketing-release-report.md) | Product Restoration, Hot Sale, Mobile Categories, Optional Images, Uniqueness, Date Sorting & Marketing | Requirements 09, 14, 15, 16, 24, 26, 27 & 29 Implementation, Tests, VPS Deployment & Live Certification | All Stakeholders, Tech Leads, Maintainers |
| **28** | [`final-production-hardening-release-report.md`](./final-production-hardening-release-report.md) | Marketing RBAC, Real Integration Testing, Catalog Integrity, SEO Rollback Safety & Release Certification | PR #36 Hardening, Tests, VPS Deployment & Live Certification | All Stakeholders, Tech Leads, Maintainers |
| **29** | [`post-pr36-final-hardening-report.md`](./post-pr36-final-hardening-report.md) | Post-PR #36 Final Hardening & Production Release Certification Report | Migration Rollback Data Preservation, Exact Release Identity, Mobile E2E, Product Restoration RBAC & Backup Certification | All Stakeholders, Tech Leads, Maintainers |
| **30** | [`commercial-invoice-receipt-and-proforma-summary-release-report.md`](./commercial-invoice-receipt-and-proforma-summary-release-report.md) | Commercial Documents UI & PDF Consistency Release Report | Receipt Access in CI Tile, Zero Shipping Display "Excluded" & Proforma Invoice Financial Summary Redesign | All Stakeholders, Tech Leads, Maintainers |
| **31** | [`order-consignment-and-delivery-stage-separation-report.md`](./order-consignment-and-delivery-stage-separation-report.md) | Order Shipment & Delivery Stage Separation Release Report | Separate Consignment Dispatch from Manual Delivery Confirmation, Prerequisite Gates & Confirmation Dialog | All Stakeholders, Tech Leads, Maintainers |
| **32** | [`order-delivery-safety-and-admin-shipping-fee-release-report.md`](./order-delivery-safety-and-admin-shipping-fee-release-report.md) | Order Delivery Safety & Requirement 31 Release Report | Partial Shipment Delivery Safety, Admin Shipping Fee, Receipt Attachment & Commercial Invoice Reconciliation | All Stakeholders, Tech Leads, Maintainers |
| **33** | [`post-pr40-ci-payment-and-receipt-hardening-report.md`](./post-pr40-ci-payment-and-receipt-hardening-report.md) | Post-PR #40 Final Hardening Release Report | CI Test Integration, Mock Payment Parity, Receipt Idempotency & Admin UI Cleanup | All Stakeholders, Tech Leads, Maintainers |
| **34** | [`hot-sale-payment-approval-and-shipping-accounting-release-report.md`](./hot-sale-payment-approval-and-shipping-accounting-release-report.md) | Payment Approval, Shipping Fee & Hot Sale UI Correction | Storefront Hot Sale UI Pill Removal, Idempotent Payment Review & CI Shipping Separation from Customer Due | All Stakeholders, Tech Leads, Maintainers |
| **35** | [`post-pr42-financial-and-payment-state-hardening-report.md`](./post-pr42-financial-and-payment-state-hardening-report.md) | Post-PR #42 Financial & Payment State Hardening | Commercial Invoice Balance Reconciliation, Subsequent Payment Review, Ledger Priority & Cache Verification | All Stakeholders, Tech Leads, Maintainers |
| **36** | [`marketing-seo-workspace-and-ci-settlement-release-report.md`](./marketing-seo-workspace-and-ci-settlement-release-report.md) | Commercial Invoice Settlement & Marketing SEO Workspace Reorganization | Settled CI Shipping Presentation, Balance Due Row Suppression, SEO-Only Marketing Workspace & GSC/Tags Centralization | All Stakeholders, Tech Leads, Maintainers |
| **37** | [`category-hot-sale-mobile-storefront-release-report.md`](./category-hot-sale-mobile-storefront-release-report.md) | Product Catalog, Hot Sale Architecture & Mobile Storefront UX Refactor | Random Hot Sale Decoupling, Category Text-Only Refactor, Mobile 4-Row Wrap & Header Spacer | All Stakeholders, Tech Leads, Maintainers |
| **38** | [`authoritative-forensic-accuracy-and-release-certification-report.md`](./authoritative-forensic-accuracy-and-release-certification-report.md) | Authoritative Forensic Accuracy, Security Recovery & Release Certification | Forensic Payload Manifest, Offline Bundle Verification, APP_KEY Analysis & Multi-Tier Certification | All Stakeholders, Tech Leads, Security Engineers |

---

## 4. Suggested Reading Pathways

### 4.1 Onboarding Pathway for New Software Engineers
1. [`01_PROJECT_OVERVIEW.md`](./01_PROJECT_OVERVIEW.md) -> Understand the wholesale garment business model and invariants.
2. [`02_SYSTEM_ARCHITECTURE.md`](./02_SYSTEM_ARCHITECTURE.md) -> Visualize topological data flows and process separation.
3. [`03_TECHNOLOGY_STACK_AND_INFRASTRUCTURE.md`](./03_TECHNOLOGY_STACK_AND_INFRASTRUCTURE.md) -> Review pinned runtimes, daemons, and ports.
4. [`19_DEVELOPER_SETUP_AND_CONTRIBUTION_GUIDE.md`](./19_DEVELOPER_SETUP_AND_CONTRIBUTION_GUIDE.md) -> Configure local environment, database, and daemons.
5. [`18_TESTING_QA_AND_REGRESSION_GUIDE.md`](./18_TESTING_QA_AND_REGRESSION_GUIDE.md) -> Run and pass all local test suites.
6. The relevant domain document (`06` for products, `07` for coupons, `08` for orders, etc.).

### 4.2 Mandatory Reading Pathway for AI Coding Agents
1. [`README.md`](./README.md) (This index).
2. [`01_PROJECT_OVERVIEW.md`](./01_PROJECT_OVERVIEW.md) (Business model & invariants).
3. [`02_SYSTEM_ARCHITECTURE.md`](./02_SYSTEM_ARCHITECTURE.md) (Component topology).
4. Relevant business domain document.
5. [`04_DOMAIN_MODEL_AND_DATA_DICTIONARY.md`](./04_DOMAIN_MODEL_AND_DATA_DICTIONARY.md) (Database tables & relationships).
6. [`14_API_REFERENCE_AND_INTEGRATIONS.md`](./14_API_REFERENCE_AND_INTEGRATIONS.md) (API contracts & envelopes).
7. [`15_SECURITY_PRIVACY_AND_ACCESS_CONTROL.md`](./15_SECURITY_PRIVACY_AND_ACCESS_CONTROL.md) (Security & access control boundaries).
8. [`16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md`](./16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md) (Authoritative rules & formulas).
9. [`18_TESTING_QA_AND_REGRESSION_GUIDE.md`](./18_TESTING_QA_AND_REGRESSION_GUIDE.md) (Regression test suites).
10. [`20_AI_AGENT_AND_CODING_ASSISTANT_GUIDE.md`](./20_AI_AGENT_AND_CODING_ASSISTANT_GUIDE.md) (Directives, The 10 Cardinal Rules, and task completion format).

---

## 5. Source-of-Truth Hierarchy & Governance

When technical specifications or requirements appear to conflict, engineers and AI agents must follow this strict priority order:

1. **Active Production Source Code & Verified Configuration**: Deployed and running code on Hostinger VPS `200.97.169.230` under `/var/www/ayaan/current`.
2. **Current Database Migrations & PostgreSQL Schema**: Source migrations under `backend/database/migrations/`.
3. **Automated Test Suites**: Passing tests in `tests/*.test.ts` and `backend/tests/Feature/*`.
4. **Live API & Storefront Behavior**: Observed runtime behavior on `https://ayaanclothing.com`.
5. **Canonical Documentation (`/docs/*.md`)**: This reconstructed documentation suite.
6. **Historical Audit Reports & Scratch Notes**: Historical prompt reports.

> [!NOTE]
> If an unresolved ambiguity or business contradiction is discovered between implementation and commercial intent, it must be documented and flagged with the tag:
> `[UNCONFIRMED — REQUIRES PROJECT OWNER DECISION]`
> Never guess or silently implement conflicting financial or security rules.

---

## 6. Documentation Maintenance Directives

1. **Single Canonical Directory**: `/docs` is the **only documentation folder** in the repository.
2. **Zero Nested Subdirectories**: No folders may be created inside `/docs`. All documents must reside flat within `/docs`.
3. **Synchronized Code Changes**: Any pull request modifying business rules, database schema, API contracts, or deployment workflows must update the corresponding canonical document within the same PR.
4. **Zero Secrets Policy**: Never commit real passwords, API secret keys, database credentials, or private SSH keys into documentation. Document variable names and configuration purposes only.
