import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScheduleEditor } from "../src/ScheduleEditor";
import { formatCivilDate, parseBrazilianDate } from "../src/civil-date";
import type { ActivityCalendarImpact } from "../domain/calendar-impact";
import { readRecentCustomColors } from "../src/recent-color-history";
import { previewScheduleDependencies, type DependencyEntity, type DependencySnapshot } from "../domain/schedule-dependencies";

import { messages } from "../src/locales/pt-BR";

function clickRowAction(row: HTMLElement, name: string) {
  fireEvent.click(within(row).getByRole("button", { name: /^A\u00e7\u00f5es:/ }));
  fireEvent.click(within(row).getByRole("menuitem", { name }));
}

async function clickNamedRowAction(label: string, name: string) {
  const trigger = await screen.findByRole("button", { name: messages.scheduleRowActions(label) });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../src/auth", () => ({ authenticatedFetch: api.fetch }));
const moveReason = "Synthetic hierarchy movement reason";

function enterMoveReason(dialog: HTMLElement) {
  fireEvent.change(within(dialog).getByLabelText("Justificativa"), { target: { value: moveReason } });
}

const workspace = { id: "e97c159e-3f7b-4e27-8b1e-38036bf47a3f", name: "JLProject", role: "admin" as const };
const userId = "synthetic-user";
const product = { id: "e3aa998a-a2c3-4376-9105-90af0d1dbfe3", name: "Synthetic product", active: true };
const activity = { id: "cd960302-0b68-4621-95ed-7d4f57f8eedc", stageId: "7130dfdf-452d-4bfc-8ad0-9cbf4db53747",
  name: "Synthetic activity", activityType: null, plannedStart: "2026-11-01", plannedEnd: "2026-11-08",
  displayOrder: 0, notes: null, colorOverride: null, version: 1, planningMode: "manual" as const,
  workingDayDuration: null, planningCalendarVersion: null };
const stage = { id: activity.stageId, disciplineId: "bba53e18-f13f-4b2d-a02e-65a0d95627e6", code: "EC",
  color: "#336699", displayName: "Synthetic stage", displayOrder: 0,
  plannedStart: null, plannedEnd: null, derivedStart: "2026-11-01",
  derivedEnd: "2026-11-08", version: 1, activities: [activity] };
const discipline = { id: stage.disciplineId, productId: product.id, name: "Synthetic discipline",
  shortCode: "ENG", color: "#225588", description: null, displayOrder: 0, version: 1, stages: [stage] };
const definitions = [{ id: "add2b76e-72b5-4a0a-b8e8-3bd095688a01", code: "EC", color: "#336699" }];
const workingActivity = { ...activity, plannedStart: "2026-11-09", plannedEnd: "2026-11-10",
  version: 3, planningMode: "working_days" as const, workingDayDuration: 2, planningCalendarVersion: 1 };
const workingTree = { productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage,
  derivedStart: "2026-11-09", derivedEnd: "2026-11-10", activities: [workingActivity] }] }] };
const rootActivity = { ...activity, id: "7e1a1a51-e9ef-4d70-8f57-4e12f045ab6f", stageId: null,
  name: "Synthetic root activity", plannedStart: "2026-11-11", plannedEnd: "2026-11-13",
  colorOverride: "#AA5577", version: 4 };
const rootTree = { productId: product.id, disciplines: [discipline], rootActivities: [rootActivity] };
const secondActivity = { ...activity, id: "02eb3d51-f256-4b9a-b939-a44ec2149906", name: "Second activity",
  displayOrder: 1, version: 2 };
const emptyStage = { ...stage, id: "f419b025-91db-4f0d-9720-45732e88a9c2", code: "EP",
  displayName: "Empty stage", displayOrder: 1, plannedStart: null, plannedEnd: null,
  derivedStart: null, derivedEnd: null, activities: [] };
const moveTree = { productId: product.id, rootActivities: [rootActivity], disciplines: [{ ...discipline,
  stages: [{ ...stage, activities: [activity, secondActivity] }, emptyStage] }] };
const destinationDiscipline = { ...discipline, id: "c4ed7846-d610-4b96-b146-6dc58b19a27e",
  name: "Empty destination", shortCode: "OPS", displayOrder: 1, version: 5, stages: [] };
const dateImpact: ActivityCalendarImpact = { activityId: activity.id, disciplineId: discipline.id,
  stageId: stage.id, activityVersion: 3, workingDays: 2, savedCalendarVersion: 1,
  currentCalendarVersion: 2, currentStartDate: "2026-11-09", currentEndDate: "2026-11-10",
  proposedStartDate: "2026-11-09", proposedEndDate: "2026-11-11", impact: "date_change",
  skippedDates: [{ date: "2026-11-10", reasons: [{ kind: "national_holiday", code: "test" }] }],
  optionalDaysVerified: false, unverifiedOptionalYears: [2026] };

function json(value: unknown, status = 200) { return new Response(JSON.stringify(value), { status }); }
type EditorTree = { productId: string; disciplines: unknown[]; rootActivities?: unknown[] };
function setup(tree: EditorTree = { productId: product.id, disciplines: [discipline] },
  targets: unknown[] = []) {
  const dependenciesPath = `/api/workspaces/${workspace.id}/products/${product.id}/dependencies`;
  api.fetch.mockImplementation((path: string, options?: RequestInit) => Promise.resolve(path === dependenciesPath
    ? json({ graph: { productId: product.id, status: "vigente", cursor: { scheduleVersion: "1", historyWatermark: "1" }, edges: [] } })
    : path === dependenciesPath + "/preview" ? (() => {
      const input = JSON.parse(String(options?.body)) as { edit: { kind: string; entity: { kind: "activity" | "stage"; id: string };
        dates?: { start: string | null; end: string | null }; start?: string; duration?: number }; entityVersion: number };
      const edit = input.edit;
      const entity = { ...edit.entity, productId: product.id };
      const after = edit.kind === "edit_dates" ? edit.dates! : { start: edit.start!, end: "2026-11-11" };
      const planningAfter = edit.kind === "edit_working_plan"
        ? { mode: "working_days", duration: edit.duration, calendarVersion: 1 } : { mode: "manual" };
      const dateChange = { entity, source: "direct", before: { start: "2026-11-01", end: "2026-11-08" }, after,
        planningBefore: { mode: "manual" }, planningAfter,
        duration: edit.kind === "edit_working_plan" ? { source: "requested_working_days",
          workingDays: edit.duration, calendarVersion: 1 } : null };
      return json({ token: "synthetic-date-preview", preview: { status: "ready", dateChanges: [dateChange],
        affectedEntities: [], dependencyChange: null, calendar: { version: 1, unverifiedOptionalYears: [] },
        blockers: [], warnings: [], confirmation: { productId: product.id, scheduleVersion: "1",
          calendarVersion: 1, edit: { ...edit, entity },
          expectedEntityVersions: [{ entity, version: input.entityVersion }] } } });
    })() : path === dependenciesPath + "/confirm" ? json({ status: "applied", operationId: "synthetic-date-operation",
      scheduleVersion: "2" }) : path.endsWith("/hierarchy")
    ? json({ hierarchy: tree }) : path.endsWith("/targets")
      ? json({ targets }) : path.includes("/change-history")
        ? json({ events: [], nextCursor: null }) : path.endsWith("/calendar-impact")
          ? json({ calendarVersion: 0, impacts: [] }) : path.includes("/calendar?year=")
            ? json({ calendar: { version: 0, exceptions: [] } }) : path.includes("/deletion-preview")
              ? json({ fingerprint: "a".repeat(32), counts: { disciplines: 0, stages: 0, activities: 1 } })
              : json({ stageDefinitions: definitions })));
}
function mount(role: "admin" | "editor" | "viewer" = "admin", onSummaryRefresh?: () => Promise<void>) {
  const onAccessLost = vi.fn();
  render(<ScheduleEditor workspace={{ ...workspace, role }} product={product} userId={userId}
    onBack={vi.fn()} onAccessLost={onAccessLost} onSummaryRefresh={onSummaryRefresh} />);
  return onAccessLost;
}

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); setup(); });

function setupImpacts(impacts: ActivityCalendarImpact[], tree: EditorTree = workingTree) {
  setup(tree);
  const fallback = api.fetch.getMockImplementation()!;
  api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/calendar-impact")
    ? Promise.resolve(json({ calendarVersion: 2, impacts })) : fallback(path, options));
}

describe("dependency-aware schedule date edits", () => {
  it("cancels a reviewed date proposal without submitting a confirmation", async () => {
    setup();
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => fallback(path, options));
    mount();
    await clickNamedRowAction(activity.name, messages.editScheduleDates);
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"),
      { target: { value: "Synthetic cancellation reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar datas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar à edição de datas" }));
    expect(screen.getByLabelText("Início planejado")).toHaveValue("03/11/2026");
    expect(screen.getByLabelText("Justificativa da alteração")).toHaveValue("Synthetic cancellation reason");
    expect(screen.getByLabelText("Início planejado")).toHaveFocus();
    const discard = vi.spyOn(window, "confirm").mockReturnValueOnce(true);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    discard.mockRestore();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/dependencies/confirm"))).toBe(false);
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith(`/activities/${activity.id}/dates`))).toBe(false);
  });

  it("keeps a blocked Gantt edit unsaved and explains the derived stage dependency", async () => {
    const structureActivity = { ...activity, name: "Atividade de base" };
    const installationActivity = { ...activity, id: "installation-activity", stageId: "installation-stage",
      name: "Atividade sucessora", plannedStart: "2026-11-06", plannedEnd: "2026-11-08" };
    const structureStage = { ...stage, displayName: "Etapa de cálculo", plannedStart: null, plannedEnd: null,
      derivedStart: structureActivity.plannedStart, derivedEnd: structureActivity.plannedEnd,
      activities: [structureActivity] };
    const installationStage = { ...stage, id: "installation-stage", disciplineId: "installation-discipline",
      displayName: "Etapa de montagem", plannedStart: null, plannedEnd: null,
      derivedStart: installationActivity.plannedStart, derivedEnd: installationActivity.plannedEnd,
      activities: [installationActivity] };
    const schedule = { productId: product.id, disciplines: [
      { ...discipline, name: "Estrutura", shortCode: "EST", stages: [structureStage] },
      { ...discipline, id: "installation-discipline", name: "Instalações", shortCode: "INS",
        stages: [installationStage] }
    ] };
    const dependency = { id: "structure-installations",
      predecessor: { productId: product.id, kind: "stage" as const, id: structureStage.id },
      successor: { productId: product.id, kind: "stage" as const, id: installationStage.id } };
    const entities: DependencyEntity[] = [
      { productId: product.id, kind: "stage", id: structureStage.id, version: 1,
        dates: { start: null, end: null } },
      { productId: product.id, kind: "activity", id: structureActivity.id, stageId: structureStage.id,
        version: 1, dates: { start: structureActivity.plannedStart, end: structureActivity.plannedEnd },
        planning: { mode: "manual" } },
      { productId: product.id, kind: "stage", id: installationStage.id, version: 1,
        dates: { start: null, end: null } },
      { productId: product.id, kind: "activity", id: installationActivity.id, stageId: installationStage.id,
        version: 1, dates: { start: installationActivity.plannedStart, end: installationActivity.plannedEnd },
        planning: { mode: "manual" } }
    ];
    const snapshot: DependencySnapshot = { productId: product.id, scheduleVersion: "1", entities,
      dependencies: [dependency], calendar: { version: 1, exceptions: [] }, targets: [] };
    setup(schedule);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/dependencies")) return Promise.resolve(json({ graph: { productId: product.id,
        status: "vigente", cursor: { scheduleVersion: "1", historyWatermark: "1" }, edges: [dependency] } }));
      if (path.endsWith("/dependencies/preview") && options?.method === "POST") {
        const input = JSON.parse(String(options.body)) as { edit: Parameters<typeof previewScheduleDependencies>[1] };
        const edit = "entity" in input.edit
          ? { ...input.edit, entity: { ...input.edit.entity, productId: product.id } }
          : input.edit;
        return Promise.resolve(json({ preview: previewScheduleDependencies(snapshot, edit) }));
      }
      return fallback(path, options);
    });
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    const bar = await waitFor(() => {
      const result = container.querySelector<HTMLButtonElement>(
        `.workspace-chart-row[data-row-key="activity:${structureActivity.id}"] .timeline-bar`
      );
      expect(result).toBeInTheDocument();
      return result!;
    });
    await act(async () => {});
    const originalGeometry = { left: bar.style.left, width: bar.style.width };
    fireEvent.pointerDown(bar.querySelector(".timeline-bar__resize-end")!, { pointerId: 35, button: 0, clientX: 100 });
    fireEvent.pointerMove(window, { pointerId: 35, clientX: 112 });
    fireEvent.pointerUp(window, { pointerId: 35, clientX: 112 });
    expect(await screen.findByLabelText("Fim planejado")).toHaveValue("09/11/2026");
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), {
      target: { value: "Synthetic blocked derived-stage edit" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));

    const blockedMessage = await screen.findByRole("alert");
    expect(blockedMessage).toHaveTextContent("Atividade de base");
    expect(blockedMessage).toHaveTextContent("Estrutura (EST)");
    expect(blockedMessage).toHaveTextContent("Instalações (INS)");
    expect(blockedMessage).toHaveTextContent("derivadas das atividades");
    expect(blockedMessage).toHaveTextContent("nenhuma data foi salva");
    expect(bar.style.left).toBe(originalGeometry.left);
    expect(bar.style.width).toBe(originalGeometry.width);
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/dependencies/confirm"))).toBe(false);
    expect(api.fetch.mock.calls.some(([path]) => /\/activities\/[^/]+\/dates$/.test(String(path)))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Voltar à edição de datas" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(bar.style.left).toBe(originalGeometry.left);
    expect(bar.style.width).toBe(originalGeometry.width);
  });

  it("rejects an expired confirmation and reloads the schedule safely", async () => {
    setup();
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) =>
      path.endsWith("/dependencies/confirm") && options?.method === "POST"
        ? Promise.resolve(json({ code: "stale_preview" }, 409)) : fallback(path, options));
    mount();
    await clickNamedRowAction(activity.name, messages.editScheduleDates);
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"),
      { target: { value: "Synthetic expired preview reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar alterações de datas" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Este item foi alterado");
    expect(screen.queryByRole("heading", { name: "Prévia das alterações de datas" })).not.toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith(`/activities/${activity.id}/dates`))).toBe(false);
  });

  it("retries an unknown confirmation outcome with the same signed preview and reason", async () => {
    setup();
    const fallback = api.fetch.getMockImplementation()!;
    let attempts = 0;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/dependencies/confirm") && options?.method === "POST" && attempts++ === 0)
        return Promise.reject(new TypeError("connection interrupted"));
      return fallback(path, options);
    });
    mount();
    await clickNamedRowAction(activity.name, messages.editScheduleDates);
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"),
      { target: { value: "Synthetic retry preview reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    const confirmButton = screen.getByRole("button", { name: "Confirmar alterações de datas" });
    fireEvent.click(confirmButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível verificar o resultado");
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path, options]) =>
      String(path).endsWith("/dependencies/confirm") && options?.method === "POST")).toHaveLength(2));
    const bodies = api.fetch.mock.calls.filter(([path, options]) =>
      String(path).endsWith("/dependencies/confirm") && options?.method === "POST")
      .map(([, options]) => options?.body);
    expect(bodies[0]).toBe(bodies[1]);
    expect(await screen.findByText("Datas atualizadas e registradas no histórico.")).toBeInTheDocument();
  });

  it("previews a date edit and its cascade before sending the signed confirmation", async () => {
    const later = { ...secondActivity, plannedStart: "2026-11-10", plannedEnd: "2026-11-17" };
    const testTree = { productId: product.id, disciplines: [{ ...discipline,
      stages: [{ ...stage, activities: [activity, later] }] }] };
    const dependenciesPath = `/api/workspaces/${workspace.id}/products/${product.id}/dependencies`;
    const direct = { kind: "activity", id: activity.id };
    const successor = { kind: "activity", id: later.id };
    const preview = { token: "signed-preview", preview: { status: "ready", dependencyChange: null,
      dateChanges: [
        { entity: direct, source: "direct", before: { start: "2026-11-01", end: "2026-11-08" },
          after: { start: "2026-11-01", end: "2026-11-12" } },
        { entity: successor, source: "cascade", before: { start: "2026-11-10", end: "2026-11-17" },
          after: { start: "2026-11-13", end: "2026-11-20" } }
      ], affectedEntities: [], calendar: { version: 1, unverifiedOptionalYears: [] }, blockers: [], warnings: [],
      confirmation: { productId: product.id, scheduleVersion: "8", calendarVersion: 1,
        edit: { kind: "edit_dates", entity: direct, dates: { start: "2026-11-01", end: "2026-11-12" } },
        expectedEntityVersions: [{ entity: direct, version: 1 }, { entity: successor, version: 2 }] } } };
    let current = activity;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path === dependenciesPath && !options?.method) return Promise.resolve(json({ graph: { productId: product.id,
        status: "vigente", cursor: { scheduleVersion: "8", historyWatermark: "8" }, edges: [] } }));
      if (path === dependenciesPath + "/preview" && options?.method === "POST") return Promise.resolve(json(preview));
      if (path === dependenciesPath + "/confirm" && options?.method === "POST")
        return Promise.resolve(json({ status: "applied", operationId: "operation", scheduleVersion: "9" }));
      if (path.endsWith("/dates") && options?.method === "PATCH") {
        current = { ...current, plannedEnd: "2026-11-12", version: 2 };
        return Promise.resolve(json({ activity: current, changed: true }));
      }
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: { ...testTree,
        disciplines: [{ ...discipline, stages: [{ ...stage, derivedStart: current.plannedStart,
          derivedEnd: current.plannedEnd, activities: [current, later] }] }] } }));
      return Promise.resolve(path.endsWith("/targets") ? json({ targets: [] }) : path.endsWith("/calendar-impact")
        ? json({ calendarVersion: 1, impacts: [] }) : json({ stageDefinitions: definitions }));
    });

    mount();
    await clickNamedRowAction(activity.name, messages.editScheduleDates);
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "12/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"),
      { target: { value: "Synthetic schedule change reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));

    expect(await screen.findByText("Datas que serão alteradas")).toBeInTheDocument();
    const review = within(screen.getByRole("dialog"));
    const directList = within(review.getByRole("list", { name: "Alterações diretas" }));
    const cascade = within(review.getByRole("list", { name: "Alterações em cascata" }));
    expect(directList.getByText(/Synthetic activity/)).toBeInTheDocument();
    expect(cascade.getByText(/Second activity/)).toBeInTheDocument();
    expect(directList.getByText("Datas atuais")).toBeInTheDocument();
    expect(directList.getByText("Datas propostas")).toBeInTheDocument();
    expect(directList.getByText("01/11/2026 a 08/11/2026")).toBeInTheDocument();
    expect(directList.getByText("01/11/2026 a 12/11/2026")).toBeInTheDocument();
    expect(cascade.getByText("10/11/2026 a 17/11/2026")).toBeInTheDocument();
    expect(cascade.getByText("13/11/2026 a 20/11/2026")).toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path, options]) => path === dependenciesPath + "/preview" &&
      options?.method === "POST" && String(options.body).includes('"scheduleVersion":"8"'))).toBe(true);
    expect(api.fetch.mock.calls.some(([path, options]) => String(path).endsWith("/dates") && options?.method === "PATCH"))
      .toBe(false);
    expect(api.fetch.mock.calls.some(([path]) => path === dependenciesPath + "/confirm")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar alterações de datas" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(dependenciesPath + "/confirm",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ token: "signed-preview",
        justification: "Synthetic schedule change reason" }) })));
  });
});

