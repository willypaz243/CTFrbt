import { cleanLogo, readAdminLogo, type Logo } from "./admin-logo";
import { fetchCached } from "./cache";

export interface Team {
  id: string;
  name: string;
  code: string;
  icon: string;
  color: string;
  score: number;
  members: { id: string; name: string; alias: string; isTeamLeader: boolean }[];
}

export interface Profile {
  team: Team | null;
  /** An admin without a team: does not compete, only has a logo. */
  admin: boolean;
  logo: Logo;
  /** Each player competes alone: no members and no invite code. */
  individual: boolean;
  rank: number | null;
  ranked: number;
  frozen: boolean;
  challenges: {
    id: string;
    title: string;
    isSolved: boolean;
    solveCount: number;
  }[];
}

/** The ranking and the challenges are extras: the profile opens without them. */
export async function loadProfile(isAdmin: boolean): Promise<Profile> {
  const [teams, game, board, listing] = await Promise.all([
    fetchCached("/api/teams") as Promise<{ team: Team | null }>,
    fetchCached("/api/game") as Promise<{ mode: string }>,
    (
      fetchCached("/api/leaderboard") as Promise<{
        teams: unknown[];
        currentUserTeam: { rank: number } | null;
        isFrozen: boolean | null;
      }>
    ).catch(() => null),
    (
      fetchCached("/api/challenges") as Promise<{
        challengesByCategory?: Record<string, Profile["challenges"]>;
      }>
    ).catch(() => null),
  ]);
  const admin = isAdmin && !teams.team;
  return {
    team: teams.team,
    admin,
    logo: admin ? readAdminLogo() : cleanLogo(teams.team),
    individual: game.mode === "INDIVIDUAL",
    rank: board?.currentUserTeam?.rank ?? null,
    ranked: board?.teams.length ?? 0,
    frozen: Boolean(board?.isFrozen),
    challenges: Object.values(listing?.challengesByCategory ?? {}).flat(),
  };
}
