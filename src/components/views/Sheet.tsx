"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import effects from "@/components/ui/effects.module.css";
import {
  GROW_MS,
  createEntrance,
  prefersStill,
  type Entrance,
} from "@/lib/terminal/entrance";
import { useFolded } from "@/lib/terminal/useFolded";
import styles from "./Sheet.module.css";

/** On its own page, outside the console: already there, and cannot fold. */
const STILL: Entrance = {
  origin: null,
  played: true,
  folded: false,
  folding: "next-view",
  onFold: null,
};

/** Something to read, one block after another, under a title. */
export default function Sheet({
  title,
  note,
  color,
  entrance,
  children,
}: {
  title: string;
  note: string;
  color: string;
  entrance?: Entrance;
  children: ReactNode;
}) {
  const opened = entrance ?? STILL;
  const [folded, fold] = useFolded(opened);
  const [animated] = useState(() => !opened.played && !prefersStill());
  const rootRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    opened.played = true;
    const root = rootRef.current;
    if (!animated || !root) return;
    const parts = (name: string) =>
      root.querySelectorAll<HTMLElement>(`[data-part="${name}"]`);
    const show = createEntrance(color);
    show.framed(root, opened);
    parts("bar").forEach((bar) => show.reveal(bar, GROW_MS + 80));
    parts("key").forEach((key, i) =>
      show.reveal(key, GROW_MS + 200 + Math.min(i, 12) * 60),
    );
    parts("text").forEach((text, i) =>
      show.enter(text, GROW_MS + 320 + Math.min(i, 12) * 60, {
        transform: "translateX(-12px)",
      }),
    );
    return show.cancel;
  }, [animated, opened, color]);

  return (
    <div style={{ "--c": color } as CSSProperties}>
      {folded && (
        <button className={styles.folded} onClick={() => fold(false)}>
          <i aria-hidden="true" />
          {title} — abrir
        </button>
      )}
      <section
        ref={rootRef}
        className={`${effects.still} ${styles.view}`}
        hidden={folded}
        aria-label={title}
      >
        <div className={styles.bar} data-part="bar">
          <h2>{title}</h2>
          <span>{note}</span>
          {entrance && (
            <button
              className={styles.close}
              onClick={() => fold(true)}
              aria-label={`Plegar ${title}`}
              title="Plegar"
            >
              X
            </button>
          )}
        </div>
        <div className={styles.sheet} data-part="frame">
          {children}
        </div>
      </section>
    </div>
  );
}

/** A block: its number or its time, and what it says. */
export function SheetRow({
  mark,
  title,
  text,
}: {
  mark: string;
  title?: string;
  text: string;
}) {
  return (
    <li>
      <b data-part="key">{mark}</b>
      <div data-part="text">
        {title && <strong>{title}</strong>}
        <p>{text}</p>
      </div>
    </li>
  );
}
