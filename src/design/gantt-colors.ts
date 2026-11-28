export const ganttPresetColors = [
  "#52694D", "#8D9A89", "#54738C", "#497D78", "#A68750",
  "#A96C54", "#A36572", "#817296", "#626A66"
] as const;

function hexLuminance(background: string): number | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(background);
  if (!match) return null;
  const linear = match.slice(1).map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function ganttTextColor(background: string): string {
  return (hexLuminance(background) ?? 0) > 0.179 ? "#252B28" : "#FFFFFF";
}

export function ganttScreenTextColor(background: string): string {
  return (hexLuminance(background) ?? 0) >= Math.sqrt(0.0525) - 0.05 ? "#000000" : "#FFFFFF";
}

export interface MilestoneLabelLayout {
  id: string;
  name: string;
  left: number;
  width: number;
  lane: number;
}

export function layoutMilestoneLabels(
  targets: readonly { id: string; name: string; targetDate: string }[],
  position: (date: string) => number,
  timelineWidth: number
): MilestoneLabelLayout[] {
  const lanes: number[] = [];
  const layouts: MilestoneLabelLayout[] = [];
  const availableWidth = Math.max(0, timelineWidth);
  const ordered = targets.map((target) => {
    const marker = position(target.targetDate);
    const width = Math.min(208, availableWidth, Math.max(56, target.name.length * 7 + 12));
    const left = Math.min(Math.max(0, marker + 8), Math.max(0, availableWidth - width));
    return { ...target, marker, left, right: left + width, width };
  }).sort((left, right) => left.marker - right.marker || left.id.localeCompare(right.id));

  for (const label of ordered) {
    let lane = lanes.findIndex((laneEnd) => label.left >= laneEnd + 8);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = label.right;
    layouts.push({ id: label.id, name: label.name, left: label.left, width: label.width, lane });
  }
  return layouts;
}
