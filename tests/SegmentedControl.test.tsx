import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "../src/SegmentedControl";

describe("SegmentedControl", () => {
  it("exposes a selected option and supports arrow-key selection", () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Escala" value="day" onChange={onChange}
      options={[{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }, { value: "month", label: "Mês" }]} />);
    const day = screen.getByRole("button", { name: "Dia" });
    const week = screen.getByRole("button", { name: "Semana" });
    expect(day).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(day, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("week");
    expect(document.activeElement).toBe(week);
    fireEvent.keyDown(week, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith("month");
  });
});
