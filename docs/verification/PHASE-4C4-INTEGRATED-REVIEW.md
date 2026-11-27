# Phase 4C.4 — Integrated dependency review and acceptance

**Status (2026-11-27): Complete.** The dependency feature passed the integrated review and automated verification. Manual browser acceptance for Phases 4C.1, 4C.2, and 4C.3 was previously completed and accepted. This closeout authorizes no Production action.

## Scope and evidence

The review followed the approved [Phase 4C implementation plan](../PHASE-4C-DEPENDENCY-IMPLEMENTATION-PLAN.md), [D065/D070 decisions](../08-TESTS-AND-DECISIONS.md#d070-product-dependencies-and-initial-baselines), and the [Phase 4B.7 activation record](PHASE-4B7-DEVELOPMENT-ACTIVATION.md). It examined the dependency domain, Worker API and repository, migrations 0036–0045, Gantt renderer and gestures, compatibility tests, and local Development/rehearsal configuration. It did not write to either database, repeat browser acceptance, change application behavior, or inspect Production.

Evidence is distinguished as follows:

- **Current automated evidence:** complete Vitest suite, lint, typecheck, production build, focused migration test, and Git diff checks recorded below.
- **Accepted manual evidence:** user-reported browser acceptance in the [Phase 4C.1 record](PHASE-4C1-DEPENDENCY-MANAGEMENT-UI.md), [Phase 4C.2 record](PHASE-4C2-GANTT-DEPENDENCIES.md), and [Phase 4C.3 record](PHASE-4C3-SCHEDULE-CASCADE-INTEGRATION.md). These results were reused, not repeated.
- **Historical database evidence:** the disposable-child rehearsal and official Development migration/postflight results in the [Phase 4B.7 record](PHASE-4B7-DEVELOPMENT-ACTIVATION.md). No fresh database query or mutation was performed during Phase 4C.4.

## Review findings

| Severity | Finding | Disposition |
|---|---|---|
| None | No blocking domain, API, authorization, transaction, audit, Gantt, or backward-compatibility defect was found in the reviewed scope. | No runtime correction required. Existing D065/D070 rules are preserved. |
| Low | Migration 0045 had no checked-in automated source-contract test, despite its own database postflight and historical live rehearsal. | Added [`tests/migration-0045.test.ts`](../../tests/migration-0045.test.ts) to assert the three fixed-path Worker wrappers, narrow grants, private routine denials, executor cleanup, and direct graph-table denials. The test does not replace SQL rehearsal. |
| Medium, future Production gate | The Worker dispatches dependency routes only when both `JLPROJECT_ENV=development` and `DEPENDENCY_ROUTES_ENABLED=true` ([`worker/index.ts`](../../worker/index.ts)). A flag alone cannot expose the route in Production. | Do not loosen this guard here. Phase 4C.5 must review a Production-safe activation condition, disabled-by-default behavior, exact deployed identity, and rollback before separate Production authorization. |
| Medium, operational scale | The graph reader bounds schedules to 2,000 entities and 5,000 edges. Rendering derives one SVG path per drawable edge; the checked-in dense geometry test covers 256 edges. No timing or browser responsiveness benchmark at the limits or at representative operational density was run. | Keep existing limits. Before Production readiness, collect non-confidential expected schedule-size ranges and test an appropriately representative upper case; add virtualization or more complex routing only if measurement warrants it. |
| Limitation | Dependency changes are grouped and immutable in history, and an edge can be compensated by a separately justified inverse add/remove. Removing a link intentionally does not restore dates changed by its earlier cascade. There is no general one-click reversal of a dependency confirmation in the current history UI/API. | Existing calendar batch reversal remains unchanged and its dependency guard remains covered. No new generic undo behavior was added because it is outside the approved scope. If a direct dependency-operation reversal is required, it needs a separate product decision and design. |

## Technical review

### Domain and scheduling

- The domain accepts only same-product activity-to-activity and stage-to-stage Finish-to-Start links. Stage links can cross disciplines. Mixed endpoint kinds, cross-product endpoints, self-links, duplicates, invalid endpoints, and cycles are blocked.
- The preview combines dependency edges with stage-to-activity containment for topological evaluation, uses working-calendar/civil-date rules, preserves unaffected intervals, and only cascades successors when a newly added or tightened constraint requires it. It does not move successors earlier or move targets.
- D065 effective stage boundaries and D070's explicit-date restrictions remain intact. Derived or partially dated successor stages requiring a move are blocked; activity edits that do not worsen an existing stage relation remain possible. No group rescheduling or implicit conversion to explicit stage dates was introduced.
- The server recomputes the signed preview manifest before confirmation. Schedule/calendar versions, fingerprints, consulted entity versions, and the preview digest are checked before writes.

### API, security, and persistence

- The route requires an authenticated identity and `authorizeWorkspace` read/edit authorization. Database routines independently verify active membership, workspace/product scope, product status, and locked current state.
- Migration 0045 creates only three fixed-search-path `SECURITY DEFINER` entry points, owned by the no-login date executor. `PUBLIC` execution is revoked; the Worker receives only wrapper execution. The Worker cannot execute the private routines, access dependency rows directly, or assume the executor role. Temporary owner/executor membership and schema `CREATE` are removed within the migration.
- Confirmation locks the workspace and product, recomputes state, rejects stale or conflicting operations, writes the edge and date changes in one transaction, advances the cursor once, and links exact source audit events. A receipt supports exact replay; a competing confirmation becomes stale. The disposable-child rehearsal historically exercised permission boundaries, replay, concurrency, conflict, and late-failure rollback.
- The accepted trust model remains limited: the Worker verifies the user JWT and preview token and recomputes the manifest; PostgreSQL trusts the actor and manifest supplied through the shared limited Worker credential. The database does not independently verify those tokens. This limitation is documented in the Phase 4B.7 record.

### Gantt, accessibility, and compatibility

- Dependency lines use actual visible endpoint rows, directional arrows, selection highlighting, and the visibility toggle. Hidden endpoints are identified and revealed by their actual hierarchy path; ancestors are not substituted for them. The renderer indexes rows and emits one path per visible edge within the scrolling chart.
- Contextual target selection highlights eligible button targets, supports Escape and focus restoration, and hands mutations to the same searchable picker preview/confirmation path. The picker remains the keyboard-accessible primary workflow and fallback.
- Bar eligibility is enforced in both rendered handles/cursors and the pointer handler: product/discipline and derived/partial stage bars, and all viewer bars, cannot move or resize; only fully dated activities and fully dated explicit-date stages are eligible, subject to the existing working-day activity resize restriction. Double-click editing, ordinary drag/drop, and custom colors remain intact.
- Migrations 0038–0043 guard existing date editing, calendar apply/reversal, activity creation, hierarchy moves, and deletion against dependency conflicts. Migration 0044 copies live links with remapped IDs into the clone's new immutable R00; existing R00 remains immutable. Excel import continues to ignore `Predecessora` and dependency payloads. Existing print and executive schedule behavior remains separate and passed the full regression suite; dependency printing remains deferred.
- Migration 0045 is additive and its assumptions are checked by preflight/postflight. Historical rehearsal and Development evidence establishes compatibility only for those verified schemas. Production's current catalog and identity were not inspected; Phase 4C.5 must verify its prerequisites and drift read-only before proposing a migration sequence.

### Local environment isolation

The current local Development and rehearsal Worker/frontend config files exist and are Git-ignored. Both Worker URLs use the limited `jlproject_worker` role. Their database hosts are distinct, and each Worker's Neon Auth host matches its own frontend Auth host. Both profiles are explicitly `development` with the dependency flag enabled locally. The [local startup script](../../scripts/start-local-schedule-environments.ps1) pins Development to `br-delicate-glitter-b6mj0051` and rehearsal to `br-tiny-flower-b6epr96q`; the Phase 4C.3 record contains the successful branch-mapping preflight. The script refuses configuration/branch/port mismatches before starting either profile. This review checked file presence, ignore status, and sanitized endpoint/auth host/role metadata but did not repeat the Neon API preflight. No credentials or secret values were displayed or recorded. The production build cleanup removed `dist/worker/.dev.vars`. Ports 5174 and 5175 had no listeners during this review; previously accepted browser results are not represented as current live-server checks.

## Corrections and files

- Added the focused static regression test [`tests/migration-0045.test.ts`](../../tests/migration-0045.test.ts). No application code, migration, local configuration, database, or deployment state changed.
- Updated the [Phase 4C implementation plan](../PHASE-4C-DEPENDENCY-IMPLEMENTATION-PLAN.md) to mark Phase 4C.4 complete and make the Production route-gate review explicit in Phase 4C.5.
- Updated the decision log with this review and verification checkpoint.

## Verification

Final verification after the added migration test:

- `npm.cmd run test`: **91 files, 790 tests passed**.
- `npm.cmd run lint`: **passed**.
- `npm.cmd run typecheck`: **passed**.
- `npm.cmd run build`: **passed**. Existing advisory: client bundle `index-*.js` is approximately 695 kB after minification. Build cleanup removed the local secrets artifact.
- `git diff --check`: **passed** for tracked changes; the new untracked test was separately reviewed and executed.
- Git checkpoint remains `812ad27` (Phase 4C.3). Phase 4C.4 documentation and the focused regression test are local uncommitted changes; no push or merge was performed.

No additional manual acceptance check is required for Phase 4C.4: all previously requested Phase 4C.1–4C.3 browser scenarios were reported passed. No Development schedule mutation or Production action occurred in this phase.

## Readiness and deferred work

Phase 4C.4 is complete and the dependency feature is ready for a separate Production-readiness review, not Production activation. Phase 4C.5 must verify current Production schema, branch/Worker identity, recovery and rollback plan; resolve the environment-gate design; and confirm operational schedule-size expectations before separate authorization.

Deferred or excluded scope remains: dependency printing, formal revision printing, client bundle optimization, drag-to-connect, lead/lag, other relation types, critical path, alternate scheduling modes, and derived-stage group rescheduling. Derived-stage group rescheduling remains a potential future enhancement only after architecture-team feedback and a separate decision.
