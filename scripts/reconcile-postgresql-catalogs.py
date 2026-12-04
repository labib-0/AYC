#!/usr/bin/env python3
"""
AYAAN CLOTHING (AYC) — PostgreSQL 16 Catalog Parity & Schema Reconciliation Script

Compares the DDL snapshot (contracts/schema.sql loaded into SCHEMA_DB) against
a cleanly Laravel-migrated database (MIG_DB) across:
  1. Active Base Tables (excluding Laravel's internal migrations table)
  2. Columns (name, type, nullability, default)
  3. Foreign Keys (source table/column, target table/column, ON DELETE rule)
  4. Indexes (excluding primary-key unique indexes)
  5. Explicit CHECK Constraints (excluding PostgreSQL internal NOT NULL checks)

Fails closed (exit code 1) if PostgreSQL is unreachable unless --static-only is passed.
Supports psycopg2 natively or falls back to the `psql` CLI subprocess.
"""

import argparse
import os
import re
import shutil
import subprocess
import sys

DELIM = "\x1f"


def find_psql():
    psql = shutil.which("psql")
    if psql:
        return psql
    fallback = os.path.expanduser("~/.local/bin/psql")
    if os.path.isfile(fallback) and os.access(fallback, os.X_OK):
        return fallback
    return None


class PsqlRunner:
    def __init__(self, db_name):
        self.db_name = db_name
        self.psql = find_psql()
        self.psycopg2_conn = None

        try:
            import psycopg2  # noqa: F401
            self.psycopg2_conn = psycopg2.connect(
                host=os.getenv("PGHOST", "127.0.0.1"),
                port=int(os.getenv("PGPORT", "5432")),
                user=os.getenv("PGUSER", "ayaan_test_user"),
                password=os.getenv("PGPASSWORD", "ayaan_test_password"),
                dbname=db_name,
            )
            return
        except ImportError:
            pass
        except Exception as exc:
            if not self.psql:
                raise RuntimeError(f"psycopg2 failed ({exc}) and psql CLI not found.") from exc

        if not self.psql:
            raise RuntimeError("Neither psycopg2 nor psql CLI is available to inspect PostgreSQL.")

        # Verify psql connectivity immediately so we fail closed on misconfiguration.
        self.query("SELECT 1;")

    def query(self, sql):
        if self.psycopg2_conn is not None:
            cur = self.psycopg2_conn.cursor()
            cur.execute(sql)
            return [tuple(str(v) if v is not None else "" for v in row) for row in cur.fetchall()]

        cmd = [
            self.psql,
            "-h", os.getenv("PGHOST", "127.0.0.1"),
            "-p", os.getenv("PGPORT", "5432"),
            "-U", os.getenv("PGUSER", "ayaan_test_user"),
            "-d", self.db_name,
            "-v", "ON_ERROR_STOP=1",
            "-X", "-q", "-A", "-t",
            "-F", DELIM,
            "-c", sql,
        ]
        env = os.environ.copy()
        if "PGPASSWORD" in os.environ and os.environ["PGPASSWORD"] != "":
            env["PGPASSWORD"] = os.environ["PGPASSWORD"]

        proc = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if proc.returncode != 0:
            raise RuntimeError(f"psql query failed on '{self.db_name}': {proc.stderr.strip()}")

        rows = []
        for line in proc.stdout.splitlines():
            if not line:
                continue
            rows.append(tuple(line.split(DELIM)))
        return rows

    def close(self):
        if self.psycopg2_conn is not None:
            self.psycopg2_conn.close()


def normalize_ws(value):
    return re.sub(r"\s+", " ", (value or "").strip())


def normalize_check_def(value):
    """Canonicalize semantically identical PostgreSQL 16 pg_get_constraintdef output across dump/reload."""
    s = normalize_ws(value)
    s = s.replace("::character varying::text", "::character varying")
    s = s.replace("]::text[]", "]")
    return s


