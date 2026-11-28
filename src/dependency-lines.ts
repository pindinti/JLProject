import type { FinishToStartDependency } from "../domain/schedule-dependencies";
import { timelineInterval, timelinePosition, type TimelineScale, type VisibleRow } from "../domain/schedule-workspace";

export function dependencyKey(endpoint: { kind: string; id: string }) {
  return `${endpoint.kind}:${endpoint.id}`;
}

export function dependencyLines(edges: readonly FinishToStartDependency[], rows: readonly VisibleRow[],
  scale: TimelineScale, rowHeight: number) {
  const anchors = new Map(rows.map((row, index) => {
    const bar = timelineInterval(scale, row.start, row.end);
    return [row.key, {
      start: row.start ? bar?.left ?? timelinePosition(scale, row.start) - 6 : null,
      end: row.end ? (bar ? bar.left + bar.width : timelinePosition(scale, row.end) + 6) : null,
      y: (index + 0.5) * rowHeight - 0.5
    }];
  }));
  return edges.flatMap(edge => {
    const from = dependencyKey(edge.predecessor);
    const to = dependencyKey(edge.successor);
    const source = anchors.get(from);
    const target = anchors.get(to);
    if (!source || !target || source.end === null || target.start === null) return [];
    const { end: x, y } = source;
    const { start: tx, y: ty } = target;
    const rail = y + Math.sign(ty - y) * (rowHeight / 2);
    const middle = (x + tx) / 2;
    const path = tx - x >= 16
      ? `M${x} ${y}H${middle}V${ty}H${tx}`
      : `M${x} ${y}H${x + 8}V${rail}H${tx - 8}V${ty}H${tx}`;
    return [{ id: edge.id, from, to, path }];
  });
}
