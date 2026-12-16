vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as leaderboard } from "@/app/api/leaderboard/route";
import { CACHE_KEYS, invalidate } from "@/lib/cache";
import { prisma } from "../helpers/db";
import { createTeam, mockNoSession, mockSession } from "../helpers/factories";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 19, 14, minute));

async function teamWith(
  name: string,
  score: number,
  changes: [points: number, minute: number][],
) {
  const team = await createTeam({ name, score });
  await prisma.teamPointHistory.createMany({
    data: changes.map(([points, minute]) => ({
      teamId: team.id,
      points,
      totalPoints: score,
      reason: points > 0 ? "CHALLENGE_SOLVE" : "HINT_PURCHASE",
      createdAt: at(minute),
    })),
  });
}

async function ranking(): Promise<string[]> {
  const { teams } = await (await leaderboard()).json();
  return teams.map(
    (t: { rank: number; name: string }) => `${t.rank} ${t.name}`,
  );
}

describe("leaderboard ties", () => {
  beforeEach(() => {
    mockNoSession();
    invalidate(CACHE_KEYS.LEADERBOARD);
  });

  it("puts first whoever reached the score earlier", async () => {
    await teamWith("late", 200, [
      [100, 1],
      [100, 30],
    ]);
    await teamWith("early", 200, [[200, 20]]);
    await teamWith("best", 300, [[300, 50]]);
    expect(await ranking()).toEqual(["1 best", "2 early", "3 late"]);
  });

  it("does not count buying a hint as a later arrival", async () => {
    await teamWith("buyer", 100, [
      [150, 5],
      [-50, 40],
    ]);
    await teamWith("other", 100, [[100, 10]]);
    expect(await ranking()).toEqual(["1 buyer", "2 other"]);
  });

  it("orders teams without points by name", async () => {
    await teamWith("b", 0, []);
    await teamWith("a", 0, []);
    expect(await ranking()).toEqual(["1 a", "2 b"]);
  });
});

describe("leaderboard score history", () => {
  beforeEach(() => {
    mockNoSession();
    invalidate(CACHE_KEYS.LEADERBOARD);
    invalidate(CACHE_KEYS.LEADERBOARD_FROZEN);
  });

  const read = async () => (await leaderboard()).json();

  it("sends only the first ten, and one's own", async () => {
    for (let i = 0; i < 12; i++)
      await teamWith(`t${i}`, 1200 - i * 100, [[1200 - i * 100, i]]);
    const { teams, history } = await read();
    expect(Object.keys(history).sort()).toEqual(
      teams
        .slice(0, 10)
        .map((t: { id: string }) => t.id)
        .sort(),
    );
    expect(history[teams[0].id]).toEqual([[at(0).getTime(), 1200]]);

    const last = teams[11];
    mockSession({ id: "player", teamId: last.id });
    expect((await read()).history[last.id]).toEqual([[at(11).getTime(), 100]]);
  });

  it("stops at the freeze", async () => {
    const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);
    const endTime = new Date(Date.now() + 10 * 60_000);
    await prisma.gameConfig.create({
      data: {
        startTime: minutesAgo(60),
        endTime,
        leaderboardFreezeMinutes: 30,
      },
    });
    const team = await createTeam({ name: "late", score: 300 });
    await prisma.teamPointHistory.createMany({
      data: [
        [minutesAgo(40), 100],
        [minutesAgo(5), 300],
      ].map(([createdAt, total]) => ({
        teamId: team.id,
        points: 100,
        totalPoints: total as number,
        reason: "CHALLENGE_SOLVE",
        createdAt: createdAt as Date,
      })),
    });
    const { isFrozen, until, history } = await read();
    expect(isFrozen).toBe(true);
    expect(until).toBe(endTime.getTime() - 30 * 60_000);
    expect(history[team.id].map((change: number[]) => change[1])).toEqual([
      100,
    ]);
  });
});
