# INT.01B — Controlled source integration

## Source and actual conflicts

- Accepted UI/UX parent: `710ced5d088d2f7506fe4f76984e452fd9184b5c`.
- Pinned dependency parent: `48372cd9d5604febca3008184b1822d72cec4a3e`.
- Common ancestor and unchanged main: `7ba34ad972c73f4f3ffe817cf885a846a406bf18`.
- Git reported conflicts in `src/ScheduleEditor.tsx`, `src/ScheduleWorkspace.tsx`, and `tests/ScheduleWorkspace.test.tsx`. Styles, locale, audit dialogs, editor tests, and decisions merged automatically and were reviewed for semantic overlap.

## Resolution

- The metadata modal and date drawer remain separate. Date cell and row-menu edits open the date drawer, and eligible bar gestures supply a proposal to the same drawer. Metadata submits independently and preserves stored display order.
- Existing schedule date writes use the dependency graph cursor, server preview, and signed confirmation with justification. The existing dependency review panel is hosted in the date drawer as an intermediate step. Blockers have no confirmation path. An uncertain result retains the same token and reason for exact retry. The shared dialog and navigation guards protect the draft and the outstanding confirmation. Successful confirmation refreshes the schedule and the drawer baseline.
- The workspace keeps the accepted table/Gantt layout, row density, Fit geometry, weekday headers, drag ordering, and history menu. Dependency visibility, connector SVG, graph selection, hidden endpoint handling, and eligible bar interactions retain their existing logic. Relation inspection is reachable from the existing row menu, including in read-only mode.
- The shared dialog retains dependency focus restoration and UI/UX discard protection. The compact history feed retains dependency event labels and grouped audit details. Calendar impact review and print rendering remain separate from dependency review.
- Both regression suites are preserved. Entry point assertions now use the date and relationship items in the row menu, focus assertions return to the row-menu trigger, and cascade entity assertions are scoped to the drawer. The Gantt blocker test waits for the schedule render to settle before the pointer gesture. Assertions for no legacy date writes, blocker/cancel behavior, stale confirmation, exact retry, and audit outcomes remain in place.

## Backend and release boundaries

Worker, domain, database, migration, release configuration, and startup scripts match the dependency parent. Migration 0045 matches the approved SHA-256 `3EA171A5C9D4F49329BC1AA36BD58F1AF87CB6D65778841DBF1C2B97E8135019`. The existing route gate is disabled by default. Date edits fail safely when the dependency API is unavailable. No runtime, database, credential, or deployment operation is part of this merge.

INT.02 owns detailed relationship dialog and connector presentation, geometry, and browser validation across scales and scrolling. INT.03 owns the detailed review interaction in the date drawer. Dependency-specific Phase 04 and Phase 08B remain open, including live combined validation and the approved A3 comparison.

## Source verification

- Lint and typecheck passed. The eight focused suites passed 150 tests. The full integration suite passed 815 tests across 96 files, with the one opt-in benchmark skipped by default.
- The local Production-configured build passed using only the public Auth endpoint. The proposed Git tree and generated files were checked for conflict markers, whitespace errors, and credential artifacts.
- The local integration merge is the commit containing this record. Its parents are the two pinned source commits above. Both source branches and main retain their original heads. No remote branch was pushed and no runtime was configured for this package.

## INT.02A — Relationship dialog and temporal controls

The schedule row menu already exposed dependency management to authorized editors and read-only viewers. This entry point and return focus were retained. The relationship dialog uses shared buttons and dismissal handling. Predecessor and successor rows identify the entity separately from its hierarchy path, with compact locate and remove actions and quieter empty states. The native picker preserves keyboard selection and searches the complete hierarchy label. The line visibility and retry controls now sit with the timeline controls.

Lint, typecheck, Git whitespace checks, and 43 focused tests across four files passed. INT.02B retains connector geometry and browser verification, the full suite, and the build. INT.03 retains detailed cascade review. The local integration runtime and Phase 08B release gates remain pending.

## INT.02B — Connector geometry and bar interaction

The SVG and bars share the same scrollable chart, active scale, and measured row height. Tests verified the rendered finish and start anchors in Day, Week, Month and Fit views, after horizontal and vertical scrolling, and after simulated viewport and pane resizes. Collapsed endpoints remain omitted and reveal targets their own row. The reproduced defect was a date gesture ignoring chart scrolling during the gesture. Chart-local coordinates now account for that scroll while retaining the existing scale, handles, and routing. The gesture still opens a date proposal and all applicable writes require dependency preview and signed confirmation.

