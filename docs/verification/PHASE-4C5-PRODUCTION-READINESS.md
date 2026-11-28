# Phase 4C.5 — Production Release Readiness

**Status (2026-11-27):** Read-only readiness review complete. Production deployment and dependency-route activation remain unauthorized and were not performed. This report is the stop at the explicit Production authorization gate.

## Scope and evidence classes

This phase changed only the Worker route gate and its focused tests, added an opt-in synthetic renderer benchmark, ran release verification, and inspected Production through short-timeout read-only operations. No Production database row, migration, secret, Worker setting, route, deployment, or ingress state was changed. No Production sessions were paused or terminated, and no synthetic schedule fixture was run against Production.

- **Fresh read-only evidence:** Neon Production metadata and auditor queries, Cloudflare deployment/secret-name/version metadata, lightweight Production GET requests, local source checksums, and the Production-configured local build/dry run recorded here.
- **Historical evidence:** The Phase 4B.5 cutover record reports migrations through `0044` installed and verified. The printing release record identifies the current Production application version and immediate rollback version. Neither substitutes for the fresh catalog checks below.
- **Accepted feature evidence reused:** The Phase 4B.7 isolated rehearsal and Phases 4C.1–4C.3 browser acceptance, plus the Phase 4C.4 integrated review. No dependency mutation rehearsal or browser acceptance was repeated in Production.

## Readiness findings

| Severity | Finding | Disposition |
|---|---|---|
| Resolved | The dependency dispatcher previously allowed only Development. | It now dispatches in `development` or `production` only when `DEPENDENCY_ROUTES_ENABLED` is exactly `true`. Missing/false and unsupported environments remain closed. Authentication, workspace authorization, origin checks, preview signing, and repository/database privileges are unchanged. |
| Resolved | The gate change needed focused regression coverage. | Production with the flag on proceeds to authentication; missing/false flag and unsupported environments return 404 before authentication. A focused API test also confirms mutations still require a signing key of at least 32 bytes. All 13 focused Worker dependency tests pass. |
| No material issue found | Renderer performance at representative graph sizes was unmeasured. | Synthetic geometry and server-side SVG serialization completed through 5,000 edges. Measurements are below. No speculative optimization was justified. |
| High, release sequencing | The Phase 4C client loads the dependency graph and routes ordinary date changes through dependency preview/confirmation. With the route disabled, graph loading returns 404 and date changes cannot complete. | Do not deploy the new client in a route-off intermediate state. After migration and key setup, Production client deployment and explicit route enablement must occur in the same Worker version under separate explicit Production authorization. Keeping the new client deployed while waiting for a later route-enable approval would interrupt schedule editing. |
| Open, deployment-window verification | Cloudflare exposes secret names but not secret values. | `DATABASE_URL` and `NEON_AUTH_BASE_URL` are present; the exact current `DATABASE_URL` value cannot be compared with the auditor connection without using the live Worker under an authorized session. Historical deployment evidence shows the canonical Production configuration. Require an authenticated read-only schedule load during postflight; never reveal or request the secret value. |
| Open, expected prerequisite | Existing Production recovery branches predate the current live baseline. | Keep them, but do not use them as a current restore point. Create and verify a fresh recovery branch from the current Production branch immediately before migration `0045`; retain it until separately authorized deletion. |

## Current Production identity and state

### Neon

- Project: `crimson-glade-72578238`.
- Official Production branch: `br-orange-shadow-b6yu9uxu`, named `production`, state `ready`.
- Read-only database session: database `neondb`, role `jlproject_auditor`, PostgreSQL `18.7`, read-only transaction confirmed. Catalog/count statements used a 4-second statement timeout, 1-second lock timeout, and disabled parallel query workers.
- The expected Neon Auth endpoint `ep-tiny-union-b6r07ej7` maps to the same Production branch. Branch-scoped email/password Auth configuration was readable; no configuration values were printed.
- No schema migration tracking table was found. Therefore applied history is established by the historical cutover report plus current catalog postconditions, not by a fabricated per-migration ledger.

