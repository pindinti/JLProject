# Phase 4B.6 — Development activation readiness

**Status: PASS for read-only readiness verification.** Development activation remains separately gated. No migrations, database writes, route/configuration changes or deployments were performed.

## Verified current Development state

- Neon project `rapid-mud-63974868` is `JLProject`. The proposed branch `br-lively-dew-b608hexp` returned “branch not found” in this project and must not be used.
- Neon’s branch listing independently identifies `[current] development` as `br-delicate-glitter-b6mj0051`, state `ready`, in `aws-sa-east-1`, PostgreSQL 18. A fresh `branches get` confirmed this identity. The Development branch has no read-only endpoint; the catalog check therefore used the available endpoint with a script that starts `BEGIN READ ONLY`.
- The read-only catalog script connected to `neondb` as `neondb_owner` with `transaction_read_only=on`. It found six R00 rows, all with empty dependency arrays; the R00 immutable trigger is enabled; Worker R00 update/delete privileges are false; `public.product_schedule_dependencies` is absent. The catalog’s existing schedule writer, audit and hierarchy functions are present with their prior signatures/ownership. These are current database observations, not rehearsal claims.
- A second read-only catalog query checked migration sentinels. All were absent. No dependency table, preview/confirmation reader, dependency date helpers, dependency guards, or clone dependency helper is installed.

## Migration status and current local hashes

Each current local hash matches the corresponding approved hash in the Phase 4B.5 Production closeout and rehearsal records. Current Development status is `NOT APPLIED` for every migration.

| Migration | Current Development status | Local SHA-256 | Sentinel checked |
|---|---|---|---|
| 0036 | NOT APPLIED | `9EA61A6550BCB7F04165D21106D8CB7D7EC0246B22D1EDF51B3608857BB2CA52` | `product_schedule_dependencies` table absent |
| 0037 | NOT APPLIED | `FA0093B0452B7D0AC11CDFB518EA1A9F662C8C489AED7F6FA74F1A91AC78723B` | `read_schedule_dependencies` absent |
| 0038 | NOT APPLIED | `50F5479D077F7A0A29DBCA6F323D111A79E06966CDEBA1A7FA60044D29980C49` | `dependency_first_working_start` absent |
| 0039 | NOT APPLIED | `B5566A30E4445F6B969C6BEAB6F6599600C014F68730B1085E823A674A72E876` | `guard_calendar_reschedule_dependencies` absent |
| 0040 | NOT APPLIED | `2A8657C04CF357CB9FFBAE137B6520C1807D77B7192C0227ECF241DED1522B00` | 0039 guard routine absent; 0040 is its replacement |
| 0041 | NOT APPLIED | `385250D8ADA2BB9369DD561A4BC5E102F1F662A56A562C435D0AC5F48EB54998` | `stage_activities_activity_creation_dependency_guard` absent |
| 0042 | NOT APPLIED | `A59EC689C267A7CE4E9F343029016D184536BC63154C26D5ECBE18478DBC6524` | `guard_activity_reparent_dependencies` absent |
| 0043 | NOT APPLIED | `FBE35B36EBAE927DDB4CE2A56B243CDCCCA7381C4C775A9809866808F1B21CD2` | `guard_schedule_deletion_dependencies` absent |
| 0044 | NOT APPLIED | `A7D4DECF9096507164439B8AD42708D66E41D3EAD92AA59D1CD001200C8AE2C2` | `clone_schedule_dependencies` absent |

The classifications were derived from current catalog sentinels and the documented ordered chain, not inferred solely from the successful disposable-child rehearsal. The local hash comparison was performed one file at a time with PowerShell `Get-FileHash -Algorithm SHA256`.

## Worker, routes and configuration

- Wrangler identifies the canonical Worker `jlproject`. A read-only Cloudflare deployment query reports current deployment `16e10b4e-9bad-42a9-9907-26d1e2c88046`, current version `80cb6fc6-5ac7-49ae-8e4c-789084ca4b71`, 100% traffic, created 2026-11-24. This matches the historical cutover identity. No source commit SHA was returned by the current deployment query.
- One unauthenticated GET to the deployed Worker’s dependency collection with synthetic UUIDs returned HTTP 404. This verifies that the deployed dependency route is not exposed. Current worktree source also has no dependency handler dispatch from `worker/index.ts`.
- The configured `jlproject-e2e` Worker does not exist in the Cloudflare account. Do not assume it is the Development activation target. No separate deployed Development Worker was identified.
- Wrangler OAuth status and Worker metadata access succeeded after allowing network access. The checked production Worker exposes only the secret **names** `DATABASE_URL` and `NEON_AUTH_BASE_URL`; no values were read. The prepared dependency handler requires a `DEPENDENCY_PREVIEW_SIGNING_KEY` binding at activation, and it is not present on the current production Worker. Do not add it to Production as part of this phase.
- File presence checks only: `.dev.vars` and `.wrangler` are absent from the Orca feature worktree and present in `C:\Users\Paulo\Documents\GitHub\JLProject`. Their contents were not read or copied. Wrangler’s auth configuration is present under the user profile, and its contents were not read.

