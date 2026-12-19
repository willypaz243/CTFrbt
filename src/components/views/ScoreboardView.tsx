"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import ArtFrame from "@/components/ui/ArtFrame";
import TeamIcon from "@/components/ui/TeamIcon";
import effects from "@/components/ui/effects.module.css";
import { loadIconPath, visibleAccent } from "@/lib/art/gi-icons";
import {
  GROW_MS,
  createEntrance,
  prefersStill,
  type Entrance,
} from "@/lib/terminal/entrance";
import {
  loadScoreboard,
  splitPodium,
  type Competitor,
  type Scoreboard,
} from "@/lib/terminal/scoreboard";
import type { ParticipationMode } from "@/lib/participation-mode";
import { useFolded } from "@/lib/terminal/useFolded";
import { Hat, Lights } from "@/themes/christmas/Lights";
import ScoreChart from "./ScoreChart";
import styles from "./ScoreboardView.module.css";

// The three sizes fit beside the chart.
const PLACE_SIZES = [132, 108, 92];
const REFRESH_MS = 30_000;
const CASCADE = 14; // rows that come in one by one; the rest, together

const MODES: { value: ParticipationMode; label: string }[] = [
  { value: "IN_PERSON", label: "Presenciales" },
  { value: "VIRTUAL", label: "Virtuales" },
];

const solves = (count: number) => `${count} reto${count === 1 ? "" : "s"}`;
const accent = (team: Competitor) =>
  ({ "--c": visibleAccent(team.color) }) as CSSProperties;

