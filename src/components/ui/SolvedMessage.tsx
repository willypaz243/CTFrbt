"use client";

import { useEffect, useRef, useState } from "react";
import { flipLetters, onCelebrate, type Solve } from "@/lib/celebration";
import styles from "./SolvedMessage.module.css";

const SHOWN_MS = 4600; // the same as the animation in the styles
const FLIP_MS = 50;
const FLIP_CHANCE = 0.035;
const ECHO_CHANCE = 0.2; // the faint copy on top changes much more

/** Big letters that fail now and then, when a flag is accepted. */
export default function SolvedMessage() {
  const [shown, setShown] = useState<(Solve & { turn: number }) | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      onCelebrate((solve) =>
        setShown((last) => ({ ...solve, turn: (last?.turn ?? 0) + 1 })),
      ),
    [],
  );

  useEffect(() => {
    if (!shown) return;
    const end = setTimeout(() => setShown(null), SHOWN_MS);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const words = [...(ref.current?.querySelectorAll("b") ?? [])].map(
      (word) => ({
        text: word.dataset.echo ?? "",
        main: word.firstElementChild,
        word,
      }),
    );
    const flips = setInterval(() => {
      if (still) return;
      for (const { text, main, word } of words) {
        if (main) main.textContent = flipLetters(text, FLIP_CHANCE);
        word.dataset.echo = flipLetters(text, ECHO_CHANCE);
      }
    }, FLIP_MS);
    return () => {
      clearTimeout(end);
      clearInterval(flips);
    };
  }, [shown]);

  const words = shown?.partial ? ["FLAG", "CORRECTA"] : ["RETO", "RESUELTO"];
  return (
    <>
      <p className={styles.spoken} role="status">
        {shown && `${words.join(" ")}. Ganaste ${shown.points} puntos.`}
      </p>
      {shown && (
        <div
          key={shown.turn}
          ref={ref}
          className={styles.message}
          aria-hidden="true"
        >
          {words.map((word) => (
            <b key={word} data-echo={word}>
              <span>{word}</span>
            </b>
          ))}
          <i>+{shown.points} pts</i>
        </div>
      )}
    </>
  );
}
