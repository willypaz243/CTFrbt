import { blockDuringPause } from "@/lib/event-pause";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEventMode } from "@/lib/event-mode";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getOrSet, CACHE_KEYS } from "@/lib/cache";

const LEADERBOARD_TTL_MS = 10_000; // 10 seconds
const CHARTED = 10; // teams whose score over time is sent, besides one's own

/** When, in milliseconds, and the total from then on. */
type ScoreChange = [at: number, total: number];

// GET /api/leaderboard — Get team rankings
export async function GET() {
  const paused = await blockDuringPause();
  if (paused) return paused;
  const session = await getServerSession(authOptions);
  const isAdmin = session?.user?.isAdmin === true;

  // Check freeze status
  const gameConfig = await prisma.gameConfig.findFirst({
    orderBy: { createdAt: "desc" },
    select: { endTime: true, leaderboardFreezeMinutes: true },
  });

  const now = new Date();
  const endTime = gameConfig?.endTime ? new Date(gameConfig.endTime) : null;
  const freezeMinutes = gameConfig?.leaderboardFreezeMinutes ?? 0;
  const freezeAt =
    endTime && freezeMinutes > 0
      ? new Date(endTime.getTime() - freezeMinutes * 60 * 1000)
      : null;
  const isFrozen = freezeAt && now >= freezeAt && !isAdmin;

  const individual = (await getEventMode()) === "INDIVIDUAL";

  // Use separate cache key for frozen state
  const cacheKey = isFrozen
    ? CACHE_KEYS.LEADERBOARD_FROZEN
    : CACHE_KEYS.LEADERBOARD;

  const { rankedTeams, changes } = await getOrSet(
    cacheKey,
    isFrozen ? 86_400_000 : LEADERBOARD_TTL_MS, // Frozen: 24h (effectively permanent until restart)
    async () => {
      const [teams, correctSubs, multiFlagChallenges, pointChanges] =
        await Promise.all([
          prisma.team.findMany({
            // Individual: admins do not compete and abandoned units stay hidden.
            where: individual ? { members: { some: { isAdmin: false } } } : {},
            include: {
              _count: { select: { members: true } },
              // Individual: the solo competitor's modality splits the board.
              members: {
                where: { isAdmin: false },
                select: { participationMode: true },
                take: 1,
              },
            },
          }),
          prisma.submission.findMany({
            where: { isCorrect: true },
            select: { teamId: true, challengeId: true, flagId: true },
          }),
          prisma.challenge.findMany({
            where: { multipleFlags: true },
            select: { id: true, _count: { select: { flags: true } } },
          }),
          prisma.teamPointHistory.findMany({
            where: isFrozen ? { createdAt: { lte: freezeAt } } : {},
            orderBy: { createdAt: "asc" },
            select: {
              teamId: true,
              points: true,
              totalPoints: true,
              createdAt: true,
            },
          }),
        ]);

      const changes = new Map<string, ScoreChange[]>();
      const lastGainAt = new Map<string, number>();
      for (const { teamId, points, totalPoints, createdAt } of pointChanges) {
        const at = createdAt.getTime();
        const own = changes.get(teamId) ?? [];
        own.push([at, totalPoints]);
        changes.set(teamId, own);
        if (points > 0) lastGainAt.set(teamId, at);
      }

      // Same score: whoever got there first goes above.
      const ranked = [...teams].sort(
        (a, b) =>
          b.score - a.score ||
          (lastGainAt.get(a.id) ?? 0) - (lastGainAt.get(b.id) ?? 0) ||
          a.name.localeCompare(b.name),
      );

      // Solve count = challenges fully solved (all flags for multi-flag),
      // not raw correct submissions.
      const requiredFlags = new Map(
        multiFlagChallenges.map((c) => [c.id, c._count.flags]),
      );

      const capturedByTeam = new Map<string, Map<string, Set<string>>>();
      for (const sub of correctSubs) {
        let challenges = capturedByTeam.get(sub.teamId);
        if (!challenges) {
          challenges = new Map();
          capturedByTeam.set(sub.teamId, challenges);
        }
        let flags = challenges.get(sub.challengeId);
        if (!flags) {
          flags = new Set();
          challenges.set(sub.challengeId, flags);
        }
        if (sub.flagId) flags.add(sub.flagId);
      }

      const solveCountByTeam = new Map<string, number>();
      for (const [teamId, challenges] of capturedByTeam) {
        let solved = 0;
        for (const [challengeId, flags] of challenges) {
          const required = requiredFlags.get(challengeId);
          if (required === undefined) {
            solved++; // single-flag: any correct submission solves it
          } else if (required > 0 && flags.size >= required) {
            solved++;
          }
        }
        solveCountByTeam.set(teamId, solved);
      }

      const rankedTeams = ranked.map((team, index) => ({
        rank: index + 1,
        id: team.id,
        name: team.name,
        score: team.score,
        icon: team.icon,
        color: team.color,
        memberCount: team._count.members,
        solveCount: solveCountByTeam.get(team.id) ?? 0,
        participationMode: team.members[0]?.participationMode ?? null,
      }));
      return { rankedTeams, changes };
    },
  );

  let currentUserTeam = null;
  if (session?.user?.teamId) {
    currentUserTeam =
      rankedTeams.find((t) => t.id === session.user.teamId) || null;
  }

  const charted = new Set(rankedTeams.slice(0, CHARTED));
  if (currentUserTeam) charted.add(currentUserTeam);
  const history = Object.fromEntries(
    [...charted].map(({ id }) => [id, changes.get(id) ?? []]),
  );
  const until = isFrozen ? freezeAt : endTime && endTime < now ? endTime : now;

  return NextResponse.json({
    teams: rankedTeams,
    currentUserTeam,
    isFrozen,
    history,
    until: until.getTime(),
    individual,
  });
}
