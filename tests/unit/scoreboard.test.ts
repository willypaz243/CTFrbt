import { describe, expect, it } from "vitest";
import { splitPodium, type Competitor } from "@/lib/terminal/scoreboard";

const teams = (...scores: number[]) =>
  scores.map((score, i) => ({ id: `t${i}`, rank: i + 1, score }) as Competitor);

const sizes = (...scores: number[]) => {
  const { podium, rest } = splitPodium(teams(...scores));
  return [podium.length, rest.length];
};

describe("splitPodium", () => {
  it("puts the first three apart from the rest", () => {
    expect(sizes(300, 200, 100, 50)).toEqual([3, 1]);
  });

  it("leaves out whoever has no points", () => {
    expect(sizes(300, 0, 0, 0)).toEqual([1, 3]);
    expect(sizes(100, 0, -50)).toEqual([1, 2]);
  });

  it("is empty before the first solve", () => {
    expect(sizes(0, 0, 0)).toEqual([0, 3]);
    expect(sizes()).toEqual([0, 0]);
  });
});
