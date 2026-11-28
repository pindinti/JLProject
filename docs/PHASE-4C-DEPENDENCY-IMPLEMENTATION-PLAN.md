# Phase 4C — Dependency feature implementation plan

## Status and authorization

**Status (2026-11-27)** — Phase 4B.7 and Phases 4C.1–4C.4 are complete and accepted. Phase 4C.5 read-only Production readiness review is complete; see the [Phase 4C.5 readiness report](verification/PHASE-4C5-PRODUCTION-READINESS.md). No Production migration, secret change, route activation, deployment, push, or merge has occurred. Production activation still requires separate explicit authorization.

This plan preserves D070 and existing contracts: same-product activity-to-activity and stage-to-stage zero-lag Finish-to-Start dependencies, including stages across disciplines; explicit preview and confirmation; existing justification, audit grouping and reversal behavior; immutable R00; import continues to ignore `Predecessora`; no lead/lag, added relation types, critical path, alternate scheduling modes or drag-to-connect.

## Phase 4B.6 — Read-only Development activation readiness

- **Scope:** Verify current Development identity, database catalog and migration sentinels, local migration hashes, current Worker deployment and route behavior, and configuration names/presence without reading secret values.
- **Deliverables:** A sanitized current-state report with evidence, hashes, rehearsal drift, activation order and stop/rollback conditions.
- **Acceptance:** Current Development branch is independently identified; every migration 0036–0044 is classified; dependency routes and grants are checked; no credential value is recorded.
- **Targeted checks:** Read-only catalog query; local SHA-256 comparison; Worker deployment metadata; dependency GET status; secret names only; ignored local file existence only.
- **Risk and gate:** Historical evidence must not substitute for current state. Phase 4B.6 is complete only when the report records verified facts and unresolved activation prerequisites. No writes in this phase.

## Phase 4B.7 — Explicitly authorized Development activation and backend validation

- **Scope:** Apply approved pending migrations in numeric order, with each required postflight and the documented fixture/compatibility sequence; then enable dependency route dispatch in an approved Development Worker target. Existing schedule writers and clients remain part of the compatibility matrix.
- **Prerequisites:** Phase 4B.6 report review; approval naming the Development database and Worker target; reviewed checksums and rollback plan; secure Worker binding for the preview signing key; verified Auth/database configuration for that target. The current account has no deployed `jlproject-e2e` Worker, so do not assume it is a usable Development target.
- **Deliverables:** Per-migration postflight evidence, final grants/catalog snapshot, route/auth evidence, and a sanitized activation record.
- **Acceptance:** Same-product scope, typed endpoints, cycles/duplicates, permission denial, stale preview rejection, atomic audit writes, existing schedule operation compatibility, clone/R00 equivalence, empty import graph and rollback all pass with limited roles.
- **Targeted tests:** Follow `docs/verification/PHASE-4B5-EXECUTION-ORDER.md`; include add/remove and date-write races, calendar apply/reversal, creation, reparenting, deletion, clone, viewer denial, audit/source links, one cursor advance and historical R00 fingerprints.
- **Risks:** Lock-order/audit-link drift, missing runtime target, stale Worker configuration or grant mismatch. Stop on first unexpected result; do not expose a partial route.
- **Approval gate:** Separate explicit Development activation authorization before any migration, secret/configuration write, Worker deployment or route activation.

## Phase 4C.1 — Dependency management UI

- **Scope:** Add the searchable predecessor picker as primary creation workflow; show predecessor/successor details and removal actions in the product schedule workspace. Place actions in contextual row actions and support keyboard operation.
- **Mutation boundary:** Every add and remove introduced here must use the existing preview, fresh recomputation, confirmation, transaction, justification and audit contracts from first release. Do not add direct-write UI/API paths or duplicate the backend flow. Phase 4C.3 integrates ordinary date edits with the same established scheduling contracts; it does not defer safety for dependency mutations.
- **Prerequisites:** Phase 4B.7 backend checks pass; API contracts and existing dialog/picker patterns reviewed; read localization and design-system guidance before visible UI changes.
- **Deliverables:** pt-BR picker, relationship inspection/removal, preview/conflict/confirmation and operation-history feedback, plus focused UI/API tests.
- **Acceptance:** Editors/admins can search, create, inspect and remove valid links; viewers can inspect but cannot mutate; the UI accurately labels activity and stage endpoints across disciplines; invalid/stale requests show actionable feedback.
- **Targeted tests:** Search and keyboard selection; empty/loading/error states; multiple incoming/outgoing links; cycles/duplicates/missing boundaries; removal preview; confirmation/retry; permission denial; stale cursor/token; audit history and reversal presentation.
- **Risks:** Ambiguous duplicate task names or large schedules. Display hierarchy and endpoint kind clearly; preserve server authorization and product scope.
- **Approval gate:** Review picker and contextual action layout/accessibility before Gantt target-selection work.

## Phase 4C.2 — Gantt dependency visualization and contextual target selection

