"use client";

import { serverMessage } from "@/lib/server-messages";
import {
  useState,
  useEffect,
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import toast from "react-hot-toast";
import ExpiryCountdown from "@/components/ExpiryCountdown";
import { hostPortFromUrl } from "@/lib/host-port";
import {
  isSolvedNow,
  markSolved,
  subscribeSolved,
} from "@/lib/terminal/solved";
import { celebrate } from "@/lib/celebration";
import { fetchCached } from "@/lib/terminal/cache";
import { categoryColor } from "@/lib/art/challenge-look";
import {
  GROW_MS,
  createEntrance,
  prefersStill,
  type Entrance,
} from "@/lib/terminal/entrance";
import { useFolded } from "@/lib/terminal/useFolded";
import ArtFrame from "@/components/ui/ArtFrame";
import effects from "@/components/ui/effects.module.css";
import ChallengeText from "./ChallengeText";
import styles from "./ChallengeView.module.css";
import { FiDownload, FiLock, FiCheck, FiPlay, FiSquare } from "react-icons/fi";

export interface ChallengeFile {
  id: string;
  name: string;
  size: number;
}

export interface HintData {
  id: string;
  cost: number;
  purchased: boolean;
  content: string | null;
}

export interface FlagData {
  id: string;
  points: number;
  isSolved: boolean;
}

/** The team's instance of a dynamic challenge (#5), if any. */
export interface InstanceData {
  state: string; // NOT_STARTED | STARTING | RUNNING | STOPPED | EXPIRED | FAILED
  accessUrl: string | null;
  expiresAt: string | null;
  startCount: number;
  lastLog?: string | null;
  sshUser?: string | null;
  sshPass?: string | null;
  containerPort?: number | null;
}

export interface ChallengeData {
  id: string;
  title: string;
  description: string;
  points: number;
  category: string;
  difficulty: string;
  isLocked: boolean;
  isSolved: boolean;
  solveCount: number;
  multipleFlags: boolean;
  link: string | null;
  files: ChallengeFile[];
  /** Made for each person, and this one does not have theirs yet. */
  isWaiting?: boolean;
  // Dynamic challenge (#5): absent/undefined on static challenges.
  isDynamic?: boolean;
  buildState?: string | null;
  instance?: InstanceData | null;
  hintCount: number;
  flags: FlagData[];
}

/**
 * Team instance controls for a dynamic challenge (#5): start the team's
 * container, see its state and access URL, stop it. One per team.
 */
function InstancePanel({
  challenge,
  visible,
  onRefresh,
}: {
  challenge: ChallengeData;
  visible: boolean;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(challenge.instance ?? null);
  // The client-side countdown hit zero but the server state has not been
  // swept yet — show "stopping" feedback and refetch (the read triggers
  // the throttled sweep on the server, #7).
  const [expiring, setExpiring] = useState(false);

  // Poll while the instance is starting (the container takes a moment).
  const polling = ["STARTING", "SUSPENDING", "SUSPENDED", "RESUMING"].includes(
    live?.state ?? "",
  );
  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/challenges/${challenge.id}/instance`);
      if (res.ok) {
        const data = (await res.json()) as { instance: InstanceData };
        setLive(data.instance);
      }
    } catch {
      /* keep the previous state */
    }
  }, [challenge.id]);

  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(poll, 2000);
    return () => clearInterval(timer);
  }, [polling, poll]);

  // The deadline passed client-side: refetch so the server sweeps the
  // instance, and keep the "stopping" feedback up until the state moves.
  const handleExpired = useCallback(() => {
    setExpiring(true);
    poll();
    onRefresh();
  }, [poll, onRefresh]);

  // The server sweep is throttled to one per 60 s, so a read right after
  // the deadline can predate the next sweep — keep polling until the
  // state moves (EXPIRED/STOPPED) so the feedback cannot get stuck.
  useEffect(() => {
    if (!expiring) return;
    const timer = setInterval(poll, 5000);
    return () => clearInterval(timer);
  }, [expiring, poll]);

  useEffect(() => {
    setLive(challenge.instance ?? null);
  }, [challenge.instance]);

  // `challenge` is a copy from when it was opened: after hiding the terminal
  // or unfolding the view, ask for the state it has now.
  useEffect(() => {
    if (visible) void poll();
  }, [visible, poll]);

  const start = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/challenges/${challenge.id}/instance`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        instance?: InstanceData;
        error?: string;
      };
      if (!res.ok) {
        toast.error(
          serverMessage(data.error, "No se pudo iniciar la instancia"),
        );
        return;
      }
      setLive(data.instance ?? null);
      toast.success("Iniciando la instancia");
      onRefresh();
    } catch {
      toast.error("Error de conexión");
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/challenges/${challenge.id}/instance`, {
        method: "DELETE",
      });
      const data = (await res.json()) as {
        instance?: InstanceData;
        error?: string;
      };
      if (!res.ok) {
        toast.error(
          serverMessage(data.error, "No se pudo detener la instancia"),
        );
        return;
      }
      setLive(data.instance ?? null);
      toast.success("Instancia detenida");
      onRefresh();
    } catch {
      toast.error("Error de conexión");
    } finally {
      setBusy(false);
    }
  };

  const imageReady = challenge.buildState === "READY";
  const state = live?.state ?? "NOT_STARTED";
  const running = state === "RUNNING";

  // Clear the "stopping" feedback once the server state has moved on.
  useEffect(() => {
    if (state !== "RUNNING" && state !== "STARTING") setExpiring(false);
  }, [state]);

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            fontSize: "12px",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "1px",
            color: "var(--fg-dim)",
          }}
        >
          Instancia
        </span>
        <span
          style={{
            fontSize: "12px",
            fontFamily: "var(--font-mono)",
            color: running
              ? "var(--success)"
              : state === "FAILED"
                ? "var(--danger)"
                : "var(--fg-muted)",
          }}
        >
          {state.toLowerCase().replace("_", " ")}
          {live && live.startCount > 1 && ` (start #${live.startCount})`}
        </span>
        {(state === "RUNNING" || state === "STARTING") && live?.expiresAt && (
          <span
            style={{
              fontSize: "12px",
              fontFamily: "var(--font-mono)",
              color:
                expiring ||
                new Date(live.expiresAt).getTime() - Date.now() < 5 * 60_000
                  ? "var(--danger)"
                  : "var(--fg-muted)",
            }}
          >
            {expiring ? (
              "venció: deteniendo la instancia…"
            ) : (
              <ExpiryCountdown
                expiresAt={live.expiresAt}
                onExpired={handleExpired}
              />
            )}
          </span>
        )}

        {running && live?.accessUrl && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "12px",
              fontFamily: "var(--font-mono)",
              color: "var(--fg-muted)",
            }}
          >
            {live.containerPort === 22 ? (
              hostPortFromUrl(live.accessUrl)
            ) : (
              <a
                href={live.accessUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: "var(--accent)", textDecoration: "underline" }}
              >
                {hostPortFromUrl(live.accessUrl)}
              </a>
            )}
            {live.containerPort === 22 && live.sshUser && live.sshPass && (
              <span style={{ color: "var(--fg-dim)" }}>
                — {live.sshUser} / {live.sshPass}
              </span>
            )}
          </span>
        )}

        <span style={{ marginLeft: "auto" }}>
          {!imageReady ? (
            <span style={{ fontSize: "12px", color: "var(--fg-dim)" }}>
              imagen sin construir
            </span>
          ) : ["SUSPENDING", "SUSPENDED", "RESUMING"].includes(state) ? (
            <span style={{ fontSize: 12 }}>
              Esperando al controlador de instancias…
            </span>
          ) : running || state === "STARTING" ? (
            <button
              className="btn"
              disabled={busy}
              onClick={stop}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "12px",
              }}
            >
              <FiSquare size={12} />
              {busy ? "..." : "Detener"}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={start}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "12px",
              }}
            >
              <FiPlay size={12} />
              {busy ? "..." : "Iniciar"}
            </button>
          )}
        </span>
      </div>
      {state === "FAILED" && live?.lastLog && (
        <pre
          style={{
            marginTop: "8px",
            maxHeight: "140px",
            overflow: "auto",
            fontSize: "11px",
            color: "var(--danger)",
          }}
        >
          {String(live.lastLog).slice(-2000)}
        </pre>
      )}
    </div>
  );
}

