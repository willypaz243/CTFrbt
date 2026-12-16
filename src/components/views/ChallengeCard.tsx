import type { CSSProperties } from "react";
import type { ChallengeData } from "@/components/ChallengeView";
import ExpiryCountdown from "@/components/ExpiryCountdown";
import PixelArt from "@/components/ui/PixelArt";
import { categoryColor, difficultyLevel } from "@/lib/art/challenge-look";
import styles from "./ChallengeCard.module.css";

const LOCKED_COLOR = "#4a4a4a";

export default function ChallengeCard({
  challenge,
  artPath,
  onOpen,
}: {
  challenge: ChallengeData;
  artPath: string;
  onOpen: (card: HTMLElement) => void;
}) {
  const { isLocked, isSolved, instance, solveCount } = challenge;
  const color = isLocked ? LOCKED_COLOR : categoryColor(challenge.category);
  const level = difficultyLevel(challenge.difficulty);
  const isRunning =
    instance?.state === "RUNNING" || instance?.state === "STARTING";

  return (
    <button
      className={styles.card}
      style={{ "--c": color } as CSSProperties}
      data-solved={isSolved}
      disabled={isLocked}
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <div className={styles.art}>
        <PixelArt path={artPath} color={color} cell={2} />
      </div>
      <div className={styles.text}>
        <div className={styles.title}>
          <span>{challenge.title}</span>
          <b>{challenge.points}</b>
        </div>
        <div className={styles.meta}>
          <span className={styles.level}>
            {level > 0 &&
              [1, 2, 3].map((n) => <i key={n} data-on={n <= level} />)}
            <span>{challenge.difficulty}</span>
          </span>
          <span>
            {solveCount} solve{solveCount !== 1 ? "s" : ""}
          </span>
          {isRunning && instance?.expiresAt ? (
            <span className={styles.state}>
              <ExpiryCountdown
                expiresAt={instance.expiresAt}
                label="instancia"
              />
            </span>
          ) : (
            (isSolved || isLocked) && (
              <span className={styles.state}>
                {isLocked ? "bloqueado" : "✓ resuelto"}
              </span>
            )
          )}
        </div>
      </div>
    </button>
  );
}
