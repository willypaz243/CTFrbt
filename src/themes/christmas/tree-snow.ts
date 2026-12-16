const COUNT = 16;

/** A snowflake that leaves the tree; places go from 0 to 1 of its box. */
export interface Falling {
  from: { x: number; y: number };
  to: { x: number; y: number };
  scale: number;
  spin: number; // degrees
  delay: number; // ms
  duration: number; // ms
}

/** Snow for one shake: it comes out of both sides and stays in the box. */
export function createFall(random: () => number = Math.random): Falling[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const low = random(); // the lower the branch, the wider
    const x = 0.5 + side * (0.06 + low * 0.24);
    return {
      from: { x, y: 0.12 + low * 0.6 },
      to: { x: x + side * random() * 0.12, y: 0.95 },
      scale: 0.45 + random() * 0.5,
      spin: (random() - 0.5) * 240,
      delay: random() * 300,
      duration: 1100 + random() * 900,
    };
  });
}
