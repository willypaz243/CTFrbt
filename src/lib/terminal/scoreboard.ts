import type { ScoreChange } from "@/lib/art/race";
import { fetchCached } from "./cache";

export interface Competitor {
  rank: number;
  id: string;
  /** The alias, when each player competes alone. */
  name: string;
  score: number;
  icon: string;
  color: string;
  solveCount: number;
}

export interface Scoreboard {
  teams: Competitor[];
  currentUserTeam: Competitor | null;
  isFrozen: boolean | null;
  /** By team: the first ones and one's own. */
  history: Record<string, ScoreChange[]>;
  /** Last moment of the table: now, the end or the freeze. */
  until: number;
}

export const loadScoreboard = () =>
  fetchCached("/api/leaderboard") as Promise<Scoreboard>;

/** A place on the podium is won: without points there is nobody on it. */
export function splitPodium(teams: Competitor[]) {
  const winners = teams.slice(0, 3).filter((team) => team.score > 0).length;
  return { podium: teams.slice(0, winners), rest: teams.slice(winners) };
}
