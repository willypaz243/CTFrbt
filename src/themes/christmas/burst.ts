import { COLORS } from "./palette";

/** Little drawings, one letter per dot; "c" takes the color of each piece. */
const DRAWINGS = {
  star: [
    "___y___",
    "___y___",
    "__yyy__",
    "yyywyyy",
    "__yyy__",
    "___y___",
    "___y___",
  ],
  gift: [
    "__y_y__",
    "___y___",
    "cccyccc",
    "cccyccc",
    "yyyyyyy",
    "cccyccc",
    "cccyccc",
  ],
  cane: ["_rwr_", "r___w", "w___r", "____w", "____r", "____w", "____r"],
  tree: [
    "___y___",
    "___g___",
    "__ggg__",
    "__grg__",
    "_ggggg_",
    "_gyggg_",
    "gggggrg",
    "___n___",
  ],
  flake: [
    "___w___",
    "_w_w_w_",
    "__www__",
    "wwwwwww",
    "__www__",
    "_w_w_w_",
    "___w___",
  ],
  ball: ["__k__", "_ccc_", "cwccc", "ccccc", "_ccc_"],
  bulb: ["_kk_", "cccc", "cwcc", "cccc", "_cc_"],
  light: ["c"],
} as const;

export type Drawing = keyof typeof DRAWINGS;

const INK: Record<string, string> = {
  r: COLORS.red,
  g: COLORS.green,
  y: "#ffd24a",
  w: COLORS.white,
  k: "#8a8a92",
  n: "#8a5a33",
};
export const TINTS = ["#ff3b4e", "#ffc62e", "#25e59a", "#3f95ff"];

const DOT = 3; // px
const GLOW = 9;
export const BURST_S = 3;
const DRAG = 2.3;
const FALL = 560; // px per second, each second
const COUNTS: [Drawing, number][] = [
  ["light", 70],
  ["flake", 12],
  ["bulb", 12],
  ["star", 8],
  ["ball", 8],
  ["gift", 7],
  ["cane", 6],
  ["tree", 6],
];

export interface Piece {
  drawing: Drawing;
  tint: number;
  vx: number; // px per second when it starts
  vy: number;
  scale: number;
  angle: number;
  spin: number;
  life: number; // seconds
}

/** Everything that comes out; `size` is 1 on a computer and less on a phone. */
export function createBurst(
  size: number,
  random: () => number = Math.random,
): Piece[] {
  const between = (a: number, b: number) => a + (b - a) * random();
  return COUNTS.flatMap(([drawing, count]) =>
    Array.from({ length: Math.round(count * size) }, () => {
      const way = random() * Math.PI * 2;
      const speed = between(260, drawing === "light" ? 1700 : 1350) * size;
      return {
        drawing,
        tint: Math.floor(random() * TINTS.length),
        vx: Math.cos(way) * speed * 1.2, // screens are wide
        vy: Math.sin(way) * speed - 160 * size,
        scale: drawing === "light" ? between(0.8, 2.2) : between(0.75, 1.25),
        angle: between(-0.5, 0.5),
        spin: between(-3, 3),
        life: between(BURST_S * 0.5, BURST_S),
      };
    }),
  );
}

/** Where a piece is `time` seconds after the burst, from its center. */
export function pieceAt(piece: Piece, time: number) {
  const braked = (1 - Math.exp(-DRAG * time)) / DRAG;
  const left = 1 - time / piece.life;
  return {
    x: piece.vx * braked,
    y: piece.vy * braked + (FALL / DRAG) * (time - braked),
    angle: piece.angle + piece.spin * braked,
    alpha: Math.max(0, Math.min(1, left * 3)),
  };
}

/** Draws one piece once; frames only copy the resulting image. */
export function drawPiece(
  drawing: Drawing,
  tint: number,
  dpr: number,
): HTMLCanvasElement {
  const rows = DRAWINGS[drawing];
  const canvas = document.createElement("canvas");
  canvas.width = (rows[0].length * DOT + GLOW * 2) * dpr;
  canvas.height = (rows.length * DOT + GLOW * 2) * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.scale(dpr, dpr);
  const shines = drawing === "light" || drawing === "bulb";
  ctx.shadowColor = TINTS[tint];
  ctx.shadowBlur = shines ? GLOW * dpr : 0;
  rows.forEach((row, y) =>
    [...row].forEach((letter, x) => {
      if (letter === "_") return;
      ctx.fillStyle = letter === "c" ? TINTS[tint] : INK[letter];
      ctx.fillRect(GLOW + x * DOT, GLOW + y * DOT, DOT, DOT);
    }),
  );
  return canvas;
}
