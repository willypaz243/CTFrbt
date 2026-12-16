import {
  FIRST_THEME_MATERIAL,
  LETTERS,
  STRIDE,
  letterBox,
  seeded,
} from "@/lib/logo/points";
import { SNOW, smooth, type Decoration, type Material } from "@/lib/logo/scene";

const RED_CLOTH: Material = {
  tones: ["#6b0d18", "#97121f", "#c41a2a", "#ee2b3c", "#ff6470"],
  lift: 0,
  gloss: 0.5,
};
const WOOL: Material = {
  ...SNOW,
  tones: ["#8f8f8f", "#b6b6b6", "#d6d6d6", "#f0f0f0", "#ffffff"],
};
const RED = FIRST_THEME_MATERIAL;
const WHITE = FIRST_THEME_MATERIAL + 1;

const TILT = 0.34;
const RADIUS = 0.082;
const LENGTH = 0.25;
const RINGS = 52;
const RING_POINTS = 64;
const POMPOM_POINTS = 900;
const POMPOM_RADIUS = 0.037;
const BRIM_STEPS = 90;
const BRIM_POINTS = 22;
const BRIM_RADIUS = 0.026;
const POINTS = RINGS * RING_POINTS + POMPOM_POINTS + BRIM_STEPS * BRIM_POINTS;

/** Santa's hat on the first S, leaning to one side, over snowy letters. */
export default function christmasLogo(): Decoration {
  const box = letterBox(LETTERS[0]);
  const baseX = (box.left + box.right) / 2 - 0.022;
  const baseY = box.top - 0.006;
  const data = new Float32Array(POINTS * STRIDE);
  const random = seeded();
  const wool = Array.from({ length: BRIM_STEPS * BRIM_POINTS }, random);
  let count = 0;

  const put = (...point: number[]) => {
    data.set(point, count * STRIDE);
    count += 1;
  };

  // The cone follows a curve that rises and then falls to the left.
  const cone = (bend: number, swing: number) => {
    let x = baseX;
    let y = baseY;
    let z = 0;
    let angle = Math.PI / 2 + TILT;
    const step = LENGTH / RINGS;
    for (let i = 0; i < RINGS; i++) {
      const t = i / RINGS;
      angle += ((1.95 + bend) * (0.18 + 1.64 * t)) / RINGS;
      const alongX = Math.cos(angle);
      const alongY = Math.sin(angle);
      x += alongX * step;
      y += alongY * step;
      z += swing * t * t * step;
      const fold = 0.055 * Math.sin(t * 23) * (1 - t) * smooth(0.12, 0.4, t);
      const radius = RADIUS * (1 - t) ** 0.82 * (1 + fold) + 0.012;
      const slope = 0.34 + 0.3 * Math.cos(t * 23) * (1 - t);
      for (let j = 0; j < RING_POINTS; j++) {
        const turn = (j / RING_POINTS) * Math.PI * 2;
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const nx = alongX * slope - alongY * cos;
        const ny = alongX * cos + alongY * slope;
        const size = Math.hypot(nx, ny, sin);
        put(
          x - alongY * cos * radius,
          y + alongX * cos * radius,
          z + sin * radius,
          nx / size,
          ny / size,
          sin / size,
          RED,
          0,
        );
      }
    }
    return { x, y: y - 0.012, z };
  };

  const pompom = (center: { x: number; y: number; z: number }) => {
    for (let i = 0; i < POMPOM_POINTS; i++) {
      const ny = 1 - (2 * (i + 0.5)) / POMPOM_POINTS;
      const turn = i * 2.39996; // golden angle: evenly spread on the ball
      const ring = Math.sqrt(1 - ny * ny);
      const nx = ring * Math.cos(turn);
      const nz = ring * Math.sin(turn);
      const radius = POMPOM_RADIUS * (1 + 0.16 * (wool[i] - 0.5));
      put(
        center.x + nx * radius,
        center.y + ny * radius,
        center.z + nz * radius,
        nx,
        ny,
        nz,
        WHITE,
        wool[i],
      );
    }
  };

  const brim = () => {
    const cosTilt = Math.cos(TILT);
    const sinTilt = Math.sin(TILT);
    for (let i = 0; i < BRIM_STEPS * BRIM_POINTS; i++) {
      const around = (Math.floor(i / BRIM_POINTS) / BRIM_STEPS) * Math.PI * 2;
      const across = ((i % BRIM_POINTS) / BRIM_POINTS) * Math.PI * 2;
      const thick = BRIM_RADIUS * (1 + 0.2 * (wool[i] - 0.5));
      const out = Math.cos(across);
      const up = Math.sin(across);
      const distance = RADIUS + 0.006 + thick * out;
      const x = Math.cos(around) * distance;
      const y = up * thick * 1.15;
      const nx = Math.cos(around) * out;
      put(
        baseX + x * cosTilt - y * sinTilt,
        baseY + x * sinTilt + y * cosTilt,
        Math.sin(around) * distance,
        nx * cosTilt - up * sinTilt,
        nx * sinTilt + up * cosTilt,
        Math.sin(around) * out,
        WHITE,
        wool[i],
      );
    }
  };

  return {
    materials: [RED_CLOTH, WOOL],
    snowy: true,
    points(time, swing) {
      count = 0;
      const bend = 0.1 * Math.sin(time * 1.3) + Math.abs(swing) * 0.25;
      pompom(cone(bend, swing * 1.5));
      brim();
      return { data, count };
    },
  };
}
