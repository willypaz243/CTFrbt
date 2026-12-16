import { describe, expect, it } from "vitest";
import icons from "@/lib/art/challenge-icons.json";
import {
  CHALLENGE_ART,
  PALETTE,
  categoryColor,
  challengeArt,
  difficultyLevel,
} from "@/lib/art/challenge-look";
import { BODY, DARK, EMPTY, LIGHT, SHADOW, shade } from "@/lib/art/shade";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `reto-${i}`);

describe("difficultyLevel", () => {
  it("counts up to three, in English or Spanish", () => {
    expect(["easy", "Fácil", "intro"].map(difficultyLevel)).toEqual([1, 1, 1]);
    expect(["medium", "Medio"].map(difficultyLevel)).toEqual([2, 2]);
    expect(["hard", "difícil"].map(difficultyLevel)).toEqual([3, 3]);
    expect(difficultyLevel("legendaria")).toBe(0);
  });
});

describe("challengeArt", () => {
  it("has an outline for every drawing", () => {
    expect(Object.keys(icons).sort()).toEqual([...CHALLENGE_ART].sort());
  });

  it("gives each challenge its own drawing while there are enough", () => {
    const all = ids(CHALLENGE_ART.length);
    const used = new Set(all.map((id) => challengeArt(id, all)));
    expect(used.size).toBe(CHALLENGE_ART.length);
  });

  it("does not depend on the order of the list", () => {
    const all = ids(14);
    const reversed = [...all].reverse();
    for (const id of all)
      expect(challengeArt(id, reversed)).toBe(challengeArt(id, all));
  });

  it("still works with more challenges than drawings", () => {
    const all = ids(60);
    for (const id of all)
      expect(CHALLENGE_ART).toContain(challengeArt(id, all));
  });
});

describe("PALETTE", () => {
  it("offers each category color once, as a color the server accepts", () => {
    expect(new Set(PALETTE).size).toBe(PALETTE.length);
    expect(PALETTE).toContain(categoryColor("web"));
    for (const color of PALETTE) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("categoryColor", () => {
  it("is always a full hex color, also for a custom category", () => {
    for (const name of ["web", " Crypto ", "categoría nueva", ""])
      expect(categoryColor(name)).toMatch(/^#[0-9a-f]{6}$/);
    expect(categoryColor("CRYPTO")).toBe(categoryColor("crypto"));
  });
});

describe("shade", () => {
  it("lights a shape from the top left and casts a shadow", () => {
    const size = 40;
    const filled = new Uint8Array(size * size);
    for (let y = 8; y < 28; y++)
      for (let x = 8; x < 28; x++) filled[y * size + x] = 1;
    const tones = shade(filled, size);
    const at = (x: number, y: number) => tones[y * size + x];
    const column = (x: number) =>
      Array.from({ length: 16 }, (_, i) => at(x, 10 + i));
    expect(column(8)).toContain(LIGHT);
    expect(column(8)).not.toContain(DARK);
    expect(column(27)).toContain(DARK);
    expect(column(27)).not.toContain(LIGHT);
    expect(at(0, 0)).toBe(EMPTY);
    expect([at(29, 20), at(29, 21)]).toContain(SHADOW);
    expect(new Set(tones)).toContain(BODY);
  });
});