### Canonical Cloudflare Worker

- Worker: `jlproject`; canonical URL: `https://jlproject.pauloelp.workers.dev/`.
- Latest deployment: `9741d047-fa6e-40b0-b800-0e1caaba5fe0`, version `384aec95-294c-418f-8743-872ec5a999d9`, 100% traffic, tag `d6ab8c1`, created `2026-11-25T00:43:14Z`. This matches the accepted schedule-printing release record.
- Immediate prior rollback version: `1df25d57-b2cb-4d9a-b8d7-26bd67b240b2`, from deployment `ee4a20ef-9a47-4bad-9116-99aa3fbacf06`; its availability is confirmed in the Worker version history.
- The active version reports `JLPROJECT_ENV=production`. `DEPENDENCY_ROUTES_ENABLED` and `DEPENDENCY_PREVIEW_SIGNING_KEY` are absent. Cloudflare secret-name metadata contains `DATABASE_URL` and `NEON_AUTH_BASE_URL`; no secret values were read.
- Live lightweight GETs returned `/api/health` **200**, anonymous `/api/auth/session` **401**, and a dependency GET for nonexistent UUIDs **404**. These checks returned statuses only and read no schedule rows.
- A root-config Wrangler metadata command with `--env production` resolved to the nonexistent `jlproject-production` name in the installed Wrangler version. The Production Vite-generated config resolves to canonical `jlproject`; release commands below therefore use `dist/worker/wrangler.json` and an explicit `--name jlproject`, without `--env`.

### Local Production build configuration

- `.env.production` and `.dev.vars.production` are absent. The build used the verified public Production Auth URL from `scripts/production-auth-url.ts` as a process-only value; no secret was displayed or written.
- The production build guard passed. The generated config names Worker `jlproject`, points assets to `../client`, sets `JLPROJECT_ENV=production`, preserves `workers_dev=true`, and omits the dependency flag by default.
- The build plugin temporarily generated `dist/worker/.dev.vars`; the existing `scripts/remove-local-build-secrets.mjs` removed it. Post-build checks confirmed no `.dev.vars` remains in `dist/worker` or `dist/client`, and the client contains the expected Production Auth URL.
- Both local dry runs completed without upload. The exact future activation invocation with `--var DEPENDENCY_ROUTES_ENABLED:true --strict` compiled successfully and displayed the route variable as hidden. Cloudflare state was unchanged.

## Migration state and artifact manifest

All local SHA-256 values below match the approved artifacts. Current Production catalog checks show the expected postconditions for `0036`–`0044`; the historical [REL-05 cutover closeout](REL-05-PHASE4B5-PRODUCTION-CUTOVER-CLOSEOUT.md) records those migrations applied through `0044`. Because Production has no migration ledger, these are not represented as individual live checksum records.

