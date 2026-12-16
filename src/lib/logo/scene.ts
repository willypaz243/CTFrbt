import { CAP, LETTER, STRIDE } from "./points";

/** From dark to bright: each side of the figure reads as one symbol. */
export const SYMBOLS = [".", "=", "/", "1", "0"];
const LEVELS = SYMBOLS.length;

export interface Material {
  /** One color per symbol. */
  tones: string[];
  /** Extra light, for something soft and pale. */
  lift: number;
  /** Strength of the highlight. */
  gloss: number;
}

export const SNOW: Material = {
  tones: ["#c8c8c8", "#dcdcdc", "#ebebeb", "#f7f7f7", "#ffffff"],
  lift: 0.28,
  gloss: 0,
};

/** The logo is black and white. `CAP` is snow. */
export const BASE_MATERIALS: Material[] = [
  {
    tones: ["#5e5e5e", "#7f7f7f", "#ababab", "#dadada", "#ffffff"],
    lift: 0,
    gloss: 0,
  },
  SNOW,
];

/** What a theme puts on the logo. */
export interface Decoration {
  materials: Material[];
  /** Points for this frame, in the same format as the letters. */
  points: (
    time: number,
    swing: number,
  ) => { data: Float32Array; count: number };
  /** Snow settles on the letters. */
  snowy: boolean;
}

export interface Pose {
  turnX: number;
  turnY: number;
  float: number;
}

export interface Grid {
  columns: number;
  rows: number;
  /** Cells per logo width. */
  scale: number;
  /** 0 for nothing; otherwise see `cellLook`. */
  cells: Uint8Array;
  depth: Float32Array;
}

const CAMERA = 2.1;
const SNOW_FROM = 3; // seconds
const SNOW_UNTIL = 26;

export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

export function smooth(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

export function createGrid(columns: number, rows: number, scale: number): Grid {
  const size = columns * rows;
  return {
    columns,
    rows,
    scale,
    cells: new Uint8Array(size),
    depth: new Float32Array(size),
  };
}

export function cellLook(cell: number): { material: number; level: number } {
  return {
    material: Math.floor((cell - 1) / LEVELS),
    level: (cell - 1) % LEVELS,
  };
}

/** It rocks from side to side, so the name never reads backwards. */
export function restingPose(time: number): Pose {
  return {
    turnX: Math.sin(time * 0.3) * 0.13 + 0.06,
    turnY: Math.sin(time * 0.5) * 0.5,
    float: Math.sin(time * 0.9) * 0.012,
  };
}

export function clearGrid(grid: Grid): void {
  grid.cells.fill(0);
  grid.depth.fill(-Infinity);
}

/** Drops the turned points on the grid; the nearest one gives each cell. */
export function drawPoints(
  grid: Grid,
  points: Float32Array,
  count: number,
  pose: Pose,
  time: number,
  materials: Material[],
  snowy: boolean,
): void {
  const { columns, rows, scale, cells, depth } = grid;
  const cosY = Math.cos(pose.turnY);
  const sinY = Math.sin(pose.turnY);
  const cosX = Math.cos(pose.turnX);
  const sinX = Math.sin(pose.turnX);
  const sway = 0.22 * Math.sin(time * 0.4);
  const size = Math.hypot(sway - 0.42, 0.6, 0.78);
  const lightX = (sway - 0.42) / size;
  const lightY = 0.6 / size;
  const lightZ = 0.78 / size;
  const settled = snowy ? smooth(SNOW_FROM, SNOW_UNTIL, time) : 0;

  for (let i = 0, end = count * STRIDE; i < end; i += STRIDE) {
    const x = points[i];
    let y = points[i + 1];
    const z = points[i + 2];
    const nx = points[i + 3];
    const ny = points[i + 4];
    const nz = points[i + 5];
    let material = points[i + 6];
    const grain = points[i + 7];

    const backZ = z * cosY - x * sinY;
    const backNz = nz * cosY - nx * sinY;
    const faceZ = ny * sinX + backNz * cosX;
    if (faceZ * (CAMERA - y * sinX - backZ * cosX) < -0.12) continue;

    if (material === CAP) {
      const snow = settled * (0.45 + 0.55 * Math.sin(x * 47 + 1) ** 2);
      if (snow > grain * 0.8) y += 0.014 * snow;
      else material = LETTER;
    }

    const nearZ = y * sinX + backZ * cosX;
    const zoom = (scale * CAMERA) / (CAMERA - nearZ);
    const column = Math.floor(columns / 2 + (x * cosY + z * sinY) * zoom);
    const row = Math.floor(
      rows / 2 - (y * cosX - backZ * sinX + pose.float) * zoom,
    );
    if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
    const cell = row * columns + column;
    if (nearZ <= depth[cell]) continue;
    depth[cell] = nearZ;

    const faceX = nx * cosY + nz * sinY;
    const faceY = ny * cosX - backNz * sinX;
    const lit = faceX * lightX + faceY * lightY + faceZ * lightZ;
    let light = 0.06 + 0.86 * Math.max(0, lit);
    if (material === LETTER) {
      // Clear-cut sides, or the name is hard to read.
      if (nz > 0.9)
        light = 0.72 + 0.1 * Math.sin(x * 4.2 - time * 0.9 + y * 2.5);
      else if (nz > 0.3) light = ny * 0.6 - nx * 0.45 > 0.1 ? 0.95 : 0.5;
      else light = Math.min(0.36, light * 0.55);
    } else {
      const { lift, gloss } = materials[material];
      light += lift + (grain - 0.5) * 0.22 * Math.sign(lift);
      if (gloss) {
        const shine = (faceX * lightX + faceY * lightY) * 0.6 + faceZ * 0.75;
        light = light * 1.05 + gloss * Math.max(0, shine) ** 14;
      }
    }
    const level = Math.min(LEVELS - 1, Math.floor(clamp(light) * LEVELS));
    cells[cell] = 1 + material * LEVELS + level;
  }
}
