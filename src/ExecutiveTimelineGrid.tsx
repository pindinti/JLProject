import type { TimelineScale, Zoom } from "../domain/schedule-workspace";

export function ExecutiveTimelineGrid({ timeline, zoom }: { timeline: TimelineScale; zoom: Zoom }) {
  const offset = (day: number) => (day - timeline.startDay) * timeline.dayWidth;
  return zoom === "month"
    ? <div className="executive-timeline-grid" aria-hidden="true">
      {timeline.ticks.map((day) => <span key={day} style={{ left: offset(day) }} />)}
    </div>
    : <div className="executive-timeline-grid executive-timeline-grid--regular" aria-hidden="true"
      style={{ backgroundPositionX: offset(timeline.ticks[0] ?? timeline.startDay),
        backgroundSize: `${timeline.dayWidth * (zoom === "week" ? 7 : 1)}px 100%` }} />;
}
