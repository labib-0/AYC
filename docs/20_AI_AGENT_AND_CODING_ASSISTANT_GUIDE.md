# 20 — AI Agent & Coding Assistant Operational Directives

## 1. Document Purpose & Operational Context

This guide establishes the **authoritative, mandatory directives and operational boundaries** for autonomous AI coding agents, LLM pair programmers, and automated code generation systems operating within the AYAAN CLOTHING (AYC) codebase.

Because AYC is an active commercial wholesale export platform processing real-world financial transactions, document generation, and international shipping orders, agents must adhere to strict verification standards, zero-fabrication principles, and regression-shielding protocols.

---

## 2. Mandatory Reading Order for AI Agents

Before planning, modifying, refactoring, or generating code in this repository, an agent must read the documentation in this exact sequence:

```mermaid
flowchart TD
    Step1["1. docs/README.md<br/>Master Index & Architecture Overview"]
    Step2["2. docs/01_PROJECT_OVERVIEW.md<br/>Business Model, Terminology & Invariants"]
    Step3["3. docs/02_SYSTEM_ARCHITECTURE.md<br/>Topological Flow & Process Topology"]
    Step4["4. Relevant Business Domain Document<br/>(e.g., 06 Products, 07 Coupons, 08 Orders, 15 Security)"]
    Step5["5. docs/04_DOMAIN_MODEL_AND_DATA_DICTIONARY.md<br/>Database Tables, Columns, Foreign Keys & Casts"]
    Step6["6. docs/14_API_REFERENCE_AND_INTEGRATIONS.md<br/>REST Endpoints, Envelopes & Validation Rules"]
    Step7["7. docs/15_SECURITY_PRIVACY_AND_ACCESS_CONTROL.md<br/>Sanctum Auth, Geo-Blocking & Preview Grants"]
    Step8["8. docs/16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md<br/>Master Rule Statements, Calculations & Formulas"]
    Step9["9. docs/18_TESTING_QA_AND_REGRESSION_GUIDE.md<br/>Automated Test Suites, Commands & Verification"]
    Step10["10. docs/17_DEPLOYMENT_RELEASE_AND_OPERATIONS.md<br/>(Mandatory if modifying deployment or release code)"]

    Step1 --> Step2 --> Step3 --> Step4 --> Step5 --> Step6 --> Step7 --> Step8 --> Step9 --> Step10
```

---

## 3. The Ten Cardinal Rules for AI Agents

> [!CAUTION]
> Violation of any cardinal rule compromises platform integrity and security. Every agent must strictly observe these constraints without exception.

1. **Zero Fabrication**: Never invent undocumented endpoints, mock responses that mask backend errors, fake test outputs, or nonexistent database columns. When requirements are ambiguous, document the conflict and tag it as:
   `[UNCONFIRMED — REQUIRES PROJECT OWNER DECISION]`
2. **Inspect Before Modifying**: Always search and inspect existing code before implementing a feature. Reusable services exist for calculations (`OrderCalculationService`), commissions (`CouponManagerCommissionService`), PDF compiling (`DocumentPdfService`), and bot defense (`NativeBotProtectionService`). Never duplicate business logic.
3. **Preserve Architectural Invariants**:
   - Pinned products (`is_pinned = true`) must strictly precede unpinned items in catalog sorting.
   - Storefront Featured Products must strictly mirror the admin catalog sequence (`sort_order ASC`).
   - Commercial document PDFs must maintain 100% SHA-256 byte parity between browser download and email attachments.
   - Customer checkout strictly requires verified email (`email_verified_at != null`).
   - Production deployment operates under the single-pointer shared-release model at `/var/www/ayaan/current`.
4. **Zero Security Degradation**: Never disable, bypass, or weaken authentication checks, rate limits, CSRF validations, or regional geo-blocking to make tests pass. Tests that fail due to security guards must be resolved by properly authenticating the test harness, not weakening the guard.
5. **Fail-Closed by Design**: Security gateways, proxies (`src/proxy.ts`), and access controllers must fail closed on missing parameters, network timeouts, or unexpected errors.
6. **Immutable Historical Snapshots**: Never write migrations or code that recalculates historical orders or mutates finalized financial snapshots. Historical records must remain bit-for-bit immutable.
7. **Additive, Non-Breaking Migrations**: Database schema modifications must be additive, nullable, and backward-compatible. Never drop columns or rename active tables without phased, verified release deprecation.
8. **Explicit Feature Boundary**:
   - **Do NOT start, design, implement, or create specifications for the Admin Page Builder / CMS feature**. It is an unapproved future initiative explicitly prohibited by `AGENTS.md`.
9. **Zero Secrets in Commits or Logs**: Never commit, log, or document real passwords, API secret keys, database credentials, or private SSH keys.
10. **Evidence-Based Completion Standard**:
    - A green CI run proves test validation, not production deployment.
    - A deployment run proves server adoption, not browser acceptance.
    - An `HTTP 403` response proves rejection, not that 0 database writes occurred. Always verify database state.

---

## 4. Change-Impact Engineering Procedure

For every implementation task, the agent must execute this twelve-step procedure:

```mermaid
flowchart TD
    A["1. Identify Impacted Business Domains"] --> B["2. Audit Existing Models, Migrations & Services"]
    B --> C["3. Review Relevant Business Rules in Doc 16"]
    C --> D["4. Map Frontend Components & Contexts"]
    D --> E["5. Map Backend Routes & FormRequests"]
    E --> F["6. Design Smallest Viable, Backward-Compatible Change"]
    F --> G["7. Implement Code Following PSR-12 / TypeScript Strict"]
    G --> H["8. Run TypeScript Typecheck (npx tsc --noEmit)"]
    H --> I["9. Run PHPUnit Backend Test Suites"]
    I --> J["10. Run Frontend & E2E Regression Test Suites"]
    J --> K["11. Verify Production Build (npm run build)"]
    K --> L["12. Update Corresponding Documentation & File Evidence"]
```

---

## 5. Mandatory Agent Task Completion Reporting Template

When completing any engineering task, the agent's final report must follow this structured template:

```markdown
### 1. Executive Summary & Objective
- [Brief statement of what was accomplished and why]

### 2. Business Rules & Invariants Affected
- [Rule IDs from Doc 16 impacted, e.g., COMM-001, PROD-002]
- [Confirm preservation of invariants]

### 3. Source Code Modifications
- [List modified/created files with brief description of changes]
- [Confirm no application logic was duplicated]

### 4. Database Schema & Migration Details
- [Migration filenames added/modified, if applicable]
- [Confirm additive and backward-compatible nature]

### 5. Automated Verification & Test Results
- TypeScript Typecheck: `npx tsc --noEmit` -> [Passed / Errors]
- Backend PHPUnit Tests: [Suites executed, test & assertion counts]
- Frontend Test Suites: [Suites executed, test counts]
- Production Build: `npm run build` -> [Passed]

### 6. Deployment & Runtime Status
- [Clearly distinguish: Code Committed / CI Passed / Merged / Deployed / Verified]
- [Commit SHA, PR URL, Workflow Run ID, and Release ID if applicable]

### 7. Documentation Updates
- [List canonical documentation files updated to reflect changes]

### 8. Remaining Risks & Open Items
- [List any unconfirmed business decisions tagged with [UNCONFIRMED — REQUIRES PROJECT OWNER DECISION]]
```
