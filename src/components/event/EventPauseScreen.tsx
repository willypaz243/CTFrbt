"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { useEventState } from "./EventState";
import type { ThemeName } from "@/themes";
import ThemeLayer from "@/themes/ThemeLayer";
import effects from "../ui/effects.module.css";
import styles from "./EventPause.module.css";

function PauseCountdown({ deadline }: { deadline: string }) {
  const { clockOffset } = useEventState();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + clockOffset);
    tick();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") tick();
    }, 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [clockOffset]);

  const end = Date.parse(deadline);
  const remaining =
    now === null || !Number.isFinite(end)
      ? null
      : Math.max(0, Math.ceil((end - now) / 1000));
  const display =
    remaining === null
      ? "--:--:--"
      : [
          Math.floor(remaining / 3600),
          Math.floor((remaining % 3600) / 60),
          remaining % 60,
        ]
          .map((part) => String(part).padStart(2, "0"))
          .join(":");

  return (
    <div className={styles.countdown}>
      <div
        className={styles.digits}
        role="timer"
        aria-live="off"
        aria-label={`Tiempo restante: ${display}`}
      >
        {display}
      </div>
      {remaining === 0 && (
        <p role="status">Esperando que el servidor confirme la reanudación…</p>
      )}
    </div>
  );
}

export default function EventPauseScreen({
  theme,
}: {
  theme: ThemeName | null;
}) {
  const { config, ready, refresh } = useEventState();
  const { data: session } = useSession();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const checkStatus = async () => {
    setChecking(true);
    setMessage("");
    const ok = await refresh();
    setMessage(
      ok
        ? "Estado comprobado. El evento sigue en pausa."
        : "No se pudo comprobar el estado. Revisa tu conexión y prueba de nuevo.",
    );
    setChecking(false);
  };
  const until = ready ? config?.pausedUntil : null;
  return (
    <div className={`${effects.still} ${styles.screen}`} data-ready={ready}>
      {theme && (
        <div className={styles.art}>
          <ThemeLayer theme={theme} place="scene" />
        </div>
      )}
      <section className={styles.panel}>
        <h1>{ready ? "Evento en pausa" : "Conectando…"}</h1>
        {until && <PauseCountdown deadline={until} />}
        <p>
          {ready
            ? "Tómate un descanso. Los retos y los envíos vuelven al terminar la pausa."
            : "Comprobando el estado de la competencia."}
        </p>
        {until && (
          <p>
            Se reanuda a las{" "}
            <strong>
              {new Date(until).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })}
            </strong>
            . Esta pantalla se actualiza sola.
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <div className={styles.actions}>
          <button
            className="btn"
            disabled={checking}
            onClick={() => void checkStatus()}
          >
            {checking ? "Comprobando…" : "Comprobar estado"}
          </button>
          {session?.user ? (
            <button
              className="btn"
              onClick={() => void signOut({ callbackUrl: "/auth/signin" })}
            >
              Cerrar sesión
            </button>
          ) : (
            <Link href="/auth/signin" className="btn">
              Entrar
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
