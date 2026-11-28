import { expect, it } from "vitest";
import { dayNumber, timelineDateAtPosition, timelinePosition } from "../domain/schedule-workspace";
import { fittedHeaderPeriods, fittedPeriodLabel, fitTimeline, targetLabelWidths } from "../src/fitted-timeline";
import { timelineDayLabel } from "../src/timeline-label";

it("fits civil dates, including far targets, through the same reversible timeline geometry", () => {
  const first = "2026-11-30";
  const last = "2034-01-01";
  const scale = fitTimeline([first, null, last], "2020-01-01", 384);
  expect(scale.width).toBe(384);
  expect(timelinePosition(scale, first)).toBeGreaterThan(0);
  expect(timelinePosition(scale, last) + scale.dayWidth).toBeLessThan(384);
  expect(timelineDateAtPosition(scale, timelinePosition(scale, last) + scale.dayWidth / 2)).toBe(last);
  expect(scale.months.reduce((sum, period) => sum + period.days, 0)).toBe(scale.endDay - scale.startDay + 1);
  expect(scale.ticks.length).toBeLessThan(8);
});

it("keeps narrow and empty fitted ranges finite and limits label collisions", () => {
  const today = "2026-11-30";
  const scale = fitTimeline([null], today, 120);
  expect(timelinePosition(scale, today)).toBe(40);
  const widths = targetLabelWidths([{ date: today }, { date: "2026-12-01" }], scale);
  expect(widths.get(today)).toBe(10);
});

it("formats Portuguese weekday initials from civil days across a month boundary", () => {
  const monday = dayNumber("2026-11-30");
  expect(Array.from({ length: 7 }, (_, index) => timelineDayLabel(monday + index).initial).join("")).toBe("STQQSSD");
  expect(timelineDayLabel(monday).weekday).toBe("segunda-feira");
});

it("labels fitted bands with distinct civil periods while retaining the original geometry", () => {
  const short = fitTimeline(["2027-01-31", "2027-02-01"], "2027-01-31", 600);
  const daily = fittedHeaderPeriods(short);
  expect(daily).toHaveLength(short.endDay - short.startDay + 1);
  expect(fittedPeriodLabel(daily[1])).toMatch(/31.*jan/);
  expect(fittedPeriodLabel(daily[2])).toMatch(/01.*fev/);
  expect(short.dayWidth).toBe(150);

  const medium = fitTimeline(["2027-01-01", "2027-12-31"], "2027-01-01", 550);
  const labels = fittedHeaderPeriods(medium).map(fittedPeriodLabel);
  expect(labels.some((label) => /mar.*mai.*2027/.test(label))).toBe(true);
  expect(new Set(labels).size).toBe(labels.length);
  expect(medium.ticks).toEqual(medium.months.map(({ startDay }) => startDay));
});
