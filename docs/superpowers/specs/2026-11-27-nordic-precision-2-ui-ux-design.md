# JLProject — Nordic Precision 2.0 UI/UX Design Specification

**Status:** Approved for incremental implementation.

**Product:** JLProject, internal architectural project scheduling and management.

**Design references:** Monday, ClickUp, GanttPRO, TeamGantt, and OpenProject.

This document is the maintained source of truth for the Nordic Precision 2.0 redesign. It carries the approved product direction and constraints so later implementation phases do not depend on prior conversation context. Each phase requires a separate review and authorization. The actual locally running application is the design review artifact; generated static mockups are not part of acceptance.

## 1. Intent and principles

Create an understated, contemporary Scandinavian-inspired interface suited to an architecture office. The interface supports scheduling work without competing with it. Prioritize high information density, low visual noise, progressive disclosure of secondary actions, maximum usable workspace, predictable navigation, immediately accessible forms, deliberate critical operations, and refined hierarchy without decoration for its own sake. This is a substantial UI/UX redesign, not a recoloring exercise. Preserve all existing business capabilities and workflows.

## 2. Brand and design foundations

Preserve the approved JLProject logo asset and brand colors: Graphite `#333733`, Sage `#8D9A89`, Cream `#F3EFE9`, and brand green `#52694D`. Use `#FFFFFF` as primary surface, `#F3EFE9` as warm background, `#E8EEE5` as soft primary-action background, `#344B37` as primary-action text, `#DADFD7` as subtle border reference, and `#53625A` as secondary-text reference. Evolve the existing tokens and styling architecture; do not create a competing design system.

Define consistent typography hierarchy, weights and line heights; spacing; control dimensions; surfaces; borders and radii; restrained shadows; hover, focus, active, selection, loading, disabled, error, warning, and success states. Maintain readable contrast and visible keyboard focus. Preserve schedule row height and avoid unnecessary spacing. Critical warnings and errors remain prominent.

Action hierarchy is mandatory: primary actions use a light sage surface and dark green text with restrained emphasis; secondary actions use neutral surfaces and subtle borders; tertiary actions use text/icon treatments without a permanent filled surface; destructive actions are clearly distinguishable without excessive emphasis. Selected tabs and segmented controls use subtle backgrounds or understated indicators. Dark green filled buttons are not the default treatment. Apply semantic styles where supported; defer screen-specific action classification and markup to the relevant phase.

## 3. Global navigation

Keep the existing layout without a permanent sidebar. Make the approved logo clickable to return to Products/Home and provide an explicit, consistently accessible Products/Home action. Standardize contextual breadcrumbs and back navigation; keep global navigation accessible during scrolling and compact the global header. Avoid duplicate navigation controls and unnecessary header bands. Preserve current navigation callbacks, browser-path behavior, authentication boundaries, and contextual return paths. Add no destinations or notification features. Navigation away from a modified form requires the approved unsaved-change confirmation described in Section 9.

## 4. Home — Products

Use a responsive regular grid of compact product cards with uniform width and height, including the final partially filled row. Long names must not grow cards; truncate visually where required while retaining full accessible names. Cards show only product name, status, and existing product actions. Remove activity, discipline, and stage counters from card presentation without removing underlying data or changing API contracts. Add no completion percentages or activity-completion tracking. Keep product actions discreet and preserve access to all existing capabilities.

At supported desktop widths, place product creation, spreadsheet import, search, and status filtering in one compact toolbar; allow wrapping when needed. Keep the executive schedule below the cards. Recover vertical space from oversized cards, duplicate headings, and unnecessary spacing so more of that schedule is visible. Do not add list/grid switching.

Move the existing creation form from the bottom of the page to a compact on-demand modal and standardize the existing clone modal. Keep actions immediately accessible without scrolling. Preserve validation, handlers, errors, status semantics, and post-submission refresh/visibility.

## 5. Individual Schedule Workspace

This is the primary daily working environment. Preserve the full-width table/Gantt layout and product → discipline → stage → activity hierarchy; keep approximately current row height and at least the current visible row count at equivalent viewport dimensions. Preserve visible planned start/finish dates, synchronized table/Gantt scrolling, hover, selection, accurate alignment, double-click editing, drag-and-drop ordering, accessible drag handles, expand/collapse, and custom-color indicators. Improve horizontal space for item names while reducing unnecessary header height, borders, and repeated elements.

