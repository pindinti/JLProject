import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const styles = readFileSync("src/styles.css", "utf8");
const tokens = readFileSync("src/design/jlproject-tokens.css", "utf8");

describe("compact schedule density styles", () => {
  it("sets synchronized table and Gantt rows to 30px and keeps row controls compact", () => {
    const compactTokens = tokens.match(/\[data-density="compact"\]\s*\{([^}]+)\}/)?.[1] ?? "";
    expect(compactTokens).toContain("--jl-table-row-height: 30px");
    expect(compactTokens).toContain("--jl-gantt-row-height: 30px");
    expect(styles).toMatch(/\.workspace-table-row,\s*\.workspace-chart-row\s*\{[^}]*height:\s*var\(--jl-table-row-height\)/);
    expect(styles).toContain("grid-template-columns: minmax(0, 1fr) 6rem 6rem;");
    expect(styles).toContain(".workspace-inline-actions button.workspace-icon-action {");
    expect(styles).toContain("min-height: 24px;");
    expect(styles).toMatch(/\.workspace-row-actions button\.jl-context-menu__trigger\s*\{[^}]*min-height:\s*28px/);
  });

  it("overrides activity name hover and styles selected and shared-hover rows", () => {
    expect(styles).toMatch(/\.schedule-workspace \.workspace-row-name:not\(:disabled\):hover\s*\{\s*background:\s*transparent;\s*\}/);
    expect(styles).toMatch(/\.workspace-table-row\.selected,[\s\S]*?\.workspace-chart-row\.selected,[\s\S]*?\.workspace-table-row\.is-hovered,[\s\S]*?\.workspace-chart-row\.is-hovered\s*\{ background: color-mix\(in srgb, var\(--jl-primary-soft\) 58%, transparent\); \}/);
    expect(styles).not.toMatch(/\.workspace-(?:table|chart)-row:hover/);
  });
});
