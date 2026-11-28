import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScheduleTree } from "../domain/schedule-workspace";
import { DependencyManagementDialog } from "../src/DependencyManagementDialog";

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../src/auth", () => ({ authenticatedFetch: api.fetch }));

const endpoint = (id: string) => ({ productId: "product", kind: "activity" as const, id });
const edge = (id: string, predecessor: string, successor: string) =>
  ({ id, predecessor: endpoint(predecessor), successor: endpoint(successor) });
const activity = (id: string, name: string, date: string | null = "2026-11-12") =>
  ({ id, name, plannedStart: date, plannedEnd: date, displayOrder: 0, colorOverride: null });
const tree: ScheduleTree = {
  rootActivities: [activity("selected", "Entrega"), activity("downstream", "Posterior"), activity("undated", "Sem datas", null)],
  disciplines: ["Estrutura", "Instalações"].map((name, index) => ({
    id: name, name, shortCode: "", color: "", displayOrder: index,
    stages: [{ id: "stage-" + index, displayName: "Projeto", code: "EP", color: "", displayOrder: 0,
      plannedStart: null, plannedEnd: null, derivedStart: "2026-11-12", derivedEnd: "2026-11-12",
      activities: [activity("review-" + index, "Revisão")] }]
  }))
};
const edges = [edge("outgoing", "selected", "downstream")];
const graph = (value = edges, version = "3") => ({ graph: { productId: "product", status: "vigente",
  cursor: { scheduleVersion: version, historyWatermark: version }, edges: value } });
const json = (body: unknown, status = 200) => Response.json(body, { status });
const preview = (dependency: ReturnType<typeof edge>, kind: "add" | "remove" = "add") => ({ token: "test-preview",
  preview: { status: "ready", dependencyChange: { kind, dependency }, dateChanges: [], blockers: [], warnings: [] } });
const route = "/api/workspaces/workspace/products/product/dependencies";

function mount(canEdit = true) {
  const refresh = vi.fn(async () => {});
  const history = vi.fn();
  const close = vi.fn();
  render(<DependencyManagementDialog workspaceId="workspace" productId="product" tree={tree}
    endpoint={endpoint("selected")} canEdit={canEdit} onRefresh={refresh} onHistory={history} onClose={close} />);
  return { refresh, history, close };
}

beforeEach(() => api.fetch.mockReset());

