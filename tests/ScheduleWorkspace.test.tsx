import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { makeTimeline, timelinePosition, type ScheduleTarget, type ScheduleTree } from "../domain/schedule-workspace";
import type { ActivityCalendarImpact } from "../domain/calendar-impact";
import { ScheduleWorkspace } from "../src/ScheduleWorkspace";
import { readRecentCustomColors } from "../src/recent-color-history";

const auth = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../src/auth", () => ({ authenticatedFetch: auth.fetch }));

const tree: ScheduleTree = { disciplines: [{ id: "discipline", name: "Synthetic discipline",
  shortCode: "SD", color: "#225588", displayOrder: 0,
  stages: [{ id: "stage", displayName: "Synthetic stage", code: "EC", color: "#336699",
    displayOrder: 0, plannedStart: null, plannedEnd: null,
    derivedStart: "2026-11-01", derivedEnd: "2028-01-17",
    activities: [{ id: "activity", name: "Synthetic activity", plannedStart: "2026-11-01",
      plannedEnd: "2028-01-17", displayOrder: 0, colorOverride: null }] }] }] };
const targets = [{ id: "target", name: "Synthetic target", targetDate: "2026-11-07",
  description: null, color: "#AA4557", operationalDate: null, displayOrder: 0, version: 1 }];

function mount(canEdit = true, calendarImpacts?: ActivityCalendarImpact[], workspaceId?: string,
  scheduleTree: ScheduleTree = tree, openStages = new Set(["stage"]), onToggle = vi.fn(), onEditDates = vi.fn()) {
  return render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={scheduleTree}
    targets={targets} workspaceId={workspaceId} openDisciplines={new Set(["discipline"])} openStages={openStages}
    calendarImpacts={calendarImpacts}
    canEdit={canEdit} onToggle={onToggle} onEdit={vi.fn()} onEditDates={onEditDates} onAdd={vi.fn()} onHistory={vi.fn()}
    onAddDiscipline={vi.fn()} onRefresh={vi.fn()} onProductHistory={vi.fn()} onRescheduleHistory={vi.fn()}
    onCreateTarget={vi.fn(async (value) => ({ id: "created", ...value, operationalDate: null, displayOrder: 1, version: 1 }))}
    onUpdateTarget={vi.fn(async (target, value) => ({ ...target, ...value, version: target.version + 1 }))}
    onDeleteTarget={vi.fn(async () => undefined)} />);
}

