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

## Final local-main 0045 rehearsal attempt

The owner authorized rehearsal only on the isolated Development child `br-small-fire-b66ezxy0`. The local release checkpoint was `8e63c4511c2256c237b34caeecb7671b64a47518`. The reviewed migration file matched SHA-256 `3EA171A5C9D4F49329BC1AA36BD58F1AF87CB6D65778841DBF1C2B97E8135019`.

**Preflight passed.** Neon metadata mapped the direct read-write endpoint to the ready `dev-phase4b5-manual-20261123` child of official Development. The child had no descendants and neither known local runtime profile was bound to it. A native `psql` session used full TLS verification and matched database `neondb` and role `neondb_owner`. The target database had no other client sessions or prepared transactions. The dependency storage, migration 0037–0044 catalog and grant checks, and 0045 preconditions matched the documented pre-0045 requirements. All three Worker wrappers were absent.

A repeatable-read transaction fingerprinted 27 public tables using sorted full-row JSON and SHA-256. A second read confirmed the same fingerprints immediately before the recovery snapshot request at WAL position `0/4F61840`.

| Scope | Baseline SHA-256 |
| --- | --- |
| All 27 public tables | `65edc365a6689430613db6a3b23e314cc12c022c00b8ab6cf485b98c15901afd` |
| R00 | `b0fad2c45a37d5c889bf90c924daf83824d65cc235914fe6b19276d58d066b0b` |
| Schedule | `01527343d4dd166f4100d9def50f718e0534bfb3b2de299c2b0611159dd6e221` |
| Graph | `e598eb4bd669e9d19347487352ba8bac84061a4f6571266f840d4c6d270afa3d` |
| Audit | `7b4da9563a632afd1f28ebce69d3113e488882f4259972bfd5df2570e3da7214` |

**Rehearsal blocked at the recovery gate.** The snapshot request for `jlproject-rehearsal-pre0045-20261128171527` at that position did not return a verifiable recovery point. A separate snapshot lookup returned not found. The migration was not executed, so no execution duration, postflight result, or before-and-after integrity comparison exists. No branch was provisioned and dependency routes remained dormant on the rehearsal child.

Resolve snapshot availability or approve a verified alternative recovery mechanism for this target before rerunning preflight. The representative 0045 rehearsal, integrated functional homologation and approved A3 equivalence remain open. Production still requires separate authorization, fresh live identity and integrity checks, a verified retained recovery point, 0045 postflight, and a coordinated Worker and client cutover.

### Recovery by branching and final rehearsal result

**Rehearsal passed.** A second lookup confirmed that the previously requested snapshot did not exist. No snapshot was retried. The original pre-0045 rehearsal database on `br-small-fire-b66ezxy0` was preserved as the recovery reference. A fresh read-only check confirmed its pre-0045 catalog, grants and all 27 public-table fingerprints.

One temporary child, `rehearsal-0045-final` (`br-still-sun-b6tvnnd0`), forked from the preserved source at WAL position `0/4F85630`. The authoritative branch inventory verified its parent, uniqueness and 48-hour expiration at `2026-11-30T17:21:09Z`. The child's direct endpoint mapped to its own read-write compute, and native `psql` verified `neondb` and `neondb_owner` over TLS. Before migration, the child passed the 0036–0044 catalog and grant checks, had no other target database sessions or prepared transactions, and had none of the three 0045 wrappers. All 27 fingerprints matched the preserved source.

The native client applied only the hash-verified 0045 file using `ON_ERROR_STOP=1`, a 3-second lock timeout, a 30-second statement timeout and the file's existing transaction. Client elapsed time was **445 ms**. It returned one `BEGIN`, one `COMMIT` and exit code 0.

Fresh read-only postflight verified all three `SECURITY DEFINER` wrappers, executor ownership, fixed `pg_catalog, pg_temp` search paths, Worker-only application execution grants, PUBLIC and private-routine denials, direct graph-table denials, temporary grant cleanup and immutable R00 protection. All 27 public-table fingerprints, including the R00, schedule, graph and audit fingerprints in the preceding table, matched before and after. Dependency routes remained dormant on the temporary child.