describe("dependency management", () => {
  it("searches all hierarchy rows, excludes invalid choices, and saves only through preview and confirmation", async () => {
    api.fetch.mockResolvedValueOnce(json(graph())).mockResolvedValueOnce(json(preview(edge("new", "review-1", "selected"))))
      .mockResolvedValueOnce(json({ status: "applied", operationId: "operation", scheduleVersion: "4" }))
      .mockResolvedValueOnce(json(graph([...edges, edge("new", "review-1", "selected")], "4")));
    const { refresh } = mount();
    const search = await screen.findByRole("searchbox", { name: "Buscar predecessora" });
    expect(screen.queryByRole("option", { name: /Posterior|Sem datas/ })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Revisão.*Estrutura/ })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "instalacoes revisao" } });
    const picker = screen.getByRole("listbox", { name: "Predecessora" });
    expect(within(picker).queryByRole("option", { name: /Estrutura/ })).not.toBeInTheDocument();
    const option = within(picker).getByRole("option", { name: /Revisão.*Instalações/ });
    expect(option).toHaveAttribute("aria-selected", "false");
    picker.focus();
    fireEvent.keyDown(picker, { key: "Home" });
    expect(picker).toHaveFocus();
    expect(picker).toHaveAttribute("aria-activedescendant", option.id);
    expect(option).toHaveAttribute("aria-selected", "true");
    const footer = screen.getByRole("dialog").querySelector("footer")!;
    fireEvent.click(within(footer).getByRole("button", { name: "Revisar dependência" }));
    const reason = await screen.findByRole("textbox", { name: "Justificativa" });
    expect(api.fetch.mock.calls).toHaveLength(2);
    expect(api.fetch.mock.calls[1][0]).toBe(route + "/preview");
    expect(JSON.parse(api.fetch.mock.calls[1][1].body)).toEqual({ scheduleVersion: "3", edit: { kind: "add_dependency",
      predecessor: { id: "review-1", kind: "activity" }, successor: { id: "selected", kind: "activity" } } });
    expect(within(footer).getByRole("button", { name: "Confirmar dependência" })).toBeDisabled();
    fireEvent.change(reason, { target: { value: "Synthetic approved reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar dependência" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(api.fetch.mock.calls[2][0]).toBe(route + "/confirm");
    expect(JSON.parse(api.fetch.mock.calls[2][1].body)).toEqual({ token: "test-preview", justification: "Synthetic approved reason" });
    expect(await screen.findByRole("button", { name: "Ver histórico de alterações" })).toBeInTheDocument();
  });

  it("protects a selected candidate when closing the modal", async () => {
    api.fetch.mockResolvedValueOnce(json(graph()));
    const { close } = mount();
    await screen.findByRole("searchbox");
    const picker = screen.getByRole("listbox");
    const options = within(picker).getAllByRole("option");
    picker.focus();
    fireEvent.keyDown(picker, { key: "ArrowDown" });
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(picker, { key: "ArrowUp" });
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(options[1]).toHaveAttribute("aria-selected", "false");
    const cancel = within(screen.getByRole("dialog").querySelector("footer")!).getByRole("button", { name: "Cancelar" });
    const discard = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
      fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
      expect(close).not.toHaveBeenCalled();
      fireEvent.click(cancel);
      expect(close).toHaveBeenCalledOnce();
    } finally { discard.mockRestore(); }
    expect(api.fetch).toHaveBeenCalledOnce();
  });

  it("allows a viewer to inspect both directions without any mutation controls", async () => {
    api.fetch.mockResolvedValueOnce(json(graph([...edges, edge("incoming", "review-0", "selected")])));
    mount(false);
    const predecessors = await screen.findByRole("region", { name: "Predecessoras" });
    expect(within(predecessors).getByRole("heading")).toHaveTextContent("Predecessoras 1");
    expect(within(predecessors).getByText("Revisão", { selector: "strong" })).toBeInTheDocument();
    expect(within(predecessors).getByText(/Estrutura.*Projeto/, { selector: "small" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Sucessoras" })).getByText("Posterior")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remover/ })).not.toBeInTheDocument();
    expect(api.fetch).toHaveBeenCalledOnce();
  });

  it("previews removal, rejects stale confirmation and refreshes without replaying the write", async () => {
    api.fetch.mockResolvedValueOnce(json(graph())).mockResolvedValueOnce(json(preview(edges[0], "remove")))
      .mockResolvedValueOnce(json({ code: "stale" }, 409)).mockResolvedValueOnce(json(graph(edges, "4")));
    const { refresh } = mount();
    fireEvent.click(await screen.findByRole("button", { name: /Remover.*Posterior/ }));
    expect(JSON.parse(api.fetch.mock.calls[1][1].body).edit).toEqual({ kind: "remove_dependency", dependencyId: "outgoing" });
    fireEvent.change(await screen.findByRole("textbox", { name: "Justificativa" }), { target: { value: "Synthetic removal reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar remoção" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/cronograma mudou|prévia expirou/i);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(api.fetch.mock.calls.filter(([path]) => path === route + "/confirm")).toHaveLength(1);
  });

  it("picks a successor, keeps the exact retry after an unknown result and refreshes only after replay", async () => {
    api.fetch.mockResolvedValueOnce(json(graph())).mockResolvedValueOnce(json(preview(edge("new", "selected", "review-1"))))
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ status: "replayed", operationId: "operation", scheduleVersion: "4" }))
      .mockResolvedValueOnce(json(graph([...edges, edge("new", "selected", "review-1")], "4")));
    const { refresh } = mount();
    await screen.findByRole("searchbox");
    const predecessor = screen.getByRole("button", { name: "Predecessora" });
    predecessor.focus();
    fireEvent.keyDown(predecessor, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: "Sucessora" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Sucessora" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("option", { name: /Posterior/ })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("listbox", { name: "Sucessora" })).getByRole("option", { name: /Revisão.*Instalações/ }));
    fireEvent.click(screen.getByRole("button", { name: "Revisar dependência" }));
    await screen.findByRole("heading", { name: "Prévia da dependência" });
    expect(screen.getByRole("heading", { name: "Prévia da dependência" })).toHaveFocus();
    expect(JSON.parse(api.fetch.mock.calls[1][1].body).edit).toEqual({ kind: "add_dependency",
      predecessor: { id: "selected", kind: "activity" }, successor: { id: "review-1", kind: "activity" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Justificativa" }), { target: { value: "Synthetic retry reason" } });
    const confirm = screen.getByRole("button", { name: "Confirmar dependência" });
    fireEvent.click(confirm);
    expect(await screen.findByRole("alert")).toHaveTextContent("Tente a mesma confirmação");
    expect(screen.getByRole("textbox", { name: "Justificativa" })).toHaveAttribute("readonly");
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(api.fetch.mock.calls[2][1].body).toBe(api.fetch.mock.calls[3][1].body);
  });

  it("shows recoverable loading errors, empty search results and server conflicts", async () => {
    api.fetch.mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(graph([])))
      .mockResolvedValueOnce(json({ preview: { status: "blocked", dependencyChange: null, dateChanges: [],
        blockers: [{ code: "cycle" }], warnings: [] } }));
    mount();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    const search = await screen.findByRole("searchbox");
    fireEvent.change(search, { target: { value: "nonexistent" } });
    expect(screen.getByText("Nenhum item elegível encontrado.")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "Estrutura" } });
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Revisão.*Estrutura/ }));
    fireEvent.click(screen.getByRole("button", { name: "Revisar dependência" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("criaria um ciclo");
    expect(screen.queryByRole("button", { name: "Confirmar dependência" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar às dependências" }));
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("offers same-name stages from different disciplines and shows dates and fixed target warnings in the preview", async () => {
    const selected = { ...endpoint("stage-0"), kind: "stage" as const };
    const sameName = { ...endpoint("stage-1"), kind: "stage" as const };
    const response = preview({ id: "new", predecessor: endpoint("stage-1"), successor: endpoint("stage-0") });
    api.fetch.mockResolvedValueOnce(json(graph([]))).mockResolvedValueOnce(json({ ...response, preview: {
      ...response.preview, dependencyChange: { kind: "add", dependency: { id: "new", predecessor: sameName, successor: selected } },
      dateChanges: [{ entity: selected, source: "cascade", before: { start: "2026-11-12", end: "2026-11-12" },
        after: { start: "2026-11-13", end: "2026-11-13" } }],
      warnings: [{ code: "fixed_target_conflict", targetDate: "2026-11-12", proposedEnd: "2026-11-13" }],
    } }));
    render(<DependencyManagementDialog workspaceId="workspace" productId="product" tree={tree} endpoint={selected}
      canEdit onClose={vi.fn()} onHistory={vi.fn()} onRefresh={vi.fn()} />);
    const picker = await screen.findByRole("listbox");
    const item = within(picker).getByRole("option", { name: /Projeto.*Instalações/ });
    expect(within(picker).getAllByRole("option")).toEqual([item]);
    expect(within(item).getByText("Projeto (EP)", { selector: "strong" })).toBeInTheDocument();
    fireEvent.click(item);
    fireEvent.click(screen.getByRole("button", { name: "Revisar dependência" }));
    const changes = within(await screen.findByRole("list", { name: "Alterações em cascata" }));
    expect(changes.getByText("12/11/2026 a 12/11/2026")).toBeInTheDocument();
    expect(changes.getByText("13/11/2026 a 13/11/2026")).toBeInTheDocument();
    expect(screen.getByText(/A meta será mantida/)).toBeInTheDocument();
  });
});
