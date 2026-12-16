import { clamp } from "@/lib/logo/scene";

/** Moments of the entry, in seconds. */
export const TIMES = {
  blink: 0.15,
  letters: 0.3,
  bar: 0.8,
  pull: 1.95, // everything falls to the center
  open: 2.3, // SCESI opens from the center
  end: 4.5, // the window arrives
};
export const BLINK_SECONDS = 0.075;
export const LETTERS_SECONDS = 0.42;

export interface Block {
  /** In blocks, from the top left corner of the word. */
  x: number;
  y: number;
  color: string;
}

/** What a theme can change. */
export interface IntroLook {
  /** Blocks added to the word. */
  extra: Block[];
  /** Color of the stripes of the bar. */
  stripe: string | null;
  /** Colors of the dots the wave turns on. */
  lights: string[];
}

export const PLAIN_LOOK: IntroLook = {
  extra: [],
  stripe: null,
  lights: ["#ffffff"],
};

const WORD = [
  ".###..###.####..###.#",
  "#....#....#....#....#",
  ".##..#....###...##..#",
  "...#.#....#.......#.#",
  "###...###.####.###..#",
  "",
  ".######.######.######",
  "##........##...##....",
  "##........##...#####.",
  "##........##...##....",
  ".######...##...##....",
];
export const WORD_COLUMNS = 21;
export const WORD_ROWS = WORD.length;

/** SCESI over CTF, in blocks. */
export const WORD_BLOCKS: Block[] = WORD.flatMap((row, y) =>
  [...row].flatMap((mark, x) =>
    mark === "#" ? [{ x, y, color: "#fff" }] : [],
  ),
);

export interface Layout {
  unit: number;
  left: number;
  top: number;
  bar: { x: number; y: number; width: number; height: number };
}

export function introLayout(width: number, height: number): Layout {
  const narrow = width < 700;
  const word = width * (narrow ? 0.54 : 0.27);
  const unit = Math.max(
    4,
    Math.round(Math.min(word / WORD_COLUMNS, height * 0.026)),
  );
  const barWidth = Math.round(width * (narrow ? 0.7 : 0.39));
  return {
    unit,
    left: Math.round((width - WORD_COLUMNS * unit) / 2),
    top: Math.round(height * 0.43 - (WORD_ROWS * unit) / 2),
    bar: {
      x: Math.round((width - barWidth) / 2),
      y: Math.round(height * 0.69),
      width: barWidth,
      height: Math.round(clamp(height * 0.06, 20, 64)),
    },
  };
}

// The bar moves in jumps: [part of its time, how full].
const JUMPS = [
  [0, 0.04],
  [0.14, 0.1],
  [0.3, 0.23],
  [0.46, 0.49],
  [0.64, 0.93],
  [0.9, 1],
];

/** How full the bar is, from 0 to 1. */
export function barProgress(time: number): number {
  const part = (time - TIMES.bar) / (TIMES.pull - TIMES.bar);
  return JUMPS.findLast(([from]) => part >= from)?.[1] ?? 0;
}

/** How far a piece has fallen to the center; `delay` (0–1) is its own. */
export function fallen(time: number, delay: number): number {
  const part = (time - TIMES.pull) / (TIMES.open - TIMES.pull);
  return clamp((part - delay * 0.25) / 0.75) ** 2.2;
}

/** Whether the wave has uncovered a place `distance` logo widths away. */
export function isOpen(time: number, distance: number, delay: number): boolean {
  return time - TIMES.open >= distance / 1.25 + delay * 0.2;
}
