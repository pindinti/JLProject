import { execFileSync, spawn } from "node:child_process";
import { readdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import process from "node:process";
import console from "node:console";
import { createHash } from "node:crypto";

// Start a fresh local PostgreSQL 18 cluster with recovery_test_superuser as its initdb owner.
const [bin, port] = process.argv.slice(2);
assert(bin && /^5\d{4}$/.test(port ?? ""), "Supply PostgreSQL binaries and an isolated loopback port.");
const superuser = "recovery_test_superuser";
const owner = "neondb_owner";
const worker = "jlproject_worker";
const host = ["-h", "127.0.0.1", "-p", port];
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG/i.test(key)));
const executable = (name) => join(bin, process.platform === "win32" ? `${name}.exe` : name);
const run = (name, args) => execFileSync(executable(name), args, {
  env: environment, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
  stdio: ["ignore", "pipe", "pipe"],
}).trim();
const psqlArgs = (user, database) => ["-X", "-w", ...host, "-U", user, "-d", database, "-v", "ON_ERROR_STOP=1", "-qAt"];
const sql = (user, database, command) => run("psql", [...psqlArgs(user, database), "-c", command]);
assert.equal(sql(superuser, "postgres", `
  SELECT current_user = '${superuser}'
    AND current_setting('server_version_num')::int / 10000 = 18
    AND inet_server_addr() = '127.0.0.1'::inet
    AND NOT EXISTS (SELECT FROM pg_database WHERE datname NOT IN ('postgres','template0','template1'))
    AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname IN ('${owner}','${worker}'));
`), "t", "Refusing to use a nonempty or unexpected cluster.");

const ids = (prefix, value) => `${prefix}0000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const [actorA, actorB, actorC] = [1, 2, 3].map(value => ids(0, value));
const [authA, authB, authC] = [1, 2, 3].map(value => ids(1, value));
const [workspaceA, workspaceB] = [1, 2].map(value => ids(2, value));
const [memberA, memberB, memberC, memberOther] = [1, 2, 3, 4].map(value => ids(3, value));
const scratch = mkdtempSync(join(tmpdir(), "jlproject-recovery-archive-"));
const archive = join(scratch, "synthetic.dump");
const listFile = join(scratch, "filtered.list");
const restoreFile = join(scratch, "restore.sql");
const profilesFile = join(scratch, "profiles.sql");
const seed = (database, actors) => sql(owner, database, `
  CREATE SCHEMA neon_auth;
  CREATE TABLE neon_auth."user" (
    id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
    "emailVerified" boolean NOT NULL, banned boolean
  );
  INSERT INTO neon_auth."user" (id, name, email, "emailVerified") VALUES
    ('${actors[0]}', 'Synthetic A', 'a@example.invalid', true),
    ('${actors[1]}', 'Synthetic B', 'b@example.invalid', true),
    ('${actors[2]}', 'Synthetic C', 'c@example.invalid', false);
`);

sql(superuser, "postgres", `
  CREATE ROLE ${owner} LOGIN CREATEROLE;
  CREATE ROLE ${worker} LOGIN NOINHERIT;
  CREATE ROLE neon_superuser NOLOGIN;
  CREATE ROLE cloud_admin SUPERUSER NOLOGIN;
  GRANT pg_read_all_data TO ${owner};