Replace permanently visible row-action icon series with contextual ellipsis menus. Preserve applicable actions by item type and permission: edit, add children, change dates, manage dependencies, and delete. Avoid layout shifts when menus appear. A discreet dependency indicator is allowed only when required data is already available.

Reorganize, do not merely restyle, the toolbar: compact product identity/status and secondary utilities; editing actions for adding disciplines/milestones; day/week/month and dependency visibility controls; compact previous/next period, Today, selected date, and clear-date actions; print, refresh, and overflow utilities. Put product change log and rescheduling history in overflow. Provide accessible labels/tooltips for icon-only controls; do not duplicate commands.

## 6. Shared Gantt visual language

Apply consistent visual principles to individual schedule, full executive schedule, and home executive summary, but do not rebuild or unify their implementations for architectural consistency. Reduce grid-line contrast and non-working-day background weight; adapt grid treatment to day/week/month scales; improve Portuguese date-header typography and safely remove redundant date information. Refine bar geometry and alignment while keeping bars primary.

Preserve every user-configured color exactly; do not desaturate or substitute selected colors. Preserve explicit-versus-derived date indicators, milestones, targets, current-day and selected-date indicators, date positions, row alignment, calendar calculations, and working-day semantics.

## 7. Executive Schedule

The existing Products view is the primary management-meeting visualization. Each product is a consolidated group, and bars identify discipline and stage together (for example, `Arquitetura – EC`). Prioritize presentation readability, maximum available viewport width/height, reduced outer margins and container decoration, compact heading/toolbar/filters, clearer product identification, and readable planned periods and discipline–stage labels on arbitrary user-selected bar colors without changing those colors.

Preserve access to Discipline, Stage, and Activity views; distinguish hierarchy selection from temporal scale selection; preserve simultaneous stages, overlap handling, aggregation, targets, and milestones. Keep the home summary's compact overflow mechanism. Compact hierarchy views by removing redundant type labels only where underlying information remains accessible. Do not add presentation mode.

## 8. Shared UI components

Standardize existing buttons/icon buttons, contextual menus, segmented controls/tabs, inputs/selects/textareas, date and color fields, modals, drawers, validation/feedback, and empty states before screen-specific modal conversions. Reuse existing components where practical; add no UI library without explicit approval.

Forms must not close on outside click. Closing, cancelling, Escape, or navigating away from a modified form requests confirmation before discarding. Unmodified forms may close through explicit controls. Failed submissions preserve entered data. Prevent accidental repeated submission or dismissal during critical pending operations; restore focus to the trigger where appropriate. Keep protection proportional to affected forms; add no autosave, persistent draft recovery, or complex global state architecture.

Preserve contextual side drawers for schedule entity editing. Keep headers visible while scrolling, show entity context, group related fields, reduce excess spacing, place paired dates side by side where space permits, and standardize action placement. Metadata and schedule-date saves remain independent.

Use a compact expandable color picker, reusing `ColorField` where practical. Preserve presets, the last eight recent colors, custom selection, hex input, inheritance, shared-stage semantics, and warnings.

## 9. History and rescheduling

Product and calendar audit histories use a compact activity-feed hierarchy emphasizing event and affected entity, with author/date/time as metadata. Preserve filters, operation grouping, complete before/after information, and audit records while reducing nested containers.

Improve rescheduling-history empty states and show reversal controls contextually when applicable. Preserve eligibility, required justification, server validation, explicit confirmation, and immutable audit history.

Dependency cascade preview clearly identifies affected entities and compares current/proposed dates. Distinguish direct changes from cascade effects only if existing preview data supports it. Preserve warnings, blockers, justifications, and confirmation requirements.

Keep calendar impact review distinct from dependency cascade rescheduling. Preserve its contextual panel and Gantt visibility; improve selection/count and current/proposed date presentation; keep calendar version accessible; preserve refresh, selection, justification, confirmation, and audit behavior.

## 10. Dependency management

Preserve all dependency functionality. Refine orthogonal connectors/arrows with restrained but sufficient contrast; preserve visibility controls; place dependency actions in contextual row menus; refine existing bar manipulation handles. Improve predecessor/successor list hierarchy and distinguish item name from hierarchical context where practical. Preserve search, item and graph-based selection, locate/remove/review actions, and shared dialog/field patterns. Do not change rules, graph semantics, persistence, scheduling algorithms, cascade calculation, validation, or permissions.

