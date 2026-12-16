"use client";

import { useState, type CSSProperties, type PointerEvent } from "react";
import TeamIcon from "@/components/ui/TeamIcon";
import frame from "@/components/ui/ArtFrame.module.css";
import { visibleAccent } from "@/lib/art/gi-icons";
import { createRace, spread, steps, totalAt } from "@/lib/art/race";
import { splitPodium, type Scoreboard } from "@/lib/terminal/scoreboard";
import styles from "./ScoreChart.module.css";

const LOGO_GAP = 6; // percent of the height between the logos at the end

const accent = (color: string) =>
  ({ "--c": visibleAccent(color) }) as CSSProperties;

/** How the score of the first ones, and one's own, has changed over time. */
export default function ScoreChart({
  board: { teams, currentUserTeam: mine, history, until },
  focused,
  onFocus,
}: {
  board: Scoreboard;
  /** Whose line stands out; the same when pointing at them in the list. */
  focused: string | null;
  onFocus: (id: string | null) => void;
}) {
  const [pointer, setPointer] = useState<number | null>(null);

  const runners = teams.filter((team) => history[team.id]?.length > 0);
  const race = createRace(
    runners.map((team) => history[team.id]),
    until,
  );
  if (!race) {
    return (
      <div className={styles.chart} data-part="frame">
        <p className={styles.empty}>
          La carrera se dibuja aquí desde el primer reto resuelto.
        </p>
        <Corners />
      </div>
    );
  }

  const lines = runners.map((team) => steps(race, history[team.id]));
  const ends = spread(
    lines.map((line) => line[line.length - 1][1]),
    LOGO_GAP,
  );
  // The first ones go on top, and one's own over them all.
  const drawn = runners
    .map((team, i) => ({ team, line: lines[i], end: ends[i] }))
    .sort(
      (a, b) =>
        Number(a.team.id === mine?.id) - Number(b.team.id === mine?.id) ||
        b.team.rank - a.team.rank,
    );
  const leader = splitPodium(runners).podium[0];
  const leaderLine = leader && lines[runners.indexOf(leader)];
  const highlight = runners.some((team) => team.id === focused)
    ? focused
    : null;
  const moment = pointer === null ? null : race.at(pointer);

  const point = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 100;
    setPointer(Math.min(100, Math.max(0, x)));
  };

  return (
    <div className={styles.chart} data-part="frame">
      <div
        className={styles.plot}
        data-focused={highlight !== null}
        onPointerMove={point}
        onPointerLeave={() => setPointer(null)}
      >
        {race.scores.map((score) => (
          <span
            key={score}
            className={styles.score}
            style={{ top: `${race.y(score)}%` }}
          >
            <small>{score}</small>
          </span>
        ))}
        {race.times.map(({ at, label }) => (
          <span
            key={at}
            className={styles.time}
            style={{ left: `${race.x(at)}%` }}
          >
            {label}
          </span>
        ))}

        <div className={styles.lines} data-part="lines">
          {leaderLine && (
            <div
              className={styles.ground}
              style={{
                ...accent(leader.color),
                clipPath: `polygon(${leaderLine
                  .concat([
                    [100, race.y(0)],
                    [0, race.y(0)],
                  ])
                  .map(([x, y]) => `${x}% ${y}%`)
                  .join(",")})`,
              }}
            />
          )}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            role="img"
            aria-label="Puntos de los primeros a lo largo del evento"
          >
            {drawn.map(({ team, line }) => (
              <polyline
                key={team.id}
                points={line.map((corner) => corner.join()).join(" ")}
                style={accent(team.color)}
                data-mine={team.id === mine?.id}
                data-on={team.id === highlight}
              />
            ))}
          </svg>
          {/* From where each line ends to its logo. */}
          <svg
            className={styles.joins}
            viewBox="0 0 1 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {drawn.map(({ team, line, end }) => (
              <polyline
                key={team.id}
                points={`0,${line[line.length - 1][1]} 1,${end}`}
                style={accent(team.color)}
                data-mine={team.id === mine?.id}
                data-on={team.id === highlight}
              />
            ))}
          </svg>
        </div>

        {runners.map((team, i) => (
          <span
            key={team.id}
            className={styles.end}
            style={{ top: `${ends[i]}%`, ...accent(team.color) }}
            data-part="end"
            data-on={team.id === highlight}
            title={`${team.rank}. ${team.name}`}
            onPointerEnter={() => onFocus(team.id)}
            onPointerLeave={() => onFocus(null)}
          >
            <TeamIcon name={team.icon} color="var(--c)" size={18} />
          </span>
        ))}

        {pointer !== null && moment !== null && (
          <>
            <i className={styles.cross} style={{ left: `${pointer}%` }} />
            <div
              className={styles.reading}
              style={
                pointer > 50
                  ? { right: `calc(${100 - pointer}% + 12px)` }
                  : { left: `calc(${pointer}% + 12px)` }
              }
            >
              <b>
                {new Date(moment).toLocaleTimeString("es", {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                })}
              </b>
              {runners
                .map((team) => ({
                  team,
                  total: totalAt(history[team.id], moment),
                }))
                .sort((a, b) => b.total - a.total || a.team.rank - b.team.rank)
                .map(({ team, total }) => (
                  <span key={team.id} style={accent(team.color)}>
                    <i />
                    <strong>{total}</strong>
                    <em>{team.name}</em>
                  </span>
                ))}
            </div>
          </>
        )}
      </div>
      <Corners />
    </div>
  );
}

const Corners = () =>
  [0, 1, 2, 3].map((corner) => (
    <span
      key={corner}
      className={frame.corner}
      data-part="corner"
      aria-hidden="true"
    />
  ));