`);
sql(superuser, "postgres", "CREATE DATABASE neondb OWNER neondb_owner");
seed("neondb", [actorA, actorB, actorC]);
const migrations = readdirSync("db/migrations").filter(name => /^00(?:[0-3]\d|4[0-5])_.+\.sql$/.test(name)).sort();
assert.equal(migrations.length, 45);
for (const name of migrations) {
  if (name.startsWith("0035_")) {
    sql(superuser, "neondb", `
      GRANT jlproject_date_executor TO cloud_admin WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
      SET ROLE cloud_admin;
      GRANT jlproject_date_executor TO neondb_owner WITH ADMIN TRUE, INHERIT FALSE, SET FALSE GRANTED BY cloud_admin;
      RESET ROLE;
      REVOKE jlproject_date_executor FROM neondb_owner GRANTED BY recovery_test_superuser;
    `);
  }
  run("psql", [...psqlArgs(owner, "neondb"), "-f", join("db/migrations", name)]);
}
sql(owner, "neondb", `
  INSERT INTO public.workspaces (id, name) VALUES ('${workspaceA}', 'Synthetic A'), ('${workspaceB}', 'Synthetic B');
  INSERT INTO public.workspace_memberships (id, workspace_id, auth_user_id, role, active) VALUES
    ('${memberA}', '${workspaceA}', '${actorA}', 'admin', true),
    ('${memberB}', '${workspaceA}', '${actorB}', 'admin', true),
    ('${memberC}', '${workspaceA}', '${actorC}', 'viewer', false),
    ('${memberOther}', '${workspaceB}', '${actorA}', 'admin', true);
`);

const importSql = (name) => `
  SELECT set_config('jlproject.schedule_actor_id', '${actorA}', true);
  SELECT set_config('jlproject.schedule_operation_id', gen_random_uuid()::text, true);
  SELECT set_config('jlproject.schedule_operation_type', 'schedule_imported', true);
  SELECT public.import_initial_schedule('${workspaceA}', '${actorA}', gen_random_uuid(),
    '${createHash("sha256").update(name).digest("hex")}', repeat('b',64),
    '${JSON.stringify({
      productName: name, sourceFilename: "synthetic.xlsx",
      disciplines: [{ name: "Synthetic discipline", shortCode: "SYN", color: "#335577", displayOrder: 0,
        stages: [{ code: "S1", color: "#446688", displayName: "Synthetic stage", displayOrder: 0,
          activities: [1, 2].map(value => ({ name: `Activity ${value}`, activityType: "Test",
            plannedStart: "2031-02-03", plannedEnd: "2031-02-05", displayOrder: value,
            sourceId: `T00${value}`, sourceRow: 4 + value })) }] }],
      targets: [], sourceMeta: [],
    })}'::jsonb)->>'status';
`;
assert.equal(sql(worker, "neondb", importSql("Synthetic baseline")).split(/\r?\n/).at(-1), "created");

const tables = sql(owner, "neondb", "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
  .split(/\r?\n/);
const fingerprint = () => sql(owner, "neondb", "SET TIME ZONE 'UTC';" + tables.map(name => `
  SELECT '${name}', count(*), encode(sha256(convert_to(
    COALESCE(string_agg(to_jsonb(row_data)::text, E'\\n' ORDER BY to_jsonb(row_data)::text), ''), 'UTF8')), 'hex')
  FROM public."${name}" AS row_data;
`).join(""));
const baseline = fingerprint();

const keys = sql(owner, "neondb", `
  SELECT conrelid::regclass::text || ' ' || conname FROM pg_constraint
  WHERE connamespace = 'public'::regnamespace AND confrelid = 'neon_auth."user"'::regclass;
`).split(/\r?\n/).map(key => key.replace(/^public\./, ""));
assert.equal(keys.length, 12);
run("pg_dump", [...host, "-U", owner, "-d", "neondb", "-Fc", "--schema=public", "-f", archive]);
const originalList = run("pg_restore", ["-l", archive]).split(/\r?\n/);
assert(!originalList.some(line => /^\d+;.*\bneon_auth\b/.test(line)), "Managed Auth entered the archive.");
const omitted = originalList.filter(line => keys.some(key => line.includes(` FK CONSTRAINT public ${key} `)));
assert.equal(omitted.length, 12, "Restore TOC did not match the reviewed Auth foreign keys.");
writeFileSync(listFile, originalList.filter(line => !omitted.includes(line)).join("\n") + "\n");
run("pg_restore", ["-L", listFile, "-f", restoreFile, archive]);
writeFileSync(profilesFile, `
  CREATE TEMP TABLE recovery_actor_profiles (actor_id uuid PRIMARY KEY, display_name text, member_email text);
  INSERT INTO recovery_actor_profiles VALUES
    ('${actorA}', 'Original synthetic A', 'a@example.invalid'),
    ('${actorB}', 'Original synthetic B', 'b@example.invalid'),
    ('${actorC}', 'Original synthetic C', 'c@example.invalid');