export function ScoreboardView({
  initial,
  entrance,
}: {
  initial: Scoreboard;
  entrance: Entrance;
}) {
  const [board, setBoard] = useState(initial);
  const [folded, fold] = useFolded(entrance);
  const [focused, setFocused] = useState<string | null>(null);
  const [animated] = useState(() => !entrance.played && !prefersStill());
  const rootRef = useRef<HTMLElement>(null);

  const {
    teams: allTeams,
    currentUserTeam: mine,
    isFrozen,
    individual,
  } = board;
  const [mode, setMode] = useState<ParticipationMode>(
    () => mine?.participationMode ?? "IN_PERSON",
  );

  // Solo event: the board splits by modality and the places are redone
  // inside it — equal scores keep the order they came in.
  const teams = individual
    ? allTeams
        .filter((team) => team.participationMode === mode)
        .sort((a, b) => b.score - a.score)
        .map((team, index) => ({ ...team, rank: index + 1 }))
    : allTeams;
  const mineRow = mine
    ? (teams.find((team) => team.id === mine.id) ?? null)
    : null;
  const { podium, rest } = splitPodium(teams);
  const best = teams[0]?.score ?? 0;
  const [entranceColor] = useState(
    visibleAccent((podium[0] ?? mine)?.color ?? ""),
  );

  const reload = useCallback(async () => {
    try {
      setBoard(await loadScoreboard());
    } catch {
      /* keep what is on screen */
    }
  }, []);

  // Open on a projector it has no focus, but it still has to move.
  useEffect(() => {
    if (folded) return;
    void reload();
    const timer = setInterval(() => {
      if (!document.hidden) void reload();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [folded, reload]);

  useLayoutEffect(() => {
    entrance.played = true;
    const root = rootRef.current;
    if (!animated || !root) return;
    const parts = (name: string) =>
      root.querySelectorAll<HTMLElement>(`[data-part="${name}"]`);
    const show = createEntrance(entranceColor);
    show.framed(root, entrance, 70);
    parts("lines").forEach((lines) =>
      show.enter(
        lines,
        GROW_MS + 150,
        { clipPath: "inset(-10px 100% -10px -20px)" },
        1100,
      ),
    );
    parts("end").forEach((end, i) =>
      show.enter(end, GROW_MS + 950 + i * 40, {}),
    );
    parts("bar").forEach((bar) => show.reveal(bar, GROW_MS + 80));
    parts("frame").forEach((frame, i) => {
      if (i > 0)
        show.enter(frame, GROW_MS + i * 90, { transform: "translateY(24px)" });
    });
    parts("name").forEach((name, i) =>
      show.reveal(name, GROW_MS + 200 + i * 90),
    );
    parts("decor").forEach((item) => show.enter(item, GROW_MS + 500, {}, 400));
    parts("row").forEach((row, i) =>
      show.enter(row, GROW_MS + 380 + Math.min(i, CASCADE) * 35, {
        transform: "translateX(-16px)",
      }),
    );
    return show.cancel;
  }, [animated, entrance, entranceColor]);

  return (
    <div style={mine ? accent(mine) : ({ "--c": "#ffffff" } as CSSProperties)}>
      {folded && (
        <button className={styles.folded} onClick={() => fold(false)}>
          <i aria-hidden="true" />
          scoreboard — abrir
        </button>
      )}
      <section
        ref={rootRef}
        className={`${effects.still} ${styles.board}`}
        hidden={folded}
        aria-label="Clasificación"
      >
        <div className={styles.bar} data-part="bar">
          {mineRow && <b>#{mineRow.rank}</b>}
          <h2>clasificación</h2>
          {individual && (
            <div className={styles.modes} role="tablist" aria-label="Modalidad">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="tab"
                  aria-selected={m.value === mode}
                  className={m.value === mode ? styles.modeActive : styles.mode}
                  onClick={() => setMode(m.value)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
          <span>
            {teams.length} en juego{isFrozen && " · tabla congelada"}
          </span>
          <button
            className={styles.close}
            onClick={() => fold(true)}
            aria-label="Plegar la clasificación"
            title="Plegar"
          >
            X
          </button>
        </div>

        <Lights />

        <div className={styles.content}>
          <ScoreChart
            board={{ ...board, teams, currentUserTeam: mineRow }}
            focused={focused}
            onFocus={setFocused}
          />
          <div className={styles.side}>
            {podium.length > 0 && (
              <ol className={styles.podium}>
                {podium.map((team, i) => (
                  <Place
                    key={team.id}
                    team={team}
                    size={PLACE_SIZES[i]}
                    onFocus={setFocused}
                    mine={team.id === mine?.id}
                    animated={animated}
                  />
                ))}
              </ol>
            )}

            {rest.length > 0 && (
              <ol className={styles.list} start={podium.length + 1}>
                {rest.map((team) => (
                  <li
                    key={team.id}
                    className={styles.row}
                    style={accent(team)}
                    data-mine={team.id === mine?.id}
                    data-part="row"
                    onPointerEnter={() => setFocused(team.id)}
                    onPointerLeave={() => setFocused(null)}
                  >
                    <b>{team.rank}</b>
                    <TeamIcon name={team.icon} color="var(--c)" size={20} />
                    <span className={styles.alias}>{team.name}</span>
                    <span className={styles.meter} aria-hidden="true">
                      <i
                        style={{
                          width: `${best > 0 ? (Math.max(0, team.score) / best) * 100 : 0}%`,
                        }}
                      />
                    </span>
                    <small>{solves(team.solveCount)}</small>
                    <strong>{team.score}</strong>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** One of the first three, with the logo drawn like in the profile. */
function Place({
  team,
  size,
  mine,
  animated,
  onFocus,
}: {
  team: Competitor;
  size: number;
  onFocus: (id: string | null) => void;
  mine: boolean;
  animated: boolean;
}) {
  const [path, setPath] = useState("");
  // Kept from when it came in: changing place does not draw it again.
  const [delay] = useState(animated ? GROW_MS + 70 + team.rank * 90 : null);

  useEffect(() => {
    let current = true;
    loadIconPath(team.icon).then(
      (outline) => current && setPath(outline),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [team.icon]);

  // `still` again: the glow takes the color of the place it is in.
  return (
    <li
      className={`${effects.still} ${styles.place}`}
      style={{ ...accent(team), width: size }}
      onPointerEnter={() => onFocus(team.id)}
      onPointerLeave={() => onFocus(null)}
      data-rank={team.rank}
      data-mine={mine}
    >
      <ArtFrame path={path} color={team.color} size={size} delay={delay} />
      {team.rank === 1 && <Hat />}
      <div className={styles.name} data-part="name">
        <b>{team.rank}</b>
        <span title={team.name}>{team.name}</span>
      </div>
      <div className={styles.points} data-part="row">
        <strong>{team.score}</strong>
        <small>{solves(team.solveCount)}</small>
      </div>
    </li>
  );
}
