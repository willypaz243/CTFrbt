import { afterEach, describe, expect, it } from "vitest";
import { backdropTick, setBackdropCovered } from "@/lib/backdrop";
import {
  LETTER,
  LETTERS,
  STRIDE,
  isInside,
  letterPoints,
} from "@/lib/logo/points";
import {
  BASE_MATERIALS,
  cellLook,
  clearGrid,
  createGrid,
  drawPoints,
  restingPose,
  type Grid,
  type Pose,
} from "@/lib/logo/scene";

const points = letterPoints();
const count = points.length / STRIDE;

describe("letterPoints", () => {
  it("gives every point a place and a direction", () => {
    expect(points.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < points.length; i += STRIDE) {
      const size = Math.hypot(points[i + 3], points[i + 4], points[i + 5]);
      expect(Math.abs(size - 1)).toBeLessThan(0.02);
    }
  });

  it("leaves the holes of the letters empty", () => {
    const u = LETTERS[6];
    const xs = u.flat().map(([x]) => x);
    const ys = u.flat().map(([, y]) => y);
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    expect(isInside(u, middle, Math.max(...ys) - 0.01)).toBe(false);
    expect(isInside(u, Math.min(...xs) + 0.005, Math.max(...ys) - 0.01)).toBe(
      true,
    );
  });
});

/** The plain logo, without a theme. */
const drawLogo = (grid: Grid, pose: Pose, time: number) =>
  drawPoints(grid, points, count, pose, time, BASE_MATERIALS, false);

describe("drawPoints", () => {
  // Same proportions as the canvas: 1.4 x 0.95 logo widths.
  const grid = createGrid(146, 99, 104);

  it("fits inside the canvas the whole time it rocks", () => {
    const { columns, rows, cells } = grid;
    for (let time = 0; time < 45; time += 1.5) {
      clearGrid(grid);
      drawLogo(grid, restingPose(time), time);
      expect(cells.filter(Boolean).length).toBeGreaterThan(1000);
      cells.forEach((cell, i) => {
        if (!cell) return;
        expect(i % columns).toBeGreaterThan(0);
        expect(i % columns).toBeLessThan(columns - 1);
        expect(Math.floor(i / columns)).toBeGreaterThan(0);
        expect(Math.floor(i / columns)).toBeLessThan(rows - 1);
      });
    }
  });

  it("has nothing from a theme unless there is one", () => {
    clearGrid(grid);
    drawLogo(grid, restingPose(40), 40);
    const materials = [...grid.cells]
      .filter(Boolean)
      .map((c) => cellLook(c).material);
    expect(new Set(materials)).toEqual(new Set([LETTER]));
  });

  it("keeps the front bright and the sides dark, so the name is readable", () => {
    clearGrid(grid);
    const pose = { turnX: 0, turnY: 0.5, float: 0 };
    drawLogo(grid, pose, 0);
    const levels = [...grid.cells]
      .filter(Boolean)
      .map((c) => cellLook(c).level);
    expect(levels.filter((level) => level >= 3).length).toBeGreaterThan(500);
    expect(levels.filter((level) => level <= 1).length).toBeGreaterThan(100);
  });
});

describe("backdropTick", () => {
  afterEach(() => setBackdropCovered(true));

  const drawingsIn = (ms: number) => {
    const ticks = new Set<number>();
    for (let now = 0; now < ms; now += 1000 / 60) ticks.add(backdropTick(now));
    return ticks.size;
  };

  it("draws three times less while the window covers it", () => {
    setBackdropCovered(false);
    expect(drawingsIn(1000)).toBe(30);
    setBackdropCovered(true);
    expect(drawingsIn(1000)).toBe(10);
  });
});