`);

sql(superuser, "postgres", "ALTER DATABASE neondb RENAME TO neondb_before_recovery");
for (let rehearsal = 1; rehearsal <= 2; rehearsal++) {
  sql(superuser, "postgres", "CREATE DATABASE neondb OWNER neondb_owner");
  seed("neondb", [authA, authB, authC]);
  sql(owner, "neondb", "DROP SCHEMA public");
  // The fixture administrator recreates the dump's owner/ACL state. Migration 0051 runs as the limited database owner.
  const restore = [...psqlArgs(superuser, "neondb"), "--single-transaction", "-f", restoreFile,
    "-c", "SET ROLE neondb_owner", "-f", profilesFile];
  const migrate = ["-f", "db/migrations/0051_recovery_actor_identity.sql"];
  if (rehearsal === 1) {
    assert.throws(() => run("psql", [...restore,
      "-c", "INSERT INTO pg_temp.recovery_actor_profiles (actor_id) VALUES (gen_random_uuid())", ...migrate]),
    /Recovery profiles do not reconcile/);
    assert.equal(sql(owner, "neondb", "SELECT to_regclass('public.workspaces') IS NULL"), "t");
  }
  run("psql", [...restore, ...migrate]);
  assert.equal(fingerprint(), baseline, "Original table row counts and fingerprints must match.");
  assert.equal(sql(owner, "neondb", `
    SELECT count(*) FROM pg_constraint WHERE convalidated AND contype='f'
      AND confrelid='public.application_actors'::regclass
      AND conrelid <> 'public.application_actor_auth_bindings'::regclass;
  `), "12");
  assert.equal(sql(worker, "neondb", `SELECT public.resolve_application_actor('${authA}') IS NULL`), "t");
  const bootstrap = `SELECT public.bind_application_actor('${actorA}', '${authA}',
    '40000000-0000-4000-8000-000000000001', 'synthetic operator', 'bootstrap');`;
  assert.equal(sql(owner, "neondb", bootstrap), "t");
  assert.equal(sql(owner, "neondb", bootstrap), "t");
  assert.throws(() => sql(owner, "neondb", `BEGIN ISOLATION LEVEL REPEATABLE READ; ${bootstrap}`),
    /requires READ COMMITTED/);
  run("psql", [...psqlArgs(superuser, "neondb"), "-f", "db/verification/recovery-actor-identity.sql"]);
  assert.equal(sql(worker, "neondb", `SELECT public.resolve_application_actor('${authA}')`), actorA);
  if (rehearsal === 1) sql(superuser, "postgres", "ALTER DATABASE neondb RENAME TO neondb_rehearsal_one");
}

function connection(user, applicationName) {
  const child = spawn(executable("psql"), psqlArgs(user, "neondb"), {
    env: { ...environment, PGAPPNAME: applicationName }, stdio: ["pipe", "pipe", "pipe"],
  });
  let output = "", error = "";
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { error += chunk; });
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(output.trim()) : reject(new Error(error)));
  });
  return { child, done };
}

async function waitForActivity(applicationName, predicate) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const state = sql(superuser, "neondb", `
      SELECT 1 FROM pg_stat_activity WHERE application_name = '${applicationName}' AND (${predicate});
    `);
    if (state === "1") return;
    await delay(80);
  }
  throw new Error(`Connection ${applicationName} never reached the expected state.`);
}

sql(worker, "neondb", `SELECT public.update_workspace_membership('${actorA}', '${workspaceB}',
  (SELECT id FROM public.workspace_memberships WHERE workspace_id='${workspaceB}' AND auth_user_id='${actorB}'),
  'admin', NULL)`);
const demotion = connection(worker, "recovery_test_demotion");
const revocation = connection(owner, "recovery_test_revocation");
try {
  demotion.child.stdin.write(`BEGIN; SELECT public.update_workspace_membership('${actorA}', '${workspaceA}', '${memberB}', 'editor', NULL);\n`);
  await waitForActivity("recovery_test_demotion", "state = 'idle in transaction'");
  revocation.child.stdin.end(`SELECT public.revoke_application_actor_binding('${authA}', gen_random_uuid(), 'test', 'race');\n`);
  await waitForActivity("recovery_test_revocation", "wait_event_type = 'Lock' AND wait_event = 'advisory'");
  demotion.child.stdin.end("COMMIT;\n");
  assert.equal(await demotion.done, "updated");
  assert.equal(await revocation.done, "last_admin");
} finally {
  demotion.child.stdin.destroy();
  revocation.child.stdin.destroy();
}

assert.equal(sql(worker, "neondb", importSql("Mapped actor import")).split(/\r?\n/).at(-1), "created");
assert.equal(sql(worker, "neondb", `
  SELECT public.clone_product('${workspaceA}', (SELECT id FROM public.products WHERE name='Mapped actor import'),
    '${actorA}', 'Mapped actor clone')->>'status';