## Environment diagnosis and rehearsal drift

- Shell is Windows PowerShell 5.1 in `C:\Users\Paulo\orca\workspaces\JLProject\feature-dependencias`. Node is 24.21.0; npm is 11.19.0; Wrangler is 4.158.0; native psql 18.7 exists at `C:\Program Files\PostgreSQL\18\bin\psql.exe` but is not on PATH. Neon CLI resolved as 9.9.6 through `npx`; no global Neon CLI was found. Neon CLI used its embedded TypeScript psql because native psql was not on PATH.
- The Orca feature worktree and original `Documents\GitHub\JLProject` worktree are distinct Git worktrees (`pindinti/feature/dependencias` and `main` respectively). Both have Node dependencies and Wrangler 4.158.0. The feature worktree lacks the ignored `.dev.vars` and `.wrangler` entries present in the original worktree. No credential files were copied between them.
- The first checksum command used Bash brace expansion, which is invalid PowerShell syntax. A later command stalled at `npx neon@latest --version` before reaching its checksum step. A separate PowerShell hash command succeeded and all hashes matched. The first in-sandbox Wrangler `whoami` attempt could not write its log under the user profile and could not refresh the OAuth token because the Cloudflare auth endpoint was unreachable. With authorized network access, `whoami` and read-only Wrangler queries succeeded; no token was displayed.
- A temporary npm `npx` cache fetch was required to use Neon CLI; no tool was installed globally or into either repository. The first Neon branch lookup independently rejected `br-lively-dew-b608hexp`. The current branch list identified `br-delicate-glitter-b6mj0051` as Development. The disposable rehearsal used that same branch identity in its historical record; current verification now independently confirms it.
- The Production database identity in the historical cutover report is a different Neon project (`crimson-glade-72578238`). It was not accessed during this Development readiness verification. Production route/Worker checks here do not establish current Production database state.

## Proposed activation sequence

1. Obtain separate Development activation authorization naming the verified project/branch and approving a Development Worker target. Resolve whether a dedicated Development Worker should be provisioned; `jlproject-e2e` currently does not exist. Do not target canonical Production `jlproject` for Development activation.
2. Review current migration hashes against this table and re-run the catalog preflight immediately before changes. Stop if identity, hash, catalog, R00 or grants differ.
3. On the approved target, run migration `0036` and its storage postflight before `0037`. Then apply `0037`–`0044` in numeric order using `docs/verification/PHASE-4B5-EXECUTION-ORDER.md`, including each migration’s required fixture, postflight and privilege cleanup. Stop on the first unexpected result.
4. Before enabling writes, run the full existing-writer compatibility matrix: date/planning edits; stage dates; calendar apply/reversal; activity creation; hierarchy moves; subtree deletion; clone/import; permission, stale-token, audit, concurrency, R00 and empty-graph checks. Existing schedule routes/clients must continue working, and no new graph privilege may be granted directly to the Worker.
5. Configure only the approved Development Worker with its least-privilege database/Auth bindings and a unique Worker-only preview signing key. Review bindings by name/presence, never print values. Enable dependency route dispatch only after post-migration verification passes.
6. Verify authenticated route behavior and expected 404/authorization behavior for disallowed methods/roles; record postflight evidence and stop at the Phase 4B.7 approval gate. Production remains out of scope.

## Stop and rollback conditions

Stop on unverified target identity; checksum or catalog drift; an unexpected pre-existing dependency object; any changed R00 fingerprint or nonempty imported graph; grant/role mismatch; failed migration postflight; missing/ambiguous Development Worker target; signing-key or database/Auth binding mismatch; route exposure before guards pass; schedule, audit, cursor or compatibility mismatch; or uncertain command result. Do not continue a partial chain or expose partial routes. Follow the migration-specific rollback/child-discard procedures in the execution-order runbook and retain sanitized evidence. No rollback was required during this read-only verification.

## Evidence limits and gate

This report verifies the current Development database and current Production Worker metadata/read behavior. It does not query the Production database, change configuration, apply migrations, or verify confidential schedule rows. Historical 4B.5 clean-rehearsal and cutover evidence remains useful for procedure and checksum comparison but is not used as a substitute for this current Development catalog result.

**Phase 4B.6 exit:** Read-only verification passed. **Phase 4B.7 entry:** requires explicit Development activation authorization and resolution of the Development Worker target/configuration prerequisite.
