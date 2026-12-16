/**
 * The score of several players over time, as steps: points change at once.
 * Everything is in percent of the plot, so it fits any size without measuring.
 */
export type ScoreChange = [at: number, total: number];

export interface Race {
  /** Percent across for a moment, and back. */
  x: (at: number) => number;
  at: (x: number) => number;
  /** Percent down for a score. */
  y: (score: number) => number;
  times: { at: number; label: string }[];
  scores: number[];
}

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const SHORTEST = 10 * MINUTE;
const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440];
const MAX_TIMES = 6;
const MAX_SCORES = 5;

/** 1, 2 or 5 times a power of ten: the smallest that gives a few lines. */
function scoreStep(top: number): number {
  for (let power = 10; ; power *= 10)
    for (const unit of [1, 2, 5])
      if (top / (unit * power) <= MAX_SCORES) return unit * power;
}

const timeLabel = (at: number, long: boolean) =>
  new Date(at).toLocaleString(
    "es",
    long
      ? { day: "numeric", month: "short" }
      : { hour: "2-digit", minute: "2-digit", hour12: false },
  );

/** `null` while nobody has moved. */
export function createRace(lines: ScoreChange[][], until: number): Race | null {
  const all = lines.flat();
  if (all.length === 0) return null;
  const first = Math.min(...all.map(([at]) => at));
  const end = Math.max(until, ...all.map(([at]) => at));
  const start = Math.min(first, end - SHORTEST) - (end - first) * 0.03;
  const span = end - start;

  const top = Math.max(...all.map(([, total]) => total), 10);
  const bottom = Math.min(...all.map(([, total]) => total), 0);
  const step = scoreStep(top);
  const ceiling = Math.ceil(top / step) * step;

  const timeStep =
    (TIME_STEPS.find((n) => span / (n * MINUTE) <= MAX_TIMES) ?? 0) * MINUTE ||
    Math.ceil(span / DAY / MAX_TIMES) * DAY;
  // Counted from the local midnight, so the hours come out whole.
  const offset = new Date(start).getTimezoneOffset() * MINUTE;
  const times = [];
  let at = Math.ceil((start - offset) / timeStep) * timeStep + offset;
  for (; at <= end; at += timeStep)
    times.push({ at, label: timeLabel(at, timeStep >= DAY) });

  return {
    x: (moment) => ((moment - start) / span) * 100,
    at: (x) => start + (x / 100) * span,
    y: (score) => ((ceiling - score) / (ceiling - bottom)) * 100,
    times,
    scores: Array.from({ length: ceiling / step + 1 }, (_, i) => i * step),
  };
}

/** Corners of the line of a player, from zero up to the end of the plot. */
export function steps(
  { x, y }: Race,
  changes: ScoreChange[],
): [x: number, y: number][] {
  let last = y(0);
  const corners: [number, number][] = [[0, last]];
  for (const [at, total] of changes) {
    corners.push([x(at), last], [x(at), y(total)]);
    last = y(total);
  }
  return [...corners, [100, last]];
}

/** The total of a player at a given moment. */
export const totalAt = (changes: ScoreChange[], moment: number): number =>
  changes.findLast(([at]) => at <= moment)?.[1] ?? 0;

/** Moves labels apart, keeping their order and staying inside the plot. */
export function spread(positions: number[], gap: number): number[] {
  const order = positions.map((_, i) => i);
  order.sort((a, b) => positions[a] - positions[b] || a - b);
  const placed = [...positions];
  let free = 0;
  for (const i of order) {
    placed[i] = Math.max(placed[i], free);
    free = placed[i] + gap;
  }
  let limit = 100;
  for (const i of order.reverse()) {
    placed[i] = Math.min(placed[i], limit);
    limit = placed[i] - gap;
  }
  return placed;
}