describe("schedule editor", () => {
  it("requires a fresh server preview and reason, then reloads only after deletion succeeds", async () => {
    let resolveDeletion: ((response: Response) => void) | undefined;
    const summaryRefresh = vi.fn(async () => undefined);
    api.fetch.mockImplementation((path: string) => {
      if (path.endsWith("/hierarchy/deletions"))
        return new Promise<Response>((resolve) => { resolveDeletion = resolve; });
      if (path.includes("/deletion-preview")) return Promise.resolve(json({ fingerprint: "b".repeat(32),
        counts: { disciplines: 0, stages: 0, activities: 1 } }));
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: { productId: product.id, disciplines: [discipline] } }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/calendar-impact")) return Promise.resolve(json({ calendarVersion: 0, impacts: [] }));
      if (path.includes("/calendar?year=")) return Promise.resolve(json({ calendar: { version: 0, exceptions: [] } }));
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount("editor", summaryRefresh);
    await clickNamedRowAction(activity.name, "Excluir atividade: Synthetic activity");
    const dialog = await screen.findByRole("alertdialog", { name: "Confirmar exclusão do cronograma" });
    expect(within(dialog).getByText("Atividade: Synthetic activity")).toBeInTheDocument();
    expect(within(dialog).getByText(/0 disciplinas, 0 etapas e 1 atividade/)).toBeInTheDocument();
    expect(within(dialog).getByText(/histórico e a revisão R00 serão preservados/)).toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).includes("/deletion-preview?kind=activity"))).toBe(true);
    const submit = within(dialog).getByRole("button", { name: "Excluir do cronograma" });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Justificativa da exclusão"), { target: { value: "Curta" } });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Justificativa da exclusão"), {
      target: { value: "Remoção sintética para validar o fluxo" }
    });
    fireEvent.click(submit);
    await waitFor(() => expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/hierarchy/deletions"))).toBe(true));
    const deletionCall = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/deletions"))!;
    expect(JSON.parse(deletionCall[1]?.body as string)).toEqual({ kind: "activity",
      targetId: activity.id, fingerprint: "b".repeat(32), reason: "Remoção sintética para validar o fluxo" });
    expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy"))).toHaveLength(1);
    expect(summaryRefresh).not.toHaveBeenCalled();
    const impactReadsBeforeSuccess = api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact")).length;
    await act(async () => { resolveDeletion?.(json({ operationId: "synthetic-operation", counts: { disciplines: 0, stages: 0, activities: 1 } })); });
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy"))).toHaveLength(2));
    expect(summaryRefresh).toHaveBeenCalledOnce();
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact")).length)
      .toBe(impactReadsBeforeSuccess + 1));
  });

  it("hides deletion controls from viewers", async () => {
    mount("viewer");
    await screen.findByText("Synthetic activity");
    expect(screen.queryByRole("button", { name: /Excluir atividade/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mover atividade:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mover etapa:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mover disciplina:/ })).not.toBeInTheDocument();
  });

  it.each(["admin", "editor"] as const)("shows the activity move control to %s members", async (role) => {
    const { unmount } = render(<ScheduleEditor workspace={{ ...workspace, role }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    expect(screen.getByRole("button", { name: /Mover atividade: Synthetic activity/ })).toBeEnabled();
    unmount();
  });

  it("shows an insertion indicator and keeps the loaded order until the server confirms and refreshes", async () => {
    let currentTree: EditorTree = moveTree;
    let resolveMove: ((response: Response) => void) | undefined;
    api.fetch.mockImplementation((path: string) => path.endsWith("/hierarchy")
      ? Promise.resolve(json({ hierarchy: currentTree })) : path.endsWith("/targets")
        ? Promise.resolve(json({ targets: [] })) : path.endsWith("/hierarchy/moves")
          ? new Promise<Response>((resolve) => { resolveMove = resolve; })
          : path.endsWith("/calendar-impact") ? Promise.resolve(json({ calendarVersion: 0, impacts: [] }))
            : path.includes("/calendar?year=") ? Promise.resolve(json({ calendar: { version: 0, exceptions: [] } }))
              : Promise.resolve(json({ stageDefinitions: definitions })));
    render(<ScheduleEditor workspace={{ ...workspace, role: "editor" }} product={product} userId={userId}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    const secondRow = await screen.findByText("Second activity").then((name) => name.closest(".workspace-table-row")!);
    const firstRow = screen.getByText("Synthetic activity").closest(".workspace-table-row")!;
    const handle = screen.getByRole("button", { name: "Mover atividade: Second activity. Arraste para reordenar ou use o teclado para escolher o destino." });
    expect(handle).toHaveAttribute("draggable", "true");
    fireEvent.dragStart(handle, { dataTransfer: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
    fireEvent.dragOver(firstRow, { clientY: -1, dataTransfer: { dropEffect: "" } });
    expect(firstRow).toHaveClass("drop-before");
    expect(screen.getByText("Soltar antes de Synthetic activity.")).toBeInTheDocument();
    fireEvent.drop(firstRow, { clientY: -1, dataTransfer: { dropEffect: "" } });
    const moveDialog = await screen.findByRole("dialog", { name: "Mover atividade" });
    enterMoveReason(moveDialog);
    fireEvent.click(within(moveDialog).getByRole("button", { name: "Mover atividade" }));
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy/moves"))).toHaveLength(1));
    const call = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/moves"))!;
    expect(JSON.parse(call[1]?.body as string)).toEqual({ kind: "activity", targetId: secondActivity.id,
      reason: moveReason,
      expectedVersion: secondActivity.version, destinationDisciplineId: discipline.id, destinationStageId: stage.id,
      destinationIndex: 0, expectedSourceOrder: [activity.id, secondActivity.id],
      expectedDestinationOrder: [activity.id, secondActivity.id] });
    expect(document.querySelectorAll(".workspace-table-row.row-activity")[1]).toHaveAttribute("data-row-key", `activity:${activity.id}`);

    currentTree = { ...moveTree, disciplines: [{ ...moveTree.disciplines[0]!, stages: [
      { ...moveTree.disciplines[0]!.stages[0]!, activities: [
        { ...secondActivity, displayOrder: 0 }, { ...activity, displayOrder: 1 }
      ] }, emptyStage
    ] }] };
    await act(async () => { resolveMove?.(json({ changed: true, operationId: "synthetic-move", version: 3 })); });
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy"))).toHaveLength(2));
    await waitFor(() => expect(document.querySelectorAll(".workspace-table-row.row-activity")[1])
      .toHaveAttribute("data-row-key", `activity:${secondActivity.id}`));
    expect(Array.from(document.querySelectorAll(".workspace-table-row")).map((row) => row.getAttribute("data-row-key")))
      .toEqual(Array.from(document.querySelectorAll(".workspace-chart-row")).map((row) => row.getAttribute("data-row-key")));
    expect(secondRow).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent("Atividade movida. O cronograma foi atualizado.");
  });

  it("lets an editor use the keyboard move dialog to place an activity in an empty stage", async () => {
    setup(moveTree);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/hierarchy/moves")
      ? Promise.resolve(json({ changed: true, operationId: "synthetic-move", version: 4 })) : fallback(path, options));
    mount("editor");
    await screen.findByText("Synthetic activity");
    fireEvent.click(screen.getByRole("button", { name: "Mover atividade: Synthetic activity. Arraste para reordenar ou use o teclado para escolher o destino." }));
    const dialog = screen.getByRole("dialog", { name: "Mover atividade" });
    fireEvent.change(within(dialog).getByLabelText("Destino"), { target: { value: emptyStage.id } });
    fireEvent.change(within(dialog).getByLabelText("Posição"), { target: { value: "start" } });
    enterMoveReason(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover atividade" }));
    await waitFor(() => expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/hierarchy/moves"))).toBe(true));
    const call = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/moves"))!;
    expect(JSON.parse(call[1]?.body as string)).toEqual({ kind: "activity", targetId: activity.id,
      reason: moveReason,
      expectedVersion: activity.version, destinationDisciplineId: discipline.id, destinationStageId: emptyStage.id,
      destinationIndex: 0, expectedSourceOrder: [activity.id, secondActivity.id], expectedDestinationOrder: [] });
  });

  it("shows the empty product root as a drop target and moves an activity there", async () => {
    setup({ productId: product.id, disciplines: [discipline] });
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/hierarchy/moves")
      ? Promise.resolve(json({ changed: true, operationId: "synthetic-root-move", version: 2 })) : fallback(path, options));
    const { container } = render(<ScheduleEditor workspace={{ ...workspace, role: "editor" }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const handle = screen.getByRole("button", { name: /Mover atividade: Synthetic activity/ });
    const productRow = container.querySelector<HTMLElement>(".workspace-table-row.row-product")!;
    fireEvent.dragStart(handle, { dataTransfer: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
    fireEvent.dragOver(productRow, { clientY: 0, dataTransfer: { dropEffect: "" } });
    expect(productRow).toHaveClass("drop-append");
    expect(within(productRow).getByText("Solte aqui para colocar em Atividades de Produto")).toBeInTheDocument();
    expect(screen.getByText("Soltar no fim de Atividades de Produto.")).toBeInTheDocument();
    fireEvent.drop(productRow, { clientY: 0, dataTransfer: { dropEffect: "" } });
    const dialog = await screen.findByRole("dialog", { name: "Mover atividade" });
    enterMoveReason(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover atividade" }));
    await waitFor(() => expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/hierarchy/moves"))).toBe(true));
    const call = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/moves"))!;
    expect(JSON.parse(call[1]?.body as string)).toEqual({ kind: "activity", targetId: activity.id,
      reason: moveReason,
      expectedVersion: activity.version, destinationDisciplineId: null, destinationStageId: null,
      destinationIndex: 0, expectedSourceOrder: [activity.id], expectedDestinationOrder: [] });
  });

  it("rejects a drop on a discipline and prevents duplicate submissions while a move is pending", async () => {
    setup(moveTree);
    let resolveMove: ((response: Response) => void) | undefined;
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/hierarchy/moves")
      ? new Promise<Response>((resolve) => { resolveMove = resolve; }) : fallback(path, options));
    const { container } = render(<ScheduleEditor workspace={{ ...workspace, role: "editor" }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    fireEvent.dragStart(screen.getByRole("button", { name: /Mover atividade: Second activity/ }),
      { dataTransfer: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
    const disciplineRow = container.querySelector<HTMLElement>(".workspace-table-row.row-discipline")!;
    fireEvent.drop(disciplineRow, { dataTransfer: { dropEffect: "" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Escolha uma atividade e um destino válidos.");
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/hierarchy/moves"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Mover atividade: Second activity/ }));
    const dialog = screen.getByRole("dialog", { name: "Mover atividade" });
    const form = dialog.querySelector("form")!;
    enterMoveReason(dialog);
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy/moves"))).toHaveLength(1));
    expect(within(dialog).getByRole("button", { name: "Movendo atividade…" })).toBeDisabled();
    await act(async () => { resolveMove?.(json({ changed: false, version: 2 })); });
    expect(await screen.findByRole("status")).toHaveTextContent("A atividade já está nessa posição.");
    expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy/moves"))).toHaveLength(1);
  });

  it("maps stale and denied moves to accessible feedback without optimistic changes", async () => {
    let moveStatus = 409;
    api.fetch.mockImplementation((path: string) => path.endsWith("/hierarchy/moves")
      ? Promise.resolve(json({ error: "move failed" }, moveStatus))
      : path.endsWith("/hierarchy") ? Promise.resolve(json({ hierarchy: moveTree }))
        : path.endsWith("/targets") ? Promise.resolve(json({ targets: [] }))
          : path.endsWith("/calendar-impact") ? Promise.resolve(json({ calendarVersion: 0, impacts: [] }))
            : path.includes("/calendar?year=") ? Promise.resolve(json({ calendar: { version: 0, exceptions: [] } }))
              : Promise.resolve(json({ stageDefinitions: definitions })));
    const onAccessLost = mount("editor");
    await screen.findByText("Synthetic activity");
    const handle = screen.getByRole("button", { name: /Mover atividade: Synthetic activity/ });
    fireEvent.click(handle);
    const dialog = screen.getByRole("dialog", { name: "Mover atividade" });
    enterMoveReason(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover atividade" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A ordem do cronograma mudou. Atualize os dados e tente novamente.");
    expect(screen.getByRole("button", { name: "Synthetic activity" }).closest(".workspace-table-row")).toBeInTheDocument();
    moveStatus = 403;
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover atividade" }));
    await waitFor(() => expect(onAccessLost).toHaveBeenCalled());
    expect(await screen.findByRole("alert")).toHaveTextContent("Você não tem permissão para mover esta atividade.");
  });

  it("reorders stages within their discipline using the stage version and full sibling order", async () => {
    setup(moveTree);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/hierarchy/moves")
      ? Promise.resolve(json({ changed: true, operationId: "synthetic-stage-reorder", version: 4 })) : fallback(path, options));
    const { container } = render(<ScheduleEditor workspace={{ ...workspace, role: "editor" }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const firstRow = container.querySelector<HTMLElement>(`[data-row-key="stage:${stage.id}"]`)!;
    const secondRow = container.querySelector<HTMLElement>(`[data-row-key="stage:${emptyStage.id}"]`)!;
    fireEvent.dragStart(within(secondRow).getByRole("button", { name: /Mover etapa: Empty stage/ }),
      { dataTransfer: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
    fireEvent.dragOver(firstRow, { clientY: -1, dataTransfer: { dropEffect: "" } });
    expect(firstRow).toHaveClass("drop-before");
    fireEvent.drop(firstRow, { clientY: -1, dataTransfer: { dropEffect: "" } });
    const dialog = await screen.findByRole("dialog", { name: "Mover etapa" });
    enterMoveReason(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover etapa" }));
    await waitFor(() => expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/hierarchy/moves"))).toBe(true));
    const moveCall = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/moves"))!;
    expect(JSON.parse(moveCall[1]?.body as string)).toEqual({ kind: "stage", targetId: emptyStage.id,
      reason: moveReason,
      expectedVersion: emptyStage.version, destinationDisciplineId: discipline.id, destinationStageId: null,
      destinationIndex: 0, expectedSourceOrder: [stage.id, emptyStage.id],
      expectedDestinationOrder: [stage.id, emptyStage.id] });
    expect(Array.from(container.querySelectorAll(".workspace-table-row.row-stage")).map((row) => row.getAttribute("data-row-key")))
      .toEqual([`stage:${stage.id}`, `stage:${emptyStage.id}`]);
  });

  it("moves a stage with descendants to an empty discipline only after confirmation", async () => {
    const preservedActivity = { ...activity, colorOverride: "#AA5577" };
    let currentTree: EditorTree = { productId: product.id, disciplines: [
      { ...discipline, stages: [{ ...stage, activities: [preservedActivity] }, emptyStage] }, destinationDiscipline
    ] };
    let resolveMove: ((response: Response) => void) | undefined;
    api.fetch.mockImplementation((path: string) => path.endsWith("/hierarchy")
      ? Promise.resolve(json({ hierarchy: currentTree })) : path.endsWith("/hierarchy/moves")
        ? new Promise<Response>((resolve) => { resolveMove = resolve; }) : path.endsWith("/targets")
          ? Promise.resolve(json({ targets: [] })) : path.endsWith("/calendar-impact")
            ? Promise.resolve(json({ calendarVersion: 0, impacts: [] })) : path.includes("/calendar?year=")
              ? Promise.resolve(json({ calendar: { version: 0, exceptions: [] } }))
              : Promise.resolve(json({ stageDefinitions: definitions })));
    const { container } = render(<ScheduleEditor workspace={{ ...workspace, role: "editor" }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const sourceRow = container.querySelector<HTMLElement>(`[data-row-key="stage:${stage.id}"]`)!;
    const destinationRow = container.querySelector<HTMLElement>(`[data-row-key="discipline:${destinationDiscipline.id}"]`)!;
    const handle = within(sourceRow).getByRole("button", { name: /Mover etapa: Synthetic stage/ });
    fireEvent.dragStart(handle, { dataTransfer: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
    fireEvent.dragOver(destinationRow, { clientY: 0, dataTransfer: { dropEffect: "" } });
    expect(destinationRow).toHaveClass("drop-append");
    expect(within(destinationRow).getByText("Solte aqui para mover a etapa para esta disciplina")).toBeInTheDocument();
    fireEvent.drop(destinationRow, { clientY: 0, dataTransfer: { dropEffect: "" } });
    const moveDialog = await screen.findByRole("dialog", { name: "Mover etapa" });
    enterMoveReason(moveDialog);
    fireEvent.click(within(moveDialog).getByRole("button", { name: "Mover etapa" }));
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy/moves"))).toHaveLength(1));
    const moveCall = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/moves"))!;
    expect(JSON.parse(moveCall[1]?.body as string)).toEqual({ kind: "stage", targetId: stage.id,
      reason: moveReason,
      expectedVersion: stage.version, destinationDisciplineId: destinationDiscipline.id, destinationStageId: null,
      destinationIndex: 0, expectedSourceOrder: [stage.id, emptyStage.id], expectedDestinationOrder: [] });
    expect(container.querySelector(`[data-row-key="stage:${stage.id}"]`)).toBeInTheDocument();
    expect(container.querySelector(`[data-row-key="activity:${activity.id}"]`)).toBeInTheDocument();
    expect(Array.from(container.querySelectorAll(".workspace-table-row")).map((row) => row.getAttribute("data-row-key")))
      .toEqual(Array.from(container.querySelectorAll(".workspace-chart-row")).map((row) => row.getAttribute("data-row-key")));

    currentTree = { productId: product.id, disciplines: [
      { ...discipline, stages: [emptyStage] },
      { ...destinationDiscipline, stages: [{ ...stage, disciplineId: destinationDiscipline.id, activities: [preservedActivity] }] }
    ] };
    await act(async () => { resolveMove?.(json({ changed: true, operationId: "synthetic-stage-move", version: 3 })); });
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy"))).toHaveLength(2));
    expect(container.querySelector(`[data-row-key="activity:${activity.id}"]`)).toBeInTheDocument();
    expect(container.querySelector(`.workspace-chart-row[data-row-key="activity:${activity.id}"] .timeline-bar`))
      .toHaveStyle({ backgroundColor: "rgb(170, 85, 119)" });
    expect(Array.from(container.querySelectorAll(".workspace-table-row")).map((row) => row.getAttribute("data-row-key")))
      .toEqual(Array.from(container.querySelectorAll(".workspace-chart-row")).map((row) => row.getAttribute("data-row-key")));
  });

  it("supports keyboard stage moves and discipline reordering with versioned order metadata", async () => {
    const tree = { productId: product.id, disciplines: [
      { ...discipline, stages: [{ ...stage, activities: [activity, secondActivity] }, emptyStage] }, destinationDiscipline
    ] };
    setup(tree);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/hierarchy/moves")
      ? Promise.resolve(json({ changed: true, operationId: "synthetic-move", version: 4 })) : fallback(path, options));
    mount("admin");
    await screen.findByText("Synthetic activity");
    fireEvent.click(screen.getByRole("button", { name: /Mover etapa: Empty stage/ }));
    const stageDialog = screen.getByRole("dialog", { name: "Mover etapa" });
    fireEvent.change(within(stageDialog).getByLabelText("Disciplina de destino"), { target: { value: destinationDiscipline.id } });
    fireEvent.change(within(stageDialog).getByLabelText("Posição"), { target: { value: "start" } });
    enterMoveReason(stageDialog);
    fireEvent.click(within(stageDialog).getByRole("button", { name: "Mover etapa" }));
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy/moves"))).toHaveLength(1));
    const stageMove = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/moves"))!;
    expect(JSON.parse(stageMove[1]?.body as string)).toEqual({ kind: "stage", targetId: emptyStage.id,
      reason: moveReason,
      expectedVersion: emptyStage.version, destinationDisciplineId: destinationDiscipline.id, destinationStageId: null,
      destinationIndex: 0, expectedSourceOrder: [stage.id, emptyStage.id], expectedDestinationOrder: [] });

    fireEvent.click(screen.getByRole("button", { name: /Mover disciplina: Synthetic discipline/ }));
    const disciplineDialog = screen.getByRole("dialog", { name: "Mover disciplina" });
    fireEvent.change(within(disciplineDialog).getByLabelText("Posição"), { target: { value: "end" } });
    enterMoveReason(disciplineDialog);
    fireEvent.click(within(disciplineDialog).getByRole("button", { name: "Mover disciplina" }));
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy/moves"))).toHaveLength(2));
    const disciplineMove = api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy/moves"))[1]!;
    expect(JSON.parse(disciplineMove[1]?.body as string)).toEqual({ kind: "discipline", targetId: discipline.id,
      reason: moveReason,
      expectedVersion: discipline.version, destinationDisciplineId: null, destinationStageId: null,
      destinationIndex: 1, expectedSourceOrder: [discipline.id, destinationDiscipline.id],
      expectedDestinationOrder: [discipline.id, destinationDiscipline.id] });
  });

  it("shows discipline insertion and requests the new product order", async () => {
    setup({ productId: product.id, disciplines: [discipline, destinationDiscipline] });
    const { container } = render(<ScheduleEditor workspace={{ ...workspace, role: "editor" }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const draggedRow = container.querySelector<HTMLElement>(`[data-row-key="discipline:${destinationDiscipline.id}"]`)!;
    const targetRow = container.querySelector<HTMLElement>(`[data-row-key="discipline:${discipline.id}"]`)!;
    fireEvent.dragStart(within(draggedRow).getByRole("button", { name: /Mover disciplina: Empty destination/ }),
      { dataTransfer: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
    fireEvent.dragOver(targetRow, { clientY: -1, dataTransfer: { dropEffect: "" } });
    expect(targetRow).toHaveClass("drop-before");
    expect(screen.getByText("Soltar disciplina antes de Synthetic discipline.")).toBeInTheDocument();
    fireEvent.drop(targetRow, { clientY: -1, dataTransfer: { dropEffect: "" } });
    const dialog = await screen.findByRole("dialog", { name: "Mover disciplina" });
    enterMoveReason(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover disciplina" }));
    await waitFor(() => expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/hierarchy/moves"))).toBe(true));
    const moveCall = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/hierarchy/moves"))!;
    expect(JSON.parse(moveCall[1]?.body as string)).toEqual({ kind: "discipline", targetId: destinationDiscipline.id,
      reason: moveReason,
      expectedVersion: destinationDiscipline.version, destinationDisciplineId: null, destinationStageId: null,
      destinationIndex: 0, expectedSourceOrder: [discipline.id, destinationDiscipline.id],
      expectedDestinationOrder: [discipline.id, destinationDiscipline.id] });
  });

  it("shows structural stale conflicts without changing the loaded order", async () => {
    const tree = { productId: product.id, disciplines: [discipline, destinationDiscipline] };
    api.fetch.mockImplementation((path: string) => path.endsWith("/hierarchy/moves")
      ? Promise.resolve(json({ error: "stale" }, 409)) : path.endsWith("/hierarchy")
        ? Promise.resolve(json({ hierarchy: tree })) : path.endsWith("/targets")
          ? Promise.resolve(json({ targets: [] })) : path.endsWith("/calendar-impact")
            ? Promise.resolve(json({ calendarVersion: 0, impacts: [] })) : path.includes("/calendar?year=")
              ? Promise.resolve(json({ calendar: { version: 0, exceptions: [] } }))
              : Promise.resolve(json({ stageDefinitions: definitions })));
    const { container } = render(<ScheduleEditor workspace={{ ...workspace, role: "editor" }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const before = Array.from(container.querySelectorAll(".workspace-table-row.row-discipline"))
      .map((row) => row.getAttribute("data-row-key"));
    fireEvent.click(screen.getByRole("button", { name: /Mover disciplina: Synthetic discipline/ }));
    const dialog = screen.getByRole("dialog", { name: "Mover disciplina" });
    enterMoveReason(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover disciplina" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A ordem do cronograma mudou. Atualize os dados e tente novamente.");
    expect(Array.from(container.querySelectorAll(".workspace-table-row.row-discipline"))
      .map((row) => row.getAttribute("data-row-key"))).toEqual(before);
  });

  it("blocks a stale deletion fingerprint and fetches a new preview before allowing retry", async () => {
    let previewCount = 0;
    const summaryRefresh = vi.fn(async () => undefined);
    api.fetch.mockImplementation((path: string) => {
      if (path.endsWith("/hierarchy/deletions")) return Promise.resolve(json({ error: "stale" }, 409));
      if (path.includes("/deletion-preview")) return Promise.resolve(json({ fingerprint: (++previewCount).toString(16).padStart(32, "0"),
        counts: { disciplines: 0, stages: 0, activities: 1 } }));
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: { productId: product.id, disciplines: [discipline] } }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/calendar-impact")) return Promise.resolve(json({ calendarVersion: 0, impacts: [] }));
      if (path.includes("/calendar?year=")) return Promise.resolve(json({ calendar: { version: 0, exceptions: [] } }));
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount("editor", summaryRefresh);
    await clickNamedRowAction(activity.name, "Excluir atividade: Synthetic activity");
    const dialog = await screen.findByRole("alertdialog", { name: "Confirmar exclusão do cronograma" });
    fireEvent.change(within(dialog).getByLabelText("Justificativa da exclusão"), {
      target: { value: "Remoção sintética com prévia desatualizada" }
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir do cronograma" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/A estrutura mudou desde a prévia/);
    expect(within(dialog).getByRole("button", { name: "Excluir do cronograma" })).toBeDisabled();
    expect(summaryRefresh).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Atualizar prévia" }));
    await waitFor(() => expect(previewCount).toBe(2));
    expect(within(dialog).queryByText(/A estrutura mudou desde a prévia/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Excluir do cronograma" })).toBeEnabled();
  });

  it("lets editors select date changes, excludes version-only rows, and submits only IDs and versions after confirmation", async () => {
    const second = { ...workingActivity, id: "02eb3d51-f256-4b9a-b939-a44ec2149906", name: "Second activity" };
    const versionOnly = { ...workingActivity, id: "4c3c7b16-9ff4-41f7-8835-11b2b26966dd", name: "Version-only activity" };
    const tree = { productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage,
      activities: [workingActivity, second, versionOnly] }] }] };
    setupImpacts([dateImpact, { ...dateImpact, activityId: second.id },
      { ...dateImpact, activityId: versionOnly.id, impact: "version_only",
        proposedEndDate: dateImpact.currentEndDate }], tree);
    mount("editor");
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog", { name: "Prévia de impactos do calendário" });
    expect(within(panel).getByText("0 de 2 selecionadas")).toBeInTheDocument();
    expect(within(panel).getAllByText(/pontos facultativos não está verificada/)).toHaveLength(3);
    expect(within(panel).getByText("Para consultar ou reverter uma reprogramação, abra o histórico de reprogramações.")).toBeInTheDocument();
    expect(within(panel).getByText("Version-only activity").closest("li")?.querySelector("input")).toBeNull();
    const apply = within(panel).getByRole("button", { name: "Reprogramar selecionadas" });
    expect(apply).toBeDisabled();
    fireEvent.click(within(panel).getByRole("checkbox", { name: "Synthetic activity" }));
    expect(within(panel).getByText("1 de 2 selecionadas")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("checkbox", { name: "Selecionar todas" }));
    expect(within(panel).getByText("2 de 2 selecionadas")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("checkbox", { name: "Second activity" }));
    expect(within(panel).getByText("1 de 2 selecionadas")).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText(/Justificativa da alteração/),
      { target: { value: "Ajuste sintético do calendário" } });
    fireEvent.click(apply);
    const dialog = screen.getByRole("alertdialog", { name: "Confirmar reprogramação" });
    expect(within(dialog).getByText(/Reprogramar 1 atividade selecionada/)).toBeInTheDocument();
    expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact/apply"))).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact/apply"))).toHaveLength(0);
    fireEvent.click(apply);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar reprogramação" }));
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact/apply"))).toHaveLength(1));
    const call = api.fetch.mock.calls.find(([path]) => String(path).endsWith("/calendar-impact/apply"))!;
    expect(call[1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(call[1].body as string)).toEqual({ calendarVersion: 2,
      reason: "Ajuste sintético do calendário", selections: [{ activityId: activity.id, version: 3 }] });
  });

  it("keeps impact review read-only for viewers", async () => {
    setupImpacts([dateImpact]);
    mount("viewer");
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog");
    expect(within(panel).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Reprogramar selecionadas" })).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Agora não" })).toBeInTheDocument();
  });

  it("renders impact activities as full-width labels with a separate checkbox column", async () => {
    const second = { ...workingActivity, id: "02eb3d51-f256-4b9a-b939-a44ec2149906", name: "Second synthetic activity" };
    const versionOnly = { ...workingActivity, id: "4c3c7b16-9ff4-41f7-8835-11b2b26966dd", name: "Version-only activity" };
    const tree = { productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage,
      activities: [workingActivity, second, versionOnly] }] }] };
    setupImpacts([dateImpact, { ...dateImpact, activityId: second.id },
      { ...dateImpact, activityId: versionOnly.id, impact: "version_only",
        proposedStartDate: dateImpact.currentStartDate, proposedEndDate: dateImpact.currentEndDate }], tree);
    mount("editor");
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog", { name: "Prévia de impactos do calendário" });
    const listRegion = within(panel).getByRole("region");
    const rows = panel.querySelectorAll(".calendar-impact-list > li");
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const label = row.querySelector("h4 label.calendar-impact-activity");
      expect(label).toBeInTheDocument();
      const checkbox = label?.querySelector("input[type=checkbox]");
      const title = label?.querySelector(".calendar-impact-activity__name");
      expect(checkbox).toBeInTheDocument();
      expect(title).toBeInTheDocument();
      expect(label?.children).toHaveLength(2);
      expect(label?.children[0]).toBe(checkbox);
      expect(checkbox?.nextElementSibling).toBe(title);
      const dates = row.querySelector<HTMLTableElement>(".calendar-impact-dates")!;
      expect(within(dates).getByRole("columnheader", { name: "Atual" })).toBeInTheDocument();
      expect(within(dates).getByRole("columnheader", { name: "Proposto" })).toBeInTheDocument();
      expect(within(dates).getByRole("row", { name: "Fim 10/11/2026 11/11/2026" })).toBeInTheDocument();
      expect(dates.querySelector(".calendar-impact-dates__changed")).toHaveTextContent("11/11/2026");
      expect(row.querySelector(".calendar-impact-meta")).toBeInTheDocument();
      expect(row.querySelector(".calendar-impact-meta")).toHaveTextContent("Versão do calendário: 1 → 2");
      expect(row.querySelector(".calendar-impact-warning")).toHaveTextContent("2026");
    }
    expect(listRegion).toHaveAttribute("tabindex", "0");
    const selection = panel.querySelector(".calendar-impact-selection");
    expect(selection?.children).toHaveLength(2);
    expect(selection?.querySelector("label")).toHaveTextContent("Selecionar todas");
    expect(selection?.querySelector("label input + span")).toBeInTheDocument();
    expect(selection?.querySelector(".calendar-impact-selection__count")).toHaveTextContent("0 de 2 selecionadas");
    const versionOnlySection = panel.querySelector(".calendar-impact-version-only");
    expect(versionOnlySection).toBeInTheDocument();
    expect(versionOnlySection).not.toHaveAttribute("open");
    expect(versionOnlySection?.querySelector("summary")).toHaveTextContent(/1\)/);
    expect(versionOnlySection?.querySelector("li input[type=checkbox]")).toBeNull();
    expect(panel.querySelectorAll(".calendar-impact-version-only__list > li")).toHaveLength(1);
    const footer = panel.querySelector(".calendar-impact-panel__footer");
    expect(footer?.querySelector("textarea#calendar-impact-reason")).toBeInTheDocument();
    expect(footer?.querySelector("button")).toHaveTextContent("Reprogramar selecionadas");
  });

  it("waits for server success before refreshing dates and blocks duplicate submissions", async () => {
    setupImpacts([dateImpact]);
    const fallback = api.fetch.getMockImplementation()!;
    let resolveApply!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { resolveApply = resolve; });
    let changed = false;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/calendar-impact/apply")) return pending;
      if (path.endsWith("/hierarchy") && changed) return Promise.resolve(json({ hierarchy: {
        productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage,
          activities: [{ ...workingActivity, plannedEnd: "2026-11-11", version: 4,
            planningCalendarVersion: 2 }] }] }] } }));
      if (path.endsWith("/calendar-impact") && changed) return Promise.resolve(json({ calendarVersion: 2, impacts: [] }));
      return fallback(path, options);
    });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog");
    fireEvent.click(within(panel).getByRole("checkbox", { name: "Synthetic activity" }));
    fireEvent.change(within(panel).getByLabelText(/Justificativa da alteração/),
      { target: { value: "Ajuste sintético do calendário" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Reprogramar selecionadas" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar reprogramação" }));
    expect(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reprogramando…" })).toBeDisabled();
    expect(within(panel).getByRole("row", { name: "Fim 10/11/2026 11/11/2026" })).toBeInTheDocument();
    expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact/apply"))).toHaveLength(1);
    changed = true;
    resolveApply(json({ changedCount: 1, operationId: "synthetic" }));
    expect(await screen.findByText("1 atividade reprogramada com registro de auditoria.")).toBeInTheDocument();
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy")).length)
      .toBeGreaterThan(1));
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact")).length)
      .toBeGreaterThan(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("invalidates stale proposals and reports authorization loss", async () => {
    setupImpacts([dateImpact]);
    const fallback = api.fetch.getMockImplementation()!;
    let applyStatus = 409;
    api.fetch.mockImplementation((path: string, options?: RequestInit) =>
      path.endsWith("/calendar-impact/apply") ? Promise.resolve(json({}, applyStatus)) : fallback(path, options));
    const onAccessLost = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog");
    fireEvent.click(within(panel).getByRole("checkbox", { name: "Synthetic activity" }));
    fireEvent.change(within(panel).getByLabelText(/Justificativa da alteração/),
      { target: { value: "Ajuste sintético do calendário" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Reprogramar selecionadas" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar reprogramação" }));
    expect(await within(panel).findByText("O calendário ou uma atividade mudou. Atualize a prévia antes de tentar novamente.")).toBeInTheDocument();
    expect(within(panel).queryByRole("checkbox")).not.toBeInTheDocument();
    applyStatus = 403;
    fireEvent.click(within(panel).getByRole("button", { name: "Atualizar prévia" }));
    fireEvent.click(await within(panel).findByRole("checkbox", { name: "Synthetic activity" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Reprogramar selecionadas" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar reprogramação" }));
    await waitFor(() => expect(onAccessLost).toHaveBeenCalledTimes(1));
  });

  it("keeps the preview and selection available after a temporary apply failure", async () => {
    setupImpacts([dateImpact]);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) =>
      path.endsWith("/calendar-impact/apply") ? Promise.reject(new Error("network unavailable"))
        : fallback(path, options));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog");
    fireEvent.click(within(panel).getByRole("checkbox", { name: "Synthetic activity" }));
    fireEvent.change(within(panel).getByLabelText(/Justificativa da alteração/),
      { target: { value: "Ajuste sintético do calendário" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Reprogramar selecionadas" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar reprogramação" }));
    expect(await within(panel).findByText("Não foi possível reprogramar as atividades. Tente novamente.")).toBeInTheDocument();
    expect(within(panel).getByRole("checkbox", { name: "Synthetic activity" })).toBeChecked();
    expect(within(panel).getByRole("row", { name: "Fim 10/11/2026 11/11/2026" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/hierarchy"))).toHaveLength(1);
  });
  it("reviews date and version impacts without writing or overlaying manual activities", async () => {
    const manual = { ...activity, id: "4c3c7b16-9ff4-41f7-8835-11b2b26966dd", name: "Manual activity" };
    const second = { ...workingActivity, id: "02eb3d51-f256-4b9a-b939-a44ec2149906",
      name: "Version-only activity" };
    const tree = { productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage,
      activities: [workingActivity, second, manual] }] }] };
    setupImpacts([dateImpact, { ...dateImpact, activityId: second.id, impact: "version_only",
      proposedEndDate: dateImpact.currentEndDate, optionalDaysVerified: true,
      unverifiedOptionalYears: [] }], tree);
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    expect(await screen.findByText("1 atividade com alteração de data proposta")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("pontos facultativos não está verificada para 2026");
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog", { name: "Prévia de impactos do calendário" });
    expect(within(panel).getByText("Synthetic activity")).toBeInTheDocument();
    expect(within(panel).getByText("Version-only activity")).toBeInTheDocument();
    expect(within(panel).queryByText("Manual activity")).not.toBeInTheDocument();
    expect(within(panel).getByRole("row", { name: "Fim 10/11/2026 11/11/2026" })).toBeInTheDocument();
    fireEvent.click(panel.querySelector("summary")!);
    expect(within(panel).getByRole("row", { name: "Fim 10/11/2026 10/11/2026" })).toBeInTheDocument();
    expect(within(panel).getByText("Versão mudou; datas mantidas")).toBeInTheDocument();
    expect(within(panel).getByText(/não está verificada para 2026/)).toBeInTheDocument();
    expect(container.querySelectorAll(".timeline-proposed-bar")).toHaveLength(1);
    expect(container.querySelector(".timeline-proposed-bar")).toHaveAttribute("data-activity-id", activity.id);
    expect(api.fetch).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: expect.stringMatching(/POST|PATCH|PUT|DELETE/) }));
    fireEvent.click(within(panel).getByRole("button", { name: "Agora não" }));
    expect(screen.queryByRole("dialog", { name: "Prévia de impactos do calendário" })).not.toBeInTheDocument();
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revisar impactos" })).toBeInTheDocument();
  });

  it("suppresses the impact notice for version-only changes while surfacing coverage warnings", async () => {
    const versionOnly = { ...dateImpact, impact: "version_only" as const,
      proposedStartDate: dateImpact.currentStartDate, proposedEndDate: dateImpact.currentEndDate,
      optionalDaysVerified: false, unverifiedOptionalYears: [2027] };
    setupImpacts([versionOnly]);
    render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await waitFor(() => expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/calendar-impact"))).toBe(true));
    expect(await screen.findByText(/pontos facultativos não está verificada para 2027/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revisar impactos" })).not.toBeInTheDocument();
    expect(screen.queryByText(/atividade com alteração de data proposta/)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Prévia de impactos do calendário" })).not.toBeInTheDocument();
    expect(api.fetch).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      method: expect.stringMatching(/POST|PATCH|PUT|DELETE/)
    }));
  });

  it("counts actual proposed date changes in the review notification", async () => {
    setupImpacts([dateImpact]);
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    expect(await screen.findByText("1 atividade com alteração de data proposta")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revisar impactos" })).toBeInTheDocument();
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revisar impactos" }));
    expect(container.querySelector(".timeline-proposed-bar")).toBeInTheDocument();
  });

  it("closes an open review when refreshed results are version-only", async () => {
    let impacts: ActivityCalendarImpact[] = [dateImpact];
    setup(workingTree);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/calendar-impact")
      ? Promise.resolve(json({ calendarVersion: 2, impacts })) : fallback(path, options));
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    impacts = [{ ...dateImpact, impact: "version_only", proposedStartDate: dateImpact.currentStartDate,
      proposedEndDate: dateImpact.currentEndDate, optionalDaysVerified: true, unverifiedOptionalYears: [] }];
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Atualizar prévia" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Revisar impactos" })).not.toBeInTheDocument());
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a retryable error and suppresses stale overlays on a failed refresh", async () => {
    setupImpacts([dateImpact]);
    const fallback = api.fetch.getMockImplementation()!;
    let fail = false;
    api.fetch.mockImplementation((path: string, options?: RequestInit) =>
      path.endsWith("/calendar-impact") && fail ? Promise.resolve(json({}, 503)) : fallback(path, options));
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    fail = true;
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Atualizar prévia" }));
    expect(await screen.findAllByText("Não foi possível carregar os impactos do calendário. Tente novamente.")).toHaveLength(2);
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    fail = false;
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Atualizar prévia" }));
    await waitFor(() => expect(container.querySelector(".timeline-proposed-bar")).toBeInTheDocument());
  });

  it("withholds mismatched activity proposals and requests fresh schedule data", async () => {
    setupImpacts([{ ...dateImpact, activityVersion: 2 }]);
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    expect(await screen.findByText("O cronograma mudou desde o cálculo da prévia. Atualize os dados para revisar os impactos.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revisar impactos" })).not.toBeInTheDocument();
    expect(container.querySelector(".timeline-proposed-bar")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Atualizar dados" })[0]);
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path]) => String(path).endsWith("/calendar-impact")).length)
      .toBeGreaterThan(1));
  });

  it("uses a compact product breadcrumb and keeps schedule actions in the workspace toolbar", async () => {
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    expect(screen.getByRole("heading", { name: "Synthetic product", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar aos produtos" })).toHaveTextContent("Produtos");
    const toolbar = container.querySelector<HTMLElement>(".workspace-controls")!;
    expect(within(toolbar).getByRole("button", { name: "Adicionar disciplina" }) as HTMLElement).toBeInTheDocument();
    for (const name of ["Imprimir cronograma", "Atualizar dados"]) {
      const action = within(toolbar).getByRole("button", { name });
      expect(action).toHaveAttribute("title", name);
      expect(action).toHaveTextContent(/^$/);
    }
    expect(within(toolbar).getByRole("group", { name: "Escala" }).querySelectorAll("button")).toHaveLength(3);
    expect(container.querySelector(".schedule-editor > .schedule-toolbar")).not.toBeInTheDocument();
  });

  it("shares visible row order, selection, and expansion between the table and Gantt", async () => {
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const keys = (selector: string) => [...container.querySelectorAll<HTMLElement>(selector)]
      .map((element) => element.dataset.rowKey);
    expect(keys(".workspace-table-row")).toEqual(keys(".workspace-chart-row"));
    fireEvent.click(screen.getByRole("button", { name: "Synthetic activity" }));
    expect(container.querySelectorAll(".selected[data-row-key='activity:cd960302-0b68-4621-95ed-7d4f57f8eedc']")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Expandir ou recolher Synthetic discipline" }));
    expect(keys(".workspace-table-row")).toEqual(keys(".workspace-chart-row"));
    expect(keys(".workspace-table-row")).toHaveLength(2);
  });

  it("positions target markers, changes zoom, and resizes the split by keyboard", async () => {
    setup(undefined, [{ id: "target", name: "Synthetic target", targetDate: "2026-11-05",
      operationalDate: null, displayOrder: 0 }]);
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    expect(container.querySelectorAll(".timeline-target-line")).toHaveLength(1);
    const chart = container.querySelector<HTMLElement>(".workspace-chart-content")!;
    const weekWidth = parseInt(chart.style.width);
    fireEvent.click(screen.getByRole("button", { name: "Dia" }));
    expect(parseInt(chart.style.width)).toBeGreaterThan(weekWidth);
    fireEvent.click(screen.getByRole("button", { name: "Mês" }));
    expect(parseInt(chart.style.width)).toBeLessThan(weekWidth);
    const separator = screen.getByRole("separator");
    expect(separator).toHaveAttribute("aria-valuenow", "50");
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(separator).toHaveAttribute("aria-valuenow", "55");
  });

  it("opens metadata in a focused modal without changing the schedule scroll position", async () => {
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const body = container.querySelector<HTMLElement>(".workspace-body")!;
    body.scrollTop = 120;
    await clickNamedRowAction(activity.name, "Editar dados");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Editar atividade" })).toBeInTheDocument();
    expect(container.querySelector(".schedule-metadata-modal .change-history-dialog__footer")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Fechar formul/ })).toHaveFocus());
    expect(body.scrollTop).toBe(120);
    fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(body.scrollTop).toBe(120);
    expect(api.fetch).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: "PATCH" }));
  });

  it("confirms before discarding a changed drawer draft and never closes from the backdrop", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    await clickNamedRowAction(activity.name, "Editar dados");
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Nome da atividade");
    fireEvent.change(name, { target: { value: "Changed activity" } });
    fireEvent.mouseDown(container.querySelector(".change-history-backdrop")!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" });
    expect(confirm).toHaveBeenCalledWith("Há alterações não salvas. Deseja descartá-las?");
    expect(name).toHaveValue("Changed activity");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    confirm.mockReturnValue(true);
    fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.fetch).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: "PATCH" }));
    confirm.mockRestore();
  });

  it("loads ordered hierarchy, Brazilian dates, derived dates, and collapses rows", async () => {
    mount();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando cronograma");
    expect(await screen.findByText("Synthetic activity")).toBeInTheDocument();
    expect(screen.getAllByText("01/11/2026")).toHaveLength(4);
    expect(screen.getAllByText("08/11/2026")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Expandir ou recolher Synthetic discipline" }));
    expect(screen.queryByText("Synthetic activity")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir ou recolher Synthetic discipline" })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows empty groups and gives viewers read-only access", async () => {
    setup({ productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage, activities: [], derivedStart: null, derivedEnd: null }] }] });
    mount("viewer");
    expect(await screen.findByText("Nenhuma atividade cadastrada nesta etapa.")).toBeInTheDocument();
    expect(screen.getAllByText("Sem data").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Adicionar atividade" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar etapa" })).not.toBeInTheDocument();
    expect(api.fetch).not.toHaveBeenCalledWith(expect.stringContaining("stage-definitions"));
  });

  it("creates a discipline with ordered metadata", async () => {
    const createdDiscipline = { ...destinationDiscipline, id: "created-discipline",
      name: "Created discipline", shortCode: "NEW", displayOrder: 1 };
    let currentTree: EditorTree = { productId: product.id, disciplines: [discipline] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/disciplines") && options?.method === "POST") {
        currentTree = { ...currentTree, disciplines: [...currentTree.disciplines, createdDiscipline] };
        return Promise.resolve(json({ discipline: createdDiscipline }, 201));
      }
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount("editor");
    await screen.findByText("Synthetic activity");
    const productRow = document.querySelector<HTMLElement>(`[data-row-key="product:${product.id}"]`)!;
    fireEvent.click(within(productRow).getByRole("button", { name: "Expandir ou recolher Synthetic product" }));
    expect(within(productRow).getByRole("button", { name: "Expandir ou recolher Synthetic product" }))
      .toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar disciplina" }));
    fireEvent.change(screen.getByLabelText("Nome da disciplina"), { target: { value: "Nova disciplina" } });
    fireEvent.change(screen.getByLabelText("Código da disciplina"), { target: { value: "NEW" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      `/api/workspaces/${workspace.id}/products/${product.id}/disciplines`,
      expect.objectContaining({ method: "POST", body: expect.stringContaining('"shortCode":"NEW"') })
    ));
    expect(await screen.findByText(/Created discipline/, { selector: ".workspace-row-name" })).toBeInTheDocument();
    expect(within(productRow).getByRole("button", { name: "Expandir ou recolher Synthetic product" }))
      .toHaveAttribute("aria-expanded", "true");
  });

  it("confirms a discipline metadata edit with its current version", async () => {
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    mount();
    await clickNamedRowAction(discipline.name, "Editar dados");
    expect(screen.queryByLabelText(/Ordem de exibi/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Nome da disciplina/), { target: { value: "Updated discipline" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/disciplines/${discipline.id}`),
      expect.objectContaining({ method: "PATCH", body: expect.stringContaining('"displayOrder":' + discipline.displayOrder) })
    ));
    expect(confirmation).toHaveBeenCalled();
    confirmation.mockRestore();
  });

  it("selects a shared stage definition and preserves its color", async () => {
    const sharedDefinition = { id: "shared-mf-definition", code: "MF", color: "#8D9A89" };
    const sourceStage = { ...emptyStage, id: "source-mf-stage", code: "MF", color: sharedDefinition.color,
      displayName: "Source Maquette" };
    const sourceDiscipline = { ...discipline, stages: [...discipline.stages, sourceStage] };
    const targetDiscipline = { ...destinationDiscipline, stages: [] };
    const createdStage = { ...emptyStage, id: "target-mf-stage", disciplineId: targetDiscipline.id,
      code: "MF", color: sharedDefinition.color, displayName: "Target Maquette", displayOrder: 0 };
    let currentTree: EditorTree = { productId: product.id, disciplines: [sourceDiscipline, targetDiscipline] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/stage-definitions")) return Promise.resolve(json({ stageDefinitions: [...definitions, sharedDefinition] }));
      if (path.endsWith(`/disciplines/${targetDiscipline.id}/stages`) && options?.method === "POST") {
        currentTree = { ...currentTree, disciplines: [sourceDiscipline, { ...targetDiscipline, stages: [createdStage] }] };
        return Promise.resolve(json({ stage: createdStage }, 201));
      }
      return Promise.resolve(json({ stageDefinitions: [...definitions, sharedDefinition] }));
    });
    mount();
    await screen.findByText("Synthetic activity");
    const targetRow = document.querySelector<HTMLElement>(`[data-row-key="discipline:${targetDiscipline.id}"]`)!;
    clickRowAction(targetRow, "Adicionar etapa");
    expect(screen.getByRole("option", { name: "MF" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "MF" } });
    expect(screen.getByText(
      "O código MF já possui a cor compartilhada #8D9A89. Selecione a definição existente ou escolha outro código.",
      { selector: "#stage-code-feedback" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(api.fetch.mock.calls.some(([path, options]) => String(path).endsWith("/stages") && options?.method === "POST"))
      .toBe(false);

    fireEvent.change(screen.getByLabelText("Código compartilhado da etapa"), { target: { value: sharedDefinition.id } });
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue(sharedDefinition.color);
    expect(screen.queryByText(/já possui a cor compartilhada/, { selector: "#stage-code-feedback" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Target Maquette" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByRole("button", { name: "Target Maquette (MF)" })).toBeInTheDocument();
    expect(api.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/disciplines/${targetDiscipline.id}/stages`),
      expect.objectContaining({ method: "POST", body: expect.stringContaining('"code":"MF"') })
    );
    expect(api.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/disciplines/${targetDiscipline.id}/stages`),
      expect.objectContaining({ method: "POST", body: expect.stringContaining('"color":"#8D9A89"') })
    );
  });

  it("creates an activity-free stage with one planned civil-date boundary and an audited reason", async () => {
    const emptyDiscipline = { ...discipline, stages: [] };
    let currentTree: EditorTree = { productId: product.id, disciplines: [emptyDiscipline] };
    const created = { ...emptyStage, id: "planned-only-stage", disciplineId: discipline.id,
      code: "P1", displayName: "Planned only", plannedStart: "2028-02-29", plannedEnd: null,
      derivedStart: null, derivedEnd: null, activities: [] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/stage-definitions")) return Promise.resolve(json({ stageDefinitions: definitions }));
      if (path.endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST") {
        currentTree = { ...currentTree, disciplines: [{ ...emptyDiscipline, stages: [created] }] };
        return Promise.resolve(json({ stage: created }, 201));
      }
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount("editor");
    await clickNamedRowAction(discipline.name, "Adicionar etapa");
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "P1" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Planned only" } });
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "29/02/2028" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), {
      target: { value: "Planejamento inicial aprovado" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Planned only (P1)", { selector: ".workspace-row-name" })).toBeInTheDocument();
    const createCall = api.fetch.mock.calls.find(([path, options]) =>
      String(path).endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST")!;
    expect(JSON.parse(createCall[1]?.body as string)).toMatchObject({
      code: "P1", displayName: "Planned only", plannedStart: "2028-02-29", plannedEnd: null,
      reason: "Planejamento inicial aprovado"
    });
    expect(created.activities).toEqual([]);
  });

  it("creates an undated empty stage through the compatible stage-creation request", async () => {
    setup({ productId: product.id, disciplines: [{ ...discipline, stages: [] }] });
    mount("editor");
    await clickNamedRowAction(discipline.name, "Adicionar etapa");
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "U1" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Undated empty stage" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch.mock.calls.some(([path, options]) =>
      String(path).endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST")).toBe(true));
    const createCall = api.fetch.mock.calls.find(([path, options]) =>
      String(path).endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST")!;
    const payload = JSON.parse(createCall[1]?.body as string);
    expect(payload).not.toHaveProperty("plannedStart");
    expect(payload).not.toHaveProperty("plannedEnd");
    expect(payload).not.toHaveProperty("reason");
  });

  it("creates a full planned interval with a required justification", async () => {
    setup({ productId: product.id, disciplines: [{ ...discipline, stages: [] }] });
    mount("editor");
    await clickNamedRowAction(discipline.name, "Adicionar etapa");
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "FULL" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Full interval" } });
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "28/02/2028" } });
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "01/03/2028" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), { target: { value: "Intervalo inicial aprovado" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch.mock.calls.some(([path, options]) =>
      String(path).endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST")).toBe(true));
    const createCall = api.fetch.mock.calls.find(([path, options]) =>
      String(path).endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST")!;
    expect(JSON.parse(createCall[1]?.body as string)).toMatchObject({
      plannedStart: "2028-02-28", plannedEnd: "2028-03-01", reason: "Intervalo inicial aprovado"
    });
  });

  it("accepts an end-only planned date for a stage without activities", async () => {
    const emptyDiscipline = { ...discipline, stages: [] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/hierarchy")
      ? Promise.resolve(json({ hierarchy: { productId: product.id, disciplines: [emptyDiscipline] } }))
      : path.endsWith("/targets") ? Promise.resolve(json({ targets: [] }))
        : path.endsWith("/stage-definitions") ? Promise.resolve(json({ stageDefinitions: definitions }))
          : path.endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST"
            ? Promise.resolve(json({ stage: { ...emptyStage, plannedStart: null, plannedEnd: "2026-11-12", activities: [] } }, 201))
            : Promise.resolve(json({ stageDefinitions: definitions })));
    mount("editor");
    await clickNamedRowAction(discipline.name, "Adicionar etapa");
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "END" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "End only" } });
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "12/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), { target: { value: "Definição do término" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch.mock.calls.some(([path, options]) =>
      String(path).endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST")).toBe(true));
    const createCall = api.fetch.mock.calls.find(([path, options]) =>
      String(path).endsWith(`/disciplines/${discipline.id}/stages`) && options?.method === "POST")!;
    expect(JSON.parse(createCall[1]?.body as string)).toMatchObject({ plannedStart: null,
      plannedEnd: "2026-11-12", reason: "Definição do término" });
  });

  it("edits and clears planned stage dates through the audited versioned route", async () => {
    let currentStage = { ...stage, plannedStart: null as string | null, plannedEnd: null as string | null };
    let currentTree: EditorTree = { productId: product.id, disciplines: [{ ...discipline, stages: [currentStage] }] };
    setup(currentTree);
    const fallback = api.fetch.getMockImplementation()!;
    const dependenciesPath = `/api/workspaces/${workspace.id}/products/${product.id}/dependencies`;
    let pendingEdit: { kind: string; entity: { kind: string; id: string };
      dates: { start: string | null; end: string | null } } | undefined;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/stage-definitions")) return Promise.resolve(json({ stageDefinitions: definitions }));
      if (path === dependenciesPath + "/preview" && options?.method === "POST") {
        pendingEdit = JSON.parse(String(options.body)).edit;
        return fallback(path, options);
      }
      if (path === dependenciesPath + "/confirm" && options?.method === "POST") {
        currentStage = { ...currentStage, plannedStart: pendingEdit?.dates.start ?? null,
          plannedEnd: pendingEdit?.dates.end ?? null, version: currentStage.version + 1 };
        currentTree = { productId: product.id, disciplines: [{ ...discipline, stages: [currentStage] }] };
        return Promise.resolve(json({ status: "applied", operationId: "stage-date-operation", scheduleVersion: "2" }));
      }
      return fallback(path, options);
    });
    mount("editor");
    await screen.findByText("Synthetic activity");
    const row = document.querySelector<HTMLElement>(`[data-row-key="stage:${stage.id}"]`)!;
    clickRowAction(row, "Alterar datas");
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas da etapa" }));
    expect(await screen.findByText("Informe uma justificativa com pelo menos 10 caracteres para alterar as datas.")).toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith(`/stages/${stage.id}/dates`))).toBe(false);
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), { target: { value: "Ajuste de início aprovado" } });
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "02/11/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas da etapa" }));
    expect(await screen.findByText("Informe datas válidas e mantenha o fim no mesmo dia ou depois do início.")).toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith(`/stages/${stage.id}/dates`))).toBe(false);
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas da etapa" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith(`/stages/${stage.id}/dates`))).toBe(false);
    expect(pendingEdit).toEqual({ kind: "edit_dates", entity: { kind: "stage", id: stage.id },
      dates: { start: "2026-11-03", end: null } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar alterações de datas" }));
    expect(await screen.findByText("Datas da etapa atualizadas e registradas no histórico.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), { target: { value: "Remoção do início aprovado" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas da etapa" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    expect(pendingEdit).toEqual({ kind: "edit_dates", entity: { kind: "stage", id: stage.id },
      dates: { start: null, end: null } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar alterações de datas" }));
    await waitFor(() => expect(api.fetch.mock.calls.filter(([path, options]) =>
      String(path).endsWith("/dependencies/confirm") && options?.method === "POST")).toHaveLength(2));
  });

  it("keeps a stage-date editor stale after a concurrency conflict", async () => {
    setup();
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) =>
      path.endsWith("/dependencies/preview") && options?.method === "POST"
        ? Promise.resolve(json({ code: "stale_version" }, 409)) : fallback(path, options));
    mount("editor");
    await screen.findByText("Synthetic activity");
    const row = document.querySelector<HTMLElement>(`[data-row-key="stage:${stage.id}"]`)!;
    clickRowAction(row, "Alterar datas");
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), { target: { value: "Ajuste concorrente" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas da etapa" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("O cronograma mudou ou a prévia expirou.");
    expect(api.fetch.mock.calls.filter(([path, options]) => String(path).endsWith("/dependencies/preview") &&
      options?.method === "POST")).toHaveLength(1);
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/dependencies/confirm"))).toBe(false);
    expect(screen.getByLabelText("Início planejado")).toHaveValue("03/11/2026");
  });

  it("routes server authorization denial through the workspace access boundary", async () => {
    setup();
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) =>
      path.endsWith("/dependencies/preview") && options?.method === "POST"
        ? Promise.resolve(json({ error: "Forbidden" }, 403)) : fallback(path, options));
    const onAccessLost = mount("editor");
    await screen.findByText("Synthetic activity");
    const row = document.querySelector<HTMLElement>(`[data-row-key="stage:${stage.id}"]`)!;
    clickRowAction(row, "Alterar datas");
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"), { target: { value: "Ajuste autorizado" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas da etapa" }));
    await waitFor(() => expect(onAccessLost).toHaveBeenCalledOnce());
  });

  it("reveals a created stage under a collapsed discipline and preserves other expansion choices across refresh and reload", async () => {
    const unrelatedStage = { ...emptyStage, id: "unrelated-stage", displayName: "Unrelated stage" };
    const unrelatedDiscipline = { ...discipline, id: "unrelated-discipline", name: "Unrelated discipline",
      stages: [unrelatedStage] };
    let currentTree: EditorTree = { productId: product.id, disciplines: [discipline, unrelatedDiscipline] };
    const createdStage = { ...emptyStage, id: "created-stage", code: "MF", displayName: "Maquete Física" };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/stages") && options?.method === "POST") {
        currentTree = { ...currentTree, disciplines: [
          { ...discipline, stages: [...discipline.stages, createdStage] }, unrelatedDiscipline
        ] };
        return Promise.resolve(json({ stage: createdStage }, 201));
      }
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });

    const view = render(<ScheduleEditor workspace={{ ...workspace, role: "admin" }} product={product}
      userId={userId} onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    fireEvent.click(screen.getByRole("button", { name: "Expandir ou recolher Unrelated discipline" }));
    fireEvent.click(screen.getByRole("button", { name: "Expandir ou recolher Synthetic discipline" }));
    const disciplineRow = view.container.querySelector<HTMLElement>(`[data-row-key="discipline:${discipline.id}"]`)!;
    clickRowAction(disciplineRow, "Adicionar etapa");
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "MF" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Maquete Física" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByRole("button", { name: "Maquete Física (MF)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir ou recolher Synthetic discipline" }))
      .toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Expandir ou recolher Unrelated discipline" }))
      .toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Nenhuma atividade cadastrada nesta etapa.")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Atualizar dados" })[0]);
    expect(await screen.findByRole("button", { name: "Maquete Física (MF)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir ou recolher Unrelated discipline" }))
      .toHaveAttribute("aria-expanded", "false");

    view.unmount();
    render(<ScheduleEditor workspace={{ ...workspace, role: "admin" }} product={product}
      userId={userId} onBack={vi.fn()} onAccessLost={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Maquete Física (MF)" })).toBeInTheDocument();
  });

  it("keeps successful creation distinct from a failed hierarchy refresh and offers refresh without resubmitting", async () => {
    let hierarchyRequests = 0;
    let currentTree: EditorTree = { productId: product.id, disciplines: [discipline] };
    const createdStage = { ...emptyStage, id: "created-after-refresh-failure", code: "NEW", displayName: "Created after failure" };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) {
        hierarchyRequests++;
        return Promise.resolve(hierarchyRequests === 2 ? json({ error: "unavailable" }, 503)
          : json({ hierarchy: currentTree }));
      }
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/stages") && options?.method === "POST") {
        currentTree = { ...currentTree, disciplines: [{ ...discipline, stages: [...discipline.stages, createdStage] }] };
        return Promise.resolve(json({ stage: createdStage }, 201));
      }
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount();
    await clickNamedRowAction(discipline.name, "Adicionar etapa");
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "NEW" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Created after failure" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByText(/A alteração foi salva, mas não foi possível atualizar o cronograma\./))
      .toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Adicionar etapa" })).not.toBeInTheDocument();
    expect(api.fetch.mock.calls.filter(([path, options]) => String(path).endsWith("/stages") && options?.method === "POST"))
      .toHaveLength(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Atualizar dados" })
      .find((button) => button.closest(".feedback"))!);
    expect(await screen.findByText(/Created after failure/, { selector: ".workspace-row-name" })).toBeInTheDocument();
    expect(api.fetch.mock.calls.filter(([path, options]) => String(path).endsWith("/stages") && options?.method === "POST"))
      .toHaveLength(1);
  });

  it("reveals a created activity after reopening its collapsed stage", async () => {
    const createdActivity = { ...activity, id: "created-activity", name: "Created activity", displayOrder: 1 };
    let currentTree: EditorTree = { productId: product.id, disciplines: [discipline] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith(`/disciplines/${discipline.id}/stages/${stage.id}/activities`) && options?.method === "POST") {
        const currentDiscipline = currentTree.disciplines[0] as typeof discipline;
        currentTree = { ...currentTree, disciplines: [{ ...currentDiscipline, stages: currentDiscipline.stages.map((item) =>
          item.id === stage.id ? { ...item, activities: [...item.activities, createdActivity] } : item) }] };
        return Promise.resolve(json({ activity: createdActivity }, 201));
      }
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount();
    await screen.findByText("Synthetic activity");
    fireEvent.click(screen.getByRole("button", { name: "Expandir ou recolher Synthetic stage" }));
    const stageRow = document.querySelector<HTMLElement>(`[data-row-key="stage:${stage.id}"]`)!;
    clickRowAction(stageRow, "Adicionar atividade");
    fireEvent.change(screen.getByLabelText("Nome da atividade"), { target: { value: "Created activity" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByText(/Created activity/, { selector: ".workspace-row-name" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir ou recolher Synthetic discipline" }))
      .toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Expandir ou recolher Synthetic stage" }))
      .toHaveAttribute("aria-expanded", "true");
  });

  it("does not let an older hierarchy request replace a newer response", async () => {
    let hierarchyRequests = 0;
    let resolveOlder: ((response: Response) => void) | undefined;
    let resolveNewer: ((response: Response) => void) | undefined;
    const older = new Promise<Response>((resolve) => { resolveOlder = resolve; });
    const newer = new Promise<Response>((resolve) => { resolveNewer = resolve; });
    api.fetch.mockImplementation((path: string) => {
      if (path.endsWith("/hierarchy")) {
        hierarchyRequests++;
        if (hierarchyRequests === 2) return older;
        if (hierarchyRequests === 3) return newer;
        return Promise.resolve(json({ hierarchy: { productId: product.id, disciplines: [discipline] } }));
      }
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount();
    await screen.findByText("Synthetic activity");
    fireEvent.click(screen.getByRole("button", { name: "Atualizar dados" }));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar dados" }));
    await waitFor(() => expect(hierarchyRequests).toBe(3));
    const newerDiscipline = { ...discipline, id: "newest-discipline", name: "Newest hierarchy" };
    await act(async () => resolveNewer?.(json({ hierarchy: { productId: product.id, disciplines: [newerDiscipline] } })));
    expect(await screen.findByText(/Newest hierarchy/, { selector: ".workspace-row-name" })).toBeInTheDocument();
    const olderDiscipline = { ...discipline, id: "older-discipline", name: "Stale hierarchy" };
    await act(async () => resolveOlder?.(json({ hierarchy: { productId: product.id, disciplines: [olderDiscipline] } })));
    expect(screen.getByText(/Newest hierarchy/, { selector: ".workspace-row-name" })).toBeInTheDocument();
    expect(screen.queryByText(/Stale hierarchy/, { selector: ".workspace-row-name" })).not.toBeInTheDocument();
  });

  it("reports the conflicting stage from a duplicate response and keeps the draft available", async () => {
    const emptyDiscipline = { ...discipline, stages: [] };
    const currentTree: EditorTree = { productId: product.id, disciplines: [emptyDiscipline] };
    const conflict = { code: "MF", displayName: "Concurrent Maquette", deleted: false };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/stages") && options?.method === "POST") return Promise.resolve(json({
        code: "stage_code_in_use", conflictingStage: conflict
      }, 409));
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    mount();
    await clickNamedRowAction(discipline.name, "Adicionar etapa");
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "MF" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Maquete Física" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("O código MF já está sendo usado pela etapa “Concurrent Maquette” nesta disciplina.",
      { selector: ".feedback p" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nome da etapa")).toHaveValue("Maquete Física");
    expect(screen.getByLabelText("Código da etapa")).toHaveValue("MF");
    expect(api.fetch.mock.calls.filter(([path, options]) => String(path).endsWith("/stages") && options?.method === "POST"))
      .toHaveLength(1);
  });

  it("blocks a code already used in the same discipline and identifies the existing stage", async () => {
    const existingStage = { ...stage, code: "MV", displayName: "Imagens de Vendas" };
    const affectedDiscipline = { ...discipline, stages: [existingStage] };
    const currentTree: EditorTree = { productId: product.id, disciplines: [affectedDiscipline] };
    const mvDefinition = { id: "mv-definition", code: "MV", color: "#8D9A89" };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/stages") && options?.method === "POST") return Promise.resolve(json({ stage: {} }, 201));
      return Promise.resolve(json({ stageDefinitions: [mvDefinition] }));
    });
    mount();
    await clickNamedRowAction(discipline.name, "Adicionar etapa");
    expect(screen.getByRole("option", { name: "MV — já usado por “Imagens de Vendas” nesta disciplina" }))
      .toBeDisabled();
    fireEvent.change(screen.getByLabelText("Código da etapa"), { target: { value: "MV" } });
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Maquete Física" } });
    expect(screen.getByText("O código MV já está sendo usado pela etapa “Imagens de Vendas” nesta disciplina.",
      { selector: "#stage-code-feedback" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(api.fetch.mock.calls.filter(([path, options]) => String(path).endsWith("/stages") && options?.method === "POST"))
      .toHaveLength(0);
  });

  it("edits a stage using its shared definition and version", async () => {
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    mount();
    await clickNamedRowAction(stage.displayName, "Editar dados");
    expect(screen.getByRole("combobox", { name: "Código compartilhado da etapa" })).toHaveValue(definitions[0].id);
    fireEvent.change(screen.getByLabelText("Nome da etapa"), { target: { value: "Etapa atualizada" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/stages/${stage.id}`),
      expect.objectContaining({ method: "PATCH", body: expect.stringContaining('"version":1') })
    ));
    confirmation.mockRestore();
  });

  it("saves a shared color with optimistic concurrency and refreshes current Gantt rows", async () => {
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    let sharedColor = "#336699";
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/calendar-impact")) return Promise.resolve(json({ calendarVersion: 0, impacts: [] }));
      if (path.endsWith("/stage-definitions"))
        return Promise.resolve(json({ stageDefinitions: [{ ...definitions[0], color: sharedColor }] }));
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: { productId: product.id,
        disciplines: [{ ...discipline, stages: [{ ...stage, color: sharedColor, activities: [activity] }] }] } }));
      if (path.includes("/stage-definitions/") && options?.method === "PATCH") {
        const input = JSON.parse(String(options.body)) as { expectedColor: string; color: string };
        expect(input.expectedColor).toBe(sharedColor);
        sharedColor = input.color;
        return Promise.resolve(json({ stageDefinition: { ...definitions[0], color: sharedColor } }));
      }
      return Promise.resolve(path.endsWith("/targets") ? json({ targets: [] }) : json({ changes: [] }));
    });
    const { container } = render(<ScheduleEditor workspace={workspace} product={product} userId={userId}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await clickNamedRowAction(stage.displayName, "Editar dados");
    fireEvent.change(screen.getByLabelText("Código hexadecimal"), { target: { value: "#AA5577" } });
    expect(screen.getByText("Alterar e salvar esta cor afeta todas as etapas que usam a definição EC.")).toBeInTheDocument();
    expect(readRecentCustomColors(userId)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Salvar cor compartilhada" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      `/api/workspaces/${workspace.id}/stage-definitions/${definitions[0].id}`,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ color: "#AA5577", expectedColor: "#336699" }) })
    ));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cor compartilhada atualizada");
    expect(container.querySelector(".workspace-table-row.row-stage .color-chip")).toHaveStyle({ backgroundColor: "#AA5577" });
    expect(container.querySelector(".timeline-bar.bar-activity")).toHaveStyle({ backgroundColor: "#AA5577" });
    expect(confirmation).toHaveBeenCalledWith(expect.stringContaining("todas as etapas"));
    await waitFor(() => expect(readRecentCustomColors(userId)).toEqual(["#AA5577"]));
    confirmation.mockRestore();
  });

  it("validates activity dates and sends ISO civil dates only on creation", async () => {
    mount();
    await clickNamedRowAction(stage.displayName, "Adicionar atividade");
    fireEvent.change(screen.getByLabelText("Nome da atividade"), { target: { value: "Nova atividade" } });
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "31/02/2026" } });
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "08/11/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Informe as duas datas");
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "01/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa do planejamento de datas"), {
      target: { value: "Planejamento inicial da atividade" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/stages/${stage.id}/activities`),
      expect.objectContaining({ method: "POST", body: expect.stringContaining('"plannedStart":"2026-11-01"') })
    ));
  });

  it("previews and creates an inclusive working-day activity with calendar metadata", async () => {
    const original = api.fetch.getMockImplementation();
    const preview = { startDate: "2026-11-06", endDate: "2026-11-10", workingDays: 2,
      calendarVersion: 7, optionalDaysVerified: true, unverifiedOptionalYears: [],
      skippedDates: [{ date: "2026-11-07", reasons: [{ kind: "weekend", code: "saturday" }] }] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.includes("working-day-preview")
      ? Promise.resolve(json({ preview })) : original!(path, options));
    mount("editor");
    await clickNamedRowAction(stage.displayName, "Adicionar atividade");
    fireEvent.change(screen.getByLabelText("Nome da atividade"), { target: { value: "Synthetic working activity" } });
    fireEvent.change(screen.getByLabelText("Modo de planejamento"), { target: { value: "working_days" } });
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "06/11/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Abrir calendário para Início planejado" }));
    const datePicker = await screen.findByRole("dialog", { name: "Escolher data para Início planejado" });
    fireEvent.click(within(datePicker).getByRole("button", { name: "sexta-feira, 6 de novembro de 2026" }));
    fireEvent.change(screen.getByLabelText("Duração em dias úteis"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Calcular término" }));
    expect(await screen.findByText("10/11/2026")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Justificativa do planejamento de datas"), {
      target: { value: "Plano inicial da atividade" }
    });
    expect(screen.getByText(/1 dia\(s\) não útil\(eis\) considerado\(s\)/)).toBeInTheDocument();
    expect(screen.getByText(/07\/11\/2026/)).toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path, options]) => String(path).endsWith(`/stages/${stage.id}/activities`) && options?.method === "POST"))
      .toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/stages/${stage.id}/activities`),
      expect.objectContaining({ method: "POST", body: JSON.stringify({
        name: "Synthetic working activity", activityType: null, displayOrder: 0, notes: null,
        planningMode: "working_days", plannedStart: "2026-11-06", workingDays: 2, calendarVersion: 7,
        reason: "Plano inicial da atividade"
      }) })
    ));
  });

  it("edits an existing activity in working-day mode with a mandatory reason and server version", async () => {
    const existing = { ...activity, plannedStart: "2026-11-05", plannedEnd: "2026-11-10", version: 2,
      planningMode: "working_days" as const, workingDayDuration: 3, planningCalendarVersion: 7 };
    const previewFor = (startDate: string, workingDays: number) => ({ startDate,
      endDate: workingDays === 4 ? "2026-11-11" : "2026-11-10", workingDays,
      calendarVersion: 8, optionalDaysVerified: false, unverifiedOptionalYears: [2027], skippedDates: [] });
    const tree = { productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage,
      derivedStart: existing.plannedStart, derivedEnd: existing.plannedEnd, activities: [existing] }] }] };
    setup(tree);
    const fallback = api.fetch.getMockImplementation()!;
    let reviewInput: unknown;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.includes("working-day-preview")) {
        const url = new URL(path, "https://app.test");
        return Promise.resolve(json({ preview: previewFor(url.searchParams.get("startDate")!,
          Number(url.searchParams.get("workingDays"))) }));
      }
      if (path.endsWith("/dependencies/preview") && options?.method === "POST") {
        reviewInput = JSON.parse(String(options.body));
      }
      return fallback(path, options);
    });
    mount();
    await clickNamedRowAction(activity.name, "Alterar datas");
    expect(await screen.findByText(/pontos facultativos não está verificada para 2027/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Duração em dias úteis"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Calcular término" }));
    expect(await screen.findByText("11/11/2026")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/justificativa com pelo menos 10 caracteres/);
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"),
      { target: { value: "Synthetic working-day adjustment" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    expect(reviewInput).toMatchObject({ edit: { kind: "edit_working_plan", entity: { kind: "activity", id: activity.id },
      start: "2026-11-05", duration: 4 }, scheduleVersion: "1", entityVersion: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar alterações de datas" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(expect.stringContaining("/dependencies/confirm"),
      expect.objectContaining({ method: "POST", body: JSON.stringify({ token: "synthetic-date-preview",
        justification: "Synthetic working-day adjustment" }) })));
  });

  it("keeps metadata and date changes separate and confirms metadata edits", async () => {
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    mount();
    await clickNamedRowAction(activity.name, "Editar dados");
    expect(document.querySelector("#date-start")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome da atividade"), { target: { value: "Atualizada" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar dados" }));
    await waitFor(() => expect(confirmation).toHaveBeenCalled());
    const mutation = api.fetch.mock.calls.find(([path, options]) => path.endsWith(`/activities/${activity.id}`) && options?.method === "PATCH");
    expect(mutation?.[1].body).toContain('"version":1');
    expect(mutation?.[1].body).not.toContain("plannedStart");
    confirmation.mockRestore();
  });

  it("edits and restores an activity color in the draft while the Gantt uses the saved effective color", async () => {
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    let current: Omit<typeof activity, "colorOverride"> & { colorOverride: string | null } = { ...activity };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/calendar-impact")) return Promise.resolve(json({ calendarVersion: 0, impacts: [] }));
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: { productId: product.id,
        disciplines: [{ ...discipline, stages: [{ ...stage, activities: [current] }] }] } }));
      if (path.endsWith(`/activities/${activity.id}`) && options?.method === "PATCH") {
        const input = JSON.parse(String(options.body)) as { colorOverride: string | null };
        current = { ...current, colorOverride: input.colorOverride, version: current.version + 1 };
        return Promise.resolve(json({ activity: current }));
      }
      return Promise.resolve(path.endsWith("/targets") ? json({ targets: [] }) : json({ stageDefinitions: definitions }));
    });
    const { container } = render(<ScheduleEditor workspace={workspace} product={product} userId={userId}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);

    await clickNamedRowAction(activity.name, "Editar dados");
    expect(screen.queryByRole("radio", { name: "Herdar cor da etapa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Usar cor personalizada" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("#336699").closest("summary")!);
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#336699");
    expect(screen.getByLabelText("Selecionar cor personalizada para Selecionar cor da atividade", { selector: "input" })).toHaveValue("#336699");
    expect(screen.getByText("Herdando cor da etapa (#336699).")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar cor #52694D" }));
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#52694D");
    expect(screen.getByLabelText("Selecionar cor personalizada para Selecionar cor da atividade", { selector: "input" })).toHaveValue("#52694d");
    expect(screen.getByText("Cor personalizada ativa (#52694D).")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Código hexadecimal"), { target: { value: "#AA5577" } });
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#AA5577");
    expect(screen.getByLabelText("Selecionar cor personalizada para Selecionar cor da atividade", { selector: "input" })).toHaveValue("#aa5577");
    expect(screen.getByText("Cor personalizada ativa (#AA5577).")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restaurar cor da etapa" })).toBeInTheDocument();
    expect(readRecentCustomColors(userId)).toEqual([]);
    expect(api.fetch.mock.calls.some(([path, options]) => path.endsWith(`/activities/${activity.id}`) &&
      options?.method === "PATCH")).toBe(false);
    fireEvent.click(screen.getAllByRole("button", { name: "Cancelar" })[0]);
    expect(readRecentCustomColors(userId)).toEqual([]);
    await clickNamedRowAction(activity.name, "Editar dados");
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#336699");
    expect(screen.queryByRole("button", { name: "Restaurar cor da etapa" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("#336699").closest("summary")!);
    fireEvent.change(screen.getByLabelText("Código hexadecimal"), { target: { value: "#AA5577" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar dados" }));
    await waitFor(() => expect(container.querySelector(".timeline-bar.bar-activity"))
      .toHaveStyle({ backgroundColor: "#AA5577" }));
    await waitFor(() => expect(readRecentCustomColors(userId)).toEqual(["#AA5577"]));
    const overrideCall = api.fetch.mock.calls.find(([path, options]) => path.endsWith(`/activities/${activity.id}`) &&
      options?.method === "PATCH" && String(options.body).includes('"colorOverride":"#AA5577"'));
    expect(overrideCall).toBeDefined();

    await clickNamedRowAction(activity.name, "Editar dados");
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#AA5577");
    fireEvent.click(screen.getByRole("button", { name: "Selecionar cor #AA5577" }));
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#AA5577");
    fireEvent.click(screen.getByRole("button", { name: "Restaurar cor da etapa" }));
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#336699");
    expect(screen.getByLabelText("Selecionar cor personalizada para Selecionar cor da atividade", { selector: "input" })).toHaveValue("#336699");
    expect(screen.getByText("Herdando cor da etapa (#336699).")).toBeInTheDocument();
    const patchesBeforeSave = api.fetch.mock.calls.filter(([path, options]) =>
      path.endsWith(`/activities/${activity.id}`) && options?.method === "PATCH").length;
    expect(patchesBeforeSave).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Salvar dados" }));
    await waitFor(() => expect(container.querySelector(".timeline-bar.bar-activity"))
      .toHaveStyle({ backgroundColor: "#336699" }));
    expect(api.fetch.mock.calls.some(([path, options]) => path.endsWith(`/activities/${activity.id}`) &&
      options?.method === "PATCH" && String(options.body).includes('"colorOverride":null'))).toBe(true);
    expect(readRecentCustomColors(userId)).toEqual(["#AA5577"]);
    confirmation.mockRestore();
  });

  it("requires a reason, saves audited dates, refreshes stage and Gantt, and preserves workspace state", async () => {
    let current = activity;
    let historyEvents: unknown[] = [];
    let pendingEdit: { kind: string; entity: { kind: string; id: string };
      dates: { start: string | null; end: string | null } } | undefined;
    const tree = { productId: product.id, disciplines: [{ ...discipline, stages: [{ ...stage,
      derivedStart: current.plannedStart, derivedEnd: current.plannedEnd, activities: [current] }] }] };
    setup(tree);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.includes("/change-history")) return Promise.resolve(json({ events: historyEvents, nextCursor: null }));
      if (path.endsWith("/dependencies/preview") && options?.method === "POST") {
        pendingEdit = JSON.parse(String(options.body)).edit;
        return fallback(path, options);
      }
      if (path.endsWith("/dependencies/confirm") && options?.method === "POST") {
        current = { ...current, plannedStart: pendingEdit!.dates.start!,
          plannedEnd: pendingEdit!.dates.end!, version: current.version + 1 };
        historyEvents = [{ id: "activity-date:a7777777-7777-4777-8777-777777777777",
          occurredAt: "2026-11-09T12:00:00.000Z", actorId: "synthetic-actor", actorName: "Synthetic editor",
          eventType: "activity_dates_changed", item: { kind: "activity", id: activity.id,
            name: activity.name, hierarchy: { discipline: discipline.name, stage: stage.displayName } },
          justification: "Synthetic approved correction", before: { plannedStart: "2026-11-01", plannedEnd: "2026-11-08" },
          after: { plannedStart: current.plannedStart, plannedEnd: current.plannedEnd }, affectedItems: [] }];
        return Promise.resolve(json({ status: "applied", operationId: "synthetic-date-edit", scheduleVersion: "2" }));
      }
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: { productId: product.id,
        disciplines: [{ ...discipline, stages: [{ ...stage, derivedStart: current.plannedStart,
          derivedEnd: current.plannedEnd, activities: [current] }] }] } }));
      return fallback(path, options);
    });
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await screen.findByText("Synthetic activity");
    const body = container.querySelector<HTMLElement>(".workspace-body")!;
    body.scrollTop = 120;
    fireEvent.click(screen.getByRole("button", { name: "Mês" }));
    const initialLeft = container.querySelector<HTMLElement>(".timeline-bar.bar-activity")!.style.left;
    await clickNamedRowAction(activity.name, "Alterar datas");
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "10/11/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(screen.getByRole("alert")).toHaveTextContent("justificativa");
    expect(api.fetch).not.toHaveBeenCalledWith(expect.stringContaining("/dates"), expect.anything());
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"),
      { target: { value: "Synthetic approved correction" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    expect(container.querySelector<HTMLElement>(".timeline-bar.bar-activity")!.style.left).toBe(initialLeft);
    expect(api.fetch).not.toHaveBeenCalledWith(expect.stringContaining("/dates"), expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Confirmar alterações de datas" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("registradas no histórico"));
    expect(container.querySelector<HTMLElement>(".workspace-table-row.row-stage")!.textContent).toContain("10/11/2026");
    expect(container.querySelector<HTMLElement>(".timeline-bar.bar-activity")!.style.left).not.toBe(initialLeft);
    fireEvent.click(screen.getByRole("button", { name: messages.scheduleMoreActions }));
    fireEvent.click(screen.getByRole("menuitem", { name: messages.productHistoryOpen }));
    expect(await screen.findByText("Synthetic approved correction")).toBeInTheDocument();
    expect(body.scrollTop).toBe(120);
    expect(screen.getByRole("button", { name: "Mês" })).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector(".workspace-table-row.row-activity")).toHaveClass("selected");
  });

  it("does not submit unchanged dates and lets viewers read history without edit controls", async () => {
    const first = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await clickNamedRowAction(activity.name, "Alterar datas");
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(screen.getByRole("alert")).toHaveTextContent("não foram alteradas");
    expect(api.fetch).not.toHaveBeenCalledWith(expect.stringContaining("/dates"), expect.anything());
    fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" });
    first.unmount();
    setup(undefined, [{ id: "target", name: "Synthetic target", targetDate: "2026-11-05",
      operationalDate: null, displayOrder: 0 }]);
    const { unmount } = render(<ScheduleEditor workspace={{ ...workspace, role: "viewer" }} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await clickNamedRowAction(activity.name, messages.activityDateHistoryFor(activity.name));
    expect(await screen.findByText("Nenhum evento de auditoria foi registrado para este produto.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar datas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar atividade" })).not.toBeInTheDocument();
    unmount();
  });

  it("shows a retryable history error without exposing a failed response", async () => {
    setup();
    const defaultFetch = api.fetch.getMockImplementation()!;
    let historyCalls = 0;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.includes("/change-history") && historyCalls++ === 0)
        return Promise.resolve(new Response("private history detail", { status: 503 }));
      return defaultFetch(path, options);
    });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: messages.scheduleMoreActions }));
    fireEvent.click(screen.getByRole("menuitem", { name: messages.productHistoryOpen }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar o log de alterações");
    expect(screen.getByRole("alert")).not.toHaveTextContent("private history detail");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Nenhum evento de auditoria foi registrado para este produto.")).toBeInTheDocument();
  });

  it("prevents duplicate date submissions", async () => {
    const defaultFetch = api.fetch.getMockImplementation()!;
    let resolvePreview!: (value: Response) => void;
    let previewPath = "";
    let previewOptions: RequestInit | undefined;
    let previewCalls = 0;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/dependencies/preview") && options?.method === "POST") {
        previewCalls++;
        previewPath = path;
        previewOptions = options;
        return new Promise<Response>((resolve) => { resolvePreview = resolve; });
      }
      return defaultFetch(path, options);
    });
    mount();
    await clickNamedRowAction(activity.name, "Alterar datas");
    fireEvent.change(screen.getByLabelText("Início planejado"), { target: { value: "03/11/2026" } });
    fireEvent.change(screen.getByLabelText("Fim planejado"), { target: { value: "10/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa da alteração"),
      { target: { value: "Synthetic approved correction" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar datas" })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(previewCalls).toBe(1);
    await act(async () => resolvePreview(await defaultFetch(previewPath, previewOptions)));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith("/dependencies/confirm"))).toBe(false);
  });

  it("shows retry after load failure and safe conflict feedback", async () => {
    api.fetch.mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(json({ stageDefinitions: definitions }));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar o cronograma");
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    fireEvent.click(await screen.findByRole("button", { name: "Adicionar disciplina" }));
    fireEvent.change(screen.getByLabelText("Nome da disciplina"), { target: { value: "Nova" } });
    fireEvent.change(screen.getByLabelText("Código da disciplina"), { target: { value: "N" } });
    api.fetch.mockResolvedValueOnce(json({ error: "private detail" }, 409));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Este item foi alterado");
    expect(screen.getByRole("alert")).not.toHaveTextContent("private detail");
    expect(screen.getAllByRole("button", { name: "Atualizar dados" })).toHaveLength(2);
  });

  it("creates root activities with the default color, custom colors, and manual dates through the product route", async () => {
    const createdRootActivity = { ...rootActivity, id: "created-root-activity", name: "New root activity",
      plannedStart: "2026-11-11", plannedEnd: "2026-11-13", colorOverride: "#123ABC", displayOrder: 0 };
    let currentTree: EditorTree = { productId: product.id, disciplines: [discipline], rootActivities: [] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: currentTree }));
      if (path.endsWith("/targets")) return Promise.resolve(json({ targets: [] }));
      if (path.endsWith("/root-activities") && options?.method === "POST") {
        currentTree = { ...currentTree, rootActivities: [...(currentTree.rootActivities ?? []), createdRootActivity] };
        return Promise.resolve(json({ activity: createdRootActivity }, 201));
      }
      return Promise.resolve(json({ stageDefinitions: definitions }));
    });
    const { container } = render(<ScheduleEditor workspace={workspace} product={product} userId={userId}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await waitFor(() => expect(container.querySelector(`[data-row-key="product:${product.id}"]`)).toBeInTheDocument());
    const productRow = container.querySelector<HTMLElement>(`[data-row-key="product:${product.id}"]`)!;
    await screen.findByText("Synthetic activity");
    fireEvent.click(within(productRow).getByRole("button", { name: "Expandir ou recolher Synthetic product" }));
    expect(within(productRow).getByRole("button", { name: "Expandir ou recolher Synthetic product" }))
      .toHaveAttribute("aria-expanded", "false");
    clickRowAction(productRow, "Adicionar atividade");
    expect(screen.getByText(/cor padr.*atividade de produto \(#8D9A89\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/cor da etapa/i)).not.toBeInTheDocument();
    fireEvent.change(container.querySelector("#activity-color")!, { target: { value: "#123ABC" } });
    fireEvent.click(screen.getByRole("button", { name: /Restaurar cor padrão/ }));
    expect(container.querySelector<HTMLInputElement>("#activity-color")).toHaveValue("#8D9A89");
    expect(screen.queryByRole("button", { name: /Restaurar cor padrão/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(api.fetch.mock.calls.some(([path, options]) => String(path).endsWith("/root-activities") && options?.method === "POST"))
      .toBe(false);
    expect(readRecentCustomColors(userId)).toEqual([]);

    clickRowAction(productRow, "Adicionar atividade");
    fireEvent.change(screen.getByLabelText("Nome da atividade"), { target: { value: "New root activity" } });
    fireEvent.change(container.querySelector("#activity-start")!, { target: { value: "11/11/2026" } });
    fireEvent.change(container.querySelector("#activity-end")!, { target: { value: "13/11/2026" } });
    fireEvent.change(screen.getByLabelText("Justificativa do planejamento de datas"), {
      target: { value: "Planejamento inicial da atividade raiz" }
    });
    fireEvent.change(container.querySelector("#activity-color")!, { target: { value: "#123ABC" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      `/api/workspaces/${workspace.id}/products/${product.id}/root-activities`,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "New root activity", activityType: null,
        displayOrder: 0, notes: null, colorOverride: "#123ABC", planningMode: "manual",
        plannedStart: "2026-11-11", plannedEnd: "2026-11-13",
        reason: "Planejamento inicial da atividade raiz" }) })
    ));
    expect(readRecentCustomColors(userId)).toEqual(["#123ABC"]);
    expect(await screen.findByText(/New root activity/, { selector: ".workspace-row-name" })).toBeInTheDocument();
    expect(within(productRow).getByRole("button", { name: "Expandir ou recolher Synthetic product" }))
      .toHaveAttribute("aria-expanded", "true");
  });

  it("edits root overrides, saves root dates through the parentless route, and opens activity history", async () => {
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    let current: Omit<typeof rootActivity, "colorOverride"> & { colorOverride: string | null } = rootActivity;
    let pendingEdit: { kind: string; entity: { kind: string; id: string };
      dates: { start: string | null; end: string | null } } | undefined;
    setup(rootTree);
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => {
      if (path.endsWith("/hierarchy")) return Promise.resolve(json({ hierarchy: { ...rootTree, rootActivities: [current] } }));
      if (path.endsWith("/dependencies/preview") && options?.method === "POST") {
        pendingEdit = JSON.parse(String(options.body)).edit;
        return fallback(path, options);
      }
      if (path.endsWith("/dependencies/confirm") && options?.method === "POST") {
        current = { ...current, plannedStart: pendingEdit!.dates.start!,
          plannedEnd: pendingEdit!.dates.end!, version: current.version + 1 };
        return Promise.resolve(json({ status: "applied", operationId: "synthetic-root-date", scheduleVersion: "2" }));
      }
      if (path.endsWith(`/root-activities/${rootActivity.id}`) && options?.method === "PATCH") {
        const input = JSON.parse(String(options.body)) as { colorOverride: string | null };
        current = { ...current, colorOverride: input.colorOverride, version: current.version + 1 };
        return Promise.resolve(json({ activity: current }));
      }
      if (path.includes("/change-history")) return Promise.resolve(json({ events: [], nextCursor: null }));
      return fallback(path, options);
    });
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await waitFor(() => expect(container.querySelector(`[data-row-key="activity:${rootActivity.id}"]`)).toBeInTheDocument());
    const row = container.querySelector<HTMLElement>(`[data-row-key="activity:${rootActivity.id}"]`)!;
    clickRowAction(row, "Editar dados");
    expect(container.querySelector<HTMLInputElement>("#activity-color")).toHaveValue("#AA5577");
    fireEvent.click(screen.getByRole("button", { name: /Restaurar cor padrão/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar dados" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      `/api/workspaces/${workspace.id}/products/${product.id}/root-activities/${rootActivity.id}`,
      expect.objectContaining({ method: "PATCH", body: expect.stringContaining('"colorOverride":null') })
    ));
    await waitFor(() => expect(container.querySelector(".timeline-bar.bar-activity")).toHaveStyle({ backgroundColor: "#8D9A89" }));

    const refreshedRow = container.querySelector<HTMLElement>(`[data-row-key="activity:${rootActivity.id}"]`)!;
    clickRowAction(refreshedRow, "Alterar datas");
    fireEvent.change(container.querySelector("#date-start")!, { target: { value: "12/11/2026" } });
    fireEvent.change(container.querySelector("#date-end")!, { target: { value: "14/11/2026" } });
    fireEvent.change(container.querySelector("#date-reason")!, { target: { value: "Synthetic root date correction" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar datas" }));
    expect(await screen.findByRole("heading", { name: "Prévia das alterações de datas" })).toBeInTheDocument();
    expect(pendingEdit).toEqual({ kind: "edit_dates", entity: { kind: "activity", id: rootActivity.id },
      dates: { start: "2026-11-12", end: "2026-11-14" } });
    expect(api.fetch.mock.calls.some(([path]) => String(path).endsWith(`/root-activities/${rootActivity.id}/dates`))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar alterações de datas" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(expect.stringContaining("/dependencies/confirm"),
      expect.objectContaining({ method: "POST", body: JSON.stringify({ token: "synthetic-date-preview",
        justification: "Synthetic root date correction" }) })));

    const currentRow = container.querySelector<HTMLElement>(`[data-row-key="activity:${rootActivity.id}"]`)!;
    clickRowAction(currentRow, messages.activityDateHistoryFor(rootActivity.name));
    expect(await screen.findByRole("heading", { name: /Synthetic root activity/ })).toBeInTheDocument();
    expect(api.fetch).toHaveBeenCalledWith(expect.stringContaining("/change-history?"), expect.anything());
    confirmation.mockRestore();
  });

  it("creates a root activity with a reviewed working-day plan", async () => {
    const original = api.fetch.getMockImplementation()!;
    const preview = { startDate: "2026-11-06", endDate: "2026-11-10", workingDays: 2,
      calendarVersion: 7, optionalDaysVerified: true, unverifiedOptionalYears: [], skippedDates: [] };
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.includes("working-day-preview")
      ? Promise.resolve(json({ preview })) : original(path, options));
    const { container } = render(<ScheduleEditor workspace={workspace} product={product}
      onBack={vi.fn()} onAccessLost={vi.fn()} />);
    await waitFor(() => expect(container.querySelector(`[data-row-key="product:${product.id}"]`)).toBeInTheDocument());
    clickRowAction(container.querySelector(`[data-row-key="product:${product.id}"]`)!, "Adicionar atividade");
    fireEvent.change(screen.getByLabelText("Nome da atividade"), { target: { value: "Root working activity" } });
    fireEvent.change(screen.getByLabelText("Modo de planejamento"), { target: { value: "working_days" } });
    fireEvent.change(container.querySelector("#activity-start")!, { target: { value: "06/11/2026" } });
    fireEvent.change(container.querySelector("#activity-working-days")!, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /Calcular/ }));
    expect(await screen.findByText("10/11/2026")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Justificativa do planejamento de datas"), {
      target: { value: "Plano inicial da atividade raiz" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      `/api/workspaces/${workspace.id}/products/${product.id}/root-activities`,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Root working activity", activityType: null,
        displayOrder: 0, notes: null, colorOverride: null, planningMode: "working_days",
        plannedStart: "2026-11-06", workingDays: 2, calendarVersion: 7,
        reason: "Plano inicial da atividade raiz" }) })
    ));
  });

  it("includes root working plans in the existing calendar impact preview", async () => {
    const plannedRoot = { ...rootActivity, plannedStart: "2026-11-09", plannedEnd: "2026-11-10",
      version: 3, planningMode: "working_days" as const, workingDayDuration: 2, planningCalendarVersion: 1 };
    const rootImpact: ActivityCalendarImpact = { ...dateImpact, activityId: plannedRoot.id,
      disciplineId: null, stageId: null, activityVersion: 3, workingDays: 2,
      savedCalendarVersion: 1, currentCalendarVersion: 2,
      currentStartDate: plannedRoot.plannedStart, currentEndDate: plannedRoot.plannedEnd };
    setupImpacts([rootImpact], { ...rootTree, rootActivities: [plannedRoot] });
    const fallback = api.fetch.getMockImplementation()!;
    api.fetch.mockImplementation((path: string, options?: RequestInit) => path.endsWith("/calendar-impact/apply")
      ? Promise.resolve(json({ changedCount: 1 })) : fallback(path, options));
    mount("editor");
    fireEvent.click(await screen.findByRole("button", { name: "Revisar impactos" }));
    const panel = screen.getByRole("dialog", { name: /impactos do calend/i });
    const rootSelection = within(panel).getByRole("checkbox", { name: plannedRoot.name });
    expect(rootSelection).toBeInTheDocument();
    expect(within(panel).queryByText(/desatualizada/)).not.toBeInTheDocument();
    fireEvent.click(rootSelection);
    fireEvent.change(within(panel).getByLabelText(/justificativa/i), { target: { value: "Synthetic root reschedule" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Reprogramar selecionadas" }));
    const confirmation = await screen.findByRole("alertdialog", { name: /Confirmar reprograma/i });
    fireEvent.click(within(confirmation).getByRole("button", { name: /Confirmar reprograma/i }));
    await waitFor(() => expect(api.fetch).toHaveBeenCalledWith(
      `/api/workspaces/${workspace.id}/products/${product.id}/calendar-impact/apply`,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ calendarVersion: 2,
        reason: "Synthetic root reschedule", selections: [{ activityId: plannedRoot.id, version: 3 }] }) })
    ));
  });

  it("reports missing hierarchy and rechecks access loss", async () => {
    api.fetch.mockResolvedValueOnce(json({}, 404)).mockResolvedValueOnce(json({ stageDefinitions: definitions }));
    const onAccessLost = mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Cronograma não encontrado");
    expect(onAccessLost).not.toHaveBeenCalled();
  });

  it("does not render hierarchy after unauthorized API access", async () => {
    api.fetch.mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({ stageDefinitions: definitions }));
    const onAccessLost = mount();
    await waitFor(() => expect(onAccessLost).toHaveBeenCalledOnce());
    expect(screen.queryByText("Synthetic activity")).not.toBeInTheDocument();
  });
});

describe("civil dates", () => {
  it("formats without timezone conversion and rejects invalid Brazilian dates", () => {
    expect(formatCivilDate("2026-11-01")).toBe("01/11/2026");
    expect(parseBrazilianDate("01/11/2026")).toBe("2026-11-01");
    expect(parseBrazilianDate("29/02/2028")).toBe("2028-02-29");
    expect(parseBrazilianDate("29/02/2026")).toBeNull();
    expect(parseBrazilianDate("2026-11-01")).toBeNull();
  });
});
