import { describe, expect, it } from "vitest";
import { createRace, spread, steps, totalAt } from "@/lib/art/race";

const at = (hour: number, minute = 0) =>
  new Date(2026, 11, 19, hour, minute).getTime();

describe("createRace", () => {
  const early: [number, number][] = [
    [at(10, 30), 300],
    [at(12), 1250],
  ];

  it("waits for the first points", () => {
    expect(createRace([], at(10))).toBeNull();
    expect(createRace([[], []], at(10))).toBeNull();
  });

  it("uses round scores and hours", () => {
    const race = createRace([early], at(16))!;
    expect(race.scores).toEqual([0, 500, 1000, 1500]);
    expect(race.times.map((t) => t.label)).toEqual([
      "11:00",
      "12:00",
      "13:00",
      "14:00",
      "15:00",
      "16:00",
    ]);
    expect(race.x(at(16))).toBe(100);
    expect(race.at(race.x(at(13)))).toBeCloseTo(at(13), -1);
  });

  it("still has width when everything just started", () => {
    const race = createRace([[[at(10), 100]]], at(10))!;
    expect(race.x(at(10))).toBe(100);
    expect(race.times.length).toBeGreaterThan(1);
  });

  it("reaches several days", () => {
    const race = createRace([[[at(0), 50]]], at(24 * 30))!;
    expect(race.times.length).toBeLessThanOrEqual(7);
  });

  it("leaves room below zero", () => {
    const race = createRace([[[at(10), -50]]], at(11))!;
    expect(race.y(-50)).toBe(100);
    expect(race.y(0)).toBeLessThan(100);
  });

  it("draws the points as steps", () => {
    const race = createRace([early], at(16))!;
    const corners = steps(race, early);
    expect(corners[0]).toEqual([0, 100]);
    expect(corners).toHaveLength(6);
    expect(corners[1][0]).toBe(corners[2][0]);
    expect(corners.at(-1)).toEqual([100, race.y(1250)]);
  });

  it("knows the score at any moment", () => {
    expect(totalAt(early, at(10))).toBe(0);
    expect(totalAt(early, at(11))).toBe(300);
    expect(totalAt(early, at(12))).toBe(1250);
  });
});

describe("spread", () => {
  it("separates what falls together, in order", () => {
    expect(spread([50, 50, 10], 5)).toEqual([50, 55, 10]);
  });

  it("stays inside", () => {
    expect(spread([99, 100, 98], 5)).toEqual([95, 100, 90]);
  });
});
