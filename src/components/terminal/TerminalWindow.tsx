"use client";

import { useEventState } from "../event/EventState";
import EventPauseScreen from "../event/EventPauseScreen";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FiBell, FiMaximize2, FiMinus, FiSidebar } from "react-icons/fi";
import type { Session } from "next-auth";
import Sidebar from "../Sidebar";
import StatusBar from "../StatusBar";
import CRTSettings from "./CRTSettings";
import GameTimer from "../admin/GameTimer";
import { useIntroPhase, type IntroPhase } from "../Intro";
import { setBackdropCovered } from "@/lib/backdrop";
import type { ThemeName } from "@/themes";
import { HOST_NAME } from "@/lib/brand";
import { useRunCommand } from "@/lib/terminal/useRunCommand";
import { hintAll } from "../ui/hint";

const INTRO_CLASS: Record<IntroPhase, string> = {
  waiting: "window-waiting",
  playing: "window-hidden",
  opening: "window-opening",
  done: "",
};

/** Where the list goes over the content; the same width as in globals.css. */
const isNarrow = () => window.matchMedia("(max-width: 768px)").matches;

export default function TerminalWindow({
  children,
  session,
  theme,
}: {
  children: React.ReactNode;
  session: Session | null;
  theme: ThemeName | null;
}) {
  const [isMinimized, setIsMinimized] = useState(false);
  const [listOpen, setListOpen] = useState<boolean | null>(null);
  const phase = useIntroPhase();
  useEffect(() => setBackdropCovered(!isMinimized), [isMinimized, phase]);
  const pathname = usePathname();
  const router = useRouter();
  const { data: liveSession } = useSession();
  const { paused, ready } = useEventState();
  const blocked =
    !liveSession?.user?.isAdmin &&
    !pathname.startsWith("/auth/") &&
    (paused || !ready);

  const open = !blocked && Boolean(liveSession?.user);
  const run = useRunCommand();
  const actionsRef = useRef<HTMLDivElement>(null);

  // Once per visit, when the window opens, so people see where these are.
  useEffect(() => {
    if (!open || phase !== "done") return;
    try {
      if (sessionStorage.getItem("hintTitleBar")) return;
      sessionStorage.setItem("hintTitleBar", "1");
    } catch {
      /* blinks every time if the browser does not let us remember */
    }
    return hintAll(actionsRef.current, 400);
  }, [open, phase]);

  const toggleList = () => setListOpen(!(listOpen ?? !isNarrow()));

  const goToTerminal = () => {
    setIsMinimized(false);
    if (pathname !== "/dashboard") router.push("/dashboard");
  };

  return (
    <div className="app-shell">
      <div
        className={`terminal-window ${INTRO_CLASS[phase]}`}
        data-minimized={isMinimized || undefined}
      >
        <div className="title-bar">
          {open && !isMinimized && (
            <button
              className="title-icon"
              onClick={toggleList}
              aria-controls="sidebar"
              aria-label="Mostrar u ocultar la lista"
              title="Mostrar u ocultar la lista"
            >
              <FiSidebar size={14} />
            </button>
          )}
          <button
            className="title-text"
            onClick={goToTerminal}
            title="Ir a la consola"
          >
            {`${session?.user?.alias || "guest"}@${HOST_NAME}: ~`}
          </button>

          <div className="title-actions" ref={actionsRef}>
            <GameTimer variant="titlebar" session={session} />
            {open && (
              <button
                className="title-action-btn"
                data-hint
                onClick={(e) => {
                  setIsMinimized(false);
                  run("anuncios", e.currentTarget);
                }}
              >
                <FiBell size={11} aria-hidden="true" />
                Anuncios
              </button>
            )}
            <CRTSettings />
            <button
              className="title-icon"
              onClick={() => setIsMinimized(!isMinimized)}
              aria-label={isMinimized ? "Abrir la ventana" : "Ver el fondo"}
              title={isMinimized ? "Abrir la ventana" : "Ver el fondo"}
            >
              {isMinimized ? <FiMaximize2 size={13} /> : <FiMinus size={15} />}
            </button>
          </div>
        </div>

        {!isMinimized && (
          <>
            <div className="window-body">
              {open && (
                <Sidebar
                  session={session}
                  open={listOpen}
                  onChoose={() => isNarrow() && setListOpen(false)}
                />
              )}
              <div className="main-panel">
                <div className="main-content">
                  {blocked ? <EventPauseScreen theme={theme} /> : children}
                </div>
              </div>
            </div>

            {!blocked && <StatusBar />}
          </>
        )}
      </div>
    </div>
  );
}