describe("schedule workspace refinements", () => {
  it("aligns separate weekday cells with day and week geometry and keeps month unchanged", () => {
    const { container } = mount();
    const weekday = () => screen.getByRole("img", { name: "segunda-feira, 02/11/2026" });
    expect(weekday()).toHaveTextContent("S");
    expect(weekday()).toHaveStyle({ width: "12px" });
    fireEvent.click(screen.getByRole("button", { name: "Dia" }));
    expect(weekday()).toHaveStyle({ width: "30px" });
    const dateTick = container.querySelector('.timeline-tick[title="segunda-feira, 02/11/2026"]');
    expect(dateTick).toHaveTextContent(/^02$/);
    const rowHeight = (selector: string) => container.querySelector<HTMLElement>(selector)?.style.height;
    expect(rowHeight(".workspace-table-header")).toBe(rowHeight(".timeline-head-content"));
    fireEvent.click(screen.getByRole("button", { name: "Mês" }));
    expect(container.querySelector(".timeline-weekdays")).not.toBeInTheDocument();
    expect(rowHeight(".workspace-table-header")).toBe(rowHeight(".timeline-head-content"));
  });

  it("takes chart scrolling into account during a date gesture", () => {
    const onEditDates = vi.fn();
    const { container } = mount(true, undefined, undefined, tree, new Set(["stage"]), vi.fn(), onEditDates);
    const chart = container.querySelector<HTMLElement>(".workspace-chart-scroll")!;
    const bar = chart.querySelector<HTMLElement>(".timeline-bar.bar-activity")!;
    chart.scrollLeft = 12;
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 });
    chart.scrollLeft = 36;
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 100 });
    expect(onEditDates).toHaveBeenCalledOnce();
    expect(onEditDates).toHaveBeenCalledWith(expect.objectContaining({ id: "activity" }),
      "2026-11-03", "2028-01-19", "move");
  });

  it("previews Gantt bar movement and endpoint resizing without writing schedule data", () => {
    const onEditDates = vi.fn();
    const { container } = mount(true, undefined, undefined, tree, new Set(["stage"]), vi.fn(), onEditDates);
    const bar = container.querySelector<HTMLButtonElement>(
      '.workspace-chart-row[data-row-key="activity:activity"] .timeline-bar'
    )!;
    const today = container.querySelector<HTMLElement>(".timeline-today-line")!.dataset.date!;
    const scale = makeTimeline(tree, targets, "week", today);
    const startX = 120;
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: startX });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: startX + scale.dayWidth * 2 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: startX + scale.dayWidth * 2 });
    expect(onEditDates).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "activity", id: "activity" }),
      "2026-11-03", "2028-01-19", "move");

    const endHandle = bar.querySelector<HTMLElement>(".timeline-bar__resize-end")!;
    fireEvent.pointerDown(endHandle, { pointerId: 2, clientX: startX });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: startX + scale.dayWidth });
    fireEvent.pointerUp(window, { pointerId: 2, clientX: startX + scale.dayWidth });
    expect(onEditDates).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "activity", id: "activity" }),
      "2026-11-01", "2028-01-18", "resize-end");
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    expect(bar).toHaveClass("timeline-bar--date-editable");
  });

  it("does not enable date gestures on derived stage bars", () => {
    const onEditDates = vi.fn();
    const { container } = mount(true, undefined, undefined, tree, new Set(["stage"]), vi.fn(), onEditDates);
    const bar = container.querySelector<HTMLButtonElement>(
      '.workspace-chart-row[data-row-key="stage:stage"] .timeline-bar'
    )!;
    expect(bar).toHaveClass("timeline-bar--date-static");
    expect(bar).not.toHaveClass("timeline-bar--date-editable");
    expect(bar.querySelector(".timeline-bar__resize-start")).not.toBeInTheDocument();
    expect(bar.querySelector(".timeline-bar__resize-end")).not.toBeInTheDocument();
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 160 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 160 });
    expect(onEditDates).not.toHaveBeenCalled();
  });

  it("only enables product-schedule gestures on fully dated activities and planned stages", () => {
    const onEditDates = vi.fn();
    const plannedStageTree: ScheduleTree = { ...tree, disciplines: [{ ...tree.disciplines[0], stages: [
      { ...tree.disciplines[0].stages[0], plannedStart: "2026-11-01", plannedEnd: "2028-01-17" },
      { ...tree.disciplines[0].stages[0], id: "partial", displayName: "Partial stage", code: "EP",
        plannedStart: "2026-11-02", plannedEnd: null, derivedStart: "2026-11-02", derivedEnd: "2026-11-05",
        activities: [] }
    ] }] };
    const { container } = mount(true, undefined, undefined, plannedStageTree,
      new Set(["stage", "partial"]), vi.fn(), onEditDates);
    const barFor = (key: string) => container.querySelector<HTMLButtonElement>(
      `.workspace-chart-row[data-row-key="${key}"] .timeline-bar`
    )!;
    const productBar = barFor("product:product");
    const disciplineBar = barFor("discipline:discipline");
    const stageBar = barFor("stage:stage");
    const activityBar = barFor("activity:activity");

    for (const bar of [productBar, disciplineBar]) {
      expect(bar).toHaveClass("timeline-bar--date-static");
      expect(bar).not.toHaveClass("timeline-bar--date-editable");
      expect(bar.querySelector(".timeline-bar__resize-start")).not.toBeInTheDocument();
      expect(bar.querySelector(".timeline-bar__resize-end")).not.toBeInTheDocument();
      fireEvent.pointerDown(bar, { pointerId: 10, clientX: 100 });
      fireEvent.pointerMove(window, { pointerId: 10, clientX: 124 });
      fireEvent.pointerUp(window, { pointerId: 10, clientX: 124 });
    }
    expect(stageBar).toHaveClass("timeline-bar--date-editable");
    expect(stageBar.querySelector(".timeline-bar__resize-start")).toBeInTheDocument();
    expect(stageBar.querySelector(".timeline-bar__resize-end")).toBeInTheDocument();
    expect(activityBar).toHaveClass("timeline-bar--date-editable");
    expect(container.querySelector('[data-row-key="stage:partial"] .timeline-bar')).toBeNull();
    expect(container.querySelector('[data-row-key="stage:partial"] .timeline-boundary-marker')).toBeInTheDocument();
    expect(onEditDates).not.toHaveBeenCalled();

    fireEvent.pointerDown(stageBar.querySelector(".timeline-bar__resize-end")!, { pointerId: 11, clientX: 100 });
    fireEvent.pointerUp(window, { pointerId: 11, clientX: 112 });
    expect(onEditDates).toHaveBeenCalledWith(expect.objectContaining({ kind: "stage", id: "stage" }),
      "2026-11-01", "2028-01-18", "resize-end");
  });

  it("keeps date gestures unavailable to viewers", () => {
    const onEditDates = vi.fn();
    const { container } = mount(false, undefined, undefined, tree, new Set(["stage"]), vi.fn(), onEditDates);
    const activityBar = container.querySelector<HTMLButtonElement>(
      '.workspace-chart-row[data-row-key="activity:activity"] .timeline-bar'
    )!;
    expect(activityBar).toHaveClass("timeline-bar--date-static");
    expect(activityBar).not.toHaveClass("timeline-bar--date-editable");
    expect(activityBar.querySelector(".timeline-bar__resize-start")).not.toBeInTheDocument();
    expect(activityBar.querySelector(".timeline-bar__resize-end")).not.toBeInTheDocument();
    fireEvent.pointerDown(activityBar, { pointerId: 12, clientX: 100 });
    fireEvent.pointerMove(window, { pointerId: 12, clientX: 124 });
    fireEvent.pointerUp(window, { pointerId: 12, clientX: 124 });
    expect(onEditDates).not.toHaveBeenCalled();
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
  });

  it("discards a date proposal when the pointer gesture is cancelled", () => {
    const onEditDates = vi.fn();
    const { container } = mount(true, undefined, undefined, tree, new Set(["stage"]), vi.fn(), onEditDates);
    const bar = container.querySelector<HTMLButtonElement>(
      '.workspace-chart-row[data-row-key="activity:activity"] .timeline-bar'
    )!;
    const originalGeometry = { left: bar.style.left, width: bar.style.width };
    fireEvent.pointerDown(bar, { pointerId: 4, clientX: 100 });
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 150 });
    expect(container.querySelector(".timeline-proposed-bar")).toBeInTheDocument();
    fireEvent.pointerCancel(window, { pointerId: 4, clientX: 150 });
    expect(onEditDates).not.toHaveBeenCalled();
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    expect(bar.style.left).toBe(originalGeometry.left);
    expect(bar.style.width).toBe(originalGeometry.width);
  });

  it("moves working-day bars without exposing endpoint resize handles", () => {
    const onEditDates = vi.fn();
    const workingTree: ScheduleTree = { ...tree, disciplines: [{ ...tree.disciplines[0], stages: [{
      ...tree.disciplines[0].stages[0], activities: [{ ...tree.disciplines[0].stages[0].activities[0],
        planningMode: "working_days", workingDayDuration: 4 }]
    }] }] };
    const { container } = mount(true, undefined, undefined, workingTree, new Set(["stage"]), vi.fn(), onEditDates);
    const bar = container.querySelector<HTMLButtonElement>(
      '.workspace-chart-row[data-row-key="activity:activity"] .timeline-bar'
    )!;
    expect(bar.querySelector(".timeline-bar__resize-start")).not.toBeInTheDocument();
    expect(bar.querySelector(".timeline-bar__resize-end")).not.toBeInTheDocument();
    const today = container.querySelector<HTMLElement>(".timeline-today-line")!.dataset.date!;
    const scale = makeTimeline(workingTree, targets, "week", today);
    fireEvent.pointerDown(bar, { pointerId: 5, clientX: 100 });
    fireEvent.pointerUp(window, { pointerId: 5, clientX: 100 + scale.dayWidth });
    expect(onEditDates).toHaveBeenCalledWith(expect.objectContaining({ kind: "activity", id: "activity" }),
      "2026-11-02", "2028-01-18", "move");
  });

  it("offers to expand the hidden endpoint's own stage and suppresses dependency display on request", async () => {
    const schedule: ScheduleTree = { ...tree, rootActivities: [{
      ...tree.disciplines[0].stages[0].activities[0], id: "root", name: "Synthetic predecessor"
    }] };
    auth.fetch.mockImplementation(async (path: string) => path.endsWith("/dependencies")
      ? Response.json({ graph: { productId: "product", status: "vigente", cursor: { scheduleVersion: "1" },
        edges: [{ id: "edge", predecessor: { kind: "activity", id: "root" }, successor: { kind: "activity", id: "activity" } }] } })
      : Response.json({}, { status: 404 }));
    const toggle = vi.fn();
    const { container } = mount(false, undefined, "workspace", schedule, new Set(), toggle);
    fireEvent.click(screen.getByRole("button", { name: "Synthetic predecessor" }));
    const reveal = await screen.findByRole("button", { name: /Mostrar .*Synthetic stage.*Synthetic activity/ });
    expect(container.querySelector("[data-dependency-id]")).toBeNull();
    expect(container.querySelector('[data-row-key="activity:activity"]')).toBeNull();
    fireEvent.click(reveal);
    expect(toggle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "stage", id: "stage" }));
    const visibility = screen.getByRole("button", { name: "Linhas de dependência", pressed: true });
    expect(visibility.closest(".workspace-view-controls")).toContainElement(screen.getByRole("button", { name: "Semana" }));
    fireEvent.click(visibility);
    expect(screen.queryByText("Dependências com itens ocultos")).not.toBeInTheDocument();
    auth.fetch.mockReset();
  });

  it("keeps dependency arrows in the scrolling chart and updates the selected stroke and zoom geometry", async () => {
    const schedule: ScheduleTree = { ...tree, rootActivities: [{
      ...tree.disciplines[0].stages[0].activities[0], id: "root", name: "Synthetic predecessor"
    }] };
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    auth.fetch.mockImplementation(async (path: string) => path.endsWith("/dependencies")
      ? Response.json({ graph: { productId: "product", status: "vigente", cursor: { scheduleVersion: "1" },
        edges: [{ id: "edge", predecessor: { kind: "activity", id: "root" }, successor: { kind: "activity", id: "activity" } }] } })
      : Response.json({}, { status: 404 }));
    const observers = new Map<Element, () => void>();
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly measure: () => void) {}
      observe(target: Element) { observers.set(target, this.measure); }
      disconnect() {
        for (const [target, measure] of observers) if (measure === this.measure) observers.delete(target);
      }
    });
    try {
      const { container } = mount(false, undefined, "workspace", schedule);
      const line = () => container.querySelector("[data-dependency-id='edge']");
      await waitFor(() => expect(line()).toBeInTheDocument());
      expect(line()?.closest(".workspace-chart-scroll")).toBeInTheDocument();
      expect(line()).toHaveAttribute("marker-end", expect.stringMatching(/^url\(#/));
      const initial = line()?.getAttribute("d");
      fireEvent.click(screen.getByRole("button", { name: "Synthetic predecessor" }));
      expect(line()).toHaveClass("is-highlighted");
      const chart = line()!.closest(".workspace-chart-scroll")!;
      fireEvent.scroll(chart, { target: { scrollLeft: 50 } });
      expect(line()).toHaveAttribute("d", initial);
      const assertAnchors = () => {
        const plot = container.querySelector<HTMLElement>(".workspace-chart-content")!;
        const from = plot.querySelector<HTMLElement>('[data-row-key="activity:root"] .timeline-bar')!;
        const to = plot.querySelector<HTMLElement>('[data-row-key="activity:activity"] .timeline-bar')!;
        const coordinates = line()!.getAttribute("d")!;
        const fromFinish = parseFloat(from.style.left) + parseFloat(from.style.width);
        const origin = coordinates.match(/^M([^ ]+) ([^H]+)/);
        expect(Number(origin?.[1])).toBeCloseTo(fromFinish);
        const rowIndex = Array.from(plot.querySelectorAll(".workspace-chart-row")).indexOf(from.parentElement!);
        expect(Number(origin?.[2])).toBe((rowIndex + 0.5) * 40 - 0.5);
        expect(Number(coordinates.match(/H([^H]+)$/)?.[1])).toBeCloseTo(parseFloat(to.style.left));
        expect(line()?.closest("svg")).toHaveAttribute("width", String(parseFloat(plot.style.width)));
      };
      for (const scale of ["Dia", "Semana", "Mês"]) {
        fireEvent.click(screen.getByRole("button", { name: scale }));
        assertAnchors();
      }
      let width = 500;
      Object.defineProperty(chart, "clientWidth", { get: () => width });
      fireEvent.click(screen.getByRole("button", { name: "Ajustar à tela" }));
      assertAnchors();
      const fittedPath = line()?.getAttribute("d");
      width = 300;
      fireEvent(window, new Event("resize"));
      assertAnchors();
      expect(line()?.getAttribute("d")).not.toBe(fittedPath);
      const resizedPath = line()?.getAttribute("d");
      fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
      width = 260;
      act(() => observers.get(chart)!());
      assertAnchors();
      expect(line()?.getAttribute("d")).not.toBe(resizedPath);
      fireEvent.scroll(container.querySelector(".workspace-body")!, { target: { scrollTop: 40 } });
      assertAnchors();
      fireEvent.click(screen.getByRole("button", { name: "Linhas de dependência", pressed: true }));
      expect(line()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      height.mockRestore();
      auth.fetch.mockReset();
    }
  });

  it("cancels a contextual Gantt pick and sends a selected target through preview without confirming", async () => {
    const schedule: ScheduleTree = { ...tree, rootActivities: [{
      ...tree.disciplines[0].stages[0].activities[0], id: "root", name: "Synthetic predecessor"
    }] };
    auth.fetch.mockImplementation(async (path: string) => path.endsWith("/dependencies")
      ? Response.json({ graph: { productId: "product", status: "vigente", edges: [], cursor: { scheduleVersion: "1" } } })
      : path.endsWith("/preview")
        ? Response.json({ preview: { status: "blocked", blockers: [{ code: "cycle" }],
          dateChanges: [], warnings: [], dependencyChange: null } })
        : Response.json({}, { status: 404 }));
    const { container } = mount(true, undefined, "workspace", schedule);
    const source = container.querySelector<HTMLButtonElement>('[data-row-key="activity:activity"] .timeline-bar')!;
    const target = container.querySelector<HTMLButtonElement>('[data-row-key="activity:root"] .timeline-bar')!;
    await waitFor(() => expect(auth.fetch).toHaveBeenCalledWith(expect.stringMatching(/\/dependencies$/), expect.anything()));
    await waitFor(() => {
      fireEvent.contextMenu(source);
      expect(screen.getByRole("button", { name: "Selecionar predecessora" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Selecionar predecessora" }));
    expect(target).toHaveClass("dependency-target");
    expect(source).toHaveAttribute("aria-disabled", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(source).toHaveFocus();
    expect(target).not.toHaveClass("dependency-target");
    expect(auth.fetch.mock.calls.some(([path]) => path.endsWith("/preview"))).toBe(false);

    fireEvent.contextMenu(source);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar predecessora" }));
    fireEvent.click(target);
    await screen.findByRole("heading", { name: "Prévia da dependência" });
    const request = auth.fetch.mock.calls.find(([path]) => path.endsWith("/preview"))!;
    expect(JSON.parse(request[1].body)).toEqual({ scheduleVersion: "1", edit: { kind: "add_dependency",
      predecessor: { kind: "activity", id: "root" }, successor: { kind: "activity", id: "activity" } } });
    expect(auth.fetch.mock.calls.some(([path]) => path.endsWith("/confirm"))).toBe(false);
    auth.fetch.mockReset();
  });

  it("opens dependency inspection from a viewer row and restores keyboard focus on Escape", async () => {
    auth.fetch.mockImplementation(async (path: string) => path.endsWith("/dependencies")
      ? Response.json({ graph: { productId: "product", status: "vigente",
        edges: [], cursor: { scheduleVersion: "1" } } })
      : Response.json({}, { status: 404 }));
    mount(false, undefined, "workspace");
    const trigger = screen.getByRole("button", { name: "Ações: Synthetic activity" });
    trigger.focus();
    fireEvent.click(trigger);
    const dependencyAction = screen.getByRole("menuitem", { name: "Dependências: Synthetic activity" });
    expect(dependencyAction).toHaveTextContent(/^Dependências$/);
    fireEvent.click(dependencyAction);
    const dialog = await screen.findByRole("dialog", { name: "Dependências" });
    expect(await within(dialog).findByRole("heading", { name: "Predecessoras 0" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("searchbox")).not.toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(trigger).toHaveFocus());
    auth.fetch.mockReset();
  });

  it("prints the visible product hierarchy and milestone names through the browser dialog", () => {
    let printable = "";
    const print = vi.spyOn(window, "print").mockImplementation(() => {
      expect(document.body).toHaveClass("printing-schedule");
      printable = document.body.querySelector(".print-document")?.textContent ?? "";
    });
    const { container } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Imprimir cronograma" }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir impressão" }));
    expect(print).toHaveBeenCalledOnce();
    expect(printable).toContain("Synthetic product");
    expect(printable).toContain("Cronograma ativo");
    expect(printable).toContain("Synthetic discipline");
    expect(printable).toContain("Synthetic activity");
    expect(printable).toContain("Synthetic target");
    expect(document.body).not.toHaveClass("printing-schedule");
    expect(container.querySelector(".print-document")).not.toBeInTheDocument();
    print.mockRestore();
  });

  it("prints a shallower hierarchy and optional marks without changing the interactive schedule", () => {
    const before = structuredClone(tree);
    const { container } = mount();
    const print = vi.spyOn(window, "print").mockImplementation(() => {
      const paper = document.body.querySelector(".print-document")!;
      expect(paper).toHaveTextContent("Synthetic discipline");
      expect(paper).not.toHaveTextContent("Synthetic stage");
      expect(paper).not.toHaveTextContent("Synthetic activity");
      expect(paper).not.toHaveTextContent("Synthetic target");
      expect(paper.querySelector(".print-table__today")).toBeNull();
    });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Imprimir cronograma" }));
      fireEvent.change(screen.getByLabelText("Detalhamento"), { target: { value: "disciplines" } });
      fireEvent.click(screen.getByLabelText("Marcos e metas"));
      fireEvent.click(screen.getByLabelText("Indicador de hoje"));
      fireEvent.click(screen.getByRole("button", { name: "Abrir impressão" }));
      expect(print).toHaveBeenCalledOnce();
      expect(container.querySelector('[data-row-key="activity:activity"]')).toBeInTheDocument();
      expect(tree).toEqual(before);
    } finally {
      print.mockRestore();
    }
  });

  it("honors a collapsed product by default and can explicitly print all stages or activities", () => {
    const withRoot = { ...tree, rootActivities: [{
      ...tree.disciplines[0].stages[0].activities[0], id: "root", name: "Synthetic root work",
    }] };
    const { container } = mount(true, undefined, undefined, withRoot);
    const disclosure = container.querySelector<HTMLButtonElement>('[data-row-key="product:product"] .workspace-expand')!;
    fireEvent.click(disclosure);
    const sheets: string[] = [];
    const print = vi.spyOn(window, "print").mockImplementation(() => {
      sheets.push(document.body.querySelector(".print-document")!.textContent!);
    });
    try {
      for (const detail of ["current", "stages", "activities"]) {
        fireEvent.click(screen.getByRole("button", { name: "Imprimir cronograma" }));
        fireEvent.change(screen.getByLabelText("Detalhamento"), { target: { value: detail } });
        fireEvent.click(screen.getByRole("button", { name: "Abrir impressão" }));
      }
      expect(sheets).toHaveLength(3);
      expect(sheets[0]).not.toContain("Synthetic discipline");
      expect(sheets[1]).toContain("Synthetic stage");
      expect(sheets[1]).not.toMatch(/Synthetic activity|Synthetic root work/);
      expect(sheets[2]).toContain("Synthetic activity");
      expect(sheets[2]).toContain("Synthetic root work");
      expect(disclosure).toHaveAttribute("aria-expanded", "false");
    } finally {
      print.mockRestore();
    }
  });

  it("renders explicit stage dates and names out-of-interval activities without moving either schedule", () => {
    const planned: ScheduleTree = { disciplines: [{ ...tree.disciplines[0]!, stages: [{
      ...tree.disciplines[0]!.stages[0]!, plannedStart: "2026-11-03", plannedEnd: "2027-01-10",
      activities: [{ ...tree.disciplines[0]!.stages[0]!.activities[0]!, plannedStart: "2026-11-01",
        plannedEnd: "2028-01-17" }]
    }] }] };
    const { container } = mount(true, undefined, undefined, planned);
    const tableStage = container.querySelector<HTMLElement>('[data-row-key="stage:stage"]')!;
    const chartStage = container.querySelector<HTMLElement>('.workspace-chart-row[data-row-key="stage:stage"]')!;
    const bar = chartStage.querySelector<HTMLElement>(".timeline-bar")!;
    expect(tableStage.querySelectorAll(".workspace-date-cell")[0]).toHaveTextContent("03/11/2026");
    expect(tableStage.querySelectorAll(".workspace-date-cell")[1]).toHaveTextContent("10/01/2027");
    expect(tableStage.querySelector(".workspace-stage-date-source")).toHaveTextContent("Planejada para a etapa");
    expect(tableStage.querySelector(".workspace-stage-date-warning")).toHaveAttribute("aria-label",
      expect.stringContaining("Synthetic activity"));
    expect(bar).toHaveClass("timeline-bar--planned");
    expect(bar).toHaveAttribute("aria-label", expect.stringContaining("começa em 01/11/2026"));
    expect(bar).toHaveAttribute("aria-label", expect.stringContaining("termina em 17/01/2028"));
    expect(container.querySelector('[data-row-key="activity:activity"] .workspace-date-cell'))
      .toHaveTextContent("01/11/2026");
  });

  it("keeps product history, activity history, and rescheduling history accessible to editors", () => {
    const onHistory = vi.fn();
    const onProductHistory = vi.fn();
    const onRescheduleHistory = vi.fn();
    const { container } = render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={tree}
      targets={targets} openDisciplines={new Set(["discipline"])} openStages={new Set(["stage"])} canEdit
      onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()} onHistory={onHistory}
      onAddDiscipline={vi.fn()} onRefresh={vi.fn()} onProductHistory={onProductHistory}
      onRescheduleHistory={onRescheduleHistory} onCreateTarget={vi.fn()} onUpdateTarget={vi.fn()}
      onDeleteTarget={vi.fn()} />);
    const more = screen.getByRole("button", { name: "Mais ações do cronograma" });
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: "Ver log de alterações" }));
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: "Histórico de reprogramações" }));
    const activityRow = within(container.querySelector<HTMLElement>(".workspace-table-row.row-activity")!);
    fireEvent.click(activityRow.getByRole("button", { name: "Ações: Synthetic activity" }));
    fireEvent.click(activityRow.getByRole("menuitem", { name: /Histórico de datas: Synthetic activity/ }));
    expect(onProductHistory).toHaveBeenCalledOnce();
    expect(onRescheduleHistory).toHaveBeenCalledOnce();
    expect(onHistory).toHaveBeenCalledWith(expect.objectContaining({ kind: "activity", id: "activity" }));
  });

  it("shades only weekends and applicable workspace calendar dates behind the Gantt", async () => {
    auth.fetch.mockReset();
    auth.fetch.mockImplementation(async (path: string) => {
      const year = Number(new URL(path, "https://app.test").searchParams.get("year"));
      const exceptions = year === 2026 ? [
        { kind: "municipal_holiday", startDate: "2026-11-09", endDate: "2026-11-09" }
      ] : year === 2027 ? [
        { kind: "company_shutdown", startDate: "2027-02-08", endDate: "2027-02-10" }
      ] : [];
      return new Response(JSON.stringify({ calendar: { version: 1, exceptions } }), { status: 200 });
    });
    const { container } = mount(true, undefined, "workspace");
    await waitFor(() => expect(container.querySelector('[data-start-date="2026-11-07"]')).toBeInTheDocument());
    await waitFor(() => {
      const holidayIsHighlighted = [...container.querySelectorAll<HTMLElement>(".timeline-nonworking-days span")]
        .some((band) => band.dataset.startDate! <= "2026-11-09" && "2026-11-09" <= band.dataset.endDate!);
      expect(holidayIsHighlighted).toBe(true);
    });
    const bands = [...container.querySelectorAll<HTMLElement>(".timeline-nonworking-days span")];
    const highlighted = (date: string) => bands.some((band) =>
      band.dataset.startDate! <= date && date <= band.dataset.endDate!);
    expect(highlighted("2026-11-07")).toBe(true);
    expect(highlighted("2026-11-08")).toBe(true);
    expect(highlighted("2026-11-09")).toBe(true);
    expect(highlighted("2026-11-20")).toBe(true);
    expect(highlighted("2026-12-24")).toBe(true);
    expect(highlighted("2027-02-08")).toBe(true);
    expect(highlighted("2027-02-10")).toBe(true);
    expect(highlighted("2027-02-15")).toBe(false);
    expect(bands.find((band) => band.dataset.startDate === "2026-11-20"))
      .toHaveStyle({ width: "36px" });

    const chartContent = container.querySelector(".workspace-chart-content")!;
    const bandLayer = chartContent.querySelector(".timeline-nonworking-days")!;
    expect(bandLayer).toHaveAttribute("aria-hidden", "true");
    expect([...chartContent.children].indexOf(bandLayer)).toBeLessThan(
      [...chartContent.children].indexOf(chartContent.querySelector(".timeline-target-line")!));
    expect(bandLayer.compareDocumentPosition(chartContent.querySelector(".timeline-bar")!) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy();

    const weekend = bands.find((band) => band.dataset.startDate === "2026-11-07")!;
    const originalLeft = weekend.style.left;
    const originalWidth = weekend.style.width;
    fireEvent.click(screen.getByRole("button", { name: "Dia" }));
    const zoomedLeft = weekend.style.left;
    expect(zoomedLeft).not.toBe(originalLeft);
    expect(weekend.style.width).toBe("90px");
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
    expect(weekend.style.left).toBe(zoomedLeft);
    const scrollbar = container.querySelector<HTMLElement>(".workspace-horizontal-scroll")!;
    scrollbar.scrollLeft = 240;
    fireEvent.scroll(scrollbar);
    expect(scrollbar.scrollLeft).toBe(240);
    expect(weekend.style.width).not.toBe(originalWidth);
  });

  it("reports unavailable workspace exceptions and retries the current calendar range", async () => {
    let fail = true;
    auth.fetch.mockReset();
    auth.fetch.mockImplementation(async () => {
      if (fail) return new Response(null, { status: 503 });
      return new Response(JSON.stringify({ calendar: { version: 4, exceptions: [
        { kind: "municipal_holiday", startDate: "2026-11-09", endDate: "2026-11-09" }
      ] } }), { status: 200 });
    });
    const { container } = mount(true, undefined, "workspace");
    expect(await screen.findByText("Não foi possível carregar todas as exceções do calendário; alguns destaques podem faltar."))
      .toBeInTheDocument();
    expect(container.querySelector('[data-start-date="2026-11-07"]')).toBeInTheDocument();
    expect([...container.querySelectorAll<HTMLElement>(".timeline-nonworking-days span")]
      .some((band) => band.dataset.startDate! <= "2026-11-09" && "2026-11-09" <= band.dataset.endDate!)).toBe(false);

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar carregar calendário novamente" }));
    await waitFor(() => expect([...container.querySelectorAll<HTMLElement>(".timeline-nonworking-days span")]
      .some((band) => band.dataset.startDate! <= "2026-11-09" && "2026-11-09" <= band.dataset.endDate!)).toBe(true));
    expect(screen.queryByText("Não foi possível carregar todas as exceções do calendário; alguns destaques podem faltar."))
      .not.toBeInTheDocument();
  });

  it("layers a non-interactive proposal on activity rows without replacing saved bars", () => {
    const impact: ActivityCalendarImpact = {
      activityId: "activity", disciplineId: "discipline", stageId: "stage", activityVersion: 1,
      workingDays: 2, savedCalendarVersion: 1, currentCalendarVersion: 2,
      currentStartDate: "2026-11-01", currentEndDate: "2028-01-17",
      proposedStartDate: "2026-11-01", proposedEndDate: "2028-01-19",
      impact: "date_change", skippedDates: [], optionalDaysVerified: false,
      unverifiedOptionalYears: [2028]
    };
    const { container } = mount(true, [impact]);
    const original = container.querySelector<HTMLElement>(".timeline-bar.bar-activity")!;
    const proposed = container.querySelector<HTMLElement>(".timeline-proposed-bar")!;
    expect(original).toHaveStyle({ backgroundColor: "#336699" });
    expect(proposed.dataset.activityId).toBe("activity");
    expect(proposed.style.width).not.toBe(original.style.width);
    expect(proposed).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll(".timeline-target-line")).toHaveLength(1);
    expect([...container.querySelectorAll<HTMLElement>(".workspace-table-row")].map((row) => row.dataset.rowKey))
      .toEqual([...container.querySelectorAll<HTMLElement>(".workspace-chart-row")].map((row) => row.dataset.rowKey));
    fireEvent.click(screen.getByRole("button", { name: "Mês" }));
    expect(container.querySelector(".timeline-proposed-bar")).toBeInTheDocument();
    expect(container.querySelectorAll(".workspace-chart-row")).toHaveLength(4);
  });

  it("keeps one visible horizontal scrollbar outside the long vertical row scroller", () => {
    const { container } = mount();
    expect(container.querySelector(".schedule-workspace")).toHaveAttribute("data-density", "compact");
    expect([...container.querySelectorAll<HTMLElement>(".workspace-table-row")].map((row) => row.dataset.rowKey?.split(":")[0]))
      .toEqual(["product", "discipline", "stage", "activity"]);
    expect([...container.querySelectorAll<HTMLElement>(".workspace-table-row")].map((row) => row.dataset.rowKey))
      .toEqual([...container.querySelectorAll<HTMLElement>(".workspace-chart-row")].map((row) => row.dataset.rowKey));
    expect(container.querySelector(".timeline-target-label")).toHaveTextContent("Synthetic target");
    expect(container.querySelector<HTMLElement>(".timeline-target-label")!.title).toContain("Synthetic target");
    expect(container.querySelector(".timeline-target-line")).toHaveStyle({ borderColor: "#AA4557" });
    expect(container.querySelector(".timeline-bar.bar-activity")).toHaveStyle({ backgroundColor: "#336699" });
    const body = container.querySelector<HTMLElement>(".workspace-body")!;
    const footer = container.querySelector<HTMLElement>(".workspace-scrollbar-row")!;
    const scrollbar = container.querySelector<HTMLElement>(".workspace-horizontal-scroll")!;
    const header = container.querySelector<HTMLElement>(".workspace-timeline-header")!;
    const chart = container.querySelector<HTMLElement>(".workspace-chart-scroll")!;
    expect(body.contains(footer)).toBe(false);
    const today = container.querySelector<HTMLElement>(".timeline-today-line")!.dataset.date!;
    expect(container.querySelector(".workspace-horizontal-content"))
      .toHaveStyle({ width: `${makeTimeline(tree, targets, "week", today).width}px` });
    body.scrollTop = 300;
    scrollbar.scrollLeft = 240;
    fireEvent.scroll(scrollbar);
    expect(header.scrollLeft).toBe(240);
    expect(chart.scrollLeft).toBe(240);
    expect(body.scrollTop).toBe(300);
    chart.scrollLeft = 360;
    fireEvent.scroll(chart);
    expect(scrollbar.scrollLeft).toBe(360);
    expect(header.scrollLeft).toBe(360);
    const split = container.querySelector<HTMLElement>(".workspace-split")!;
    expect(split.style.getPropertyValue("--table-width")).toBe("50%");
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
    expect(split.style.getPropertyValue("--table-width")).toBe("55%");
    expect(container.querySelectorAll(".workspace-divider-header, .workspace-divider, .workspace-divider-footer")).toHaveLength(3);
  });

  it("shares table row hover with the Gantt and keeps the highlight through a pane handoff", async () => {
    const { container } = mount();
    const tableRow = container.querySelector<HTMLElement>(
      '.workspace-table-row[data-row-key="activity:activity"]'
    )!;
    const chartRow = container.querySelector<HTMLElement>(
      '.workspace-chart-row[data-row-key="activity:activity"]'
    )!;

    fireEvent.mouseEnter(tableRow);
    expect(tableRow).toHaveClass("is-hovered");
    expect(chartRow).toHaveClass("is-hovered");

    fireEvent.mouseLeave(tableRow);
    fireEvent.mouseEnter(chartRow);
    expect(tableRow).toHaveClass("is-hovered");
    expect(chartRow).toHaveClass("is-hovered");

    fireEvent.mouseLeave(chartRow);
    await waitFor(() => {
      expect(tableRow).not.toHaveClass("is-hovered");
      expect(chartRow).not.toHaveClass("is-hovered");
    });
  });

  it("shares Gantt row hover with the table and clears it when the pointer leaves", async () => {
    const { container } = mount();
    const tableRow = container.querySelector<HTMLElement>(
      '.workspace-table-row[data-row-key="activity:activity"]'
    )!;
    const chartRow = container.querySelector<HTMLElement>(
      '.workspace-chart-row[data-row-key="activity:activity"]'
    )!;

    fireEvent.mouseEnter(chartRow);
    expect(chartRow).toHaveClass("is-hovered");
    expect(tableRow).toHaveClass("is-hovered");

    fireEvent.mouseLeave(chartRow);
    await waitFor(() => {
      expect(chartRow).not.toHaveClass("is-hovered");
      expect(tableRow).not.toHaveClass("is-hovered");
    });
  });

  it("selects exact dates from header and empty grid while keeping bars selectable", () => {
    const { container } = mount();
    const header = container.querySelector<HTMLElement>(".workspace-timeline-header")!;
    const chart = container.querySelector<HTMLElement>(".workspace-chart-scroll")!;
    vi.spyOn(header, "getBoundingClientRect").mockReturnValue({ left: 10 } as DOMRect);
    vi.spyOn(chart, "getBoundingClientRect").mockReturnValue({ left: 10 } as DOMRect);
    const today = container.querySelector<HTMLElement>(".timeline-today-line")!.dataset.date!;
    const scale = makeTimeline(tree, targets, "week", today);
    const left = timelinePosition(scale, "2026-11-07");
    fireEvent.click(header, { clientX: left + 11 });
    expect(screen.getByLabelText("Data selecionada: 07/11/2026")).toHaveTextContent("07/11/2026");
    const selection = container.querySelector<HTMLElement>(".timeline-selected-column")!;
    expect(selection.dataset.date).toBe("2026-11-07");
    expect(selection.style.left).toBe(`${left}px`);
    expect(container.querySelector<HTMLElement>(".timeline-target-line")!.style.left).toBe(selection.style.left);
    expect(container.querySelector<HTMLElement>(".timeline-today-line")!.style.left)
      .toBe(`${timelinePosition(scale, today)}px`);
    fireEvent.click(chart, { clientX: left + scale.dayWidth + 11 });
    expect(screen.getByRole("status")).toHaveTextContent("08/11/2026");
    fireEvent.click(container.querySelector(".timeline-bar.bar-activity")!);
    expect(screen.getByRole("status")).toHaveTextContent("08/11/2026");
    expect(container.querySelector(".workspace-table-row.row-activity")).toHaveClass("selected");
    fireEvent.click(screen.getByRole("button", { name: "Mês" }));
    expect(screen.getByRole("button", { name: "Mês" })).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector<HTMLElement>(".timeline-selected-column")!.dataset.date).toBe("2026-11-08");
    expect(container.querySelector<HTMLElement>(".timeline-selected-column")!.style.width).toBe("4px");
    fireEvent.keyDown(header, { key: "ArrowRight" });
    expect(screen.getByRole("status")).toHaveTextContent("09/11/2026");
    fireEvent.click(screen.getByRole("button", { name: "Limpar data selecionada" }));
    expect(container.querySelector(".timeline-selected-column")).not.toBeInTheDocument();
    expect(container.querySelector(".timeline-today-line")).toBeInTheDocument();
    expect(container.querySelector(".timeline-target-line")).toBeInTheDocument();
  });

  it("centers and selects the São Paulo date without changing schedule view state", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-11-07T02:00:00Z"));
      const { container } = mount();
      const chart = container.querySelector<HTMLElement>(".workspace-chart-scroll")!;
      const scrollbar = container.querySelector<HTMLElement>(".workspace-horizontal-scroll")!;
      const body = container.querySelector<HTMLElement>(".workspace-body")!;
      Object.defineProperty(chart, "clientWidth", { configurable: true, value: 400 });
      Object.defineProperty(scrollbar, "clientWidth", { configurable: true, value: 400 });
      Object.defineProperty(scrollbar, "scrollWidth", { configurable: true, value: 3000 });

      fireEvent.click(screen.getByRole("button", { name: "Synthetic activity" }));
      body.scrollTop = 63;
      fireEvent.click(screen.getByRole("button", { name: "Mês" }));
      fireEvent.click(screen.getByRole("button", { name: "Ir para hoje" }));

      expect(screen.getByLabelText("Data selecionada: 06/11/2026")).toHaveTextContent("06/11/2026");
      expect(container.querySelector<HTMLElement>(".timeline-selected-column")?.dataset.date).toBe("2026-11-06");
      expect(container.querySelector<HTMLElement>(".timeline-today-line")?.dataset.date).toBe("2026-11-06");
      expect(screen.getByRole("button", { name: "Mês" })).toHaveAttribute("aria-pressed", "true");
      expect(body.scrollTop).toBe(63);
      expect(container.querySelector('.workspace-table-row[data-row-key="activity:activity"]')).toHaveClass("selected");
      expect(container.querySelectorAll(".workspace-table-row")).toHaveLength(4);
      expect(container.querySelectorAll('.workspace-expand[aria-expanded="true"]')).toHaveLength(3);

      const selectedColumn = container.querySelector<HTMLElement>(".timeline-selected-column")!;
      const todayLine = container.querySelector<HTMLElement>(".timeline-today-line")!;
      const selectedCenter = Number.parseFloat(todayLine.style.left) + Number.parseFloat(selectedColumn.style.width) / 2;
      expect(Math.abs(scrollbar.scrollLeft + chart.clientWidth / 2 - selectedCenter)).toBeLessThanOrEqual(1);
      expect(container.querySelector<HTMLElement>(".workspace-timeline-header")!.scrollLeft).toBe(scrollbar.scrollLeft);
      expect(chart.scrollLeft).toBe(scrollbar.scrollLeft);
    } finally { vi.useRealTimers(); }
  });

  it("keeps row selection on single click and opens the contextual editor on double click", () => {
    const onEdit = vi.fn();
    const onEditDates = vi.fn();
    const onAdd = vi.fn();
    const { container } = render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={tree}
      targets={targets} openDisciplines={new Set(["discipline"])} openStages={new Set(["stage"])} canEdit
      onToggle={vi.fn()} onEdit={onEdit} onOpenDateEditor={onEditDates} onAdd={onAdd} onHistory={vi.fn()} onAddDiscipline={vi.fn()} onRefresh={vi.fn()} onProductHistory={vi.fn()} onRescheduleHistory={vi.fn()}
      onAddRootActivity={vi.fn()}
      onCreateTarget={vi.fn()} onUpdateTarget={vi.fn()} onDeleteTarget={vi.fn()} />);
    const name = screen.getByRole("button", { name: "Synthetic activity" });

    fireEvent.click(name);
    expect(container.querySelector('.workspace-table-row[data-row-key="activity:activity"]')).toHaveClass("selected");
    expect(onEdit).not.toHaveBeenCalled();

    fireEvent.doubleClick(name);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ kind: "activity", id: "activity" }));
    fireEvent.doubleClick(container.querySelector('.workspace-table-row[data-row-key="activity:activity"] .workspace-date-cell')!);
    expect(onEditDates).toHaveBeenCalledOnce();

    const productRow = container.querySelector<HTMLElement>('[data-row-key="product:product"]')!;
    const activityRow = container.querySelector<HTMLElement>('[data-row-key="activity:activity"]')!;
    expect(screen.queryByRole("button", { name: "Editar atividade" })).not.toBeInTheDocument();
    const trigger = within(activityRow).getByRole("button", { name: "Ações: Synthetic activity" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const edit = within(activityRow).getByRole("menuitem", { name: "Editar dados" });
    expect(edit).toHaveFocus();
    expect(within(activityRow).queryByRole("menuitem", { name: /Adicionar/ })).not.toBeInTheDocument();
    fireEvent.click(edit);
    expect(onEdit).toHaveBeenCalledTimes(2);
    expect(trigger).toHaveFocus();
    fireEvent.click(within(productRow).getByRole("button", { name: "Ações: Synthetic product" }));
    expect(within(productRow).queryByRole("menuitem", { name: /Editar/ })).not.toBeInTheDocument();
    expect(within(productRow).getByRole("menuitem", { name: "Adicionar atividade" })).toBeInTheDocument();
  });

  it("opens a create dialog from the toolbar with the selected date and creates a synthetic milestone", async () => {
    const onCreate = vi.fn(async (value: { name: string; description: string | null; targetDate: string; color: string; reason: string }) =>
      ({ id: "created", ...value, operationalDate: null, displayOrder: 1, version: 1 }));
    const { container } = render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={tree}
      targets={targets} openDisciplines={new Set(["discipline"])} openStages={new Set(["stage"])} canEdit
      onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()} onHistory={vi.fn()} onAddDiscipline={vi.fn()} onRefresh={vi.fn()} onProductHistory={vi.fn()} onRescheduleHistory={vi.fn()} onCreateTarget={onCreate}
      onUpdateTarget={vi.fn(async (target, value) => ({ ...target, ...value, version: 2 }))}
      onDeleteTarget={vi.fn(async () => undefined)} />);
    const header = container.querySelector<HTMLElement>(".workspace-timeline-header")!;
    vi.spyOn(header, "getBoundingClientRect").mockReturnValue({ left: 0 } as DOMRect);
    const today = container.querySelector<HTMLElement>(".timeline-today-line")!.dataset.date!;
    const scale = makeTimeline(tree, targets, "week", today);
    fireEvent.click(header, { clientX: timelinePosition(scale, "2026-11-08") + 1 });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar marco" }));
    expect(screen.getByLabelText("Data")).toHaveValue("08/11/2026");
    fireEvent.click(screen.getByRole("button", { name: "Abrir calendário para Data" }));
    const datePicker = await screen.findByRole("dialog", { name: "Escolher data para Data" });
    fireEvent.click(within(datePicker).getByRole("button", { name: /10 de novembro de 2026/ }));
    expect(screen.getByLabelText("Data")).toHaveValue("10/11/2026");
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Marco sintético" } });
    fireEvent.change(screen.getByLabelText("Justificativa do planejamento da meta"), {
      target: { value: "Planejamento inicial da meta" }
    });
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.submit(screen.getByRole("dialog"));
    await act(async () => { await Promise.resolve(); });
    expect(onCreate).toHaveBeenCalledWith({ name: "Marco sintético", description: null,
      targetDate: "2026-11-10", color: "#AA4557", reason: "Planejamento inicial da meta" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("records a milestone custom color only after the color edit is saved", async () => {
    const userId = "milestone-user";
    localStorage.clear();
    const onCreate = vi.fn(async (value: { name: string; description: string | null; targetDate: string; color: string; reason: string }) =>
      ({ id: "created", ...value, operationalDate: null, displayOrder: 1, version: 1 }));
    render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={tree}
      targets={targets} userId={userId} openDisciplines={new Set(["discipline"])}
      openStages={new Set(["stage"])} canEdit onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()}
      onHistory={vi.fn()} onAddDiscipline={vi.fn()} onRefresh={vi.fn()} onProductHistory={vi.fn()}
      onRescheduleHistory={vi.fn()} onCreateTarget={onCreate}
      onUpdateTarget={vi.fn(async (target, value) => ({ ...target, ...value, version: target.version + 1 }))}
      onDeleteTarget={vi.fn(async () => undefined)} />);

    fireEvent.click(screen.getByRole("button", { name: "Adicionar marco" }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir calendário para Data" }));
    const datePicker = await screen.findByRole("dialog", { name: "Escolher data para Data" });
    fireEvent.click(within(datePicker).getByRole("button", { current: "date" }));
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Código hexadecimal"), { target: { value: "#12BC34" } });
    expect(readRecentCustomColors(userId)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(readRecentCustomColors(userId)).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Adicionar marco" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Synthetic milestone" } });
    fireEvent.change(screen.getByLabelText("Código hexadecimal"), { target: { value: "#12BC34" } });
    fireEvent.change(screen.getByLabelText("Justificativa do planejamento da meta"), {
      target: { value: "Planejamento inicial da meta" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar meta" }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ color: "#12BC34" })));
    expect(readRecentCustomColors(userId)).toEqual(["#12BC34"]);
  });

  it("opens existing targets for viewer inspection without mutation controls", () => {
    const { container } = mount(false);
    fireEvent.click(container.querySelector(".timeline-target-line")!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("Synthetic target");
    expect(screen.getByLabelText("Nome")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Salvar meta" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir meta" })).not.toBeInTheDocument();
  });

  it("renders ordered root activities before disciplines and exposes a root add action only to editors", () => {
    const rootTree: ScheduleTree = { ...tree, rootActivities: [
      { id: "root-later", name: "Root activity later", plannedStart: "2026-11-12", plannedEnd: "2026-11-14",
        displayOrder: 2, colorOverride: "#AA5577" },
      { id: "root-first", name: "Root activity first", plannedStart: "2026-11-05", plannedEnd: "2026-11-08",
        displayOrder: 0, colorOverride: null }
    ] };
    const onAddRootActivity = vi.fn();
    const { container, rerender } = render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }}
      tree={rootTree} targets={targets} openDisciplines={new Set(["discipline"])}
      openStages={new Set(["stage"])} canEdit onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()}
      onHistory={vi.fn()} onAddDiscipline={vi.fn()} onAddRootActivity={onAddRootActivity}
      onRefresh={vi.fn()} onProductHistory={vi.fn()} onRescheduleHistory={vi.fn()}
      onCreateTarget={vi.fn()} onUpdateTarget={vi.fn()} onDeleteTarget={vi.fn()} />);

    const rowKeys = [...container.querySelectorAll<HTMLElement>(".workspace-table-row")]
      .map((row) => row.dataset.rowKey);
    expect(rowKeys.indexOf("activity:root-first")).toBeLessThan(rowKeys.indexOf("activity:root-later"));
    expect(rowKeys.indexOf("activity:root-later")).toBeLessThan(rowKeys.indexOf("discipline:discipline"));
    expect(container.querySelector<HTMLElement>('[data-row-key="activity:root-first"] .workspace-name-cell')?.style.paddingLeft)
      .toBe("10px");
    expect(container.querySelector<HTMLElement>('[data-row-key="activity:activity"] .workspace-name-cell')?.style.paddingLeft)
      .toBe("30px");
    expect(container.querySelector('.workspace-chart-row[data-row-key="activity:root-first"] .timeline-bar'))
      .toHaveStyle({ backgroundColor: "#8D9A89" });
    expect(container.querySelector('.workspace-chart-row[data-row-key="activity:root-later"] .timeline-bar'))
      .toHaveStyle({ backgroundColor: "#AA5577" });

    const productRow = container.querySelector<HTMLElement>('[data-row-key="product:product"]')!;
    fireEvent.click(within(productRow).getByRole("button", { name: "Ações: Synthetic product" }));
    fireEvent.click(within(productRow).getByRole("menuitem", { name: "Adicionar atividade" }));
    expect(onAddRootActivity).toHaveBeenCalledOnce();
    expect(productRow).toHaveClass("selected");

    rerender(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={rootTree}
      targets={targets} openDisciplines={new Set(["discipline"])} openStages={new Set(["stage"])} canEdit={false}
      onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()} onHistory={vi.fn()} onAddDiscipline={vi.fn()}
      onAddRootActivity={onAddRootActivity} onRefresh={vi.fn()} onProductHistory={vi.fn()}
      onRescheduleHistory={vi.fn()} onCreateTarget={vi.fn()} onUpdateTarget={vi.fn()} onDeleteTarget={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Adicionar atividade" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ações: Synthetic product" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ações: Synthetic activity" }));
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    expect(screen.getByRole("menuitem", { name: "Histórico de datas: Synthetic activity" })).toBeInTheDocument();
  });

  it("uses the existing soft-delete preview and confirmation for a root activity", async () => {
    const root = { id: "root-delete", name: "Synthetic root to delete", plannedStart: "2026-11-12",
      plannedEnd: "2026-11-14", displayOrder: 0, colorOverride: null };
    const rootTree: ScheduleTree = { disciplines: [], rootActivities: [root] };
    const onRefresh = vi.fn();
    auth.fetch.mockImplementation(async (path: string) => {
      if (path.includes("/deletion-preview")) return new Response(JSON.stringify({ fingerprint: "a".repeat(32),
        counts: { disciplines: 0, stages: 0, activities: 1 } }), { status: 200 });
      if (path.endsWith("/hierarchy/deletions")) return new Response(JSON.stringify({ operationId: "synthetic-operation",
        counts: { disciplines: 0, stages: 0, activities: 1 } }), { status: 200 });
      return new Response(JSON.stringify({ calendar: { version: 0, exceptions: [] } }), { status: 200 });
    });
    const { container } = render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }}
      tree={rootTree} targets={[]} workspaceId="workspace" openDisciplines={new Set()} openStages={new Set()}
      canEdit onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()} onHistory={vi.fn()}
      onAddDiscipline={vi.fn()} onAddRootActivity={vi.fn()} onRefresh={onRefresh}
      onProductHistory={vi.fn()} onRescheduleHistory={vi.fn()} onCreateTarget={vi.fn()}
      onUpdateTarget={vi.fn()} onDeleteTarget={vi.fn()} />);
    const rootRow = container.querySelector<HTMLElement>('[data-row-key="activity:root-delete"]')!;
    fireEvent.click(within(rootRow).getByRole("button", { name: "Ações: Synthetic root to delete" }));
    fireEvent.click(within(rootRow).getByRole("menuitem", { name: "Excluir atividade: Synthetic root to delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: /exclus/ });
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Synthetic root deletion reason" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir do cronograma" }));
    await waitFor(() => expect(auth.fetch).toHaveBeenCalledWith(
      "/api/workspaces/workspace/products/product/hierarchy/deletions",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ kind: "activity", targetId: "root-delete",
        fingerprint: "a".repeat(32), reason: "Synthetic root deletion reason" }) })
    ));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("requires an audit reason for date edits and confirms synthetic target deletion", async () => {
    const onUpdate = vi.fn(async (target: ScheduleTarget, value: { name: string; description: string | null;
      targetDate: string; color: string; reason: string | null }) => ({ ...target, ...value, version: 2 }));
    const onDelete = vi.fn(async () => undefined);
    const first = render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={tree} targets={targets}
      openDisciplines={new Set(["discipline"])} openStages={new Set(["stage"])} canEdit
      onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()} onHistory={vi.fn()} onAddDiscipline={vi.fn()} onRefresh={vi.fn()} onProductHistory={vi.fn()} onRescheduleHistory={vi.fn()} onCreateTarget={vi.fn()}
      onUpdateTarget={onUpdate} onDeleteTarget={onDelete} />);
    fireEvent.click(first.container.querySelector(".timeline-target-label")!);
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "08/11/2026" } });
    fireEvent.submit(screen.getByRole("dialog"));
    expect(await screen.findByRole("alert")).toHaveTextContent("justificativa com pelo menos 10 caracteres");
    expect(onUpdate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Justificativa do planejamento da meta"),
      { target: { value: "Synthetic date adjustment" } });
    fireEvent.submit(screen.getByRole("dialog"));
    await act(async () => { await Promise.resolve(); });
    expect(onUpdate).toHaveBeenCalledWith(targets[0], expect.objectContaining({
      targetDate: "2026-11-08", reason: "Synthetic date adjustment"
    }));

    const second = render(<ScheduleWorkspace product={{ id: "product", name: "Synthetic product" }} tree={tree} targets={targets}
      openDisciplines={new Set(["discipline"])} openStages={new Set(["stage"])} canEdit
      onToggle={vi.fn()} onEdit={vi.fn()} onAdd={vi.fn()} onHistory={vi.fn()} onAddDiscipline={vi.fn()} onRefresh={vi.fn()} onProductHistory={vi.fn()} onRescheduleHistory={vi.fn()} onCreateTarget={vi.fn()}
      onUpdateTarget={onUpdate} onDeleteTarget={onDelete} />);
    fireEvent.click(second.container.querySelector(".timeline-target-label")!);
    fireEvent.click(within(second.container).getByRole("button", { name: "Excluir meta" }));
    fireEvent.change(screen.getByLabelText("Justificativa da exclusão"),
      { target: { value: "Synthetic target removal" } });
    fireEvent.click(within(second.container).getByRole("button", { name: "Confirmar exclusão" }));
    await act(async () => { await Promise.resolve(); });
    expect(onDelete).toHaveBeenCalledWith(targets[0], "Synthetic target removal");
  });

  it("updates the Today marker when São Paulo reaches a new calendar date", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-11-07T02:59:50Z"));
      const { container } = mount();
      expect(container.querySelector<HTMLElement>(".timeline-today-line")!.dataset.date).toBe("2026-11-06");
      act(() => { vi.advanceTimersByTime(30_000); });
      expect(container.querySelector<HTMLElement>(".timeline-today-line")!.dataset.date).toBe("2026-11-07");
    } finally { vi.useRealTimers(); }
  });
});