## 11. Product comparison

Keep the dedicated comparison page. Compact A/B selectors and summary; reduce repeated identity information and row height; preserve counters/filters; keep column headings visible during scrolling; emphasize actual differences; make applicable pairing actions contextual; retain access to all comparison details. Preserve suggestions, manual pairing, ambiguity handling, overrides, algorithms, and matching semantics.

## 12. Authentication and spreadsheet import

Apply the shared visual system to login, recovery, reset, and email verification. Preserve logo, calls, state transitions, errors, access restrictions, and environment indicators; simplify redundant headings and quiet secondary actions.

Keep the dedicated import page. Refine existing file selection and preview, validation, confirmation, and error presentation. Preserve atomic import, immutable R00 baseline creation, and the rule that spreadsheet predecessor values are ignored. Add no upload capability.

## 13. Settings and Administration

Organize Settings with horizontal tabs and no permanent sidebar. De-emphasize unavailable Profile and Notifications without implementing them; preserve role-based section visibility.

Working Calendar: preserve separate national-holiday and federal-optional lists. Improve date alignment/list density and use quieter year navigation; keep audit-history access. Put actions beside their respective headings. Present local holiday, collective vacation, and company recess create/edit forms in on-demand modals while preserving selected year, rules, versions, conflicts, validation, permissions, audit records, and scheduling effects.

Workspace administration: use a compact administrative table, preserving identity, role, active/inactive status, and avoiding duplicate identity. Put the existing add-user form in an on-demand modal and use contextual status actions where appropriate. Strictly preserve the development-only provisioning flag, role/status confirmation, workspace isolation, authorization, and last-admin protections.

## 14. Printing

Apply shared styling to the existing print configuration dialog only. Keep approved A3 output unchanged: margins, pagination, scaling, content, filename behavior, and dependency-printing eligibility. Isolate print styles from global UI changes; do not redesign the printed document.

## 15. Scope boundaries

This is UI/UX redesign only. Add no business features, completion tracking, schema/migrations, API contracts, scheduling or dependency-rule changes, authentication/authorization changes, or unnecessary refactoring. Preserve the living schedule, immutable R00 baseline, continuous audit history, existing capabilities, and permissions. Add no dependency/UI library without approval. Modify no other worktree, do not automatically merge, and do not deploy to Production.

## 16. Roadmap and phase boundaries

Each phase is a separately reviewable increment; do not start a later phase until authorized.

1. **Phase 00 — Discovery & Design Specification:** this approved specification and discovery record.
2. **Phase 01 — Design System Foundations:** evolve existing tokens and global visual rules. Do not redesign individual screens or convert forms.
3. **Phase 02 — Shared UI Components:** standardize semantic buttons, icon buttons, menus, tabs/segmented controls, fields, date/color controls, modals, drawers, feedback, and approved dismissal/focus safeguards.
4. **Phase 03 — Global Shell & Home:** global navigation and Products home/card/toolbar plus creation and clone modals.
5. **Phase 04 — Individual Schedule Workspace:** table/Gantt, row actions, toolbar, dependency interactions, cascade and calendar-impact presentation, print configuration dialog.
6. **Phase 05 — Executive Schedule:** full Products view and home executive summary; preserve distinct implementations and aggregation.
7. **Phase 06 — Specialized Workflows:** authentication, import, comparison, audit/history, and other specialized screens not owned by earlier phases.
8. **Phase 07 — Settings & Administration:** Settings tabs, working calendar, membership administration.
9. **Phase 08A — Integrated Visual Refinement:** review the completed screens together and resolve remaining inconsistencies in button sizes, typography, spacing, alignment, colors, interaction states, and visual hierarchy.
10. **Phase 08B — Final Validation & Release:** cross-screen regression, project checks, viewport and print verification, and a reviewable release. No automatic merge or Production deployment.

Phases 01 and 02 are implemented. Their detailed visual validation is deferred to Phase 08A. Prioritize structural screen redesign and workflow improvements in the intervening phases. Address functional regressions and usability blockers as they are found. The approved A3 print comparison remains outstanding and must be completed before release.

Shared components precede screen-specific modal conversions. Split phases into smaller independently verifiable tasks where risk warrants it, without changing ownership. Keep phase boundaries explicit to avoid duplicate implementation ownership.

## 17. Visual acceptance and verification

