const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

export function timelineDayLabel(day: number) {
  const date = new Date(day * 86_400_000);
  return { initial: "DSTQQSS"[date.getUTCDay()], weekday: weekday.format(date) };
}
