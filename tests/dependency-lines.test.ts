import { describe, expect, it } from "vitest";
import { dayNumber, makeTimeline, type VisibleRow } from "../domain/schedule-workspace";
import { dependencyLines } from "../src/dependency-lines";

const date = (day: number) => `2026-11-${String(day).padStart(2, "0")}`;
const row = (id: string, start: number | null, end: number | null): VisibleRow => ({
  key: `stage:${id}`, id, kind: "stage", label: id,
  start: start === null ? null : date(start), end: end === null ? null : date(end), hasChildren: false, expanded: false
});
const edge = (from: string, to: string) => ({
  id: `${from}-${to}`, predecessor: { kind: "stage" as const, id: from, productId: "product" },
  successor: { kind: "stage" as const, id: to, productId: "product" }
});
const scale = { ...makeTimeline({ disciplines: [] }, [], "week", date(1)), startDay: dayNumber(date(1)), dayWidth: 10 };

describe("Gantt dependency geometry", () => {
  it("routes from the rendered finish edge to the rendered start edge at each zoom and row height", () => {
    const rows = [row("a", 2, 3), row("b", 7, 7)];
    expect(dependencyLines([edge("a", "b")], rows, scale, 40)[0].path).toBe("M30 19.5H45V59.5H60");
    expect(dependencyLines([edge("a", "b")], rows, { ...scale, dayWidth: 20 }, 30)[0].path)
      .toBe("M60 14.5H90V44.5H120");
  });

  it("routes overlapping dates through a row gutter and anchors to partial markers", () => {
    expect(dependencyLines([edge("a", "b")], [row("b", 3, null), row("a", null, 5)], scale, 40)[0].path)
      .toBe("M46 59.5H54V39.5H6V19.5H14");
  });

  it("omits hidden and undated endpoints even when another row occupies the same time", () => {
    const rows = [row("a", 2, 3), row("ancestor", 7, 7), row("undated", null, null)];
    expect(dependencyLines([edge("a", "collapsed"), edge("a", "undated")], rows, scale, 40)).toEqual([]);
  });

  it("emits one path per edge in a dense set and drops links to rows removed from the view", () => {
    const sources = Array.from({ length: 16 }, (_, index) => row(`from-${index}`, 2, 6));
    const targets = Array.from({ length: 16 }, (_, index) => row(`to-${index}`, 5, 8));
    const edges = sources.flatMap(source => targets.map(target => edge(source.id, target.id)));
    const all = dependencyLines(edges, [...sources, ...targets], scale, 40);
    const reduced = dependencyLines(edges, [...sources, ...targets.slice(8)], scale, 40);
    expect(new Set(all.map(line => line.id)).size).toBe(256);
    expect(reduced).toHaveLength(128);
    expect(reduced.every(line => /H-?\d+V/.test(line.path))).toBe(true);
  });
});
