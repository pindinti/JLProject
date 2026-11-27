# Phase 4C.2 — Gantt dependency visualization and contextual selection

Phase 4C.1 passed manual browser acceptance, including stage links without date changes, activity cascade, removal, audit history, and viewer permissions. Local checkpoint `b0e447c` contains the accepted implementation and evidence.

## OpenProject reference

- OpenProject calculates relation anchors from rendered cells, uses orthogonal segments with spacing near the bars, and skips links whose actual endpoints are hidden. Its hierarchy test exercises the collapsed case. JLProject uses its existing civil date scale and row geometry in a single SVG inside the scrolling chart. This lets scroll clipping work without rerouting on scroll. Zoom and changes to rendered rows recompute the geometry. [Renderer](https://github.com/opf/openproject/blob/dev/frontend/src/app/features/work-packages/components/wp-table/timeline/global-elements/wp-timeline-relations.directive.ts) · [Hierarchy test](https://github.com/opf/openproject/blob/dev/modules/gantt/spec/features/timeline/timeline_hierarchy_spec.rb)
- The renderer subscribes to relation and display changes and supports updating affected work packages. Its lifecycle tests cover retiring a table attachment, redrawing cached relations, and stopping requests after disposal. JLProject aborts obsolete graph reads, indexes rendered rows once per layout, and emits one SVG path per drawable edge. It leaves full obstacle avoidance and viewport virtualization for evidence of a need. [Renderer lifecycle tests](https://github.com/opf/openproject/blob/dev/frontend/src/app/features/work-packages/components/wp-table/timeline/global-elements/wp-timeline-relations.directive.spec.ts)
- OpenProject starts predecessor/successor selection from a context menu, highlights targets, and uses Escape to leave selection. Its pointer-handler tests distinguish pressing Escape during a drag from clearing selection on the next press. JLProject uses explicit target buttons and shares eligibility and the audited preview with the searchable picker. The implementation is independent of OpenProject source. [Gantt guide](https://github.com/opf/openproject/blob/dev/docs/user-guide/gantt-chart/README.md) · [Pointer interaction and cancellation tests](https://github.com/opf/openproject/blob/dev/frontend/src/app/features/work-packages/components/wp-table/timeline/cells/wp-timeline-cell-mouse-handler.spec.ts)

## Implementation

- The individual Gantt displays Finish-to-Start arrows from the actual predecessor's finish to the successor's start. Selected relationships use a stronger stroke. Toggle the overlay with **Linhas de dependência**. Bar colors and print layouts use their existing sources.
- The Gantt bar context menu offers both relation directions. The row's **Dependências** action also offers **Selecionar no gráfico** next to the direction control. Eligible visible endpoints have an outline and can be activated as buttons. **Usar busca** returns to relationship management. Escape cancels and restores focus to the source action. Choosing an endpoint opens the existing preview and requires separate justified confirmation.
- A collapsed endpoint suppresses its line. Select its visible counterpart to show the hidden endpoint's hierarchical label and reveal action. **Localizar** in the relationship list can also scroll to an endpoint outside the viewport. The individual schedule currently exposes hierarchy collapse and no row filter. Geometry uses only the rows actually rendered, so a row omitted by a future filter will not be drawn. If a later filter stores its rules outside this workspace, wire its reveal behavior to the same action when adding that filter.

## Verification

- Eight focused suites passed 97 tests. Coverage includes forward and overlapping routes, zoom and row-height changes, partial stage markers, omitted endpoints, a 256-edge layout, selection highlighting, toggle and scroll behavior, reveal controls, Escape and focus restoration, preview handoff, viewer permissions, and printing regressions.
- Lint, typecheck, and build passed. The clean build used a worktree-local Wrangler log directory and emitted the existing client chunk-size advisory. The build cleanup removed the temporary local secrets file from the output.
- The existing isolated rehearsal app at port 5175 served the updated modules and returned HTTP 200 for health and database connectivity. The user completed and accepted all 22 browser checks on the synthetic rehearsal schedule, including contextual creation, Escape cancellation, focus restoration, arrow direction, highlighting, visibility, zoom, scrolling, hidden endpoints, reveal and locate actions, viewer permissions, and removal.

## Manual acceptance

At `http://localhost:5175/`, use the verified disposable rehearsal accounts and **Ensaio 4C.1 - Dependências** in the synthetic workspace. Keep cloned working schedules read-only.

1. As the synthetic admin, right-click **Instalações › Projeto** and choose **Selecionar predecessora**. Verify the eligible bar outlines, press Escape, and check that focus returns to the source and no dependency is added. Repeat from the **Dependências** dialog using the keyboard.
2. Choose **Estrutura › Projeto** as predecessor. Review and confirm with a justification. The retained fixture dates satisfy this stage link without a cascade. Verify the arrow points from Estrutura to Instalações. Select either endpoint to highlight the line, toggle visibility, then zoom and scroll. Use **Selecionar sucessora** from the source or **Usar busca** to check the other entry paths without adding a duplicate.
3. Collapse the discipline that contains one endpoint. Select the visible counterpart and use **Mostrar…** to expand and locate the actual endpoint. Verify the line disappears during collapse and returns to the actual row when revealed. With both rows expanded, scroll away and use **Localizar** from the relationship list.
4. As the viewer, verify arrows, highlighting, the visibility toggle, and relationship location. Confirm contextual mutation actions are unavailable. As admin, remove the rehearsal link through the audited preview and confirmation flow. Check that existing schedule gestures, custom colors, and print preview still behave as expected.

The 22 browser checks passed. Phase 4C.2 is accepted.
