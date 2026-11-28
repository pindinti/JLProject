import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import type { DependencyPreview } from "../domain/schedule-dependencies";
import type { ScheduleTree } from "../domain/schedule-workspace";
import { authenticatedFetch } from "./auth";
import { ChangeHistoryDialog } from "./ChangeHistoryDialog";
import { DependencyReviewPanel } from "./DependencyReviewPanel";
import { messages } from "./locales/pt-BR";

import { eligibleItems, hierarchyItems, loadGraph, messageFor, type Direction, type Endpoint, type Graph } from "./dependency-management";

const copy = messages.dependencyManagement;
type Edit = { kind: "add_dependency"; predecessor: Endpoint; successor: Endpoint } |
  { kind: "remove_dependency"; dependencyId: string };
type Review = { preview: DependencyPreview; token?: string };
function key(item: Endpoint) { return `${item.kind}:${item.id}`; }
function searchText(value: string) { return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR"); }
function addEdit(endpoint: Endpoint, target: Endpoint, direction: Direction): Edit {
  const selected = { kind: endpoint.kind, id: endpoint.id };
  const other = { kind: target.kind, id: target.id };
  return { kind: "add_dependency", predecessor: direction === "predecessor" ? other : selected,
    successor: direction === "predecessor" ? selected : other };
}

export function DependencyManagementDialog({ workspaceId, productId, tree, endpoint, canEdit, onClose, onRefresh, onHistory,
  onSelectInGantt, onRevealEndpoint, ganttTarget }: {
  workspaceId: string; productId: string; tree: ScheduleTree; endpoint: Endpoint; canEdit: boolean;
  onClose: () => void; onRefresh: () => boolean | void | Promise<boolean | void>; onHistory: () => void;
  onSelectInGantt?: (direction: Direction, graph: Graph) => void;
  onRevealEndpoint?: (endpoint: Endpoint) => void;
  ganttTarget?: { direction: Direction; endpoint: Endpoint };
}) {
  const id = useId();
  const path = `/api/workspaces/${workspaceId}/products/${productId}/dependencies`;
  const [graph, setGraph] = useState<Graph | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsSync, setNeedsSync] = useState(false);
  const [denied, setDenied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [direction, setDirection] = useState<Direction>(ganttTarget?.direction ?? "predecessor");
  const [query, setQuery] = useState("");
  const [candidate, setCandidate] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [reason, setReason] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const operation = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const items = useMemo(() => hierarchyItems(tree), [tree]);
  const byKey = useMemo(() => new Map(items.map(item => [key(item), item])), [items]);
  const current = byKey.get(key(endpoint));
  const mayEdit = canEdit && !denied && !!graph && graph.status !== "arquivado" && !!current && !needsSync && !loading;
  const candidates = useMemo(() => {
    if (!current || !graph) return [];
    return eligibleItems(items, current, graph.edges, direction);
  }, [items, current, graph, direction]);
  const words = searchText(query).trim().split(/\s+/);
  const matches = candidates.filter(item => words.every(word => searchText(item.label).includes(word)));
  const label = (item: Endpoint) => byKey.get(key(item))?.label ?? copy.missing;

  useEffect(() => {
    const controller = new AbortController();
    void loadGraph(path, productId, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.graph) setGraph(result.graph);
      else setError(result.error);
      setLoading(false);
    });
    return () => controller.abort();
  }, [path, productId]);

  async function reload(refreshSchedule: boolean, confirmed = saved) {
    setLoading(true);
    setGraph(null);
    try {
      if (refreshSchedule && await onRefresh() === false) throw new Error("Schedule refresh failed.");
      const result = await loadGraph(path, productId);
      if (result.graph) {
        setGraph(result.graph);
        setNeedsSync(false);
      } else {
        setNeedsSync(refreshSchedule);
        setError(confirmed ? copy.retrySync : result.error);
      }
    } catch {
      setNeedsSync(refreshSchedule);
      setError(confirmed ? copy.retrySync : copy.loadError);
    } finally { setLoading(false); }
  }

  function resetReview() {
    setReview(null);
    setReason("");
    setUncertain(false);
    setCandidate("");
  }

  function post(action: string, body: object) {
    return authenticatedFetch(`${path}/${action}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }

  async function requestPreview(edit: Edit) {
    if (!mayEdit || !graph || operation.current) return;
    operation.current = true;
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      const response = await post("preview", { edit, scheduleVersion: graph.cursor.scheduleVersion });
      if (response.ok) {
        const result = await response.json() as Review;
        if (!result.preview) throw new Error("Missing preview.");
        setReview(result);
      } else {
        setError(messageFor(response.status));
        if (response.status === 401 || response.status === 403) setDenied(true);
        if (response.status === 409 || response.status === 403) await reload(true);
      }
    } catch { setError(copy.operationError); }
    finally { operation.current = false; setBusy(false); }
  }

  const pendingTarget = useRef(ganttTarget);
  const reviewGanttTarget = useEffectEvent(() => {
    const target = pendingTarget.current;
    if (!target || !mayEdit || !current || !graph) return;
    pendingTarget.current = undefined;
    if (!eligibleItems(items, current, graph.edges, target.direction).some(item => key(item) === key(target.endpoint))) {
      setError(copy.stale);
      return;
    }
    void requestPreview(addEdit(endpoint, target.endpoint, target.direction));
  });
  useEffect(() => { if (mayEdit) reviewGanttTarget(); }, [mayEdit]);

  const justification = reason.trim();
  async function confirm() {
    if (!mayEdit || operation.current || !review?.token || review.preview.status !== "ready" ||
        justification.length < 10 || justification.length > 2000 || /\p{Cc}/u.test(justification)) return;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await post("confirm", { token: review.token, justification });
      if (response.status >= 500) throw new Error("Confirmation outcome unknown.");
      if (!response.ok) {
        setError(messageFor(response.status));
        if (response.status === 401 || response.status === 403) setDenied(true);
        if ([401, 403, 404, 409].includes(response.status)) {
          resetReview();
          await reload(true);
        }
        return;
      }
      const result = await response.json() as { status?: string };
      if (result.status !== "applied" && result.status !== "replayed") throw new Error("Confirmation outcome unknown.");
      resetReview();
      setSaved(true);
      await reload(true, true);
    } catch {
      setUncertain(true);
      setError(copy.unknownOutcome);
    } finally { operation.current = false; setBusy(false); }
  }

  return <ChangeHistoryDialog title={copy.title} closeLabel={copy.close} className="dependency-dialog"
    busy={busy} onClose={() => { if (!operation.current) onClose(); }}
    footer={(requestClose) => <div className="dependency-dialog__actions">
      {saved && <button className="jl-button jl-button--secondary" type="button" disabled={busy} onClick={onHistory}>{copy.history}</button>}
      <button className="jl-button jl-button--tertiary" type="button" disabled={busy} onClick={requestClose}>{copy.close}</button>
    </div>}>
    <p className="dependency-dialog__context"><strong>{current?.name ?? copy.missing}</strong>
      {current && <small>{current.path}</small>}
      <span>{endpoint.kind === "stage" ? copy.stage : copy.activity} · {copy.type}</span></p>
    {graph?.status === "arquivado" && <p>{copy.archived}</p>}
    {loading && <p role="status">{copy.loading}</p>}
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">{copy.saved}</p>}
    {!loading && !graph && <button className="jl-button jl-button--secondary" type="button" disabled={busy} onClick={() => {
      setError(""); void reload(needsSync);
    }}>{messages.retry}</button>}
    {graph && !review && <>
      <div className="dependency-dialog__relationships">
        {(["predecessor", "successor"] as const).map(side => {
          const other = side === "predecessor" ? "successor" : "predecessor";
          const edges = graph.edges.filter(edge => key(edge[other]) === key(endpoint));
          return <section key={side} aria-label={side === "predecessor" ? copy.predecessors : copy.successors}>
            <h3>{side === "predecessor" ? copy.predecessors : copy.successors}</h3>
            {edges.length ? <ul>{edges.map(edge => {
              const item = byKey.get(key(edge[side]));
              const endpointLabel = item?.label ?? copy.missing;
              return <li key={edge.id}>
                <div className="dependency-dialog__entity">
                  <strong>{item?.name ?? copy.missing}</strong>
                  {item && <small>{item.path}</small>}
                </div>
                {((item && onRevealEndpoint) || mayEdit) && <div className="dependency-dialog__row-actions">
                  {item && onRevealEndpoint && <button className="jl-button jl-button--tertiary" type="button"
                    disabled={busy} aria-label={copy.revealEndpoint(endpointLabel)}
                    onClick={() => onRevealEndpoint(edge[side])}>{copy.locate}</button>}
                  {mayEdit && <button className="jl-button jl-button--tertiary dependency-dialog__remove" type="button"
                    disabled={busy} aria-label={copy.remove(endpointLabel)}
                    onClick={() => void requestPreview({ kind: "remove_dependency", dependencyId: edge.id })}>
                    {copy.removePreview}
                  </button>}
                </div>}
              </li>;
            })}</ul> : <p className="dependency-dialog__empty">{copy.empty}</p>}
          </section>;
        })}
      </div>
      {mayEdit && <form className="dependency-dialog__form dependency-dialog__picker" onSubmit={event => {
        event.preventDefault();
        const item = matches.find(item => item.id === candidate);
        if (!item) return;
        void requestPreview(addEdit(endpoint, item, direction));
      }}>
        <h3>{copy.add}</h3>
        <div className="dependency-dialog__pick-method">
          <label>{copy.direction}<select disabled={busy} value={direction} onChange={event => {
            setDirection(event.target.value === "successor" ? "successor" : "predecessor");
            setCandidate(""); setQuery("");
          }}>
            <option value="predecessor">{copy.predecessor}</option>
            <option value="successor">{copy.successor}</option>
          </select></label>
          {onSelectInGantt && graph && <button className="jl-button jl-button--tertiary" type="button" disabled={busy}
            onClick={() => onSelectInGantt(direction, graph)}>{copy.selectInGantt}</button>}
        </div>
        <label htmlFor={id + "-search"}>{direction === "predecessor" ? copy.searchPredecessor : copy.searchSuccessor}</label>
        <input ref={search} id={id + "-search"} type="search" disabled={busy} value={query} onChange={event => {
          setQuery(event.target.value); setCandidate("");
        }} />
        {matches.length ? <>
          <label htmlFor={id + "-candidate"}>{copy[direction]}</label>
          <select id={id + "-candidate"} size={Math.min(5, Math.max(2, matches.length))} disabled={busy} value={candidate} onChange={event => setCandidate(event.target.value)}>
            {matches.map(item => <option key={key(item)} value={item.id}>{item.label}</option>)}
          </select>
        </> : <p className="dependency-dialog__empty" role="status">{copy.noMatches}</p>}
        <button type="submit" className="jl-button jl-button--primary" disabled={!candidate || busy}>
          {busy ? copy.reviewing : copy.review}
        </button>
      </form>}
    </>}
    {review && <DependencyReviewPanel review={review} label={label} reason={reason} onReasonChange={setReason}
      onConfirm={() => void confirm()} onBack={() => {
        resetReview(); setError(""); queueMicrotask(() => search.current?.focus());
      }} busy={busy} uncertain={uncertain}
      canConfirm={mayEdit}
      confirmLabel={review.preview.dependencyChange?.kind === "remove" ? copy.confirmRemove : copy.confirmAdd} />}
  </ChangeHistoryDialog>;
}
