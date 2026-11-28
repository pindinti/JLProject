import { useLayoutEffect, useState, type RefObject } from "react";
import { dayNumber, type TimelineScale } from "../domain/schedule-workspace";

export function fitTimeline(dates: readonly (string | null)[], today: string, width: number): TimelineScale {
  let first = Infinity;
  let last = -Infinity;
  for (const date of dates) {
    const day = date ? dayNumber(date) : NaN;
    if (!Number.isFinite(day)) continue;
    first = Math.min(first, day);
    last = Math.max(last, day);
  }
  if (!Number.isFinite(first)) first = last = dayNumber(today);
  const padding = Math.max(1, Math.ceil((last - first + 1) * 0.04));
  const startDay = first - padding;
  const endDay = last + padding;
  const dayWidth = width / (endDay - startDay + 1);
  const months: TimelineScale["months"] = [];
  const monthStep = Math.max(1, Math.ceil(105 / (28 * dayWidth)));
  const step = monthStep < 3 ? monthStep : monthStep < 12 ? Math.ceil(monthStep / 3) * 3 : Math.ceil(monthStep / 12) * 12;
  for (let day = startDay; day <= endDay;) {
    const next = new Date(day * 86_400_000);
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + step);
    const days = Math.min(next.getTime() / 86_400_000, endDay + 1) - day;
    months.push({ startDay: day, days });
    day += days;
  }
  return { startDay, endDay, dayWidth, width, months, ticks: months.map((month) => month.startDay) };
}

export function useFittedWidth(ref: RefObject<HTMLDivElement | null>, enabled: boolean, labelSelector?: string) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const viewport = ref.current;
    if (!enabled || !viewport) return;
    const label = labelSelector ? viewport.querySelector(labelSelector) : null;
    const measure = () => {
      const available = Math.floor(viewport.clientWidth - (label?.getBoundingClientRect().width ?? 0));
      if (available > 0) setWidth(available);
      viewport.scrollLeft = 0;
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(viewport);
    if (label) observer?.observe(label);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [ref, enabled, labelSelector]);
  return enabled ? width : 0;
}

export function targetLabelWidths<T extends { date: string }>(clusters: readonly T[], scale: TimelineScale) {
  return new Map(clusters.map(({ date }, index) => {
    const next = clusters[index + 1]?.date;
    const day = dayNumber(date);
    const right = next ? dayNumber(next) - day : scale.endDay - day + 0.5;
    return [date, Math.min(180, Math.max(0, right * scale.dayWidth - 30))];
  }));
}

const dayAndMonth = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const monthAndYear = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" });

export function fittedHeaderPeriods(scale: TimelineScale): TimelineScale["months"] {
  if (scale.dayWidth < 68) return scale.months;
  return Array.from({ length: scale.endDay - scale.startDay + 1 }, (_, index) => ({
    startDay: scale.startDay + index, days: 1
  }));
}

export function fittedPeriodLabel(period: TimelineScale["months"][number]) {
  const first = new Date(period.startDay * 86_400_000);
  const last = new Date((period.startDay + period.days - 1) * 86_400_000);
  if (period.days === 1) return dayAndMonth.format(first);
  return monthAndYear.formatRange(first, last);
}
