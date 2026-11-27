// @vitest-environment node
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { civilFromDay, dayNumber, makeTimeline, type VisibleRow } from "../domain/schedule-workspace";
import { dependencyLines } from "../src/dependency-lines";
import type { FinishToStartDependency } from "../domain/schedule-dependencies";

const runtime = globalThis as typeof globalThis & { process?: {
  env?: Record<string, string | undefined>;
  version?: string;
  platform?: string;
  arch?: string;
  stdout?: { write(value: string): unknown };
} };
const enabled = runtime.process?.env?.RUN_DEPENDENCY_BENCHMARK === "1";
const benchmarkStart = "2026-11-27";
const baseDay = dayNumber(benchmarkStart);
const rowCount = 2000;
const sourceCount = rowCount / 2;
const rowHeight = 36;
const scale = makeTimeline({ disciplines: [] }, [], "week", benchmarkStart);
const rows: VisibleRow[] = Array.from({ length: rowCount }, (_, index) => {
  const startDay = baseDay + (index < sourceCount ? index % 30 : 15 + index % 30);
  const start = civilFromDay(startDay);
  return { key: `stage:synthetic-${index}`, id: `synthetic-${index}`, kind: "stage", label: `Stage ${index}`,
    start, end: civilFromDay(startDay + 3), hasChildren: false, expanded: false };
});

function graph(edgeCount: number): FinishToStartDependency[] {
  return Array.from({ length: edgeCount }, (_, index) => ({
    id: `synthetic-edge-${index}`,
    predecessor: { productId: "synthetic-product", kind: "stage", id: `synthetic-${index % sourceCount}` },
    successor: { productId: "synthetic-product", kind: "stage", id: `synthetic-${sourceCount + (index * 37 % sourceCount)}` },
  }));
}

function median(values: number[]): number {
  return values.sort((left, right) => left - right)[Math.floor(values.length / 2)];
}

describe("synthetic dependency renderer benchmark", () => {
  it.skipIf(!enabled)("measures geometry and SVG serialization through the supported edge limit", () => {
    const environment = { node: runtime.process?.version ?? "unknown", platform: runtime.process?.platform ?? "unknown",
      arch: runtime.process?.arch ?? "unknown", rows: rowCount };
    const measurements: Record<string, unknown>[] = [];

    for (const edgeCount of [100, 500, 1000, 2500, 5000]) {
      const edges = graph(edgeCount);
      const geometryTimes: number[] = [];
      const renderTimes: number[] = [];
      for (let iteration = 0; iteration < 6; iteration++) {
        const geometryStart = performance.now();
        const lines = dependencyLines(edges, rows, scale, rowHeight);
        const geometryElapsed = performance.now() - geometryStart;
        expect(lines).toHaveLength(edgeCount);

        const renderStart = performance.now();
        const markup = renderToStaticMarkup(createElement("svg", { viewBox: "0 0 12000 72000" },
          lines.map(line => createElement("path", { key: line.id, d: line.path, fill: "none" }))));
        const renderElapsed = performance.now() - renderStart;
        expect((markup.match(/<path\b/g) ?? []).length).toBe(edgeCount);
        if (iteration > 0) {
          geometryTimes.push(geometryElapsed);
          renderTimes.push(renderElapsed);
        }
      }
      measurements.push({ edges: edgeCount, geometryMedianMs: Number(median(geometryTimes).toFixed(3)),
        svgSerializationMedianMs: Number(median(renderTimes).toFixed(3)) });
    }

    const result = JSON.stringify({ benchmark: "dependency-geometry-and-svg-serialization", environment, measurements });
    if (runtime.process?.stdout) runtime.process.stdout.write(`${result}\n`);
    else console.log(result);
  });
});
