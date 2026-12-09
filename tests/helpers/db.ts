import { prisma } from "@/lib/prisma";

export { prisma };

// Every table in the schema, most-dependent first is not required because
// RESTART IDENTITY CASCADE handles FK order. Kept explicit so a new model is
// a deliberate addition here.
const TABLES = [
  "TeamJoinAttempt",
  "PlazaFile",
  "PlazaFlag",
  "Plaza",
  "UserSession",
  "LoginAttempt",
  "SiteConfig",
  "GameConfig",
  "EventSettings",
  "ActivityLog",
  "Announcement",
  "UnlockCondition",
  "TeamHint",
  "Hint",
  "TeamPointHistory",
  "Score",
  "Submission",
  "ChallengeFile",
  "ChallengeFlag",
  "ChallengeInstance",
  "ContainerConfig",
  "Challenge",
  "User",
  "Team",
];

/** Wipes all app tables so each test starts from a clean slate. */
export async function resetDb() {
  const list = TABLES.map((t) => `"${t}"`).join(", ");
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE;`,
  );
  // The migration creates this row and nothing deletes it.
  await prisma.eventSettings.create({ data: { id: 1 } });
}