type Pane = "flag" | "files" | "hints";

export default function ChallengeView({
  challenge,
  artPath,
  entrance,
  onSolved,
  hasTeam,
  onInstanceChanged,
}: {
  challenge: ChallengeData;
  /** Outline of the drawing this challenge was given. */
  artPath: string;
  entrance: Entrance;
  onSolved?: () => void;
  /** Players without a team don't see the instance panel (#5). */
  hasTeam?: boolean;
  onInstanceChanged?: () => void;
}) {
  const [flag, setFlag] = useState("");
  const [flagPrefix, setFlagPrefix] = useState("flag");
  const [submitting, setSubmitting] = useState(false);
  const [hints, setHints] = useState<HintData[]>([]);
  const [hintsLoaded, setHintsLoaded] = useState(false);
  // Paid hint waiting for a second click: buying it cannot be undone.
  const [confirmingHint, setConfirmingHint] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("flag");
  const [folded, fold] = useFolded(entrance);
  const [isLong, setIsLong] = useState(false);
  const [readAll, setReadAll] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);
  const [animated] = useState(() => !entrance.played && !prefersStill());
  const rootRef = useRef<HTMLElement>(null);
  const color = categoryColor(challenge.category);
  const solvedNow = useSyncExternalStore(
    subscribeSolved,
    () => isSolvedNow(challenge.id),
    () => false,
  );
  // One accepted flag does not complete a multi-flag challenge.
  const [flags, setFlags] = useState(challenge.flags);
  const manyFlags = challenge.multipleFlags && flags.length > 0;
  const foundFlags = flags.filter((f) => f.isSolved).length;
  const solved = manyFlags
    ? foundFlags === flags.length
    : challenge.isSolved || solvedNow;

  // `challenge` is a copy from when it was opened: ask which flags are found.
  useEffect(() => {
    if (!manyFlags) return;
    const loadFlags = async () => {
      try {
        const data = (await fetchCached("/api/challenges")) as {
          challengesByCategory?: Record<string, ChallengeData[]>;
        };
        const fresh = Object.values(data.challengesByCategory ?? {})
          .flat()
          .find((c) => c.id === challenge.id);
        if (fresh) setFlags(fresh.flags);
      } catch {
        /* keep what is on screen */
      }
    };
    void loadFlags();
    return subscribeSolved(() => void loadFlags());
  }, [manyFlags, challenge.id]);

  useEffect(() => {
    fetch("/api/game", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setFlagPrefix(data.gameConfig?.flagPrefix ?? "flag"))
      .catch(() => {});
  }, []);

  // A long description must not push the flag field out of the screen.
  useLayoutEffect(() => {
    const text = textRef.current;
    if (text) setIsLong(text.scrollHeight > text.clientHeight + 1);
  }, [challenge.description]);

  useLayoutEffect(() => {
    entrance.played = true;
    const root = rootRef.current;
    if (!animated || !root) return;
    const part = (name: string) =>
      root.querySelector<HTMLElement>(`[data-part="${name}"]`);
    const parts = (name: string) =>
      root.querySelectorAll<HTMLElement>(`[data-part="${name}"]`);
    const show = createEntrance(color);

    show.framed(root, entrance);
    const badge = part("badge");
    if (badge) show.reveal(badge, GROW_MS + 80);
    parts("step").forEach((step, i) =>
      show.enter(step, GROW_MS + 110 + i * 50, { background: color }, 180),
    );
    const bar = part("bar");
    if (bar) show.reveal(bar, GROW_MS + 160);
    parts("text").forEach((text, i) =>
      show.enter(text, GROW_MS + 350 + i * 50, {
        transform: "translateX(-14px)",
      }),
    );
    const instance = part("instance");
    if (instance) show.reveal(instance, GROW_MS + 420);
    parts("tile").forEach((tile, i) =>
      show.reveal(tile, GROW_MS + 380 + i * 65),
    );
    const panes = part("panes");
    if (panes) show.reveal(panes, GROW_MS + 600);
    return show.cancel;
  }, [animated, color, entrance]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flag.trim()) return;
    setSubmitting(true);

    try {
      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.id, flag: flag.trim() }),
      });

      const data = await res.json();

      if (res.status === 429) {
        toast.error(serverMessage(data.error));
        return;
      }

      if (!res.ok) {
        toast.error(serverMessage(data.error, "No se pudo enviar la flag"));
        return;
      }

      if (data.correct) {
        if (data.alreadySubmitted) {
          toast("Esa flag ya estaba registrada", { icon: "ℹ️" });
        } else {
          celebrate(data.points, manyFlags && foundFlags + 1 < flags.length);
          // What the author wrote about the solution, if anything.
          if (data.message !== "Correct!") toast.success(data.message);
        }
        onSolved?.();
        markSolved(challenge.id);
      } else {
        toast.error("Flag incorrecta");
      }

      setFlag("");
    } catch {
      toast.error("Error de conexión");
    } finally {
      setSubmitting(false);
    }
  };

  const loadHints = async () => {
    if (hintsLoaded) return;

    try {
      const res = await fetch(`/api/hints?challengeId=${challenge.id}`);
      const data = await res.json();
      if (!res.ok) {
        toast.error(
          serverMessage(data.error, "No se pudieron cargar las pistas"),
        );
        return;
      }
      setHints(data.hints || []);
      setHintsLoaded(true);
    } catch {
      toast.error("No se pudieron cargar las pistas");
    }
  };

  const purchaseHint = async (hintId: string) => {
    setConfirmingHint(null);
    try {
      const res = await fetch("/api/hints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hintId }),
      });

      const data = await res.json();

      if (!res.ok && res.status !== 200) {
        toast.error(serverMessage(data.error, "No se pudo comprar la pista"));
        return;
      }

      // Update hint in state
      setHints((prev) =>
        prev.map((h) =>
          h.id === hintId
            ? { ...h, purchased: true, content: data.content }
            : h,
        ),
      );

      if (data.cost > 0) {
        toast(`Pista comprada (-${data.cost} pts)`, { icon: "💡" });
        onSolved?.();
      }
    } catch {
      toast.error("Error de conexión");
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  if (challenge.isLocked) {
    return (
      <div style={{ padding: "32px 0" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            marginBottom: "12px",
          }}
        >
          <FiLock size={20} style={{ color: "var(--warning)" }} />
          <h2 style={{ fontSize: "22px", fontWeight: 700 }}>Locked</h2>
        </div>
        <p style={{ color: "var(--fg-dim)", fontSize: "14px" }}>
          Resuelve los retos previos para desbloquear este.
        </p>
      </div>
    );
  }

  const tiles: { id: Pane; label: string; detail: string }[] = [
    {
      id: "flag",
      label: manyFlags ? "flags" : "flag",
      detail: manyFlags
        ? `${foundFlags} de ${flags.length}`
        : solved
          ? "resuelta"
          : challenge.isWaiting
            ? "en espera"
            : "enviar",
    },
  ];
  if (challenge.files.length > 0) {
    tiles.push({
      id: "files",
      label: "archivos",
      detail: String(challenge.files.length),
    });
  }
  if (challenge.hintCount > 0) {
    tiles.push({
      id: "hints",
      label: "pistas",
      detail: String(challenge.hintCount),
    });
  }

  const open = (id: Pane) => {
    setPane(id);
    if (id === "hints") void loadHints();
  };

  return (
    <div style={{ "--c": color } as CSSProperties}>
      {folded && (
        <button className={styles.folded} onClick={() => fold(false)}>
          <i aria-hidden="true" />
          {challenge.title} — abrir
        </button>
      )}
      <section
        ref={rootRef}
        className={`${effects.still} ${styles.challenge}`}
        hidden={folded}
        aria-label={challenge.title}
      >
        <div className={styles.badge} data-part="badge">
          {challenge.points}
        </div>

        <ArtFrame
          path={artPath}
          color={color}
          size={168}
          delay={animated ? GROW_MS + 70 : null}
        />

        <div className={styles.steps} aria-hidden="true">
          <i data-part="step" />
          <i data-part="step" />
        </div>

        <div>
          <div className={styles.bar} data-part="bar">
            <h2>{challenge.title}</h2>
            <button
              className={styles.close}
              onClick={() => fold(true)}
              aria-label="Plegar el reto"
              title="Plegar"
            >
              X
            </button>
          </div>

          <div className={styles.meta} data-part="text">
            <span className={styles.category}>{challenge.category}</span>
            <span>{challenge.points} pts</span>
            <span>{challenge.difficulty}</span>
            <span>
              {challenge.solveCount} solve
              {challenge.solveCount !== 1 ? "s" : ""}
            </span>
            {solved && (
              <span className={styles.solved}>
                <FiCheck size={14} /> resuelto
              </span>
            )}
          </div>

          <div className={styles.description} data-part="text">
            <div
              ref={textRef}
              className={styles.text}
              data-all={readAll}
              data-long={isLong}
            >
              <ChallengeText text={challenge.description} />
            </div>
            {isLong && (
              <button
                className={styles.more}
                aria-expanded={readAll}
                onClick={() => setReadAll(!readAll)}
              >
                {readAll ? "leer menos" : "leer todo"}
              </button>
            )}
            {challenge.link && (
              <div style={{ marginTop: "8px" }}>
                <a
                  href={challenge.link}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {challenge.link}
                </a>
              </div>
            )}
          </div>

          {/* Team instance for dynamic challenges (#5), next to the flag field:
              its address is needed while solving. */}
          {challenge.isDynamic && (
            <div className={styles.instance} data-part="instance">
              {hasTeam ? (
                <InstancePanel
                  challenge={challenge}
                  visible={!folded}
                  onRefresh={onInstanceChanged ?? (() => {})}
                />
              ) : (
                <span>
                  Este reto usa una instancia y tu cuenta no tiene equipo. Si
                  eres admin, pruébala desde el panel de administración.
                </span>
              )}
            </div>
          )}

          <div className={styles.tiles} role="tablist">
            {tiles.map((tile) => (
              <div key={tile.id} className={styles.slot} data-part="tile">
                <button
                  role="tab"
                  aria-selected={pane === tile.id}
                  className={styles.tile}
                  onClick={() => open(tile.id)}
                >
                  <span>{tile.label}</span>
                  <small>{tile.detail}</small>
                </button>
              </div>
            ))}
          </div>

          <div className={styles.panes} data-part="panes">
            <div hidden={pane !== "flag"}>
              {manyFlags && (
                <div className={styles.flags}>
                  <p>
                    Este reto tiene {flags.length} flags, envíalas de una en
                    una. Encontraste {foundFlags}.
                  </p>
                  {flags.map((f, i) => (
                    <span
                      key={f.id}
                      className={styles.flag}
                      data-solved={f.isSolved}
                    >
                      Flag {i + 1}: {f.points} pts {f.isSolved && "✓"}
                    </span>
                  ))}
                </div>
              )}
              {solved ? (
                <span className={styles.solved}>
                  <FiCheck size={14} /> Ya resolviste este reto.
                </span>
              ) : challenge.isWaiting ? (
                <p className={styles.waiting}>
                  Tu archivo de este reto todavía no está listo. Avisa a un
                  organizador para que te lo entregue.
                </p>
              ) : (
                <form onSubmit={handleSubmit} className={styles.form}>
                  <input
                    type="text"
                    className="form-input"
                    value={flag}
                    onChange={(e) => setFlag(e.target.value)}
                    placeholder={`${flagPrefix}{...}`}
                    aria-label="Flag"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="submit"
                    className={styles.submit}
                    disabled={submitting || !flag.trim()}
                  >
                    {submitting ? "..." : "Enviar"}
                  </button>
                </form>
              )}
            </div>

            <div hidden={pane !== "files"}>
              <div className={styles.list}>
                {challenge.files.map((file) => (
                  <a
                    key={file.id}
                    href={`/api/files/${file.id}`}
                    download
                    className={styles.row}
                  >
                    <FiDownload size={14} />
                    <span>{file.name}</span>
                    <span>{formatSize(file.size)}</span>
                  </a>
                ))}
              </div>
            </div>

            <div hidden={pane !== "hints"}>
              <div className={styles.list}>
                {!hintsLoaded && "Cargando pistas..."}
                {hints.map((hint, i) => (
                  <div key={hint.id}>
                    <div className={styles.row}>
                      <span>Pista {i + 1}</span>
                      {hint.purchased ? (
                        <span>comprada</span>
                      ) : confirmingHint === hint.id ? (
                        <span className={styles.confirm}>
                          ¿Gastar {hint.cost} pts?
                          <button
                            className="btn"
                            onClick={() => purchaseHint(hint.id)}
                          >
                            Sí
                          </button>
                          <button
                            className="btn"
                            onClick={() => setConfirmingHint(null)}
                          >
                            No
                          </button>
                        </span>
                      ) : (
                        <button
                          className="btn"
                          style={{ fontSize: "11px", padding: "3px 10px" }}
                          onClick={() =>
                            hint.cost > 0
                              ? setConfirmingHint(hint.id)
                              : purchaseHint(hint.id)
                          }
                        >
                          Ver ({hint.cost > 0 ? `-${hint.cost} pts` : "gratis"})
                        </button>
                      )}
                    </div>
                    {hint.purchased && hint.content && (
                      <p className={styles.hint}>{hint.content}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