| Migration | Approved SHA-256 | Current Production postcondition |
|---|---|---|
| `0036_schedule_dependency_storage.sql` | `9EA61A6550BCB7F04165D21106D8CB7D7EC0246B22D1EDF51B3608857BB2CA52` | Dependency table present; 11 constraints and 5 indexes. |
| `0037_controlled_schedule_dependencies.sql` | `FA0093B0452B7D0AC11CDFB518EA1A9F662C8C489AED7F6FA74F1A91AC78723B` | Private graph-read, receipt-read, and confirmation routines present, owned by `jlproject_date_executor`, fixed `pg_catalog, pg_temp` search path; Worker/PUBLIC execution denied. |
| `0038_guard_individual_schedule_dates.sql` | `50F5479D077F7A0A29DBCA6F323D111A79E06966CDEBA1A7FA60044D29980C49` | Date interval helpers, individual dependency guard, and reviewed date writers present. |
| `0039_guard_calendar_reschedule_apply.sql` | `B5566A30E4445F6B969C6BEAB6F6599600C014F68730B1085E823A674A72E876` | Calendar dependency guard routine present. |
| `0040_guard_calendar_reschedule_reversal.sql` | `2A8657C04CF357CB9FFBAE137B6520C1807D77B7192C0227ECF241DED1522B00` | Current calendar dependency guard definition present for apply/reversal paths. |
| `0041_guard_activity_creation_dependencies.sql` | `385250D8ADA2BB9369DD561A4BC5E102F1F662A56A562C435D0AC5F48EB54998` | Activity creation guard and enabled `stage_activities_activity_creation_dependency_guard` trigger present. |
| `0042_guard_hierarchy_move_dependencies.sql` | `A59EC689C267A7CE4E9F343029016D184536BC63154C26D5ECBE18478DBC6524` | Activity reparent guard routine present. |
| `0043_guard_schedule_deletion_dependencies.sql` | `FBE35B36EBAE927DDB4CE2A56B243CDCCCA7381C4C775A9809866808F1B21CD2` | Stage interval and schedule deletion dependency guards present. |
| `0044_clone_schedule_dependencies.sql` | `A7D4DECF9096507164439B8AD42708D66E41D3EAD92AA59D1CD001200C8AE2C2` | Clone routine, validated R00 dependency constraint, immutable R00 trigger, and enabled clone dependency trigger present. |
| **`0045_worker_schedule_dependency_entry_points.sql`** | **`3EA171A5C9D4F49329BC1AA36BD58F1AF87CB6D65778841DBF1C2B97E8135019`** | **Only pending migration. The three Worker wrappers are absent.** |

Current grants preserve the reviewed boundary: `jlproject_worker` has no direct `SELECT`, `INSERT`, `UPDATE`, or `DELETE` on `product_schedule_dependencies`; it is not a member of `jlproject_date_executor`; and it cannot execute the three private `0037` routines. Existing `clone_schedule_dependencies` remains executable through its guarded controlled path. The read-only auditor can inspect the dependency table and R00, but is denied direct access to protected `activity_date_changes`; no higher-privilege query was used to bypass that boundary.

## Current data and integrity baseline

Exact counts from the bounded read-only auditor query:

| Relation | Rows |
|---|---:|
| `workspaces` | 1 |
| `workspace_memberships` | 5 |
| `products` | 7 |
| `product_disciplines` | 32 |
| `discipline_stages` | 81 |
| `stage_activities` | 256 |
| `business_targets` | 26 |
| `product_schedule_dependencies` | 0 |
| `initial_schedule_revisions` (R00) | 1 |
| `product_schedule_operations` | 12 |
| `product_schedule_operation_events` | 13 |

The R00 `snapshot::text` MD5 fingerprint is `deba7972a57a461c4aefeba2afed1485`; its dependency payload is empty. This built-in MD5 value is a comparison fingerprint only, not a security primitive. `pgcrypto` is not installed, and no schedule rows or snapshot contents were returned. There are zero unvalidated foreign keys among the checked schedule/audit relations and zero dependency endpoint-kind mismatches. `pg_stat_user_tables` estimated 169 activity date-history rows and 0 stage date-history rows; these are approximate statistics only. Exact date-history counts are unavailable to the least-privilege auditor and were not obtained using a more privileged role.

The historical REL-05 baseline recorded 6 products. Production currently has 7; treat the historical snapshot and older backup branch as historical evidence, not the current recovery point. Current counts and the R00 fingerprint must be freshly captured again immediately before migration because the architecture team continues normal schedule operations.

## Synthetic performance benchmark

The opt-in test uses 2,000 synthetic visible rows and 1 warm-up plus 5 measured iterations per graph size. It times the pure `dependencyLines` geometry function and React server-side SVG markup serialization. Results are medians in milliseconds:

| Edges | Geometry | SVG serialization |
|---:|---:|---:|
| 100 | 2.702 | 1.719 |
| 500 | 3.450 | 7.684 |
| 1,000 | 4.889 | 15.258 |
| 2,500 | 6.880 | 13.444 |
| 5,000 | 11.089 | 28.878 |