Lint, typecheck, 115 focused tests, Git whitespace checks, and the local Production-configured build passed. The full suite passed 816 tests across 96 files with one opt-in benchmark skipped. The first full run timed out waiting for the unrelated Home import picker and passed on the lower-concurrency retry. Backend and migration files remain identical to the dependency parent.

Browser verification remains pending with the integrated runtime. Check real viewport and pane resizing, narrow fitted bars and handles, both scroll axes, graph picking, focus restoration, and hierarchy drag-and-drop. INT.03 starts from this checkpoint and retains the tested date drawer, signed confirmation, exact retry, and distinct calendar impact review. Runtime and database preparation remain separately authorized.

## INT.03 — Date editing and cascade review

The dedicated schedule date drawer keeps the Gantt visible during signed review. The shared review panel groups affected entities by the preview's direct or cascade classification and displays current and proposed intervals side by side. Warnings and blockers use semantic emphasis. Review replaces the editing footer. Returning to the draft preserves dates and justification and restores focus to the planned start field. The separate metadata modal and calendar-impact review retain their existing workflows.

Lint, typecheck and 159 targeted tests across eight files passed. The checks covered activity and stage editing, Gantt entry points, blocked and cancelled operations, stale preview refresh, exact retry after uncertain confirmation, permissions, atomic confirmation and calendar reversal. Backend, domain, configuration and migration files match the pinned dependency parent. Migration 0045 matches its approved SHA-256 checksum.

With the integrated runtime, manually review both date-cell and Gantt gesture entry points, keyboard focus and draft dismissal, manual and working-day controls, direct-only and cascading comparisons, target warnings, blockers, stale refresh and uncertain retry. Confirm metadata saves independently and calendar impact remains a separate review. The next full suite and production build are deferred to INT.04. Live combined validation and the approved A3 print comparison remain open.

## Integrated Nordic Precision 2.0 visual acceptance on local main

The product owner approved the integrated browser visual review, including the final print and refresh icon controls and dependency modal refinements. Local main was fast-forwarded to the integrated source checkpoint `dc4fd78379da4fbb2e0c270f672bc714449e99ac` before these refinements.

- Individual and full executive schedule print and refresh controls use shared icons. The Home executive summary uses the shared refresh icon. Portuguese names and tooltips, control sizing, and existing routes and handlers apply.
- Stage and activity row menus show **Dependências** with entity-specific accessible names. The relationship dialog uses counted sections, a segmented direction control, and a searchable keyboard-accessible list with names and paths. The footer handles review, cancellation and confirmation. Graph selection, draft protection, focus restoration, permissions and exact signed retry are preserved.

Open release gates include isolated functional homologation with both reference viewports and recorded zoom. Cover navigation and permissions, all four timeline scales, connector and Fit geometry, date previews and confirmation, stale and cancelled requests, concurrency and audit, clone and immutable R00, and calendar impact and reversal. Compare real A3 output with the approved baseline, including pagination, scaling, margins, content, filenames and dependency eligibility.

The existing functional rehearsal child already has 0045. The older candidate with no 0045 wrappers requires full baseline, grant, and safety verification before any separately authorized migration rehearsal. Production preparation requires separate approval, fresh live preflight and a verified recovery point, successful 0045 postflight, and a coordinated dependency-enabled Worker and client cutover.

The full checkpoint test run passed 817 tests across 96 files. The opt-in dependency-rendering benchmark was the only skipped test. Lint and typecheck passed.

## Integrated functional homologation on the rehearsal child

Local main served accepted checkpoint `8e63c4511c2256c237b34caeecb7671b64a47518` at `http://localhost:5173/` with strict port binding and dependency routes enabled against `br-tiny-flower-b6epr96q` only. The child was ready and expires `2026-12-25T19:30:00Z`. Its direct compute and limited `jlproject_worker` role matched the child, all 0045 privilege checks passed, and the child Auth binding matched both main runtime bindings. The 5173 Auth-origin preflight returned 204. Health and database connectivity returned 200 and anonymous session and dependency requests returned 401. The previous official Development bindings are preserved under the ignored local `.wrangler/homologation-official-8e63c45` directory.

