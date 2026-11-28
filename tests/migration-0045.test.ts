import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("db/migrations/0045_worker_schedule_dependency_entry_points.sql", "utf8")
  .replace(/\r\n/g, "\n");

describe("migration 0045 Worker dependency entry points", () => {
  it("exposes only fixed-path wrappers for the three private routines", () => {
    expect(migration).toMatch(/^BEGIN;\s/);
    expect(migration).toMatch(/COMMIT;\s*$/);
    for (const [wrapper, privateRoutine, signature, invocation] of [
      ["worker_read_schedule_dependencies", "read_schedule_dependencies", "uuid,uuid,uuid,boolean",
        "RETURN public.read_schedule_dependencies($1,$2,$3,$4);"],
      ["worker_read_schedule_dependency_receipt", "read_schedule_dependency_receipt", "uuid,uuid,uuid,uuid,bigint,text",
        "RETURN public.read_schedule_dependency_receipt($1,$2,$3,$4,$5,$6);"],
      ["worker_confirm_schedule_dependencies", "confirm_schedule_dependencies",
        "uuid,uuid,uuid,uuid,bigint,bigint,text,text,jsonb,jsonb",
        "RETURN public.confirm_schedule_dependencies($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);"],
    ]) {
      const start = migration.indexOf(`CREATE FUNCTION public.${wrapper}(`);
      const nextFunction = migration.indexOf("\nCREATE FUNCTION", start + 1);
      const end = nextFunction < 0 ? migration.indexOf("\nREVOKE ALL", start) : nextFunction;
      const declaration = migration.slice(start, end);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(declaration).toContain(`SET search_path = pg_catalog, pg_temp`);
      expect(declaration).toContain(invocation);
      expect(invocation).toContain(`public.${privateRoutine}`);
      expect(migration).toContain(`public.${wrapper}(${signature})`);
    }
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("proowner = v_executor");
    expect(migration).toContain("proconfig = ARRAY['search_path=pg_catalog, pg_temp']");
  });

  it("grants only Worker wrapper execution and asserts private and graph-table denials", () => {
    expect(migration).toContain("FROM PUBLIC;");
    expect(migration).toContain("TO jlproject_worker;");
    expect(migration).toContain("has_function_privilege(v_worker, v_private, 'EXECUTE')");
    expect(migration).toContain("has_function_privilege(v_worker, v_wrapper, 'EXECUTE')");
    expect(migration).toContain("pg_has_role(v_worker, v_executor, 'MEMBER')");
    expect(migration).toContain("has_any_column_privilege(v_worker, 'public.product_schedule_dependencies'");
    expect(migration).toContain("has_table_privilege(v_worker, 'public.product_schedule_dependencies'");
    expect(migration).toContain("REVOKE CREATE ON SCHEMA public FROM jlproject_date_executor");
    expect(migration).toContain("REVOKE jlproject_date_executor FROM neondb_owner");
  });
});
