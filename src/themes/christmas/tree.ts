import { FIRST_THEME_MATERIAL, STRIDE, seeded } from "@/lib/logo/points";
import { SNOW, type Material } from "@/lib/logo/scene";

const bulbs = (...tones: string[]): Material => ({
  tones,
  lift: 0.3,
  gloss: 0.4,
});

/** After the two of the logo, which are always there. */
export const TREE_MATERIALS: Material[] = [
  {
    tones: ["#0c3a1c", "#14562a", "#1d7a3c", "#2c9c50", "#52c777"],
    lift: 0.06,
    gloss: 0,
  },
  {
    tones: ["#3a2413", "#53351d", "#6e4828", "#8a5d36", "#a5754a"],
    lift: 0,
    gloss: 0,
  },
  SNOW,
  bulbs("#8a6410", "#b98a1a", "#f2b92c", "#ffcb45", "#ffe07e"),
  bulbs("#7d1320", "#b41a2b", "#ee2b3c", "#ff4053", "#ff6b79"),
  bulbs("#153c8a", "#1f5ccc", "#3f8dff", "#5a9dff", "#86b8ff"),
  { ...bulbs("#3a3a30", "#4d4d42", "#626256", "#7a7a6c", "#929284"), lift: 0 },
];
const [GREEN, TRUNK, WHITE, GOLD, RED, BLUE, OFF] = TREE_MATERIALS.map(
  (_, i) => FIRST_THEME_MATERIAL + i,
);

const FLOOR = -0.57;
const BOTTOM = -0.36;
const TIERS = [
  { low: -0.36, high: 0.0, wide: 0.33 },
  { low: -0.2, high: 0.14, wide: 0.265 },
  { low: -0.04, high: 0.28, wide: 0.2 },
  { low: 0.12, high: 0.42, wide: 0.135 },
];
const TOP = 0.42;
const GROW = 1.9; // seconds until the top
export const TREE_READY = 3.4;

interface Point {
  at: number; // when it appears
  bulb: number; // which light it belongs to; -1 for the rest
  data: number[];
}

/** A tree made of points that grows from the ground and is then decorated. */
export function christmasTree() {
  const random = seeded(11);
  const points: Point[] = [];
  const put = (at: number, data: number[], bulb = -1) =>
    points.push({ at, data, bulb });
  const growth = (y: number) => ((y - FLOOR) / (TOP - FLOOR)) * GROW;

  for (let i = 0; i < 700; i++) {
    const a = random() * Math.PI * 2;
    const y = FLOOR + random() * 0.24;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    put(growth(y), [c * 0.045, y, s * 0.045, c, 0, s, TRUNK, random()]);
  }

  for (const { low, high, wide } of TIERS) {
    const count = Math.round(15000 * wide);
    for (let i = 0; i < count; i++) {
      const u = Math.sqrt(random()); // more points where it is wider
      const a = random() * Math.PI * 2;
      const y = high - u * (high - low);
      // The edge of each tier is uneven, like branches.
      const r = wide * u * (1 + 0.07 * Math.sin(a * 11) * u);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const snowy = u > 0.94 && Math.sin(a * 7 + low * 40) > 0.35;
      put(growth(y), [
        c * r,
        y - 0.014 * Math.abs(Math.sin(a * 11)) * u,
        s * r,
        c * 0.8,
        snowy ? 0.8 : 0.45,
        s * 0.8,
        snowy ? WHITE : GREEN,
        random(),
      ]);
    }
  }

  /** Radius of the tree at this height. */
  const radius = (y: number) =>
    Math.max(
      ...TIERS.map(({ low, high, wide }) =>
        y >= low && y <= high ? (wide * (high - y)) / (high - low) : 0,
      ),
    );

  // A golden string goes around, from the ground to the star.
  for (let i = 0; i < 2600; i++) {
    const t = i / 2600;
    const a = t * Math.PI * 2 * 5;
    const y = BOTTOM + 0.04 + t * 0.7;
    const r = radius(y) + 0.012;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    put(GROW + t * 0.6, [c * r, y, s * r, c, 0.3, s, GOLD, 0.5]);
  }

  const ball = (
    at: number,
    [x, y, z]: number[],
    size: number,
    material: number,
    bulb: number,
    count: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const ny = 1 - (2 * (i + 0.5)) / count;
      const turn = i * 2.39996; // golden angle: evenly spread on the ball
      const ring = Math.sqrt(1 - ny * ny);
      const nx = ring * Math.cos(turn);
      const nz = ring * Math.sin(turn);
      put(
        at,
        [
          x + nx * size,
          y + ny * size,
          z + nz * size,
          nx,
          ny,
          nz,
          material,
          0.5,
        ],
        bulb,
      );
    }
  };
  const colors = [RED, GOLD, BLUE];
  const total = 30;
  for (let i = 0; i < total; i++) {
    const t = i / total;
    const y = BOTTOM + 0.03 + t * 0.68;
    const a = i * 2.39996;
    const r = radius(y) + 0.01;
    ball(
      GROW + 0.5 + t * 0.6,
      [Math.cos(a) * r, y, Math.sin(a) * r],
      0.027,
      colors[i % 3],
      i,
      130,
    );
  }

  // Two crossed stars: from any side one of them is seen.
  for (let i = 0; i < 2400; i++) {
    const a = random() * Math.PI * 2; // 0 points up
    const tip = Math.abs((((a / (Math.PI * 2)) * 5 + 0.5) % 1) - 0.5) * 2;
    const r = Math.sqrt(random()) * (0.034 + 0.062 * (1 - tip) ** 1.5);
    const across = Math.sin(a) * r;
    const side = i % 2 ? 1 : -1;
    const y = TOP + 0.05 + Math.cos(a) * r;
    const crossed = i % 4 < 2;
    put(GROW + 1.2, [
      crossed ? side * 0.008 : across,
      y,
      crossed ? across : side * 0.008,
      crossed ? side : 0,
      0.3,
      crossed ? 0 : side,
      GOLD,
      0.5,
    ]);
  }

  points.sort((a, b) => a.at - b.at);
  const data = new Float32Array(points.length * STRIDE);
  points.forEach((point, i) => data.set(point.data, i * STRIDE));
  const materials = points.map((point) => point.data[6]);

  return {
    data,
    /** Leaves the points as they are at this moment; returns how many. */
    at(time: number): number {
      let count = points.length;
      if (time < TREE_READY) {
        count = points.findIndex((point) => point.at > time);
        if (count < 0) count = points.length;
      }
      // While it grows its edge is lit; later a third of the lights rests.
      const resting = Math.floor(time / 1.3) % 3;
      for (let i = 0; i < count; i++) {
        const { at, bulb } = points[i];
        const fresh = time < TREE_READY && time - at < 0.12;
        const off = bulb >= 0 && time >= TREE_READY && bulb % 3 === resting;
        data[i * STRIDE + 6] = fresh ? WHITE : off ? OFF : materials[i];
      }
      return count;
    },
  };
}