### Database-backed results

The existing synthetic workspace **Ensaio sintético de dependências 4C.1** has a provider-verified admin and viewer. The existing **Ensaio 4C.1 - Dependências** product retains its cross-discipline stage and nested activity fixtures. Two additional products were retained only in that workspace:

- **Ensaio integrado - Raízes 0045** has three distinctly colored root activities and a fixed target on 13 November 2026. A database confirmation added A→B to B→C and moved B and C to 13 and 16 November respectively. A fresh session verified the dates, one schedule-version advance, one grouped operation, two linked date-audit records, and an unchanged target. Viewer graph reads passed. Viewer snapshot and mutation access, a cycle, and a stale calendar version were rejected with no changes. Exact receipt replay passed, and the same receipt with a different justification returned conflict.
- **Ensaio integrado - Clone 0045** was cloned at the two-link state. Both links were remapped and retained in the protected R00. Two concurrent database confirmation requests then attempted the same removal on the original fixture with distinct operation IDs and the same snapshot. One applied and one returned stale. One operation was recorded, B→C remained, and dates and the clone R00 fingerprint stayed unchanged.

These checks used the actual limited database role and the verified fixture actor IDs with the installed wrappers. They establish database persistence and authorization behavior. The signed HTTP and browser flows were not exercised in this session. The 817-test automated baseline is prior source-level evidence.

### Remaining owner checks

1. Sign in at 5173 with the existing verified rehearsal admin and viewer. Confirm graph loading and expected HTTP access. Use an authorized editor identity with membership in the synthetic workspace to complete editor coverage. That membership was absent at preflight.
2. In the original 4C.1 fixture, use cross-discipline stages and nested activities to exercise graph picking, signed preview and confirmation, explicit and derived date rules, warnings, cancellation, and stale refresh. In the root fixture, move A later or use the cloned chain for a fresh multi-step preview. Verify the fixed target warning, pending and uncertain confirmation behavior, and grouped history.
3. Use the synthetic workspace for manual and working-day date edits, a calendar exception with impact review and reversal, and the role-specific controls. Test at 1920 × 1080 and 1366 × 768, recording actual viewport and zoom. Exercise Day, Week, Month, and Fit when scrolling, resizing and expanding or collapsing.
4. Produce equivalent Chrome A3 exports before judging print equivalence. The approved individual `JLProject_v0_3.pdf` is locally available and has two landscape A3 sheets. The rehearsal has one matching Multi 05 Beach product name. Verify the selected data and settings match the baseline. Confirm the definitive approved executive PDF and its filters and range. The locally available `JLProject_executivo_live_test.pdf` candidate has two landscape A3 sheets. At matching scale and options, compare physical size, 10 mm margins, pagination, scale, content, colors, filenames and dependency-print eligibility. No current integrated PDFs were produced in this session.

### Final owner-confirmed manual acceptance

The product owner confirmed all **25/25** integrated browser and A3 acceptance scenarios for application checkpoint `8e63c4511c2256c237b34caeecb7671b64a47518`. This supersedes the manual gates listed as pending above.

| Area | Owner-confirmed result | Scenarios |
| --- | --- | --- |
| Dependency management | 5/5 | Add predecessor in the dialog, add successor through graph selection, connectors in all four scales, cycle prevention, and removal. |
| Cascade rescheduling | 7/7 | Date drawer, proposed successor dates, cancellation without mutation, justified confirmation and persistence, Gantt bar rescheduling, cross-discipline stage links, and explicit and derived dates with working-day scheduling. |
| Operational integrity | 5/5 | History and justification, eligible reversal, clone dependencies and immutable R00, calendar impact, and admin/editor/viewer permissions. |
| Integrated interface | 4/4 | 1920 × 1080, 1366 × 768, Fit-to-screen with scrolling and connectors, and keyboard navigation with unsaved-draft safeguards. |
| A3 print equivalence | 4/4 | Individual PDF, executive PDF, margins/scale/pagination/colors/content, and filename and print eligibility. |

The owner confirmation did not include measured viewport dimensions, zoom values, PDF artifacts, or other instrumented evidence. The 817 passing automated tests and the completed database-backed rehearsal are separate evidence. This release candidate contains documentation changes only relative to the accepted application checkpoint, so the 817-test baseline was carried forward.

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
