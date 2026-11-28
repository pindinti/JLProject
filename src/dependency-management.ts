import type { DependencyDates, DependencyEndpoint, FinishToStartDependency } from "../domain/schedule-dependencies";
import { scheduleStageInterval, type ScheduleTree } from "../domain/schedule-workspace";
import { authenticatedFetch } from "./auth";
import { messages } from "./locales/pt-BR";

const copy = messages.dependencyManagement;
export type Endpoint = Pick<DependencyEndpoint, "kind" | "id">;
export type Direction = "predecessor" | "successor";
export type Graph = { productId: string; status: string; cursor: { scheduleVersion: string }; edges: FinishToStartDependency[] };
type Item = Endpoint & DependencyDates & { label: string; name: string; path: string };

function key(item: Endpoint) { return `${item.kind}:${item.id}`; }
export function hierarchyItems(tree: ScheduleTree): Item[] {
  const items: Item[] = [];
  for (const activity of tree.rootActivities ?? []) {
    items.push({ kind: "activity", id: activity.id, name: activity.name, path: copy.root, label: `${copy.root} › ${activity.name}`,
      start: activity.plannedStart, end: activity.plannedEnd });
  }
  for (const discipline of tree.disciplines) for (const stage of discipline.stages) {
    const disciplineName = discipline.shortCode ? `${discipline.name} (${discipline.shortCode})` : discipline.name;
    const stageName = stage.code ? `${stage.displayName} (${stage.code})` : stage.displayName;
    const label = `${disciplineName} › ${stageName}`;
    items.push({ kind: "stage", id: stage.id, name: stageName, path: disciplineName, label, ...scheduleStageInterval(stage) });
    for (const activity of stage.activities) items.push({ kind: "activity", id: activity.id,
      name: activity.name, path: label, label: `${label} › ${activity.name}`, start: activity.plannedStart, end: activity.plannedEnd });
  }
  return items;
}

export function eligibleItems(items: Item[], current: Item, edges: FinishToStartDependency[], direction: Direction): Item[] {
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

export function messageFor(status: number) {
  if (status === 401 || status === 403) return copy.denied;
  if (status === 404) return copy.unavailable;
  if (status === 409) return copy.stale;
  if (status === 422) return copy.tooLarge;
  return copy.operationError;
}

export async function loadGraph(path: string, productId: string, signal?: AbortSignal) {
  try {
    const response = await authenticatedFetch(path, { signal });
    if (!response.ok) return { error: response.status < 500 ? messageFor(response.status) : copy.loadError };
    const body = await response.json() as { graph?: Graph };
    if (body.graph?.productId === productId && Array.isArray(body.graph.edges) && body.graph.cursor?.scheduleVersion)
      return { graph: body.graph };
  } catch { /* Use the same feedback for malformed and unavailable responses. */ }
  return { error: copy.loadError };
}
