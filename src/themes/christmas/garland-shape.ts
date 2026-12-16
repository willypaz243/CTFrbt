export interface Cell {
  x: number;
  y: number;
  /** 0 cable, 1 and up a bulb of color `part - 1`. */
  part: number;
  level: number;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const COLORS = 4;
/** A bulb, lit from the upper left like the logo. */
const BULB = [
  [4, 3],
  [3, 2],
];
const SWAG = 130; // px between the points it hangs from
const HIGH = 2.6; // cells over the window

/**
 * A thin string of lights, one symbol wide, on a grid like the one of the
 * logo: it hangs over the window and an end falls on each side, turning around
 * the frame, brighter in front and darker behind it.
 */
export function buildGarland({ left, top, width, height }: Box, cell: number) {
  const cells = new Map<string, Cell>();
  const bulbs: { x: number; y: number; color: number }[] = [];

  const put = (x: number, y: number, part: number, level: number) =>
    cells.set(`${x} ${y}`, { x, y, part, level });

  /** `depth` goes from -1, behind the frame, to 1, in front of it. */
  const cable = (x: number, y: number, depth: number) =>
    put(
      Math.floor(x / cell),
      Math.floor(y / cell),
      0,
      Math.round(2.2 + depth * 1.8),
    );

  const bulb = (x: number, y: number) => {
    const color = bulbs.length % COLORS;
    const cx = Math.round(x / cell) - 1;
    const cy = Math.round(y / cell) - 1;
    BULB.forEach((row, j) =>
      row.forEach((level, i) => put(cx + i, cy + j, color + 1, level)),
    );
    bulbs.push({ x: (cx + 1) * cell, y: (cy + 1) * cell, color });
  };

  const swags = Math.max(2, Math.round(width / SWAG));
  const span = width / swags;
  const sag = (u: number) => top + cell * (6 * u * (1 - u) - HIGH);
  for (let x = 0; x <= width; x += 1) {
    const u = (x % span) / span;
    cable(left + x, sag(u), 0.3 + 0.6 * (2 * u - 1) ** 2);
  }

  const sides = [
    { edge: left, out: -1, end: height * 0.6 },
    { edge: left + width, out: 1, end: height * 0.45 },
  ].map(({ edge, out, end }) => ({
    end,
    x: (y: number) => edge + out * cell * (1 + Math.sin(y * 0.06)),
    out,
  }));
  for (const { x, end } of sides)
    for (let y = -cell * HIGH; y <= end; y += 1)
      cable(x(y), top + y, Math.cos(y * 0.06));

  // The bulbs go last: they are always over the cable.
  for (let i = 0; i < swags * 3; i++) {
    const u = ((i % 3) + 0.5) / 3;
    bulb(left + (Math.floor(i / 3) + u) * span, sag(u) + cell * 1.5);
  }
  for (const { x, end, out } of sides)
    for (let y = 36; y <= end; y += 50) bulb(x(y) + out * cell * 0.6, top + y);

  return { cells: [...cells.values()], bulbs };
}
