# Phase 4C.3 — Scheduling interaction and cascade confirmation

**Status (2026-11-27):** Phase 4C.3 implementation, automated verification, and manual acceptance are complete and accepted.

## Implementation

- Existing manual activity and explicit stage date edits now fetch the current product dependency cursor and call the existing dependency preview endpoint. Activity edits in working-day mode submit the existing `edit_working_plan` contract after the current working-calendar preview matches the proposed start and duration. Date edits no longer write directly through the legacy stage-date, activity-date, or working-plan endpoints.
- The existing dependency review UI is shared through `DependencyReviewPanel`. It displays direct and cascaded date changes, blockers, target/calendar warnings, and the existing justification field. Confirmation submits only the signed preview token and justification. The Worker recomputes and validates the preview, then uses its existing atomic schedule/audit operation. Back, Escape, and closing the editor issue no confirmation request.
- A stale preview or confirmation returns conflict feedback and reloads the hierarchy. An uncertain confirmation can be retried with the same token and reason so the existing replay receipt remains available. Viewer controls remain absent and the shared panel preserves the prior edit permission gate.
- In the individual product Gantt, an editable activity or explicitly planned stage bar can be moved or resized to propose dates. The gesture displays a temporary dashed interval and opens the existing date editor; it never writes dates. Pointer cancellation discards the proposal. Double-click row editing, hierarchy movement, custom colors, and printing remain separate existing behavior.
- Derived stage bars cannot be moved or resized. Moving a working-day activity preserves its saved working-day duration through the existing calendar preview; endpoint resizing is disabled for that mode. A user can explicitly change the duration in the date editor. No stage dates are inferred or made explicit by these gestures.
- The existing calendar impact batch review/apply/reversal path is unchanged and remains covered by its dependency conflict guard. It is not converted into a multi-root cascade operation: the current dependency edit contract accepts one direct edit, and this phase adds no new batch scheduling contract.
- No migrations, backend routines, scheduling semantics, D065/D070 rules, R00 snapshots, target behavior, or audit/reversal contracts were changed.

## Verification

- Focused automated verification passed: 7 suites, 127 tests across the schedule editor, Gantt workspace, dependency Worker API, dependency line geometry, stage date persistence, and calendar apply/reversal.
- `npm run lint` passed.
- `npm run typecheck` passed.
- `npm run build` passed (75 Worker and 322 client modules). Vite reported the existing client chunk size advisory for the 694.58 kB main bundle; this phase did not change bundle splitting. Build cleanup removed its temporary `dist/worker/.dev.vars` artifact.
- Existing cloned real schedules were not opened or changed. No database write was performed in this phase.

## OpenProject reference

OpenProject documents direct Gantt bar movement and endpoint resizing, including how working-day tasks span non-working dates. JLProject adapts the direct manipulation pattern: the gesture creates a draft only and opens the existing date editor so the dependency preview, justification, and explicit confirmation remain mandatory. Working-day moves preserve the saved duration through JLProject's calendar preview; resizing those bars is disabled so duration changes stay explicit. OpenProject's manual/automatic scheduling modes are not adopted. No GPL source was copied or translated. See [OpenProject Gantt charts](https://www.openproject.org/docs/user-guide/gantt-chart/) and [Gantt scheduling](https://www.openproject.org/docs/user-guide/gantt-chart/scheduling/).

## Rehearsal environment restoration (2026-11-27)

The disposable Development child `br-tiny-flower-b6epr96q` is ready with official Development `br-delicate-glitter-b6mj0051` as its parent. The existing ignored child identity manifest, accounts, and synthetic fixtures were preserved.

The apparent configuration reversion came from Vite's default profile selection: the root `vite.config.ts` and root `.dev.vars` / `.env.local` belong to official Development. Starting a second Vite server without the isolated `--config` therefore loaded official Development bindings on the rehearsal port. The child configuration under `.wrangler/phase4b7-auth/` remained intact; the prior server command had not selected it.

The verified independent profiles are:

- Port 5174: root `vite.config.ts`, `.dev.vars`, and `.env.local` for official Development.
- Port 5175: `.wrangler/phase4b7-auth/vite.config.mjs`, `.dev.vars`, `.env.local`, and `wrangler.json` for the disposable child.

All configuration files and the identity manifest are ignored by Git. A read-only Neon CLI preflight confirmed the database and Auth hosts map to the intended branch for each profile, the child is ready with the expected parent, each Worker uses `jlproject_worker`, and each frontend Auth URL matches its Worker Auth URL. The rehearsal Worker has its development dependency route flag and signing key configured. Live checks on both ports confirmed frontend Auth values match their local files, Worker/client Auth values match, `/api/health` passes, and database connectivity passes. No schedule mutation was performed.

For a repeatable rehearsal start, run from the repository root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-schedule-environments.ps1
```

The script verifies ignored configuration, Neon branch identity, Auth alignment, role, and required child settings before it starts port 5175. `-CheckOnly` runs those checks without starting a server. Add `-StartOfficialDevelopment` only when both ports are free and both local profiles should be started. An occupied port causes the script to stop without terminating the existing process.

The current port 5174 and 5175 Vite processes were identified by sanitized command-line flags as belonging to this worktree. Port 5174 uses the root profile; port 5175 explicitly uses the isolated child Vite/Wrangler configuration. Both are running and can coexist.
## Phase 4C.3 manual-acceptance follow-up

The observed rejection is expected under D070 when editing an activity changes its parent stage's effective boundary and a linked derived successor stage would have to move. The existing rules still allow an activity edit when the resulting stage boundaries satisfy their dependencies. A derived stage is not rescheduled by shifting its activities or by assigning explicit dates automatically.

The blocked preview now carries the affected successor, the causal activity when the operation is a date edit, and the limiting predecessor relationship. The message identifies both full hierarchy paths, explains that the successor stage is derived or lacks a complete explicit interval, and states that the operation was not applied. A blocked preview has no confirmation token; the client does not call the confirmation or legacy date-write route. Cancelled and blocked Gantt proposals leave the original bar interval in place.

Gantt date eligibility is shared between rendering and pointer handling. Product and discipline bars, derived or partially dated stages, and all viewer bars show no scheduling handles or drag cursor and cannot start a date gesture. Fully planned stages and fully dated activities can move and resize. The existing working-day rule remains: those activities can move, but cannot resize their endpoints. D065 and D070 are unchanged.

Focused follow-up verification passed: 3 test files, 129 tests; lint; typecheck; and build. The rehearsal application remains isolated on port 5175. No schedule mutation was performed while correcting the issues. On 2026-11-27, all requested browser retest scenarios passed in the disposable rehearsal environment.
## Manual acceptance result (2026-11-27)

The architecture team completed all requested Phase 4C.3 browser retest scenarios on `http://localhost:5175/` using the disposable rehearsal schedule. Acceptance passed for valid activity edits, stage-level D070 conflicts with full hierarchy context, cancellation and blocked-preview geometry restoration, no persisted dates without confirmation, explicit/derived/partial stage gesture eligibility, fully dated activity gestures, working-day restrictions, and viewer read-only behavior. The synthetic admin/viewer access checks passed. No official Development or Production schedule was changed.

**Acceptance gate:** Phase 4C.3 is complete and accepted. Phase 4C.4 remains a separate integrated review and verification gate; Production readiness and activation remain outside this acceptance.