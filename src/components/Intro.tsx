"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { setBackdropCovered } from "@/lib/backdrop";
import { INTRO_COOKIE } from "@/lib/intro/cookie";
import { startIntro } from "@/lib/intro/draw";
import { REPLAY_EVENT } from "@/lib/intro/replay";
import type { ThemeName } from "@/themes";
import { introLook } from "@/themes/intro";

/**
 * - `waiting`: the server asked for the entry and the page is still loading
 * - `playing`: the window is hidden
 * - `opening`: the window arrives after the entry
 * - `done`: there was no entry
 */
export type IntroPhase = "waiting" | "playing" | "opening" | "done";

const IntroContext = createContext<IntroPhase>("done");

export const useIntroPhase = () => useContext(IntroContext);

const YEAR = 60 * 60 * 24 * 365;
/** By then `.window-waiting` has shown the window: it must not hide again. */
const TOO_LATE_MS = 10_000;

/** The entry of the platform, once per browser. A click or a key skips it. */
/** The entry is over, or there was none: the window can be seen. */
export function useWindowOpen(): boolean {
  const phase = useIntroPhase();
  return phase === "opening" || phase === "done";
}

export default function Intro({
  firstVisit,
  theme,
  children,
}: {
  firstVisit: boolean;
  theme: ThemeName | null;
  children: ReactNode;
}) {
  const [phase, setPhase] = useState<IntroPhase>(
    firstVisit ? "waiting" : "done",
  );
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const skipped = still.matches || performance.now() > TOO_LATE_MS;
    setPhase((now) => (now !== "waiting" ? now : skipped ? "done" : "playing"));
    const replay = () => setPhase("playing");
    window.addEventListener(REPLAY_EVENT, replay);
    return () => window.removeEventListener(REPLAY_EVENT, replay);
  }, []);

  useEffect(() => {
    if (phase !== "playing" || !ref.current) return;
    document.cookie = `${INTRO_COOKIE}=1; path=/; max-age=${YEAR}; samesite=lax`;
    const finish = () => setPhase("opening");
    const began = performance.now();
    const skip = (event: MouseEvent | KeyboardEvent) => {
      // Not the click or the Enter that asked to see it again.
      if (event.timeStamp <= began) return;
      if (!("repeat" in event && event.repeat)) finish();
    };
    const stop = startIntro(ref.current, introLook(theme), {
      onOpen: () => setBackdropCovered(false),
      onEnd: finish,
    });
    // Not on press: the rest of the touch would reach the window.
    window.addEventListener("click", skip);
    window.addEventListener("keydown", skip);
    return () => {
      stop();
      window.removeEventListener("click", skip);
      window.removeEventListener("keydown", skip);
    };
  }, [phase, theme]);

  return (
    <IntroContext.Provider value={phase}>
      {(phase === "waiting" || phase === "playing") && (
        <canvas ref={ref} aria-hidden="true" className="intro dot-grid" />
      )}
      {children}
    </IntroContext.Provider>
  );
}