Reference resolutions are **1920 × 1080** and **1366 × 768**. Record actual browser viewport dimensions and zoom. Preserve current responsive/narrow-window behavior; do not create a dedicated mobile redesign.

Before changing a screen, establish a representative local runtime baseline using existing or synthetic development data. Compare equivalent data, viewport, browser zoom, expansion state, and temporal scale. Acceptance includes: individual schedule visible row count equal to or greater than baseline; larger visible executive schedule area on Home; uniform compact product cards without counters; fewer permanently visible row icons; lower filled-button visual weight; predictable accessible Home navigation; immediately visible forms; accurate table/Gantt alignment; readable executive labels; preserved custom colors; preserved keyboard/focus behavior, permissions, validation, scheduling/audit behavior; and unchanged A3 output.

Inspect existing validation commands and verification scripts before implementation; do not assume UI regression coverage exists. Run existing project checks and focused tests. Add focused regression coverage where appropriate using existing infrastructure. Use browser visual verification when available; otherwise provide precise manual steps. For print compare page geometry, pagination, content, and styling; a successful build is not proof of unchanged print output.

## 18. Phase 01 implementation plan

**Objective:** Establish the shared Nordic Precision 2.0 visual foundation by evolving existing tokens and global styles. Do not implement later-phase layouts, navigation, row menus, modal conversions, expandable color controls, or screen-specific classifications.

**Primary files:** `src/design/jlproject-tokens.css` and `src/styles.css`. Inspect token consumers and representative styles first. Reuse the current token system and global rules; make no unrelated refactoring or dependency changes.

**Work:** Preserve brand identity and custom schedule colors. Introduce the approved semantic palette and accessible variants; establish distinct primary (soft sage), secondary (neutral bordered), tertiary (text/icon), and destructive treatments where current semantic styles support them. Refine current typography, weights/line heights, spacing, control dimensions, surface/border/radius/shadow values, focus, hover/selection, loading/disabled, and feedback states without increasing schedule row heights. Keep critical warnings/errors prominent. Isolate print styles.

**Acceptance:** The visual change from default dark-filled buttons is clearly perceptible and creates a meaningful hierarchy rather than recoloring every action identically. Text/action contrast is readable; keyboard focus is visible. Existing screen layout/responsive behavior and Gantt row geometry remain intact; user-configured bar/milestone colors and date indicators are unchanged; print output is unchanged.

**Focused validation:** Inspect test scripts and coverage, run existing lint, typecheck, tests, build, and `git diff --check`. Review changed token consumers and CSS side effects. Verify primary/secondary/tertiary/destructive and normal/hover/focus/active/disabled states in the running app. Compare representative screens at both reference viewports and record actual viewport/zoom. Compare approved A3 page geometry, pagination, content, and appearance.

**Known limitation if browser/print access is unavailable:** Report it explicitly and provide exact manual validation steps; do not claim unexecuted visual checks passed. Stop after Phase 01 and wait for product-owner visual and functional approval.

## 19. Phase 01 visual review and Phase 02 direction

The product owner approved the softer Phase 01 color palette. Review feedback identified remaining visual weight because too many actions use similarly sized, permanently bordered controls. Shared actions must have clearly distinct primary (soft sage), secondary (neutral bordered), tertiary (text/icon without a permanent border), and restrained destructive treatments. Segmented controls must use a quiet selected treatment. Do not solve the feedback by giving every action the same filled sage style.

Schedule item names still resemble permanent input fields; repetitive schedule-row icons and the dense schedule toolbar remain distracting; and the Gantt grid remains visually dominant. These are screen-specific concerns reserved for their assigned schedule workspace and Gantt phases. Phase 02 must not change those layouts or the Gantt grid treatment.

## 20. Phase 04 workspace implementation and verification

The individual schedule keeps a shared 30 px table and Gantt row height. Hierarchy controls and drag handles stay visible while editing, child creation, deletion, and activity date history use row menus. The toolbar groups editing, timeline, and utility commands, with both schedule history actions in the overflow menu. Day, week, and month display grid marks at their respective scales. The month view uses its month labels without a second date band. Calendar impact review compares current and proposed start and finish dates, highlights changed values, and shows partial selection without changing confirmation or audit behavior. Print configuration layout changes apply to the individual schedule dialog.

