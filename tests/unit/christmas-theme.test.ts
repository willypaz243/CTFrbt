import { describe, expect, it } from "vitest";
import { LETTERS, STRIDE, letterBox } from "@/lib/logo/points";
import { BASE_MATERIALS } from "@/lib/logo/scene";
import { activeTheme } from "@/themes";
import { BURST_S, createBurst, pieceAt } from "@/themes/christmas/burst";
import {
  advance,
  createFlakes,
  crystal,
  density,
  LAYER_NAMES,
  LAYERS,
} from "@/themes/christmas/flakes";
import christmasLogo from "@/themes/christmas/hat";
import { createFall } from "@/themes/christmas/tree-snow";
import { pickColor } from "@/themes/christmas/palette";

const screen = { width: 1280, height: 720 };

function seeded(seed = 7) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

describe("activeTheme", () => {
  it("accepts a known theme and ignores anything else", () => {
    expect(activeTheme(" Christmas ")).toBe("christmas");
    expect(activeTheme("")).toBeNull();
    expect(activeTheme("halloween")).toBeNull();
    expect(activeTheme("constructor")).toBeNull();
  });
});

describe("snow", () => {
  it("starts every flake fully above the screen", () => {
    const flakes = createFlakes(screen, seeded());
    for (const name of LAYER_NAMES) {
      for (const flake of flakes[name]) {
        expect(flake.y * screen.height + flake.radius).toBeLessThanOrEqual(
          1e-6,
        );
      }
    }
  });

  it("only lets flakes enter from the top during ten minutes", () => {
    const random = seeded();
    const flakes = createFlakes(screen, random);
    for (let i = 0; i < 6000; i++) {
      for (const name of LAYER_NAMES) {
        const before = flakes[name].map((f) => f.y);
        advance(flakes[name], LAYERS[name].count, 0.1, i / 10, screen, random);
        flakes[name].forEach((flake, n) => {
          const moved = flake.y - before[n];
          const restarted =
            flake.y * screen.height + flake.radius <= 1e-6 && moved <= 0;
          if (!restarted && (moved < 0 || moved > 0.11)) {
            expect.fail(`${name} flake jumped by ${moved}`);
          }
        });
      }
    }
    expect(flakes.far.filter((f) => !f.retired)).toHaveLength(LAYERS.far.count);
  });

  it("retires flakes after they fall and brings them back from the top", () => {
    const random = seeded();
    const { middle } = createFlakes(screen, random);
    const run = (limit: number, seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) {
        advance(middle, limit, 0.1, t, screen, random);
      }
    };
    run(60, 20);
    const visible = middle.filter((f) => !f.retired && f.wait <= 0 && f.y > 0);
    advance(middle, 10, 0.1, 20, screen, random);
    const kept = visible.filter((f) => !f.retired);
    expect(kept.length).toBeGreaterThan(visible.length - 3);
    run(10, 60);
    expect(middle.filter((f) => !f.retired)).toHaveLength(10);
    advance(middle, 60, 0.1, 80, screen, random);
    const back = middle.slice(10, 60);
    expect(back.every((f) => !f.retired && f.y < 0)).toBe(true);
  });

  it("is mostly white with red, green and gold", () => {
    const random = seeded();
    const total = { white: 0, red: 0, green: 0, gold: 0 };
    for (let i = 0; i < 5000; i++) total[pickColor(random, 0.66)] += 1;
    expect(total.white / 5000).toBeGreaterThan(0.6);
    expect(Math.min(total.red, total.green, total.gold)).toBeGreaterThan(300);
  });

  it("limits the number of flakes on any screen", () => {
    expect(density({ width: 360, height: 640 })).toBe(0.35);
    expect(density({ width: 7680, height: 4320 })).toBe(1.5);
  });

  it("draws crystals with strokes only", () => {
    const shape = crystal(6, [[0.5, 0.3]]);
    expect(shape).toMatch(/^[-\\|/* \n]+$/);
    expect(new Set(shape.split("\n").map((l) => l.length)).size).toBe(1);
  });
});

describe("hat on the logo", () => {
  const hat = christmasLogo();
  const last = BASE_MATERIALS.length + hat.materials.length;

  it("stays the same size however much it swings", () => {
    const sizes = [-1, 0, 1].map((swing) => hat.points(3, swing).count);
    expect(new Set(sizes).size).toBe(1);
    expect(sizes[0] * STRIDE).toBe(hat.points(3, 0).data.length);
  });

  it("is made of its own materials, over the first S", () => {
    const { data, count } = hat.points(3, 0);
    const s = letterBox(LETTERS[0]);
    let highest = -Infinity;
    for (let i = 0; i < count * STRIDE; i += STRIDE) {
      expect(data[i + 6]).toBeGreaterThanOrEqual(BASE_MATERIALS.length);
      expect(data[i + 6]).toBeLessThan(last);
      expect(data[i]).toBeLessThan(s.right + 0.05);
      highest = Math.max(highest, data[i + 1]);
    }
    expect(highest).toBeGreaterThan(s.top);
  });
});

describe("burst", () => {
  it("goes out in every direction and is gone at the end", () => {
    const pieces = createBurst(1, seeded());
    const soon = pieces.map((piece) => pieceAt(piece, 0.3));
    for (const side of [1, -1]) {
      expect(soon.filter(({ x }) => x * side > 60).length).toBeGreaterThan(30);
      expect(soon.filter(({ y }) => y * side > 60).length).toBeGreaterThan(20);
    }
    for (const piece of pieces) {
      const first = pieceAt(piece, 0);
      expect(Math.hypot(first.x, first.y)).toBe(0);
      expect(first.alpha).toBe(1);
      expect(pieceAt(piece, BURST_S).alpha).toBe(0);
    }
    expect(new Set(pieces.map((p) => p.drawing)).size).toBe(8);
  });
});

describe("snow of the tree", () => {
  it("falls by both sides without leaving its box", () => {
    const random = seeded();
    for (let i = 0; i < 50; i++) {
      const flakes = createFall(random);
      expect(flakes.some(({ from }) => from.x < 0.5)).toBe(true);
      expect(flakes.some(({ from }) => from.x > 0.5)).toBe(true);
      for (const { from, to } of flakes) {
        expect(to.y).toBeGreaterThan(from.y);
        expect(Math.abs(to.x - 0.5)).toBeLessThan(0.43);
      }
    }
  });
});