def fetch_catalog(runner):
    tables = [
        r[0]
        for r in runner.query("""
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_type = 'BASE TABLE'
              AND table_name != 'migrations'
            ORDER BY table_name;
        """)
    ]

    columns = {}
    for row in runner.query("""
        SELECT
            c.table_name,
            c.column_name,
            c.udt_name,
            COALESCE(c.character_maximum_length::text, ''),
            COALESCE(c.numeric_precision::text, ''),
            COALESCE(c.numeric_scale::text, ''),
            c.is_nullable,
            COALESCE(c.column_default, '')
        FROM information_schema.columns c
        JOIN information_schema.tables t
          ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND c.table_name != 'migrations'
        ORDER BY c.table_name, c.ordinal_position;
    """):
        tbl, col, udt, char_len, num_prec, num_scale, nullable, default = row
        norm_default = normalize_ws(default).replace("public.", "")
        columns.setdefault(tbl, []).append(
            (col, udt, char_len, num_prec, num_scale, nullable, norm_default)
        )

    fks = sorted({
        (r[0], r[1], r[2], r[3], r[4])
        for r in runner.query("""
            SELECT
                tc.table_name AS source_table,
                kcu.column_name AS source_column,
                ccu.table_name AS referenced_table,
                ccu.column_name AS referenced_column,
                rc.delete_rule AS on_delete
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
                ON tc.constraint_name = kcu.constraint_name
                AND tc.table_schema = kcu.table_schema
            JOIN information_schema.constraint_column_usage ccu
                ON ccu.constraint_name = tc.constraint_name
                AND ccu.table_schema = tc.table_schema
            JOIN information_schema.referential_constraints rc
                ON rc.constraint_name = tc.constraint_name
                AND rc.constraint_schema = tc.table_schema
            WHERE tc.constraint_type = 'FOREIGN KEY'
              AND tc.table_schema = 'public'
              AND tc.table_name != 'migrations';
        """)
    })

    indexes = sorted({
        (r[0], r[1], normalize_ws(r[2]))
        for r in runner.query("""
            SELECT tablename, indexname, indexdef
            FROM pg_indexes
            WHERE schemaname = 'public'
              AND tablename != 'migrations'
              AND indexname NOT LIKE '%_pkey';
        """)
    })

    checks = sorted({
        (r[0], normalize_check_def(r[1]))
        for r in runner.query("""
            SELECT rel.relname AS table_name, pg_get_constraintdef(con.oid, true) AS check_def
            FROM pg_constraint con
            JOIN pg_class rel ON rel.oid = con.conrelid
            JOIN pg_namespace nsp ON nsp.oid = con.connamespace
            WHERE nsp.nspname = 'public'
              AND rel.relname != 'migrations'
              AND con.contype = 'c';
        """)
    })

    return {
        "tables": tables,
        "columns": columns,
        "fks": fks,
        "indexes": indexes,
        "checks": checks,
    }


def static_schema_check(schema_path="contracts/schema.sql"):
    if not os.path.isfile(schema_path):
        print(f"[FAIL] Missing {schema_path}", file=sys.stderr)
        sys.exit(1)
    with open(schema_path, "r", encoding="utf-8") as f:
        sql = f.read()
    tables = re.findall(r"CREATE TABLE (?:IF NOT EXISTS )?(?:public\.)?\"?([a-zA-Z0-9_]+)\"?", sql)
    print(f"[STATIC] {schema_path} defines {len(tables)} tables.")
    if len(tables) < 60:
        print(f"[FAIL] Unexpectedly low table count in {schema_path}: {len(tables)}", file=sys.stderr)
        sys.exit(1)
    if "\\restrict" in sql or "\\unrestrict" in sql:
        print(f"[FAIL] {schema_path} contains unsafe psql \\restrict meta-commands.", file=sys.stderr)
        sys.exit(1)


