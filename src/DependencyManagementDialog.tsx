import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { DependencyDates, DependencyEndpoint, DependencyPreview, FinishToStartDependency } from "../domain/schedule-dependencies";
import { scheduleStageInterval, type ScheduleTree } from "../domain/schedule-workspace";
import { authenticatedFetch } from "./auth";
import { ChangeHistoryDialog } from "./ChangeHistoryDialog";
import { formatCivilDate } from "./civil-date";
import { messages } from "./locales/pt-BR";

const copy = messages.dependencyManagement;
type Endpoint = Pick<DependencyEndpoint, "kind" | "id">;
type Direction = "predecessor" | "successor";
type Graph = { productId: string; status: string; cursor: { scheduleVersion: string }; edges: FinishToStartDependency[] };
type Edit = { kind: "add_dependency"; predecessor: Endpoint; successor: Endpoint } |
  { kind: "remove_dependency"; dependencyId: string };
type Review = { preview: DependencyPreview; token?: string };
type Item = Endpoint & DependencyDates & { label: string };

function key(item: Endpoint) { return `${item.kind}:${item.id}`; }
function searchText(value: string) { return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR"); }
function hierarchyItems(tree: ScheduleTree): Item[] {
  const items: Item[] = [];
  for (const activity of tree.rootActivities ?? []) {
    items.push({ kind: "activity", id: activity.id, label: `${copy.root} › ${activity.name}`,
      start: activity.plannedStart, end: activity.plannedEnd });
  }
  for (const discipline of tree.disciplines) for (const stage of discipline.stages) {
    const label = [discipline.shortCode ? `${discipline.name} (${discipline.shortCode})` : discipline.name,
      stage.code ? `${stage.displayName} (${stage.code})` : stage.displayName].join(" › ");
    items.push({ kind: "stage", id: stage.id, label, ...scheduleStageInterval(stage) });
    for (const activity of stage.activities) items.push({ kind: "activity", id: activity.id,
      label: `${label} › ${activity.name}`, start: activity.plannedStart, end: activity.plannedEnd });
  }
  return items;
}

function eligibleItems(items: Item[], current: Item, edges: FinishToStartDependency[], direction: Direction): Item[] {
  const other = direction === "predecessor" ? "successor" : "predecessor";
  const currentKey = key(current);
  if (!(direction === "predecessor" ? current.start : current.end)) return [];
  const excluded = new Set([currentKey]);
  const cyclePaths = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.predecessor.kind !== current.kind) continue;
    const origin = key(edge[direction]);
    const destination = key(edge[other]);
    if (destination === currentKey) excluded.add(origin);
    const destinations = cyclePaths.get(origin);
    if (destinations) destinations.push(destination);
    else cyclePaths.set(origin, [destination]);
  }
  const queue = [currentKey];
  const visited = new Set(queue);
  while (queue.length) {
    for (const next of cyclePaths.get(queue.pop()!) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      excluded.add(next);
      queue.push(next);
    }
  }
  return items.filter(item => item.kind === current.kind && !excluded.has(key(item)) &&
    (direction === "predecessor" ? item.end : item.start));
}

function messageFor(status: number) {
  if (status === 401 || status === 403) return copy.denied;
  if (status === 404) return copy.unavailable;
  if (status === 409) return copy.stale;
  if (status === 422) return copy.tooLarge;
  return copy.operationError;
}

async function loadGraph(path: string, productId: string, signal?: AbortSignal) {
  try {
    const response = await authenticatedFetch(path, { signal });
    if (!response.ok) return { error: response.status < 500 ? messageFor(response.status) : copy.loadError };
    const body = await response.json() as { graph?: Graph };
    if (body.graph?.productId === productId && Array.isArray(body.graph.edges) && body.graph.cursor?.scheduleVersion)
      return { graph: body.graph };
  } catch { /* Use the same feedback for malformed and unavailable responses. */ }
  return { error: copy.loadError };
}