Dependency UI and dependency cascade review are pending. The UI/UX baseline at `7ba34ad` has backend dependency code, while the management UI, connectors, manipulation handles, and cascade integration are on `pindinti/feature/dependencias` at `48372cd`. That branch also changes database entry points and worker contracts. Apply the Phase 04 visual direction to these surfaces after an approved integration.

Outstanding browser and print checks for this phase are consolidated in Section 24.

## 21. Phase 05 executive schedule implementation and verification

The full executive chart fills the space below the global header and compact controls. Products remains the initial view. Hierarchy, scale, filters, target visibility, expansion, and utilities retain their existing behavior. Previous and next scroll one visible timeline span. Today centers the current date within the existing timeline bounds. The frozen product column emphasizes name and planned dates. Other views use shorter indented rows and retain type information for assistive technology.

Product stage labels use full names where space allows and existing codes on shorter bars. Hover and accessible names expose full details, including for partial bars. Screen text chooses black or white against the exact saved bar color. The Home summary retains its separate viewport, two stage lanes, overlap inspection, and target lane. The executive print configuration uses the shared compact layout. Print rendering, its color helper behavior, and print eligibility are preserved.

Outstanding browser and print checks for this phase are consolidated in Section 24. Phase 04 dependency UI and cascade review remain deferred until separately approved dependency integration.

## 22. Phase 06 specialized workflows

Comparison uses compact selectors and counters, product identity in sticky table headings, and denser rows that visually separate changed values from unchanged details. Pairing and unlinking use the existing contextual menu. Freshness and eligibility still govern whether those actions are available. All comparison fields, statuses, filters, and override rules are retained.

The product change log and rescheduling history use compact feed entries with author and timestamp as secondary metadata. Before-and-after and grouped audit details remain available. Eligible rescheduling entries open the existing whole-operation reversal form on demand. Justification, confirmation, keyboard focus, read-only access, and server eligibility checks remain part of the flow.

The XLSX preview page uses the native file picker, compact activity tables, distinct blocking issues and warnings, and an in-view confirmation area. Replacing a parsed workbook uses the existing discard confirmation. After a successful import, focus moves to the action that opens the new schedule. The structured submission, predecessor exclusion, and immutable R00 response contract are unchanged.

Logged-out screens share one compact card with the approved logo, a single task heading, the existing development indicator, and quiet secondary actions. Session and provider behavior are unchanged. The shared print configuration was reviewed and its Phase 04 and 05 layout retained.

Outstanding browser and print checks for this phase are consolidated in Section 24. Phase 04 dependency-specific UI remains deferred until separately approved dependency integration.

## 23. Phase 07 Settings and Administration

Settings now uses the existing accessible horizontal `Tabs` component. Calendar is the default section; the existing `/administracao` entry opens the administration tab after preserving its established redirect to `/configuracoes`. The user-administration tab is available only when the existing admin workspace is available. Profile and Notifications remain informational placeholders under Preferences and have no new behavior.

Working calendar creation and editing for local holidays, collective vacations, and company recesses use the shared dialog pattern. Backdrop dismissal is disabled. Modified drafts use the existing discard confirmation on close, Escape, or navigation; pending writes keep the dialog open, and failed or stale submissions retain the entered values. The existing selected year, calendar version, civil-date parsing, validation, conflict refresh, permissions, API requests, audit trail, and schedule consequences are unchanged. Period start and finish fields are grouped side by side when space permits. The calendar history continues to use the Phase 06 feed treatment.

Workspace users are displayed in one compact table with identity, role, status, and actions. Role selection and its confirmation remain unchanged; activation/deactivation use the existing contextual menu and confirmation. The development-only provisioning UI remains gated by `import.meta.env.DEV`. The existing add-user flow is on demand in a non-dismissible modal, retains inputs after failed requests, and preserves the server-side authorization, workspace, and last-admin safeguards. No invitation or onboarding behavior was added.

Focused Settings, calendar, shared tab, menu, and administration tests cover tab permissions, the legacy administration entry, calendar modal placement and discard behavior, stale-version retention, member actions, provisioning success/failure, and the development-only UI gate. Detailed browser verification remains open and is listed in Section 24.

## 24. Integrated validation backlog for Phases 01–07

The following is the single maintained backlog for Phase 08A and Phase 08B. Structural implementation is complete through Phase 07 for this baseline. Browser automation was unavailable during Phase 07; no reference-resolution screenshots or actual viewport/zoom measurements have been captured. The approved A3 print-output comparison is still outstanding.