- **Scope:** Render quiet directional dependency lines/arrows; add a visibility toggle and selected-item relationship highlighting; add context-menu predecessor/successor selection directly in the Gantt. Show a discreet hidden-endpoint indication with a locate/reveal action. Never replace a hidden endpoint with its ancestor.
- **Prerequisites:** Phase 4C.1 API behavior stable; coordinate files/interfaces with printing and UI/UX worktrees before edits. During this phase, make one time-boxed OpenProject source/test investigation using targeted shallow/sparse checkout if public browsing remains insufficient. Use only independent concepts; do not copy or translate GPL source.
- **Deliverables:** Geometry/rendering and selection implementation, hidden endpoint locate/reveal behavior, user-facing PT-BR guidance and tests for routing/viewport behavior.
- **Acceptance:** Arrows represent actual direction; selected-item edges are highlighted; toggle is operable; scrolling, zoom, filtering and row expansion do not leave stale geometry; selection mode can be cancelled; hidden targets are identified and located without implying a different endpoint. Preserve double-click editing, bar dragging/resizing and user-configured colors.
- **Targeted tests:** Visible, off-screen, filtered, collapsed and viewport-edge endpoints; scroll/zoom/resize; dense crossings; target selection by keyboard and pointer; Escape/focus restoration; no collision with bar drag/resize/double-click; accessible names and non-color cues.
- **Risks:** Dense routing and interaction hit-testing can affect performance or compete with bar gestures. Keep line rendering derived from current row geometry; avoid interactive connector hit regions unless needed for a defined accessible action.
- **Approval gate:** Review visual hierarchy, hidden-endpoint behavior and keyboard flow before schedule mutation integration.

## Phase 4C.3 — Scheduling interaction and cascade confirmation integration

- **Scope:** Integrate ordinary activity/stage date edits with dependency preview, explicit cascade confirmation, targets, working calendar, civil dates and existing history/reversal. Dependency add/remove continue using the exact same flow already required in Phase 4C.1.
- **Prerequisites:** Phases 4B.7 and 4C.1–4C.2 pass; preview digest, stale-version, justification and audit behavior verified.
- **Deliverables:** Date-edit preview that explains affected successors and conflicts before confirmation; confirmed writes use current atomic grouped operation/audit paths.
- **Acceptance:** Dates change only after explicit reviewed confirmation when a cascade is required; unaffected rows retain dates; successors never move earlier automatically; targets are not shifted; rollback leaves no partial schedule or audit writes; reversal/history remain complete.
- **Targeted tests:** No-cascade edits, single/multiple successors, working-day boundaries, target conflicts, calendar changes/reversal, stale schedule/calendar versions, confirmation mismatch, atomic rollback and exact audit links.
- **Risks:** Browser preview becoming stale or differing from Worker recomputation. Server recomputation remains authoritative and stale/mismatched confirmation is rejected.
- **Approval gate:** Scheduling and audit review before full acceptance testing.

## Phase 4C.4 — End-to-end testing and user acceptance

**Status (2026-11-27): Complete.** Automated verification and the accepted Phase 4C.1–4C.3 browser results are consolidated in the [Phase 4C.4 closeout](verification/PHASE-4C4-INTEGRATED-REVIEW.md).

- **Scope:** Exercise the complete role-based dependency experience with synthetic Development schedules; include existing schedule operations and compatibility with clients already using those operations.
- **Prerequisites:** Phases 4B.7 and 4C.1–4C.3 complete in the approved Development environment.
- **Deliverables:** Acceptance results, defect/risk register, performance notes at tested graph/row sizes, and phase closeout with lint/typecheck/test/build status.
- **Acceptance:** Architecture users can create, inspect, find, remove, preview, confirm and reverse dependencies through picker and Gantt selection using keyboard and pointer; imports, clones, baseline, permissions, audit and existing editing remain correct.
- **Targeted tests:** Same-product activity/stage combinations; cross-discipline stages; cycles/duplicates; hidden rows; dense charts; concurrent/stale operations; import/clone/R00 invariants; accessibility and browser acceptance.
- **Risks:** Synthetic data may not represent operational density. Record dimensions and constraints of tested schedules and obtain non-confidential representative characteristics.
- **Approval gate:** User acceptance and Production readiness review; no Production change is implied.

## Phase 4C.5 — Production readiness and separately authorized activation

**Readiness status (2026-11-27):** Read-only preflight, route-gate implementation, synthetic benchmark, and release manifest are documented in the [Phase 4C.5 report](verification/PHASE-4C5-PRODUCTION-READINESS.md). Production release and activation remain pending separate authorization.

- **Scope:** Re-verify Production identity/state, prepare exact migrations/artifacts/backup/restore and rollback runbook, then activate only after separate authorization.
- **Prerequisites:** Phase 4C.4 acceptance; reviewed Development evidence; current Production read-only preflight and verified recovery plan; explicit Production authorization.
- **Deliverables:** Production change manifest, pre/postflight evidence, route/auth checks and sanitized closeout.
- **Acceptance:** Deployed Worker/version and DB target match the approved manifest; grants and route behavior pass; initial graph remains empty unless separately authorized; history, cursor, R00 and monitoring checks pass.
- **Targeted tests:** Read-only baseline and checksums; narrowly scoped smoke tests; authorization and route status; graph counts; audit/cursor; import/R00; health/rollback monitoring.
- **Risks:** Production may differ from historical REL-05 or current Development state. Stop on any identity, checksum, backup or catalog mismatch.
- **Route gate:** The dispatcher permits dependency routes only in `development` or `production` when `DEPENDENCY_ROUTES_ENABLED=true`; absent or false remains closed. The new schedule editor uses dependency preview for ordinary date changes, so do not deploy the new client while this route is disabled. To avoid blocking live date edits, the eventual authorized cutover must deploy the Production client and explicitly enable the route in the same Worker version after migration and signing-key setup.
- **Approval gate:** Separate explicit Production authorization before any Production migration, configuration write, deployment or route activation.

## Cross-worktree integration

Before each UI phase, compare the printing and UI/UX worktrees for changes to schedule layout, Gantt geometry, contextual actions, localization and shared components. Coordinate interfaces and review conflicts; do not merge or cherry-pick unrelated work. Preserve the full-width table/Gantt workspace, double-click editing, drag-and-drop date editing, custom colors, pt-BR user-facing text, civil-date behavior, permissions, immutable R00, audit and reversal contracts.
