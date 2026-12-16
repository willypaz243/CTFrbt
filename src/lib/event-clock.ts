export interface EventTimes {
  startTime: string | null;
  endTime: string | null;
}

/** What the clock of the event says at a moment; `left` in seconds. */
export function eventClock(
  { startTime, endTime }: EventTimes,
  now: number,
): { label: string; left: number | null } | null {
  if (!startTime) return null;
  const until = (date: string) =>
    Math.max(0, Math.ceil((Date.parse(date) - now) / 1000));
  if (now < Date.parse(startTime))
    return { label: "Empieza en", left: until(startTime) };
  if (!endTime) return { label: "En vivo", left: null };
  if (now < Date.parse(endTime))
    return { label: "En vivo, termina en", left: until(endTime) };
  return { label: "El evento terminó", left: null };
}

/** Days, hours, minutes and seconds, with two digits. */
export const clockParts = (seconds: number): [value: string, unit: string][] =>
  (
    [
      [Math.floor(seconds / 86_400), "días"],
      [Math.floor(seconds / 3600) % 24, "horas"],
      [Math.floor(seconds / 60) % 60, "min"],
      [seconds % 60, "seg"],
    ] as const
  ).map(([value, unit]) => [String(value).padStart(2, "0"), unit]);

/** "sábado, 19 de diciembre, de 10:00 a 18:00", in the time of who reads it. */
export function eventDate({ startTime, endTime }: EventTimes): string {
  if (!startTime) return "";
  const start = new Date(startTime);
  const day = (date: Date) =>
    date.toLocaleDateString("es", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  const hour = (date: Date) =>
    date.toLocaleTimeString("es", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  if (!endTime) return `${day(start)}, desde las ${hour(start)}`;
  const end = new Date(endTime);
  return day(start) === day(end)
    ? `${day(start)}, de ${hour(start)} a ${hour(end)}`
    : `del ${day(start)}, ${hour(start)}, al ${day(end)}, ${hour(end)}`;
}