Environment: Node `v24.21.0`, Windows x64, Intel Core i5-10300H at 2.50 GHz. This benchmark does not measure browser DOM updates, SVG paint/compositing, scrolling/zoom responsiveness, or production schedule data. The geometry and serialization measurements do not indicate a material defect at the supported 5,000-edge bound. Keep the existing bound; optimize only if browser profiling or user reports show a real problem.

## Compatibility, release manifest, and approval gates

### Compatibility assessment

- The deployed `d6ab8c1` Worker is the accepted printing release and predates dependency API routes. Migration `0045` adds only controlled wrapper routines and grants; it does not rewrite schedule rows or change existing route contracts. The current Worker can remain active while the additive migration is applied.
- Migration `0045` is transaction-wrapped, creates the three fixed-search-path wrappers under `jlproject_date_executor`, grants only the Worker wrapper signatures, revokes PUBLIC execution, and verifies direct graph/private-routine denials. It does not change D065/D070, R00 data, existing date writers, Excel import behavior, or custom colors.
- Production's empty graph and immutable R00 checks pass now. No child-only synthetic mutation scenarios were run against Production; prior equivalent rehearsal evidence remains applicable because `0036`–`0044` and the reviewed contracts match.
- The client bundle remains 695.20 kB minified (196.05 kB gzip), the accepted existing advisory. Formal revision/dependency printing, a generic one-click dependency undo, cascade reversal on edge removal, and derived-stage group rescheduling remain deferred/limited as already recorded.

### Candidate manifest

- Base `main` and `origin/main`: `7ba34ad972c73f4f3ffe817cf885a846a406bf18`; the feature branch's merge base is that same commit. It contains printing release `d6ab8c1`.
- Dependency branch: `pindinti/feature/dependencias`; Phase 4C.4 checkpoint before this phase: `81b87ad3a577c5a977c2aacc4d4cb1a87fac4eef`. The dedicated Phase 4C.5 candidate source commit is identified in the final closeout; a mainline integration/release commit does not yet exist because pushes and merges are not authorized.
- Database target: project `crimson-glade-72578238`, branch `br-orange-shadow-b6yu9uxu`, database `neondb`.
- Pending migration: `0045_worker_schedule_dependency_entry_points.sql`, SHA-256 `3EA171A5C9D4F49329BC1AA36BD58F1AF87CB6D65778841DBF1C2B97E8135019`; do not rerun `0036`–`0044`.
- Worker target: canonical `jlproject`; current version `384aec95-294c-418f-8743-872ec5a999d9`; immediate application rollback target `1df25d57-b2cb-4d9a-b8d7-26bd67b240b2`.
- Required go-live configuration: secure Production `DEPENDENCY_PREVIEW_SIGNING_KEY` and explicit `DEPENDENCY_ROUTES_ENABLED=true` on the candidate Worker version. Neither exists on the active version now. Do not deploy the Phase 4C client with the route absent/false.

### Exact authorized-window sequence (not executed)

