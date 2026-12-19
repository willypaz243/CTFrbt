import type { ScoreChange } from "@/lib/art/race";
import type { ParticipationMode } from "@/lib/participation-mode";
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
  /** The modality of the solo competitor; null when it cannot be told. */
  participationMode: ParticipationMode | null;
}

export interface Scoreboard {
  teams: Competitor[];
  currentUserTeam: Competitor | null;
  isFrozen: boolean | null;
  /** By team: the first ones and one's own. */
  history: Record<string, ScoreChange[]>;
  /** Last moment of the table: now, the end or the freeze. */
  until: number;
  /** Solo event: the board splits the competitors by modality. */
  individual: boolean;
}

export const loadScoreboard = () =>
  fetchCached("/api/leaderboard") as Promise<Scoreboard>;

/** A place on the podium is won: without points there is nobody on it. */
export function splitPodium(teams: Competitor[]) {
  const winners = teams.slice(0, 3).filter((team) => team.score > 0).length;
  return { podium: teams.slice(0, winners), rest: teams.slice(winners) };
}
