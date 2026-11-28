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