### Phase 08A — Integrated Visual Refinement

These are visual consistency and usability refinements. Keep the implemented layouts and capabilities as the starting point; address functional blockers immediately if visual review uncovers them.

- Review the shared token and component hierarchy together: primary, secondary, tertiary, and destructive actions; tabs and segmented controls; button and icon hit targets; typography; spacing; control dimensions; borders; focus, hover, selected, disabled, loading, warning, error, and success states.
- Review global navigation and Home at desktop and narrow-window sizes: persistent Products access, contextual return paths, toolbar wrapping, uniform compact product cards, full-name access for truncated names, and the recovered Home executive schedule area.
- Review the individual schedule at equivalent data, expansion state, and temporal scale. Compare visible row counts at both reference sizes, item-name space, row height, toolbar wrapping, contextual menu placement, planned-date legibility, table/Gantt alignment, hover/selection synchronization, and day/week/month grid and date-header treatments.
- Review full and Home executive schedules: usable viewport area, product identity/date hierarchy, discipline–stage labels over light and dark custom colors, truncation access, hierarchy views, overlapping lanes, overflow inspection, milestones, targets, and summary navigation.
- Review specialized screens: comparison density and sticky headings, changed/unchanged emphasis and pairing controls; compact audit feeds and before/after details; import picker, dense previews, blocking issues versus warnings, and confirmation placement; and all authentication states with the original logo.
- Review Settings tabs, muted unavailable sections, calendar lists and year controls, exception dialogs, history feed, membership table, and add-user dialog. Check dense records, long names, both paired date fields, responsive wrapping, and keyboard focus.
- Recheck the print configuration dialog's shared visual treatments without changing or restyling the generated document.
- At 1920 × 1080 and 1366 × 768, use equivalent browser zoom, data, expansion, and schedule scale; record actual browser viewport dimensions and zoom. Also confirm existing responsive and narrow-window behavior without adding a mobile redesign.

### Phase 08B — Functional Regression and Release Gates

These checks determine whether the implementation remains correct and releasable. Unresolved functional regressions, access-control failures, data-integrity failures, or print-output differences are release blockers.

- Run the repository lint, typecheck, focused and full test suites, build, and `git diff --check`. Add focused tests only through the existing test infrastructure when a regression gap is found.
- Verify Home navigation, contextual return paths, browser history, route guards, unsaved form confirmation, no backdrop dismissal, pending-operation protection, failed-submission data retention, and focus restoration across the affected forms and dialogs.
- Verify role visibility and permissions for all affected screens. Confirm the development-only user-provisioning control remains absent when `import.meta.env.DEV` is false; verify workspace isolation, role/status confirmation, authorization, and last-active-admin protection.
- Verify calendar national and federal optional catalogs remain separate; year navigation; local holiday, vacation, and recess create/edit/remove; `DD/MM/YYYY` entry and calendar selection; validation; version conflicts and refresh; audit details; and unchanged scheduling consequences.
- Verify comparison filters, suggested/manual pairing, ambiguity handling, overrides, and algorithms. Verify complete audit details and rescheduling reversal eligibility, justification, confirmation, authorization, and server validation.
- Verify XLSX selection, parsing, preview, validation, blocking errors and warnings, atomic submission, new-product visibility, immutable R00 creation, and ignored spreadsheet predecessors. Verify login, recovery, reset, email verification, session handling, errors, and access restrictions.
- Verify individual and executive schedule calculations, dates, custom Gantt/milestone colors, explicit-versus-derived date indicators, targets, milestones, timeline scales, row alignment, permissions, and print-dialog access. Keep the dependency-management UI and cascade preview deferred until their branch integration is separately approved; close that deferred Phase 04 scope only after its interactions and existing business rules are validated.
- Compare the approved A3 output against its baseline with equivalent print options. Confirm unchanged page geometry, pagination, margins, scaling, content, filename behavior, and dependency-printing eligibility. This comparison is a release gate; a passing build is not evidence of unchanged output.
- For manual browser checks, record viewport and zoom and compare equivalent baseline and redesigned data. If browser or print tooling remains unavailable, retain the precise manual steps and report the gap without claiming completion.

## 25. Phase 08A integrated refinement

### A.1 Interface