`), "cloned");
assert.equal(sql(worker, "neondb", `
  SELECT public.change_activity_dates(activity.workspace_id, activity.product_id, activity.discipline_id,
    activity.stage_id, activity.id, public.resolve_application_actor('${authA}'), gen_random_uuid(),
    DATE '2031-02-01', DATE '2031-02-02', 'Synthetic date edit', activity.version)->>'status'
  FROM public.stage_activities AS activity JOIN public.products AS product ON product.id = activity.product_id
  WHERE product.name = 'Mapped actor import' AND activity.source_external_id = 'T001';
`), "updated");
assert.equal(sql(worker, "neondb", `
  WITH input AS (
    SELECT product.id, first.id AS predecessor, second.id AS successor, public.resolve_application_actor('${authA}') AS actor
    FROM public.products AS product
    JOIN public.stage_activities AS first ON first.product_id = product.id AND first.source_external_id = 'T001'
    JOIN public.stage_activities AS second ON second.product_id = product.id AND second.source_external_id = 'T002'
    WHERE product.name = 'Mapped actor import'
  ), snapshot AS MATERIALIZED (
    SELECT input.*, public.worker_read_schedule_dependencies('${workspaceA}', id, actor, false) AS result
    FROM input
  )
  SELECT public.worker_confirm_schedule_dependencies('${workspaceA}', id, actor, gen_random_uuid(),
    (result#>>'{snapshot,scheduleVersion}')::bigint, (result#>>'{snapshot,calendar,version}')::bigint,
    result->>'fingerprint', 'Synthetic dependency confirmation', '[]'::jsonb,
    jsonb_build_object('kind','add','dependency',jsonb_build_object('id',gen_random_uuid(),
      'predecessor',jsonb_build_object('id',predecessor,'productId',id,'kind','activity'),
      'successor',jsonb_build_object('id',successor,'productId',id,'kind','activity'))))->>'status'
  FROM snapshot;
`), "applied");
assert.equal(sql(owner, "neondb", `
  SELECT count(*) FROM public.product_schedule_operations
  WHERE actor_id = '${actorA}' AND operation_type = 'schedule_dependencies_confirmed';
`), "1");
assert.equal(sql(owner, "neondb", `
  SELECT count(*) FROM public.activity_date_changes WHERE actor_id = '${actorA}' AND reason = 'Synthetic date edit';
`), "1");
console.log(`Two PostgreSQL 18 restores matched counts and fingerprints for all ${tables.length} application tables.`);
console.log("Verified failed-restore rollback, binding lifecycle, last-admin race, Worker privileges, and mapped import, clone, date edit and dependency confirmation.");
console.log(`Temporary synthetic archive and restore files: ${scratch}`);
