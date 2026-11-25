# AYC Contracts (`schema.sql` & `openapi.yaml`)

Frozen machine-readable DDL and OpenAPI snapshots relocated from `docs/` to keep documentation strictly flat while preserving CI and developer contract tooling.

- [`schema.sql`](schema.sql) — PostgreSQL 16 DDL snapshot (`ayaan_schema_verify`), validated in CI by `.github/workflows/{verify-ci,deploy-production}.yml` and `scripts/reconcile-postgresql-catalogs.py`. Compare against live `64`-table drift in [`docs/06-DATA-AND-SCHEMA.md`](../docs/06-DATA-AND-SCHEMA.md).
- [`openapi.yaml`](openapi.yaml) — OpenAPI 3.1.0 specification (`248` paths, `328` ops), validated by `scripts/verify-openapi-route-contract.mjs`. For the complete live `367`-route (`373` API ops) inventory, request rules, and drift analysis, see [`docs/21-API-CONTRACTS-AND-SCHEMAS.md`](../docs/21-API-CONTRACTS-AND-SCHEMAS.md).