1. Obtain separate explicit Production go-live authorization naming this database, migration SHA, candidate source commit, Worker, signing-key provisioning, and route activation. Do not push/merge/deploy before authorization. At authorization time, verify `main`/remote and rebuild the exact resulting mainline release commit; do not deploy a stale feature-branch build.
2. Repeat the lightweight identity, grant, graph, R00, and audit-counter preflight immediately before the window. Do not pause writers or traffic. Normal human schedule edits may continue; record concurrent audit-cursor changes instead of treating legitimate edits as migration drift.
3. Create a fresh Neon recovery branch from `br-orange-shadow-b6yu9uxu` immediately before migration `0045`. Record branch ID, source branch, timestamp/LSN, pre-migration counts/fingerprint, retention owner, and recovery validation procedure. Keep the existing older recovery branches; do not delete any branch. Retain the new branch until cleanup is separately authorized.
4. Apply only `0045` as `neondb_owner`, pinned to the approved file hash, with `ON_ERROR_STOP`, a short lock timeout (3 seconds), and bounded statement timeout (30 seconds). The file's own transaction remains authoritative. Stop on preflight failure, lock timeout, unexpected output, or uncertain commit; do not terminate sessions or rerun blindly.
5. Read-only postflight: verify all three wrapper owners/`SECURITY DEFINER`/fixed search paths, wrapper-only Worker grants, PUBLIC and private routine denials, no direct graph privileges, executor membership/schema privileges cleaned up, R00 constraint/triggers unchanged, graph still empty, and no migration-attributable audit/data changes. Preserve any concurrent user schedule operations and their history.
6. Securely provision the dedicated signing secret for Worker `jlproject`; verify only its name is present. Build from the authorized release commit with `CLOUDFLARE_ENV=production` and the verified public Production `VITE_NEON_AUTH_URL`; verify the build cleanup removed `.dev.vars` and retain the generated config under the release artifact controls.
7. Deploy one canonical Worker version with the dependency route explicitly enabled so the new client and its required date-preview API become available together:

   ```powershell
   npx.cmd wrangler deploy --config dist/worker/wrangler.json `
     --name jlproject --var DEPENDENCY_ROUTES_ENABLED:true --strict
   ```

   This exact command passed a local `--dry-run`; the real command was not run. The generated config preserves `workers_dev=true`, the `JLPROJECT_ENV=production` binding, Production assets, and existing secrets. Do not pass root `--env production` here: current Wrangler resolves that lookup to `jlproject-production`.
8. Postflight without schedule mutation: verify the new deployment/version is at 100%, `/api/health` is 200, anonymous `/api/auth/session` is 401, and the dependency API now reaches authentication (401 anonymous, not 404). Then have an authorized Production user sign in manually, open an approved product schedule, and confirm the hierarchy and graph request load. Do not create/remove a Production dependency or confirm a date cascade as a smoke test. Reuse the already accepted synthetic rehearsal for mutation behavior.

### Recovery and rollback

- If migration `0045` fails before commit, the file transaction rolls back; keep the old Worker, capture the sanitized failure, and stop for catalog reconciliation. Do not rerun while outcome is uncertain.
- If migration commits but Worker build/deploy fails, leave additive wrappers in place and keep the old Worker serving traffic. Do not run a down migration or drop wrappers.
- If the new Worker has a defect after activation, use the recorded prior Worker version only after checking whether dependency operations have committed. Application rollback never reverses dependencies, schedule changes, or audit events. Preserve all committed business data and operation history.
- The fresh recovery branch is retained for comparison/isolated restore only. Never reset Production to it automatically; any branch restore would discard post-checkpoint schedule edits and requires separate DBA/release-owner authorization plus reconciliation.
- Preserve external Cloudflare automatic-deployment-trigger uncertainty recorded in the printing closeout. The verified release path remains the explicit Wrangler workflow above.

## Verification results and remaining manual steps

- Focused route/signing tests: **13 passed**.
- Synthetic benchmark test: **1 passed**; default full-suite run skips this opt-in timing test.
- Full suite: **91 files passed, 1 skipped; 791 tests passed, 1 skipped**.
- Lint: passed. Typecheck: passed. Production-configured build: passed with the existing 500 kB chunk advisory. Worker configuration dry-run, both default-off and explicit activation variants: passed without upload.
- Production live GETs: health 200, anonymous session 401, dependency route 404. No Production mutation or deployment occurred.
- `git diff --check`, exact candidate commit identity, local branch status, and remote synchronization are recorded after the dedicated local checkpoint is created.

Manual steps remain at the authorization gate: approve the exact Production go-live manifest; create and retain the fresh recovery branch during the window; provision the signing secret securely; perform the one-version route-enabled cutover; and complete the post-deployment read-only authenticated browser smoke. No credentials or tokens are requested in this report.