- UI.01 and UI.02 put Register product, Import spreadsheet, Search, and Status in that order. The accessible search uses a short Portuguese placeholder and a nominal 288 CSS px width. The toolbar wraps.
- UI.03 retains brand cream #F3EFE9 and white #FFFFFF surfaces, with #F7F6F3 as the application background. UI.04 adds #CFD9CB primary borders and retains the subtle #DADFD7 secondary borders, tertiary utilities, focus states, and borderless schedule names.
- UI.05 uses the live table split for desktop temporal control alignment. Editing and utility actions remain available. Dependency visibility will join the temporal group after integration.
- UI.06 uses a 3 by 3 palette, in order: Forest green #52694D, Sage #8D9A89, Slate blue #54738C, Teal #497D78, Ochre #A68750, Terracotta #A96C54, Old rose #A36572, Lavender #817296, and Graphite #626A66. New frontend discipline and stage drafts start on Forest green. Existing configured and inherited colors, recent colors, custom input, saved snapshots, and backend defaults keep their existing behavior.
- UI.08 shows the existing activity inheritance or override description alongside the color heading.
- UI.10 shows Portuguese weekday initials and full weekday tooltips on Day headers. The existing Week scale has 12 CSS px per day and weekly header ticks, so it keeps weekly labels and offers the full weekday for the labeled civil date. Month omits daily labels.
- UI.11 right-aligns the executive filters when space allows. UI.14 places all three calendar creation actions in the top Add menu under the existing admin permission. Administration retains its Development-only action above the table. UI.15 uses restrained destructive text for calendar removal and retains the explicit confirmation.

### A.2 Schedule editing

UI.07 removes the display-order field from the schedule forms. Existing handlers send the loaded order for edits and retain the creation default. Drag-and-drop remains the ordering workflow.

UI.09 opens existing entity metadata in a central modal through a name double-click or Editar dados. Stage and activity dates open in a side drawer through a date double-click or Alterar datas. The drawer shows hierarchy and existing dates, editable date and applicable planning controls, justification, and the existing save handler. Both have one cancel action, use shared draft, focus, and pending safeguards, and retain existing validation and request contracts. Creation continues to support initial dates within the existing creation operation. Workspace-shared stage color retains its distinct explicitly confirmed update because it affects other entities.

On approved dependency integration, route the existing dependency and cascade operations through the dedicated date surface or their existing graph/preview entry points as applicable. Check stale versions, confirmation, dependency visibility, and focus restoration across the date drawer and cascade preview. The current Phase 08A baseline contains no dependency integration changes.

### A.3 Timeline presentation

UI.13 measures the timeline plot and excludes the frozen label column where present. Fit uses displayed civil-date extents, visible targets, and proportional padding. Resize, hierarchy, filters, visibility, and refreshed data determine the fitted range and scale. Empty or undated extents center on the current civil date. Month or grouped period labels keep multi-year scales readable. Return to a fixed scale with Day, Week, or Month. The date-to-pixel mapping remains linear and uses the existing timeline geometry for positioning and interaction.

UI.12 adds a default-off executive target-label control to the full and Home views. Labels use current names, yield to the next marker or timeline edge, and are hidden where there is insufficient room. Existing tooltips and accessible marker descriptions provide the complete names. Marker positions, lanes, aggregation, custom colors, and printed labels use the existing rendering paths.

### Remaining manual verification

At 1920 by 1080 and 1366 by 768, record actual browser viewport and zoom. Check Home toolbar order and wrapping, schedule split alignment, keyboard and focus flow, date drawer access and draft discard, calendar menu placement, and executive filters. In the three Gantts compare Fit against fixed scales, drag or resize the pane, include and hide far targets, use overlapping labels and long ranges, and confirm exact marker/bar positions. Complete the separate approved A3 comparison and final functional checks in Phase 08B. Browser automation was unavailable in Phase 08A, so screenshots and visual acceptance remain open.

### Final Phase 08A visual corrections

- The Home toolbar uses one responsive flex layout for registration, import, search, and status. Search stays at a nominal 288 CSS px. The search and status controls keep accessible names without visible labels above them.
- Both Home executive target checkboxes share the same inline label and checkbox treatment. Target visibility still controls whether target labels can be shown.
- The individual Day header separates centered date numbers and weekday initials. Week keeps its weekly date labels and shows one compact initial per 12 px daily cell. Weekday cells have full Portuguese civil-date labels. The added row participates in the shared table and timeline header height. Fixed Month retains its existing header.
- The nine presets use one row where the field is wide enough, and wrap at narrower widths. The order, uniform swatch size, selection indicators, and collapsed default are retained.
- Executive filters stay at the right edge within the wrapping toolbar. Accessible icon buttons keep expand and collapse available in the Discipline, Stage, and Activity views.
- Fitted headers show civil dates for short ranges with sufficient width. Other fitted bands show localized month and year spans using their actual boundaries. These headings leave the fitted extent, grid positions, and date-to-pixel mapping intact.

