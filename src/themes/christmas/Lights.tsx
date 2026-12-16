import { CHRISTMAS_ENTRY } from "./entry";
import styles from "./Lights.module.css";

const COLORS = ["red", "gold", "green", "white"] as const;
const WAVE = "'-.__.-"; // one bulb hangs from the bottom of each wave
const WAVES = 60; // more than the widest view: what is left over is cut

const CABLE = WAVE.repeat(WAVES);
const bulbs = (turn: number) =>
  Array.from({ length: WAVES }, (_, i) =>
    (i % COLORS.length === turn ? "()" : "").padStart(5).padEnd(7),
  ).join("");

/** A string of lights in characters. Without the theme it is not shown. */
export function Lights() {
  return (
    <div className={styles.lights} data-part="decor" aria-hidden="true">
      <span>{CABLE}</span>
      {COLORS.map((color, turn) => (
        <span key={color} className={styles[color]}>
          {bulbs(turn)}
        </span>
      ))}
    </div>
  );
}

/** The hat of the logo, for the corner of a frame. */
export function Hat() {
  return (
    <svg
      className={styles.hat}
      viewBox="0 -3 4 3"
      data-part="decor"
      aria-hidden="true"
    >
      {CHRISTMAS_ENTRY.extra.map(({ x, y, color }) => (
        <rect
          key={`${x} ${y}`}
          x={x}
          y={y}
          width="0.9"
          height="0.9"
          fill={color}
        />
      ))}
    </svg>
  );
}
