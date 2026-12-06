# Backup completeness verification — December 6, 2026

## Scope and provenance

Reviewed application baseline: `ed406dc8eebb473697f5f02d23a7698b153400dc`.

- Deployment fallback fix: `d978b7d6aef43ffa3d4b2d10a5f621646b68edf7`.
- Backup implementation: `4ff91ca0b3b9cb7e412a0925f72204356be1a9e0`.
- Authenticated repository identity: `labib-0`, repository `ayaanclproject26-max/ayaan`.

These changes preserve Antigravity's PDF/CSP implementation and all application CI checks. One concurrency expression now queues new `development` validation while an active run completes; main and pull-request cancellation behavior is preserved. The backup checks have their own [workflow](../../../.github/workflows/backup-safety.yml). This report records local execution; consult the exact published commit's Actions runs for remote CI results.

## Results

| Verification | Observed result |
| --- | --- |
| Local generation/source/archive and producer regression suite | **35 passed** |
| Local restore/retention regression suite | **32 passed** |
| Offsite producer/parser regression suite | **18 passed** |
| Independent offsite restore regression suite | **16 passed** |
| Actual encrypted Restic round trip | **1 passed** with Restic **0.18.0**, after initially being skipped when the binary was unavailable |
| Actual PostgreSQL integration | **Passed** with PostgreSQL server/client **16.16** |
| Deployment-script suite | **88 passed** |
| Release-IP suite | **3 passed** |
| Scheduler suite | **17 passed** |
| Storefront-runner suite | **10 passed** |
| Existing retention shell test entry point | **12 passed**, a subset of the 32 restore/retention cases |
| Shell/Python syntax and workflow YAML | **Passed** |

That is **102 executed backup test cases**, **118 deployment-related test cases**, plus the standalone real PostgreSQL integration. The fixture suites also passed with the PostgreSQL environment variables used by the new CI workflow.

The initial sparse checkout lacked the unchanged `tests/live-api-contract-verification.test.ts` file, causing three storefront-runner failures before their injected runner executed. Materializing its exact baseline blob resolved them; the rerun passed all ten runner tests without implementation changes.

## Real PostgreSQL evidence

The test used official signed PostgreSQL 16.16 packages extracted into a temporary tool directory, without a system installation. A newly initialized private cluster listened only on `127.0.0.1` at an automatically chosen port with a generated SCRAM credential. The first attempted Unix socket was rejected by the workspace filesystem; the loopback run succeeded.

The unchanged `tests/backup-postgresql-integration.sh` performed real `pg_dump`, `pg_dumpall` and `pg_restore` operations:

- Published and verified one complete v2.1 local generation.
- Restored **60 base tables**.
- Found **zero orphan rows** in the audited relationships.
- Confirmed the source fixture's inventory sentinel remained unchanged.
- Confirmed the restore database was removed.
- Removed only its owned fixture database after checking its OID and owner.

An independent final query found zero remaining `ayaan_*` databases in that disposable cluster. The server was stopped and its owned data directory removed. No production/VPS service or credentials were used.

## Actual Restic evidence

`RealResticIntegrationTests` created a disposable encrypted local repository, backed up public/private storage, database/globals, canonical configuration and coverage, parsed the actual snapshot summary/index, restored the exact full snapshot ID, and verified all recorded file hashes and configuration.

This executed with Restic 0.18.0. Compatibility of the JSON schema with the deployed 0.16.4 format was separately checked against the tagged upstream implementation and documentation. It is not evidence of a live Backblaze restore.

## Defect regression evidence

The new deployment cases source the script through a relative path containing spaces, change the working directory, and exercise both normal and recovery gate fallback. Restoring the two old fallback lines in a temporary copy makes both positive cases fail; the corrected cases pass. Missing-gate cases still fail closed. Native macOS Bash 3.2 was not available; execution used Bash 5.2.37 and Node 24.22.3.

The backup suites exercise missing private/configuration/global artifacts, malformed or duplicate manifests/JSON, wrong snapshot IDs, same-size content tampering, symlink/path escapes, incomplete retention candidates, protected/manual backups, source changes, failed database creation/restore/cleanup and shared restore/exclusive retention locks.

Independent review reproduced and fixed an unchecked Restic password-file override and a cleanup path that could report success while leaving plaintext staging files. Regression cases now require nonzero failure and preserve the original error status.

## Production acceptance remains separate

No VPS backup scripts, credentials, timers or application release were changed during this work. Do not equate local or CI validation with host installation.

Follow [Backup Verification and Host Rollout](../../../docs/25-BACKUP-VERIFICATION-AND-HOST-ROLLOUT.md). Completion requires installed checksum parity, one newly generated local backup and exact offsite snapshot, successful isolated restores of both, timer/service evidence, retained-backup review and unchanged live application health.