Browser automation was unavailable. Review the six corrections at 1920 by 1080 and 1366 by 768, recording actual viewport and zoom. In particular, verify one-line toolbar placement where space permits across all four executive views, readability of Week initials, and a single swatch row in a wide metadata modal. The approved A3 comparison remains open in Phase 08B.

### Accepted UI/UX checkpoint and controlled integration

The product owner approved the Phase 08A visual review. Phases 01–07 and the Phase 08A refinements form the accepted Nordic Precision 2.0 UI/UX baseline. The latest automated verification passed 783 tests across 93 files, along with lint, typecheck, the production build, and the Git whitespace check.

Phase 08B functional validation, integrated dependency verification, and the approved A3 print-output comparison remain open. Dependency-specific Phase 04 work remains deferred to the separately approved integration. That work covers relationship actions, dependency visibility, connector and handle alignment across all scales, and cascade review in the dedicated date drawer.

The approved strategy checkpoints the accepted UI/UX branch locally, then creates `pindinti/integration/ui-ux-dependencies` from that exact commit in an isolated sibling worktree. In a separate package, merge the dependency branch into the integration branch with a merge commit, preserving both source histories and reviewing each conflicting workflow against both baselines. Keep the Development credential rotation and database, route activation, and Production release steps under separate authorization.

### Integrated visual acceptance on local main

The product owner approved the integrated browser visual review on local main, including the final schedule toolbar and dependency management refinements. This acceptance covers Nordic Precision 2.0 with the dependency UI and supersedes the historical visual-review status above. Phase 08B functional and release validation remains open.

- Print and refresh use shared icon-only controls in the individual and full executive schedule toolbars. The Home executive summary uses the same refresh icon. The controls retain their existing heights, Portuguese tooltips and accessible labels, and existing handlers and states.
- Stage and activity row menus show **Dependências**, with entity-specific accessible names. The dependency dialog retains the entity, hierarchy path, and dependency type, and displays compact predecessor and successor counts. The direction uses the shared segmented control. The candidate picker is a bounded, searchable, single-selection list with distinct names and hierarchy paths, subtle selection, and keyboard navigation. The dialog retains graph picking and uses its footer for review, cancellation, and confirmation. Draft protection, return focus, permissions, and signed confirmation continue to apply.

Remaining release gates are integrated functional homologation on isolated fixtures at 1920 × 1080 and 1366 × 768, representative application of migration 0045 on a verified pre-0045 rehearsal database, and comparison with the approved A3 print baseline. Use the integration verification record for the release checks. Production operations require separate authorization.

### Final owner-confirmed functional acceptance

The product owner confirmed **25/25** manual acceptance scenarios on the integrated application checkpoint `8e63c4511c2256c237b34caeecb7671b64a47518`. This closes the integrated browser and A3 equivalence gates previously listed as open.

| Area | Owner-confirmed result | Scenarios |
| --- | --- | --- |
| Dependency management | 5/5 | Add predecessor in the dialog, add successor through graph selection, connectors in all four scales, cycle prevention, and removal. |
| Cascade rescheduling | 7/7 | Date drawer, proposed successor dates, cancellation without mutation, justified confirmation and persistence, Gantt bar rescheduling, cross-discipline stage links, and explicit and derived dates with working-day scheduling. |
| Operational integrity | 5/5 | History and justification, eligible reversal, clone dependencies and immutable R00, calendar impact, and admin/editor/viewer permissions. |
| Integrated interface | 4/4 | 1920 × 1080, 1366 × 768, Fit-to-screen with scrolling and connectors, and keyboard navigation with unsaved-draft safeguards. |
| A3 print equivalence | 4/4 | Individual PDF, executive PDF, margins/scale/pagination/colors/content, and filename and print eligibility. |

These are owner-confirmed manual results. Actual viewport measurements, zoom values, and new PDFs were not supplied with the confirmation. Production cutover remains separately authorized.