This closes the representative 0045 rehearsal gate. Integrated functional homologation and A3 equivalence remain open. Production still requires separate authorization, fresh live preflight, its own verified recovery point, 0045 postflight, and coordinated client and Worker activation.

### Integrated functional homologation status

Main now serves the accepted source at strict port 5173 against the existing isolated functional child `br-tiny-flower-b6epr96q`. Official Development bindings were backed up in ignored local storage. Child identity, 0045 grants, matching Auth origin and unauthenticated boundaries passed. Fixture-backed database checks passed for a committed two-step root cascade, permissions, stale and cycle rejection, receipt replay, audit grouping, clone R00 and concurrent removal. See the [integration verification record](INT-01B-CONTROLLED-SOURCE-INTEGRATION.md#integrated-functional-homologation-on-the-rehearsal-child) for scope and remaining owner checks.

This evidence is separate from owner sign-in, the integrated signed HTTP flow, full browser homologation and A3 print equivalence. The approved individual A3 baseline was located and measured, and equivalent current exports remain pending. Those gates and separate Production authorization remain open.

## Integrated release candidate decision gate

The owner confirmed **25/25** manual scenarios on accepted application checkpoint `8e63c4511c2256c237b34caeecb7671b64a47518`.

| Area | Owner-confirmed result | Scenarios |
| --- | --- | --- |
| Dependency management | 5/5 | Add predecessor in the dialog, add successor through graph selection, connectors in all four scales, cycle prevention, and removal. |
| Cascade rescheduling | 7/7 | Date drawer, proposed successor dates, cancellation without mutation, justified confirmation and persistence, Gantt bar rescheduling, cross-discipline stage links, and explicit and derived dates with working-day scheduling. |
| Operational integrity | 5/5 | History and justification, eligible reversal, clone dependencies and immutable R00, calendar impact, and admin/editor/viewer permissions. |
| Integrated interface | 4/4 | 1920 × 1080, 1366 × 768, Fit-to-screen with scrolling and connectors, and keyboard navigation with unsaved-draft safeguards. |
| A3 print equivalence | 4/4 | Individual PDF, executive PDF, margins/scale/pagination/colors/content, and filename and print eligibility. |

The owner confirmed both reference resolutions and both A3 comparisons. Actual viewport measurements, zoom and PDF artifacts were not supplied with the confirmation. The earlier pending manual checks are closed by owner acceptance. The local documentation checkpoint changes no application files, so the existing 817-test baseline and its one opt-in benchmark skip remain applicable. Worker, domain, database and release files match the pinned dependency parent `48372cd9d5604febca3008184b1822d72cec4a3e`. Only migration `0045_worker_schedule_dependency_entry_points.sql` is pending, and its approved SHA-256 is `3EA171A5C9D4F49329BC1AA36BD58F1AF87CB6D65778841DBF1C2B97E8135019`.

The representative rehearsal committed 0045 in 445 ms with all 27 public-table fingerprints unchanged. The three wrappers and grants passed postflight. The pre-0045 branch `br-small-fire-b66ezxy0` remains the rehearsal recovery reference.

### Fresh read-only Production evidence

- Neon project `crimson-glade-72578238` and ready branch `br-orange-shadow-b6yu9uxu` matched the canonical Production record and public Auth mapping. TLS-verified native `psql` used `jlproject_auditor` on database `neondb`, PostgreSQL 18.7. The project has no separate read-only compute for this branch, so the existing compute was used in a forced repeatable-read, read-only transaction with a 4-second statement timeout, 1-second lock timeout and parallel query workers disabled.
- Storage has 11 validated constraints and 5 valid indexes. Current catalog and privilege assertions for 0036–0044 passed. No migration ledger was found. Zero 0045 wrappers were present. The limited Worker role and its documented graph, private routine, date-write and R00 denials passed. No malformed dependency endpoints or unvalidated foreign keys were found among the inspected relations.
- Seven products have seven schedule state rows. The graph is empty. There is one R00 with an empty dependency array, 12 grouped operations, 13 operation events and no stage date-change rows. The auditor could not fingerprint protected activity date history or operation source-event links. No privileges were widened.
- Live remote main is `7ba34ad972c73f4f3ffe817cf885a846a406bf18`. The canonical `jlproject` Worker deployment `9741d047-fa6e-40b0-b800-0e1caaba5fe0` sends 100% traffic to `384aec95-294c-418f-8743-872ec5a999d9`, tagged `d6ab8c1`. The prior history version `1df25d57-b2cb-4d9a-b8d7-26bd67b240b2` remains available. The currently active printing version is the rollback target for the proposed integrated cutover, subject to a final status check.
- The active version is Production and has no dependency flag or signing key. The existing database and Auth secret names were present. Binding values were not inspected. Canonical health, anonymous session and anonymous dependency GETs returned 200, 401 and 404 respectively.

Fingerprints below are SHA-256 over sorted full-row JSON in the read-only snapshot. Counts and hashes are aggregate evidence. Recompute before migration and reconcile legitimate concurrent schedule edits.

| Relation | Rows | SHA-256 |
| --- | ---: | --- |
| workspaces | 1 | `4a9f3c6d3f952d9603faaacf2385d3bfed889684983056540433107453541eba` |
| workspace_memberships | 5 | `879c6e73afd5edc750eee8c426700a969de103f232105db30a170bde50f7e016` |
| products | 7 | `a55e16c231634f5e11558e9a1473669a48e071b8fd6b0e6ef626a32c03d83772` |
| product_disciplines | 32 | `c0d8cc156955ce7476c7100315de3406f8b3716a040a5025814a56b477b21bb7` |
| discipline_stages | 81 | `f9170230e873d514e6d1068afcc1be2cfb4a5d5f36bad84a65515ef60d95748e` |
| stage_activities | 256 | `55f64e43ee43f6d07bbf1579d93c2f6a2c9034e3cd25de7ff6d4f77208be2cfb` |
| business_targets | 26 | `5c1ffba66921935e476112cbc3d3839458187b12be75ecca144794c1a04d8221` |
| product_schedule_dependencies | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| initial_schedule_revisions | 1 | `589fc13402db92d8c986394531dac948a8ad5d111c0cbc9c2fbe32cd32cac45f` |
| product_schedule_state | 7 | `ff17721e05cbb1b6174b77c82be839998b7cfd94c94de16da7ca96a05c034bd5` |
| product_schedule_operations | 12 | `fa98c4fa2a266af7e34d9da8ef1674d3e45a79e83417f3e108654b4ee6b504c6` |
| product_schedule_operation_events | 13 | `1f00f5f7037290206d4f76399c3f9e6e3e979043e61dea9f095959afb93b06a5` |
| stage_date_changes | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

### Release artifacts

The Production-profile build used a clean export of the accepted application and only the verified public Auth URL. All 14 artifacts passed the sanitized scan. Existing client chunk-size advisory remains. The canonical generated config points to `jlproject` and leaves the route flag unset. Default-off and explicit route-enabled Wrangler dry runs passed without upload. The explicit variant used an ephemeral non-secret placeholder for `--secrets-file`; the retained artifact also passed the same dry run from its final path.

Local artifact root is `.wrangler/integrated-release-8e63c45`. The `sha256.json` file covers all 14 artifacts. Its SHA-256 is `eee1b2d51ddb129315972e59975dec1c1a76c433fe47ea23b4b72d4bae5be697`.

| Artifact | SHA-256 |
| --- | --- |
| `worker/index.js` | `5c56ac5204cdd2cd28ea59be18480308151728fdc3edc473c057707719bf7e5a` |
| `worker/wrangler.json` | `3183f6142823793dba7594ee50650b01dc6bf2791c5298c9c0950c3a399dcec9` |
| `client/index.html` | `417d63b2b3aa8b62a08e46a7ffd49b04d2eaddc7138a35e8e3d64cb28de4b5cc` |
| `client/assets/index-DrDovFPZ.js` | `863b9e36bf69eee19696908deca94a94f341baf0616e148baa62399ba683493d` |
| `client/assets/index-DCRJEMho.css` | `2b90d69da560b9fd5f3285d0c2cd8bf6a8074bc98065c5077c025a01d68da859` |

### Production cutover procedure for separate approval

1. Obtain approval for the exact documentation checkpoint and application source, canonical Neon and Worker targets, recovery branch, 0045 hash, new signing secret and route-enabled deployment. If publishing Git is also requested, check the live remote and the Cloudflare automatic deployment trigger before any push. Use the explicit canonical Worker deployment below for the coordinated release.
2. Immediately before the window, reread canonical branch, Worker deployment, catalog, grants, graph, R00 and schedule and audit fingerprints. Capture the active Worker version for rollback. Use a separately authorized aggregate-only owner read for protected audit tables if the release operator must compare those fingerprints. Keep the current Worker serving and account for ordinary user writes.
3. In the canonical Neon Production project, create a new retained recovery branch from `br-orange-shadow-b6yu9uxu` at the current point with a read-only compute. Record the new ID, parent ID, parent WAL position and timestamp. Verify its identity and pre-0045 catalog and integrity evidence against the parent at the fork. Retain it under the release owner's control. Stop if the recovery point cannot be verified.
4. Verify the migration SHA-256 again. Pin the native TLS-verified connection to `neondb_owner` on the canonical Production branch and database without a URI or password in command arguments. Set session timeouts of 3 seconds for locks and 30 seconds for statements. Run the following in the approved window only. The SQL file owns the transaction.

   ```powershell
   $env:PGOPTIONS = '-c lock_timeout=3000 -c statement_timeout=30000'
   & 'C:/Program Files/PostgreSQL/18/bin/psql.exe' -X -w -v ON_ERROR_STOP=1 -f db/migrations/0045_worker_schedule_dependency_entry_points.sql
   ```

5. Require one confirmed commit. In a fresh read-only session, check the three fixed-search-path wrappers, executor ownership, Worker-only application execution, no PUBLIC or private routine access, no direct graph access, cleaned-up temporary privileges and stable R00 protections. Reconcile graph, schedule and audit fingerprints with any concurrent legitimate edits. Stop on any unexpected result or uncertain commit before changing the Worker.
6. Revalidate the retained artifact manifest. Obtain a new, dedicated server-only signing value of at least 32 UTF-8 bytes through the approved secret store. Supply it only as `DEPENDENCY_PREVIEW_SIGNING_KEY` in a trusted temporary JSON secrets file outside the repo and build outputs. The additive secret upload keeps the existing database and Auth bindings. The release command uses the generated config without a root environment switch. Set `$releaseCommit` to the exact approved local release checkpoint and `$signingFile` to the protected file path.

   ```powershell
   $cfg = '.wrangler/integrated-release-8e63c45/dist/worker/wrangler.json'
   npm.cmd exec -- wrangler deploy --config $cfg --name jlproject --strict --tag $releaseCommit --var DEPENDENCY_ROUTES_ENABLED:true --secrets-file $signingFile
   ```

   Do not publish a new client separately while its API is disabled. Verify the new version is at 100% and only then close out the temporary secret file through the approved secure workflow.
7. Verify health 200, anonymous session 401 and anonymous dependency access 401. Have an authorized Production user sign in, open an approved product and verify the hierarchy and graph load through the canonical Worker. Exercise read-only checks only. Use accepted isolated fixtures for mutation evidence.

If 0045 fails or its commit is uncertain, leave the printing Worker active and reconcile the catalog before considering a retry. If it commits and the deployment fails, leave the additive wrappers in place. If activation must be rolled back, inspect committed operations and use the verified pre-cutover Worker version under the release owner's authorization. Rollback changes application traffic and preserves dependencies, dates and audit history. Restoration from the recovery branch requires separate approval and reconciliation of all post-fork writes.

No Production recovery branch, migration, secret change, activation, deployment or push was performed by this readiness pass.

## Authorized integrated Production cutover

The owner authorized cutover of release candidate `fc09778c810596f89197c73e010c7eb0a6756794`, with application source equivalent to `8e63c4511c2256c237b34caeecb7671b64a47518`. The owner confirmed that the maintenance window was active, schedule edits were paused, and an authorized signed-in user was available for the read-only smoke test. Source, clean main, all 14 retained artifact hashes, migration hash, live remote main and canonical Worker were verified before any mutation. Remote main remained `7ba34ad972c73f4f3ffe817cf885a846a406bf18`.

### Retained Production recovery reference

One retained recovery branch was created and verified.

| Property | Verified value |
| --- | --- |
| Branch | `br-crimson-butterfly-b6r2mgpg` |
| Parent | `br-orange-shadow-b6yu9uxu` |
| Name | `recovery-pre-integrated-0045-1795910324373` |
| Fork WAL position | `0/4A7FDE8` |
| Created | `2026-11-28T23:59:14Z` |
| Retention | No expiration |
| Compute | Read-only |

The recovery replica passed the pre-0045 catalog and grant checks and matched all 27 public-table fingerprints. It has no application runtime binding or route. The initial verification used a primary-only WAL query on the read-only replica and was corrected to use its replay WAL position. No additional recovery branch was created.

### Production migration and integrity

Only the approved `0045_worker_schedule_dependency_entry_points.sql` ran on canonical `neondb` as `neondb_owner`, with TLS verification, `ON_ERROR_STOP=1`, a 3-second lock timeout, a 30-second statement timeout and the existing SQL transaction. SHA-256 matched `3EA171A5C9D4F49329BC1AA36BD58F1AF87CB6D65778841DBF1C2B97E8135019`. The client reported one BEGIN, one COMMIT and exit code 0 in **444 ms**.

Fresh read-only postflight verified all three wrappers, fixed search paths, executor ownership, Worker-only application execution, PUBLIC and private-routine denials, direct graph access denial, R00 protections and cleanup of temporary grants. All 27 table fingerprints matched the recovery and preflight baseline, including protected audit tables. The same fingerprints matched again after application activation.

| Integrity scope | SHA-256 |
| --- | --- |
| All 27 public tables | `50bad99305502f367c80645099bc1e496ac42b864bb2cdd08ada06952053e301` |
| R00 | `7428a5cec36dda2e4897f3e9c84a0ead7dddc627eeaee666bf2df9c25d25ff72` |
| Schedule | `d35271e68797fc23cbc0119c9b566711d5b48d66bdeeb6a81f8fa29f308ca0f2` |
| Graph | `a30538393ce90337e1230f74d439433c8bb9723db79df5e8367f6eb0c44e6150` |
| Audit | `52b2a0f9c2a63b174df338c9a67803d0f0662483eaf597329fbcba7645ad704e` |

### Coordinated canonical deployment

The manifest-pinned client and API, explicit dependency route flag and dedicated server-only signing secret were deployed together to `jlproject`. The temporary secret file was removed after the command. Live version metadata verified Production, the enabled flag and signing-secret presence without revealing its value.

| Property | Verified value |
| --- | --- |
| Source tag | `fc09778c810596f89197c73e010c7eb0a6756794` |
| Deployment | `77e85b9a-d22a-4ae9-9dbd-c25d203e9b7a` |
| Version | `275d202b-dc1d-45d8-97c0-8effbd52e73a` |
| Traffic | 100% |
| URL | `https://jlproject.pauloelp.workers.dev/` |
| Rollback version | `384aec95-294c-418f-8743-872ec5a999d9` |

The root document and health returned 200. Anonymous session and dependency requests returned 401. Served HTML, all five compiled client assets and original logo matched the retained hashes. The previous printing Worker remains available as the verified rollback target.

The owner confirmed that all supported authenticated read-only smoke checks passed after activation. Coverage included refreshed session access, existing products and schedule hierarchy, individual Gantt, executive schedule, dependency graph loading and supported R00 indication or availability. This is owner-confirmed browser evidence; authentication credentials and session tokens were not collected by the agent. Final owner acceptance of the cutover remains the handoff gate. No Production synthetic mutation was performed. Before any application rollback, inspect committed dependency operations and assess safe subsequent edits. Retain additive wrappers, committed business data, all audit events and the recovery branch. Database restoration and grant withdrawal require separate authorization. Local records are updated without pushing main.
