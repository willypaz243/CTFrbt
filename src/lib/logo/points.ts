import outlines from "./outlines.json";

export type Contour = [number, number][];
/** A letter is its outer contour plus its holes. */
export type Letter = Contour[];

/** Each point takes 8 numbers: position, normal, material and grain (0–1). */
export const STRIDE = 8;

export const LETTER = 0;
/** Top of a letter: where snow can settle. Otherwise it is just a letter. */
export const CAP = 1;
/** A theme numbers its own materials from here. */
export const FIRST_THEME_MATERIAL = 2;

/** "scesi" (the dot apart) and, under it, "UMSS". */
export const LETTERS: Letter[] = outlines.map((letter) =>
  letter.map((flat) =>
    Array.from({ length: flat.length / 2 }, (_, i): [number, number] => [
      flat[i * 2],
      flat[i * 2 + 1],
    ]),
  ),
);
const BIG_LETTERS = 6;

const STEP = 0.0062; // between points; well under the size of a cell
const DEPTH = 0.044;
const BEVEL = 0.013;
const CAP_HEIGHT = 0.035;

export interface Box {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export function letterBox(letter: Letter): Box {
  const xs = letter.flat().map(([x]) => x);
  const ys = letter.flat().map(([, y]) => y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    bottom: Math.min(...ys),
    top: Math.max(...ys),
  };
}

/** Same numbers on every visit: the logo must not change shape. */
export function seeded(seed = 7): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function isInside(letter: Letter, x: number, y: number): boolean {
  let inside = false;
  for (const contour of letter) {
    let j = contour.length - 1;
    for (let i = 0; i < contour.length; j = i++) {
      const [ax, ay] = contour[i];
      const [bx, by] = contour[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
        inside = !inside;
    }
  }
  return inside;
}

interface Edge {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  /** Points out of the letter. */
  nx: number;
  ny: number;
}

function letterEdges(letter: Letter): Edge[] {
  return letter.flatMap((contour) =>
    contour.flatMap(([x, y], i) => {
      const [bx, by] = contour[(i + 1) % contour.length];
      const dx = bx - x;
      const dy = by - y;
      const length = Math.hypot(dx, dy);
      if (length < 1e-6) return [];
      let nx = dy / length;
      let ny = -dx / length;
      if (isInside(letter, x + dx / 2 + nx * 0.002, y + dy / 2 + ny * 0.002)) {
        nx = -nx;
        ny = -ny;
      }
      return [{ x, y, dx, dy, length, nx, ny }];
    }),
  );
}

/** Covers the solid letters with points: sides, faces and a beveled edge. */
export function letterPoints(letters: Letter[] = LETTERS): Float32Array {
  const random = seeded();
  const out: number[] = [];

  letters.forEach((letter, index) => {
    const big = index < BIG_LETTERS;
    const depth = big ? DEPTH : DEPTH * 0.45;
    const bevel = big ? BEVEL : 0.0005;
    const box = letterBox(letter);
    const edges = letterEdges(letter);

    for (const { x, y, dx, dy, length, nx, ny } of edges) {
      const count = Math.max(1, Math.ceil(length / STEP));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const py = y + dy * t;
        const grain = random();
        const cap = big && ny > 0.5 && py > box.top - CAP_HEIGHT;
        for (let z = bevel - depth; z <= depth - bevel; z += STEP)
          out.push(x + dx * t, py, z, nx, ny, 0, cap ? CAP : LETTER, grain);
      }
    }

    for (let y = box.bottom; y < box.top; y += STEP) {
      for (let x = box.left; x < box.right; x += STEP) {
        if (!isInside(letter, x, y)) continue;
        let distance = Infinity;
        let nearest = edges[0];
        for (const edge of edges) {
          const along =
            ((x - edge.x) * edge.dx + (y - edge.y) * edge.dy) /
            (edge.length * edge.length);
          const t = Math.min(1, Math.max(0, along));
          const d = Math.hypot(
            x - edge.x - edge.dx * t,
            y - edge.y - edge.dy * t,
          );
          if (d < distance) {
            distance = d;
            nearest = edge;
          }
        }
        const onBevel = distance < bevel;
        const z = onBevel ? depth - bevel + distance : depth;
        const tilt = onBevel ? 0.74 : 0;
        const nx = nearest.nx * tilt;
        const ny = nearest.ny * tilt;
        const nz = onBevel ? 0.67 : 1;
        out.push(x, y, z, nx, ny, nz, LETTER, 0);
        out.push(x, y, -z, nx, ny, -nz, LETTER, 0);
      }
    }
  });
  return new Float32Array(out);
}
