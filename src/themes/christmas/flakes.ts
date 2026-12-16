import { pickColor, type FlakeColor } from "./palette";

export type LayerName = "far" | "middle" | "near";

interface Layer {
  /** Flakes on a 1280x720 screen. */
  count: number;
  fontSize: number;
  scale: [number, number];
  /** Screen heights per second. */
  speed: [number, number];
  alpha: [number, number];
  drift: number;
  sway: [number, number];
  spin: number;
  /** Longest wait, in seconds, before falling again. */
  pause: number;
  whiteShare: number;
  shapes: string[];
}

export interface Flake {
  layer: LayerName;
  shape: string;
  color: FlakeColor;
  x: number; // 0–1 of the screen width
  y: number; // 0–1 of the screen height
  radius: number; // px, with the largest scale it reaches
  scale: number;
  speed: number;
  alpha: number;
  drift: number;
  sway: number;
  swayRate: number;
  phase: number;
  angle: number;
  spin: number;
  wait: number;
  retired: boolean;
}

export interface Screen {
  width: number;
  height: number;
}

export const CHAR_WIDTH = 0.61; // monospace advance, in font sizes
export const LINE_HEIGHT = 1.02;
const COLUMNS_PER_ROW = 1.75; // makes the crystal look round, not tall
const START_SPREAD = 14; // seconds over which the first flakes enter
export const NEAR_GROWTH = 0.5; // a near flake grows while it crosses

/** Six-armed crystal; every character follows the direction of its stroke. */
export function crystal(size: number, branches: [number, number][]): string {
  const cols = Math.round(size * COLUMNS_PER_ROW) * 2 + 1;
  const rows = size * 2 + 1;
  const grid = Array.from({ length: rows }, () =>
    Array<string>(cols).fill(" "),
  );
  const put = (x: number, y: number, char: string) => {
    const col = Math.round((cols - 1) / 2 + x * COLUMNS_PER_ROW);
    const row = Math.round(size + y);
    if (grid[row]?.[col] !== undefined) grid[row][col] = char;
  };
  const stroke = (x: number, y: number, angle: number, length: number) => {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const char = "-\\|/"[((Math.round(angle / (Math.PI / 4)) % 4) + 4) % 4];
    for (let d = 0.6; d <= length; d += 0.3) put(x + dx * d, y + dy * d, char);
  };
  for (let arm = 0; arm < 6; arm++) {
    const angle = (arm * Math.PI) / 3 + Math.PI / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    stroke(0, 0, angle, size);
    for (const [at, length] of branches) {
      for (const side of [-1, 1]) {
        stroke(
          dx * at * size,
          dy * at * size,
          angle + (side * Math.PI) / 3.4,
          length * size,
        );
      }
    }
    put(dx * size, dy * size, "*");
  }
  put(0, 0, "*");
  return grid.map((row) => row.join("")).join("\n");
}

export const LAYERS: Record<LayerName, Layer> = {
  far: {
    count: 330,
    fontSize: 12,
    scale: [0.6, 1],
    speed: [0.035, 0.12],
    alpha: [0.35, 0.95],
    drift: 0.015,
    sway: [0.004, 0.016],
    spin: 0,
    pause: 2,
    whiteShare: 0.8,
    shapes: [".", "·", "'", "+", "*"],
  },
  middle: {
    count: 60,
    fontSize: 10,
    scale: [0.65, 1.05],
    speed: [0.06, 0.22],
    alpha: [0.65, 0.95],
    drift: 0.015,
    sway: [0.01, 0.035],
    spin: 0.25,
    pause: 3,
    whiteShare: 0.66,
    shapes: [
      "\\|/\n-*-\n/|\\",
      "\\ /\n-x-\n/ \\",
      " | \n-+-\n | ",
      "'.'\n.*.\n'.'",
    ],
  },
  near: {
    count: 7,
    fontSize: 9,
    scale: [0.6, 0.95],
    speed: [0.2, 0.48],
    alpha: [0.5, 0.8],
    drift: 0.04,
    sway: [0.01, 0.035],
    spin: 0.25,
    pause: 5,
    whiteShare: 0.66,
    shapes: [
      " \\ | / \n--\\|/--\n---*---\n--/|\\--\n / | \\ ",
      crystal(5, [[0.55, 0.42]]),
      crystal(6, [
        [0.42, 0.36],
        [0.7, 0.24],
      ]),
      crystal(7, [
        [0.35, 0.22],
        [0.58, 0.32],
        [0.8, 0.16],
      ]),
    ],
  },
};