def print_set_diff(label, left_items, right_items):
    left_set = set(left_items)
    right_set = set(right_items)
    only_left = sorted(left_set - right_set)
    only_right = sorted(right_set - left_set)
    if not only_left and not only_right:
        return True
    print(f"   [FAIL] {label} drift detected!")
    for item in only_left[:25]:
        print(f"     - ONLY IN SCHEMA_DB:    {item}")
    for item in only_right[:25]:
        print(f"     + ONLY IN MIGRATION_DB: {item}")
    if len(only_left) > 25 or len(only_right) > 25:
        print(f"     ... (truncated: {len(only_left)} schema-only, {len(only_right)} migration-only)")
    return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--static-only",
        action="store_true",
        help="Validate contracts/schema.sql syntax metrics without connecting to PostgreSQL.",
    )
    args = parser.parse_args()

    print("=" * 72)
    print("AYC POSTGRESQL 16 CATALOG PARITY & SCHEMA RECONCILIATION")
    print("=" * 72)

    static_schema_check()
    if args.static_only:
        print("[PASS] Static schema integrity check passed (--static-only).")
        sys.exit(0)

    schema_db = os.getenv("SCHEMA_DB", "ayaan_schema_verify")
    mig_db = os.getenv("MIG_DB", "ayaan_migration_verify")

    try:
        runner_schema = PsqlRunner(schema_db)
        runner_mig = PsqlRunner(mig_db)
    except Exception as exc:
        print(f"\n[FAIL] PostgreSQL catalog connection failed: {exc}", file=sys.stderr)
        sys.exit(1)

    try:
        cat_schema = fetch_catalog(runner_schema)
        cat_mig = fetch_catalog(runner_mig)
    finally:
        runner_schema.close()
        runner_mig.close()

    ok = True

    print("\n1. ACTIVE TABLE RECONCILIATION:")
    print(f"   {schema_db} tables:    {len(cat_schema['tables'])}")
    print(f"   {mig_db} tables:       {len(cat_mig['tables'])}")
    if print_set_diff("Table", cat_schema["tables"], cat_mig["tables"]):
        print(f"   [PASS] Exact {len(cat_mig['tables'])}-table parity verified.")
    else:
        ok = False

    print("\n2. COLUMN & TYPE/DEFAULT RECONCILIATION:")
    all_tables = sorted(set(cat_schema["tables"]) & set(cat_mig["tables"]))
    col_mismatches = []
    for tbl in all_tables:
        cols_s = cat_schema["columns"].get(tbl, [])
        cols_m = cat_mig["columns"].get(tbl, [])
        if cols_s != cols_m:
            col_mismatches.append((tbl, cols_s, cols_m))
    if not col_mismatches:
        total_cols = sum(len(cat_mig["columns"][t]) for t in all_tables)
        print(f"   [PASS] Exact {total_cols}-column parity (types, nullability, defaults) across {len(all_tables)} tables.")
    else:
        ok = False
        print(f"   [FAIL] Column drift detected in {len(col_mismatches)} tables:")
        for tbl, cols_s, cols_m in col_mismatches[:15]:
            set_s = set(cols_s)
            set_m = set(cols_m)
            print(f"     Table '{tbl}':")
            for c in sorted(set_s - set_m):
                print(f"       - SCHEMA_DB:    {c}")
            for c in sorted(set_m - set_s):
                print(f"       + MIGRATION_DB: {c}")
            if set_s == set_m:
                print("       ~ Column ordering mismatch between catalogs.")

    print("\n3. FOREIGN KEY RECONCILIATION:")
    print(f"   {schema_db} FKs:       {len(cat_schema['fks'])}")
    print(f"   {mig_db} FKs:          {len(cat_mig['fks'])}")
    if print_set_diff("Foreign Key", cat_schema["fks"], cat_mig["fks"]):
        print(f"   [PASS] Exact {len(cat_mig['fks'])}-FK parity verified.")
    else:
        ok = False

    print("\n4. INDEX RECONCILIATION:")
    print(f"   {schema_db} indexes:   {len(cat_schema['indexes'])}")
    print(f"   {mig_db} indexes:      {len(cat_mig['indexes'])}")
    if print_set_diff("Index", cat_schema["indexes"], cat_mig["indexes"]):
        print(f"   [PASS] Exact {len(cat_mig['indexes'])}-index parity verified.")
    else:
        ok = False

    print("\n5. CHECK CONSTRAINT RECONCILIATION:")
    print(f"   {schema_db} checks:    {len(cat_schema['checks'])}")
    print(f"   {mig_db} checks:       {len(cat_mig['checks'])}")
    if print_set_diff("Check Constraint", cat_schema["checks"], cat_mig["checks"]):
        print(f"   [PASS] Exact {len(cat_mig['checks'])}-check constraint parity verified.")
    else:
        ok = False

    print("\n" + "=" * 72)
    if not ok:
        print("POSTGRESQL 16 RECONCILIATION FAILED — SEE DRIFT ABOVE.", file=sys.stderr)
        sys.exit(1)
    print("ALL POSTGRESQL 16 RECONCILIATION CHECKS PASSED PERFECTLY!")
    print("=" * 72)


if __name__ == "__main__":
    main()
