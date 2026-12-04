# Independent remediation audit — batch 1

Date: 2026-12-05 (Asia/Dhaka)
Branch: development
Reviewed baseline: a6561db47ebbead1e94122607ed8a8c7576b07b8
Production branch observed: main@0478e6e2a3b1f2fe07360fd2760b821ba61e3c89

## Evidence and changes

1. CI run [47416897506](https://github.com/ayaanclproject26-max/ayaan/actions/runs/47416897506) completed with frontend success, backend failure at "Proforma Invoice Blade-to-Dompdf Visual Regression", and downstream browser E2E skipped. The comparator's 13 unit tests passed. Cases A/B/D had height 262px and zero height delta; case C differed by 34px and 1.856616% outside-card pixels. Baseline/current Blade blob SHA is identical (a0aa60d1d7d69bbaf944da39e2cd8f0b1eca26d2). The runner erroneously applied pre-v13 mode to the unchanged v15 layout, zeroing baseline tax/discount and expecting legacy 144px height. Both render and comparison mode checks now use a shared version-aware helper. Existing comparison tolerances, per-fixture height and position checks, overflow checks, and visual gate remain intact. Eleven helper cases passed in a local Bash harness; actual Dompdf rerun is pending CI.
2. November 24 warehouse migration exists on production main and was modified in remediation. Restored the original blob a2c5fecf5e31174b93be46fb335faf11abf5c8a5 and introduced a forward-only data migration for the exact retired permission slugs. Verified role_permissions has a RESTRICT FK while direct grants and dependencies have CASCADE FKs in contracts/schema.sql. Added a regression covering targeted deletion, preservation of unrelated permissions/role grants/dependencies, idempotence, no privilege resurrection on rollback, and targeted cache invalidation. PHP 8.4 syntax checks on the two new PHP files passed. PostgreSQL execution and real production-equivalent upgrade remain pending.
3. The image-upload source test incorrectly walked two directories above Laravel base_path(). It now resolves src from the repository root and fails rather than silently skipping if the component is missing. All seven original source-content expectations were independently checked against the current GitHub component and passed; PHPUnit execution remains pending. No existing content assertions were relaxed.
4. AGENTS.md records the owner-directed two-permanent-branch policy. Development only; no production changes or new branches. Previous reports remain historical evidence, not a new signoff.

## Release gate

Status: INDEPENDENT AUDIT IN PROGRESS / NOT PRODUCTION READY.

Remaining work includes full test-diff integrity review, actual CI results for the new commit, production-equivalent migration upgrade, existing receipt and RFQ attachment compatibility, safe test database guard ordering, resend limiter concurrency/abuse review, legacy non-CI suites, full dependency audit including dev dependencies, actionable lint warnings, Redis/queue production-equivalent tests, backup restore drill and operator-gated live actions. Do not deploy on a failed test or visual regression; no production state was inspected or changed in this batch.
