import { pauseResponse } from "@/lib/event-pause";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Prisma, prisma } from "@/lib/prisma";
import { getOrSet, CACHE_KEYS } from "@/lib/cache";
import { getGameWindowStatus } from "@/lib/game-window";
import { sweepExpiredThrottled } from "@/lib/instance-sweeper";
import { areConditionsMet } from "@/lib/unlock";
import type { UnlockCondition } from "../../../../prisma/generated/client";

const CHALLENGES_TTL_MS = 15_000; // 15 seconds

/**
 * Shape the team's instance for the list payload. `containerPort` tells
 * the UI this is an SSH challenge (22) so it only shows the SSH
 * credentials then (#17).
 */
function mapInstance(
  instance: {
    state: string;
    accessUrl: string | null;
    expiresAt: Date | null;
    startCount: number;
    sshUser: string | null;
    sshPass: string | null;
    portMap: Prisma.JsonValue | null;
  } | null,
) {
  if (!instance) return null;
  return {
    state: instance.state,
    accessUrl: instance.accessUrl,
    containerPort:
      (instance.portMap as { containerPort?: number } | null)?.containerPort ??
      null,
    expiresAt: instance.expiresAt,
    startCount: instance.startCount,
    sshUser: instance.sshUser,
    sshPass: instance.sshPass,
  };
}