function blockerText(code: DependencyPreview["blockers"][number]["code"]) {
  if (code === "cycle") return copy.cycle;
  if (code === "duplicate_dependency") return copy.duplicate;
  if (code === "stage_requires_explicit_dates") return copy.stageDates;
  if (code === "missing_boundary" || code === "incomplete_activity_dates") return copy.missingDates;
  return copy.blocker;
}

function dateText(value: string | null) { return value ? formatCivilDate(value) : copy.noDate; }
function interval(value: DependencyDates) { return copy.interval(dateText(value.start), dateText(value.end)); }

export function DependencyManagementDialog({ workspaceId, productId, tree, endpoint, canEdit, onClose, onRefresh, onHistory }: {
  workspaceId: string; productId: string; tree: ScheduleTree; endpoint: Endpoint; canEdit: boolean;
  onClose: () => void; onRefresh: () => boolean | void | Promise<boolean | void>; onHistory: () => void;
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
  const [direction, setDirection] = useState<Direction>("predecessor");
  const [query, setQuery] = useState("");
  const [candidate, setCandidate] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [reason, setReason] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const operation = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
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

  useEffect(() => { if (review) reviewHeading.current?.focus(); }, [review]);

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

  const justification = reason.trim();
  const validReason = justification.length >= 10 && justification.length <= 2000 && !/\p{Cc}/u.test(justification);
  async function confirm() {
    if (!mayEdit || operation.current || !review?.token || review.preview.status !== "ready" || !validReason) return;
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

  const change = review?.preview.dependencyChange;
  return <ChangeHistoryDialog title={copy.title} closeLabel={copy.close} className="dependency-dialog"
    onClose={() => { if (!operation.current) onClose(); }}
    footer={<div className="dependency-dialog__actions">
      {review && !uncertain && <button type="button" disabled={busy} onClick={() => {
        resetReview(); setError(""); queueMicrotask(() => search.current?.focus());
      }}>{copy.back}</button>}
      {saved && <button type="button" disabled={busy} onClick={onHistory}>{copy.history}</button>}
      <button type="button" disabled={busy} onClick={onClose}>{copy.close}</button>
    </div>}>
    <p className="dependency-dialog__context"><strong>{label(endpoint)}</strong>
      <span>{endpoint.kind === "stage" ? copy.stage : copy.activity} · {copy.type}</span></p>
    {graph?.status === "arquivado" && <p>{copy.archived}</p>}
    {loading && <p role="status">{copy.loading}</p>}
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">{copy.saved}</p>}
    {!loading && !graph && <button type="button" disabled={busy} onClick={() => {
      setError(""); void reload(needsSync);
    }}>{messages.retry}</button>}
    {graph && !review && <>
      <div className="dependency-dialog__relationships">
        {(["predecessor", "successor"] as const).map(side => {
          const other = side === "predecessor" ? "successor" : "predecessor";
          const edges = graph.edges.filter(edge => key(edge[other]) === key(endpoint));
          return <section key={side} aria-label={side === "predecessor" ? copy.predecessors : copy.successors}>
            <h3>{side === "predecessor" ? copy.predecessors : copy.successors}</h3>
            {edges.length ? <ul>{edges.map(edge => <li key={edge.id}>
              <span>{label(edge[side])}</span>
              {mayEdit && <button type="button" disabled={busy} aria-label={copy.remove(label(edge[side]))}
                onClick={() => void requestPreview({ kind: "remove_dependency", dependencyId: edge.id })}>{copy.removePreview}</button>}
            </li>)}</ul> : <p>{copy.empty}</p>}
          </section>;
        })}
      </div>
      {mayEdit && <form className="dependency-dialog__form" onSubmit={event => {
        event.preventDefault();
        const item = matches.find(item => item.id === candidate);
        if (!item) return;
        const selected = { kind: endpoint.kind, id: endpoint.id };
        const target = { kind: item.kind, id: item.id };
        void requestPreview({ kind: "add_dependency", predecessor: direction === "predecessor" ? target : selected,
          successor: direction === "predecessor" ? selected : target });
      }}>
        <h3>{copy.add}</h3>
        <label>{copy.direction}<select disabled={busy} value={direction} onChange={event => {
          setDirection(event.target.value === "successor" ? "successor" : "predecessor");
          setCandidate(""); setQuery("");
        }}>
          <option value="predecessor">{copy.predecessor}</option>
          <option value="successor">{copy.successor}</option>
        </select></label>
        <label htmlFor={id + "-search"}>{direction === "predecessor" ? copy.searchPredecessor : copy.searchSuccessor}</label>
        <input ref={search} id={id + "-search"} type="search" disabled={busy} value={query} onChange={event => {
          setQuery(event.target.value); setCandidate("");
        }} />
        {matches.length ? <>
          <label htmlFor={id + "-candidate"}>{copy[direction]}</label>
          <select id={id + "-candidate"} size={5} disabled={busy} value={candidate} onChange={event => setCandidate(event.target.value)}>
            {matches.map(item => <option key={key(item)} value={item.id}>{item.label}</option>)}
          </select>
        </> : <p role="status">{copy.noMatches}</p>}
        <button type="submit" className="jl-button jl-button--secondary" disabled={!candidate || busy}>
          {busy ? copy.reviewing : copy.review}
        </button>
      </form>}
    </>}
    {review && <section className="dependency-dialog__review">
      <h3 ref={reviewHeading} tabIndex={-1}>{copy.preview}</h3>
      {change && <p>{change.kind === "remove" ? copy.removePreview : copy.addPreview}: {label(change.dependency.predecessor)}
        {" → "}{label(change.dependency.successor)}</p>}
      {review.preview.status !== "ready" && <ul role="alert">
        {[...new Set(review.preview.blockers.length ? review.preview.blockers.map(item => item.code === "inbound_conflict"
          ? copy.inbound(label(item.entity), dateText(item.earliestStart)) : blockerText(item.code)) : [copy.blocker])]
          .map(item => <li key={item}>{item}</li>)}
      </ul>}
      {review.preview.status === "ready" && <>
        {review.preview.dateChanges.length ? <>
          <h4>{copy.dateChanges}</h4>
          <ul>{review.preview.dateChanges.map(item => <li key={key(item.entity)}>
            <strong>{label(item.entity)}</strong>
            <span>{copy.dateChange(interval(item.before), interval(item.after))}</span>
          </li>)}</ul>
        </> : <p>{copy.noDateChanges}</p>}
        {[...new Set(review.preview.warnings.map(warning => {
          switch (warning.code) {
            case "fixed_target_conflict": return copy.targetWarning(dateText(warning.targetDate), dateText(warning.proposedEnd));
            case "stage_child_date_discrepancy": return copy.stageChildWarning;
            case "existing_dependency_conflict": return copy.existingConflict;
            case "unverified_optional_days": return copy.calendarWarning;
          }
        }))].map(warning => <p key={warning}>{warning}</p>)}
        {mayEdit && review.token && <form className="dependency-dialog__form" onSubmit={event => {
          event.preventDefault(); void confirm();
        }}>
          <label htmlFor={id + "-reason"}>{copy.reason}</label>
          <textarea id={id + "-reason"} aria-describedby={id + "-reason-hint"} disabled={busy}
            readOnly={uncertain} required minLength={10} maxLength={2000} rows={2}
            value={reason} onChange={event => setReason(event.target.value)} />
          <small id={id + "-reason-hint"}>{copy.reasonHint}</small>
          <button type="submit" className="jl-button jl-button--primary" disabled={!validReason || busy}>
            {change?.kind === "remove" ? copy.confirmRemove : copy.confirmAdd}
          </button>
        </form>}
      </>}
    </section>}
  </ChangeHistoryDialog>;
}
