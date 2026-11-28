import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ColorField } from "../src/ColorField";
import { ganttPresetColors, layoutMilestoneLabels } from "../src/design/gantt-colors";
import { rememberRecentCustomColor } from "../src/recent-color-history";

describe("Gantt color controls", () => {
  beforeEach(() => localStorage.clear());

  it("offers the documented nine color presets and retains a saved custom value", () => {
    const onChange = vi.fn();
    render(<ColorField id="test-color" label="Cor" value="#AA4557" onChange={onChange} />);
    const disclosure = screen.getByText("#AA4557").closest("details")!;
    expect(disclosure).not.toHaveAttribute("open");
    fireEvent.click(disclosure.querySelector("summary")!);

    expect(ganttPresetColors).toEqual([
      "#52694D", "#8D9A89", "#54738C", "#497D78", "#A68750", "#A96C54", "#A36572", "#817296", "#626A66"
    ]);
    expect(screen.getAllByRole("button")).toHaveLength(9);
    expect(screen.getByLabelText("Código hexadecimal")).toHaveValue("#AA4557");
    expect(screen.getByLabelText("Selecionar cor personalizada para Cor", { selector: "input" })).toHaveValue("#aa4557");
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Selecionar cor #52694D" }));
    expect(onChange).toHaveBeenCalledWith("#52694D");
  });

  it("accepts arbitrary valid hexadecimal colors without restricting the preset palette", () => {
    const onChange = vi.fn();
    render(<ColorField id="test-color" label="Cor do marco" value="#AA4557" onChange={onChange} />);
    fireEvent.click(screen.getByText("#AA4557").closest("summary")!);
    const hex = screen.getByLabelText("Código hexadecimal");
    fireEvent.change(hex, { target: { value: "#12aBcD" } });
    expect(onChange).toHaveBeenCalledWith("#12aBcD");
    expect(hex).toBeValid();
    fireEvent.change(hex, { target: { value: "#1234" } });
    expect(hex).toBeInvalid();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("shows per-user recent colors and selects one through the regular color callback", () => {
    const userId = "color-field-user";
    rememberRecentCustomColor(userId, "#a1b2c3");
    const onChange = vi.fn();
    render(<ColorField id="test-color" label="Cor" value="#445566" userId={userId} onChange={onChange} />);
    fireEvent.click(screen.getByText("#445566").closest("summary")!);

    expect(screen.getByText("Últimas cores utilizadas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar cor #A1B2C3" }));
    expect(onChange).toHaveBeenCalledWith("#A1B2C3");
  });
});

describe("milestone label layout", () => {
  it("keeps complete names and places close milestones on separate lanes", () => {
    const labels = layoutMilestoneLabels([
      { id: "one", name: "Synthetic imported target name one", targetDate: "2026-11-10" },
      { id: "two", name: "Synthetic target name two", targetDate: "2026-11-11" },
      { id: "three", name: "Distant target", targetDate: "2026-12-10" }
    ], (date) => date === "2026-11-10" ? 100 : date === "2026-11-11" ? 120 : 500, 800);

    expect(labels.map(({ name }) => name)).toEqual([
      "Synthetic imported target name one", "Synthetic target name two", "Distant target"
    ]);
    expect(labels[0]?.lane).not.toBe(labels[1]?.lane);
    expect(labels[2]?.lane).toBe(labels[0]?.lane);
    expect(labels[0]!.left + labels[0]!.width).toBeLessThanOrEqual(labels[2]!.left);
  });

  it("keeps labels within the timeline when a name exceeds available space", () => {
    const [label] = layoutMilestoneLabels([
      { id: "long", name: "A very long target name that cannot fit", targetDate: "2026-11-10" }
    ], () => 20, 120);
    expect(label).toMatchObject({ left: 0, width: 120, lane: 0 });
  });
});