// GET /api/challenges — List all challenges grouped by category.
// Auth required: challenge content is for registered players only.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const isAdmin = session.user.isAdmin === true;

  // Game window enforcement — admins always see full content
  const gameStatus = await getGameWindowStatus();
  if (gameStatus.state === "paused" && !isAdmin)
    return pauseResponse(gameStatus.resumesAt);
  if (gameStatus.state === "not_started" && !isAdmin) {
    return NextResponse.json({
      categories: [],
      challengesByCategory: {},
      gameStatus: { state: "not_started", startsAt: gameStatus.startsAt },
    });
  }

  // Cache the expensive challenge query (shared across all users)
  const { challenges, solveCounts } = await getOrSet(
    CACHE_KEYS.CHALLENGES,
    CHALLENGES_TTL_MS,
    async () => {
      const [challenges, correctSubs] = await Promise.all([
        prisma.challenge.findMany({
          where: { isActive: true },
          include: {
            files: {
              where: { visibility: "ATTACHMENT" },
              select: { id: true, name: true, size: true },
            },
            hints: {
              select: { id: true, cost: true },
            },
            flags: {
              select: { id: true, points: true },
            },
            containerConfig: {
              select: { buildState: true },
            },
          },
          orderBy: [{ category: "asc" }, { points: "asc" }],
        }),
        prisma.submission.findMany({
          where: { isCorrect: true },
          select: { challengeId: true, teamId: true, flagId: true },
        }),
      ]);

      // Solve count = teams that fully solved the challenge. Counting raw
      // correct submissions would inflate multi-flag challenges (one per flag).
      const capturedFlags = new Map<string, Map<string, Set<string>>>();
      for (const sub of correctSubs) {
        let teams = capturedFlags.get(sub.challengeId);
        if (!teams) {
          teams = new Map();
          capturedFlags.set(sub.challengeId, teams);
        }
        let flags = teams.get(sub.teamId);
        if (!flags) {
          flags = new Set();
          teams.set(sub.teamId, flags);
        }
        if (sub.flagId) flags.add(sub.flagId);
      }

      const solveCounts: Record<string, number> = {};
      for (const challenge of challenges) {
        const teams = capturedFlags.get(challenge.id);
        if (!teams) {
          solveCounts[challenge.id] = 0;
        } else if (challenge.multipleFlags) {
          let solved = 0;
          for (const flags of teams.values()) {
            if (
              challenge.flags.length > 0 &&
              flags.size >= challenge.flags.length
            ) {
              solved++;
            }
          }
          solveCounts[challenge.id] = solved;
        } else {
          solveCounts[challenge.id] = teams.size;
        }
      }

      return { challenges, solveCounts };
    },
  );

  // Expired dynamic instances are swept on read (#7): the standalone
  // deployment has no background timer, so this throttled call keeps the
  // list in sync (at most one sweep per 60 s).
  await sweepExpiredThrottled();

  // Per-user data — NOT cached (cheap queries, user-specific)
  let solvedChallengeIds: string[] = [];
  let solvedFlagIds: string[] = [];
  const instanceByChallenge = new Map<
    string,
    {
      state: string;
      accessUrl: string | null;
      expiresAt: Date | null;
      startCount: number;
      sshUser: string | null;
      sshPass: string | null;
      portMap: Prisma.JsonValue | null;
    }
  >();

  // Files of the participant's own seat (generator challenges), per challenge.
  const seatFilesByChallenge = new Map<
    string,
    { id: string; name: string; size: number }[]
  >();
  const issuedIds = new Set<string>();

  if (session?.user?.teamId) {
    const [solvedSubmissions, teamInstances, seatFiles, issued] =
      await Promise.all([
        prisma.submission.findMany({
          where: {
            teamId: session.user.teamId,
            isCorrect: true,
          },
          select: { challengeId: true, flagId: true },
        }),
        prisma.challengeInstance.findMany({
          where: { teamId: session.user.teamId },
          select: {
            challengeId: true,
            state: true,
            accessUrl: true,
            expiresAt: true,
            startCount: true,
            sshUser: true,
            sshPass: true,
            portMap: true,
          },
        }),
        prisma.plazaFile.findMany({
          where: { plaza: { teamId: session.user.teamId } },
          select: { id: true, name: true, size: true, challengeId: true },
          orderBy: { name: "asc" },
        }),
        prisma.teamFlag.findMany({
          where: { teamId: session.user.teamId },
          select: { challengeId: true },
        }),
      ]);
    issued.forEach(({ challengeId }) => issuedIds.add(challengeId));
    for (const { challengeId, ...file } of seatFiles) {
      const list = seatFilesByChallenge.get(challengeId) ?? [];
      list.push(file);
      seatFilesByChallenge.set(challengeId, list);
    }
    solvedChallengeIds = [
      ...new Set(solvedSubmissions.map((s) => s.challengeId)),
    ];
    solvedFlagIds = solvedSubmissions
      .filter((s) => s.flagId)
      .map((s) => s.flagId!);
    for (const inst of teamInstances) {
      instanceByChallenge.set(inst.challengeId, inst);
    }
  }

  // Check unlock conditions for locked challenges.
  // One batched query for all locked challenges instead of one per challenge.
  const lockedIds = challenges.filter((c) => c.isLocked).map((c) => c.id);
  const conditionsByChallenge = new Map<string, UnlockCondition[]>();

  if (lockedIds.length > 0 && session?.user?.teamId) {
    const allConditions = await prisma.unlockCondition.findMany({
      where: { challengeId: { in: lockedIds } },
    });
    for (const condition of allConditions) {
      const list = conditionsByChallenge.get(condition.challengeId) ?? [];
      list.push(condition);
      conditionsByChallenge.set(condition.challengeId, list);
    }
  }

  const solvedIdSet = new Set(solvedChallengeIds);

  const enrichedChallenges = challenges.map((challenge) => {
    let isLocked = challenge.isLocked;

    if (isLocked && session?.user?.teamId) {
      const conditions = conditionsByChallenge.get(challenge.id) ?? [];
      if (areConditionsMet(conditions, solvedIdSet)) {
        isLocked = false;
      }
    }

    // Each flag of a multi-flag challenge scores on its own, and the challenge
    // is solved once the team has all of them.
    const hasFlags = challenge.multipleFlags && challenge.flags.length > 0;

    return {
      id: challenge.id,
      title: challenge.title,
      description: isLocked ? "" : challenge.description,
      points: hasFlags
        ? challenge.flags.reduce((total, f) => total + f.points, 0)
        : challenge.points,
      category: challenge.category,
      difficulty: challenge.difficulty,
      isLocked,
      isSolved: hasFlags
        ? challenge.flags.every((f) => solvedFlagIds.includes(f.id))
        : solvedIdSet.has(challenge.id),
      solveCount: solveCounts[challenge.id] ?? 0,
      multipleFlags: challenge.multipleFlags,
      link: isLocked ? null : challenge.link,
      files: isLocked
        ? []
        : [
            ...challenge.files,
            ...(seatFilesByChallenge.get(challenge.id) ?? []),
          ],
      // From the generator, and this participant has no seat for it yet: there
      // is no file to download and no flag that could be right.
      isWaiting:
        challenge.sourceId !== null &&
        Boolean(session?.user?.teamId) &&
        !issuedIds.has(challenge.id),
      // Dynamic-challenge data (#5): the instance panel only renders for
      // dynamic challenges of a team; static ones are untouched.
      isDynamic: challenge.containerConfig !== null,
      buildState: challenge.containerConfig?.buildState ?? null,
      instance: mapInstance(instanceByChallenge.get(challenge.id) ?? null),
      hintCount: challenge.hints.length,
      flags: challenge.multipleFlags
        ? challenge.flags.map((f) => ({
            id: f.id,
            points: f.points,
            isSolved: solvedFlagIds.includes(f.id),
          }))
        : [],
    };
  });

  // Group by category
  const categories: Record<string, typeof enrichedChallenges> = {};
  for (const challenge of enrichedChallenges) {
    if (!categories[challenge.category]) {
      categories[challenge.category] = [];
    }
    categories[challenge.category].push(challenge);
  }

  return NextResponse.json({
    categories: Object.keys(categories),
    challengesByCategory: categories,
    hasTeam: session?.user?.teamId != null,
    gameStatus: { state: gameStatus.state },
  });
}
