import type { CSSProperties } from "react";
import PixelArt from "./PixelArt";
import styles from "./ArtFrame.module.css";

/** A drawing inside its frame with four crosses; see `framed` in entrance.ts. */
export default function ArtFrame({
  path,
  color,
  size,
  delay,
}: {
  path: string;
  color: string;
  size: number;
  delay: number | null;
}) {
  return (
    <div
      className={styles.frame}
      style={{ "--size": `${size}px` } as CSSProperties}
      data-part="frame"
    >
      <PixelArt
        path={path}
        color={color}
        delay={delay}
        className={styles.art}
      />
      {[0, 1, 2, 3].map((corner) => (
        <span
          key={corner}
          className={styles.corner}
          data-part="corner"
          aria-hidden="true"
        />
      ))}
    </div>
  );
}