export const LAYER_NAMES = Object.keys(LAYERS) as LayerName[];
export const MAX_DENSITY = 1.5;

/** Fewer flakes on phones, more on large screens. */
export function density({ width, height }: Screen): number {
  return Math.min(MAX_DENSITY, Math.max(0.35, (width * height) / (1280 * 720)));
}

function between([min, max]: [number, number], t: number): number {
  return min + (max - min) * t;
}

/** Half the diagonal: with any rotation the flake fits inside this radius. */
function shapeRadius(shape: string, fontSize: number): number {
  const lines = shape.split("\n");
  const width = Math.max(...lines.map((line) => line.length)) * CHAR_WIDTH;
  return (Math.hypot(width, lines.length * LINE_HEIGHT) / 2 + 1) * fontSize;
}

/** Puts a flake just above the screen, so it is never seen popping in. */
export function respawn(
  flake: Flake,
  screen: Screen,
  random: () => number = Math.random,
): void {
  const layer = LAYERS[flake.layer];
  const depth = random();
  const growth = flake.layer === "near" ? 1 + NEAR_GROWTH : 1;
  flake.shape =
    flake.layer === "far"
      ? layer.shapes[Math.floor(depth ** 1.6 * layer.shapes.length)]
      : layer.shapes[Math.floor(random() * layer.shapes.length)];
  flake.color = pickColor(random, layer.whiteShare);
  flake.scale = between(layer.scale, depth);
  flake.radius =
    shapeRadius(flake.shape, layer.fontSize) * flake.scale * growth;
  flake.speed = between(layer.speed, random() ** 1.5);
  flake.alpha = between(layer.alpha, depth);
  flake.drift = (random() * 2 - 1) * layer.drift;
  flake.sway = between(layer.sway, random());
  flake.swayRate = 0.3 + random() * 0.9;
  flake.phase = random() * Math.PI * 2;
  flake.angle = random() * Math.PI * 2;
  flake.spin = (random() * 2 - 1) * layer.spin;
  flake.x = random();
  flake.y = -flake.radius / screen.height;
  flake.wait = random() * layer.pause;
  flake.retired = false;
}

/** Every flake starts above the screen and enters at its own moment. */
export function createFlakes(
  screen: Screen,
  random: () => number = Math.random,
): Record<LayerName, Flake[]> {
  const create = (name: LayerName) =>
    Array.from({ length: Math.round(LAYERS[name].count * MAX_DENSITY) }, () => {
      const flake = { layer: name } as Flake;
      respawn(flake, screen, random);
      flake.wait = random() * START_SPREAD;
      return flake;
    });
  return { far: create("far"), middle: create("middle"), near: create("near") };
}

/**
 * Moves one layer. Flakes beyond `limit` finish their fall and retire instead
 * of vanishing, and come back from the top when the limit grows.
 */
export function advance(
  flakes: Flake[],
  limit: number,
  seconds: number,
  time: number,
  screen: Screen,
  random: () => number = Math.random,
): void {
  const gust = 0.012 * Math.sin(time * 0.23) + 0.008 * Math.sin(time * 0.61);
  flakes.forEach((flake, index) => {
    if (flake.retired) {
      if (index < limit) respawn(flake, screen, random);
      return;
    }
    if (flake.wait > 0) {
      if (index >= limit) flake.retired = true;
      else flake.wait -= seconds;
      return;
    }
    const near = flake.layer === "near";
    const boost = near ? 1 + Math.max(0, flake.y) * 0.9 : 1;
    const wind = near ? 2.4 : flake.layer === "middle" ? 1.4 : 0.4;
    flake.y += flake.speed * boost * seconds;
    flake.x += (flake.drift + gust * wind) * seconds;
    flake.angle += flake.spin * seconds;
    const gone =
      flake.y * screen.height > screen.height + flake.radius ||
      flake.x < -0.2 ||
      flake.x > 1.2;
    if (gone) {
      if (index < limit) respawn(flake, screen, random);
      else flake.retired = true;
    }
  });
}
