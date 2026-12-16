import { serverMessage } from "@/lib/server-messages";
import React from "react";
import { TerminalState, TerminalAction, OutputBlock } from "./types";
import ChallengeView, { ChallengeData } from "@/components/ChallengeView";
import { Session } from "next-auth";
import { ScoreboardView } from "@/components/views/ScoreboardView";
import { RulesView } from "@/components/views/RulesView";
import { AnnouncementsView } from "@/components/views/AnnouncementsView";
import type { Announcement } from "@/lib/notifications";
import { challengeArtPaths } from "@/lib/art/challenge-look";
import { foldViews, newEntrance } from "./entrance";
import { loadProfile } from "./profile";
import { loadRules } from "./rules";
import { loadScoreboard } from "./scoreboard";
import { loadIconPath, loadIcons } from "@/lib/art/gi-icons";
import { ProfileView } from "@/components/views/ProfileView";
import { CategoryView } from "@/components/views/CategoryView";
import TeamIcon from "@/components/ui/TeamIcon";
import { celebrate } from "@/lib/celebration";
import { NO_MOTION, replayIntro } from "@/lib/intro/replay";
import { fetchCached, invalidateCache } from "./cache";
import {
  complete,
  EMPTY_TREE,
  kindOf,
  resolvePath,
  teamFileName,
  tokenize,
  type PathKind,
  type Tree,
} from "./paths";
import { markSolved } from "./solved";

export type CommandContext = {
  state: TerminalState;
  dispatch: React.Dispatch<TerminalAction>;
  appendOutput: (
    content: React.ReactNode | string,
    type?: OutputBlock["type"],
  ) => void;
  clearHistory: () => void;
  session: Session | null;
};

export type CommandHandler = (
  args: string[],
  ctx: CommandContext,
) => Promise<void> | void;

interface ChallengeListing {
  categories: string[];
  challengesByCategory: Record<string, ChallengeData[]>;
  hasTeam?: boolean;
}

interface TeamListing {
  teams: {
    id: string;
    name: string;
    score: number;
    icon?: string;
    color?: string;
  }[];
}

const loadChallenges = async () =>
  (await fetchCached("/api/challenges")) as ChallengeListing;

const loadTeams = async () =>
  ((await fetchCached("/api/leaderboard")) as TeamListing).teams ?? [];

/** Only fetches the branch the path is in. */
async function loadTree(path: string): Promise<Tree> {
  const tree = { ...EMPTY_TREE };
  if (path.startsWith("~/challenges")) {
    const { categories, challengesByCategory } = await loadChallenges();
    tree.categories = categories;
    tree.challenges = Object.fromEntries(
      categories.map((name) => [
        name,
        (challengesByCategory[name] ?? []).map((c) => c.id),
      ]),
    );
  } else if (path.startsWith("~/teams")) {
    tree.teams = (await loadTeams()).map((team) => team.name);
  }
  return tree;
}

export async function completeLine(line: string, cwd: string) {
  const [command = "", argument = ""] = tokenize(line);
  const path = ["submit", "hint"].includes(command)
    ? "~/challenges"
    : resolvePath(cwd, argument);
  const tree = /^\s*\S+\s/.test(line) ? await loadTree(path) : EMPTY_TREE;
  return complete(line, cwd, tree, Object.keys(COMMAND_REGISTRY));
}

/** Resolves the path given to cd, ls or cat, reporting what is wrong. */
async function locate(
  command: string,
  args: string[],
  { state, appendOutput }: CommandContext,
): Promise<{ path: string; kind: PathKind } | null> {
  const fail = (message: string) => {
    appendOutput(`${command}: ${message}`, "error");
    return null;
  };
  if (args.length > 1) return fail("demasiados argumentos");
  const target = args[0] ?? (command === "cd" ? "~" : "");
  if (target.startsWith("-")) return fail(`opción no admitida: ${target}`);
  const path = resolvePath(state.cwd, target);
  let tree: Tree;
  try {
    tree = await loadTree(path);
  } catch {
    return fail("no se pudo consultar el servidor. Prueba de nuevo.");
  }
  const kind = kindOf(path, tree);
  if (!kind)
    return fail(`no existe el archivo o directorio: ${target || path}`);
  // A trailing slash asks for a directory.
  if (kind === "file" && (command === "cd" || target.endsWith("/")))
    return fail(`no es un directorio: ${target}`);
  if (kind === "dir" && command === "cat")
    return fail(`es un directorio: ${target}`);
  return { path, kind };
}

export const COMMAND_REGISTRY: Record<string, CommandHandler> = {
  help: (args, { appendOutput }) => {
    appendOutput(
      <div style={{ lineHeight: "1.6" }}>
        <div>Comandos disponibles:</div>
        <ul
          style={{
            listStyle: "none",
            paddingLeft: "15px",
            margin: "10px 0",
            color: "var(--fg-muted)",
          }}
        >
          <li>
            <span style={{ color: "var(--fg)" }}>help</span> - Muestra este
            mensaje
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>clear</span> - Limpia la
            pantalla
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>challenges</span> - Muestra los
            retos disponibles
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>intro</span> - Repite la
            entrada
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>logout</span> - Cierra la
            sesión
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>whoami</span> - Muestra tu
            usuario
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>passwd</span> - Cambia tu
            contraseña
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>pwd</span> - Muestra el
            directorio actual
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>ls</span> - Lista archivos y
            directorios
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>cd &lt;dir&gt;</span> - Cambia
            de directorio
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>cat &lt;file&gt;</span> -
            Muestra el contenido de un archivo
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>scoreboard</span> - Muestra la
            clasificación
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>rules</span> - Muestra las
            reglas
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>anuncios</span> - Muestra los
            avisos de los organizadores
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>perfil</span> - Muestra tus
            puntos y tu logo, y deja cambiarlo
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>
              submit &lt;challenge_id&gt; &lt;flag&gt;
            </span>{" "}
            - Envía una flag
          </li>
          <li>
            <span style={{ color: "var(--fg)" }}>
              hint &lt;challenge_id&gt; [n]
            </span>{" "}
            - Lista o compra pistas
          </li>
        </ul>
      </div>,
      "view",
    );
  },

  clear: (args, { clearHistory }) => {
    clearHistory();
  },

  whoami: (args, { session, appendOutput }) => {
    if (!session?.user) {
      appendOutput("guest (unauthenticated)");
      return;
    }
    appendOutput(
      <div>
        User: <strong>{session.user.alias}</strong>
        <br />
        Team ID: {session.user.teamId || "None"}
      </div>,
    );
  },

  pwd: (args, { state, appendOutput }) => {
    appendOutput(state.cwd);
  },

  ls: async (args, ctx) => {
    const { appendOutput } = ctx;
    const found = await locate("ls", args, ctx);
    if (!found) return;
    const targetPath = found.path;

    if (found.kind === "file") {
      appendOutput(targetPath.split("/").pop() ?? "");
      return;
    }

    if (targetPath === "~") {
      appendOutput(
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "10px",
          }}
        >
          <span style={{ color: "var(--neon-blue)" }}>challenges/</span>
          <span style={{ color: "var(--neon-blue)" }}>teams/</span>
          <span>rules.txt</span>
          <span>announcements.txt</span>
        </div>,
      );
      return;
    }

    if (targetPath === "~/challenges") {
      try {
        const data = await loadChallenges();
        if (data.categories.length === 0) {
          appendOutput("Todavía no hay retos.");
          return;
        }
        appendOutput(
          <div style={{ display: "flex", flexWrap: "wrap", gap: "15px" }}>
            {data.categories.map((c) => (
              <span key={c} style={{ color: "var(--neon-blue)" }}>
                {c}/
              </span>
            ))}
          </div>,
        );
      } catch {
        appendOutput("No se pudieron listar los retos.", "error");
      }
      return;
    }

    if (targetPath.startsWith("~/challenges/")) {
      const category = targetPath.slice("~/challenges/".length);
      appendOutput(<CategoryView category={category} />, "view");
      return;
    }

    if (targetPath === "~/teams") {
      try {
        const teams = await loadTeams();
        if (teams.length === 0) {
          appendOutput("No hay archivos.");
          return;
        }
        appendOutput(
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "5px",
              color: "var(--neon-cyan)",
            }}
          >
            {teams.map((t) => (
              <span key={t.id}>{teamFileName(t.name)}</span>
            ))}
          </div>,
        );
      } catch {
        appendOutput("No se pudieron listar los equipos.", "error");
      }
      return;
    }
  },

  cd: async (args, ctx) => {
    const found = await locate("cd", args, ctx);
    if (found) ctx.dispatch({ type: "SET_CWD", payload: found.path });
  },

  cat: async (args, ctx) => {
    const { appendOutput } = ctx;
    if (!args[0]) {
      appendOutput("cat: falta el archivo", "error");
      return;
    }
    const found = await locate("cat", args, ctx);
    if (!found) return;
    const targetPath = found.path;

    if (targetPath === "~/rules.txt") return COMMAND_REGISTRY.rules([], ctx);
    if (targetPath === "~/announcements.txt")
      return COMMAND_REGISTRY.anuncios([], ctx);

    if (targetPath.startsWith("~/challenges/")) {
      const fileName = targetPath.slice(targetPath.lastIndexOf("/") + 1);
      const challengeId = fileName.replace(/\.txt$/, "");
      try {
        const data = await loadChallenges();
        const challenge = Object.values(data.challengesByCategory)
          .flat()
          .find((c) => c.id === challengeId);
        if (!challenge) return;
        const { default: icons } =
          await import("@/lib/art/challenge-icons.json");

        foldViews();
        appendOutput(
          <div style={{ margin: "16px 0" }}>
            <ChallengeView
              challenge={challenge}
              artPath={
                challengeArtPaths(data.challengesByCategory, icons)[
                  challenge.id
                ]
              }
              entrance={newEntrance()}
              hasTeam={data.hasTeam}
              onSolved={() => {
                invalidateCache("/api/challenges");
                invalidateCache("/api/leaderboard");
                invalidateCache("/api/teams");
              }}
              onInstanceChanged={() => {
                invalidateCache("/api/challenges");
              }}
            />
          </div>,
          "view",
        );
      } catch {
        appendOutput("No se pudo leer el reto.", "error");
      }
      return;
    }

    if (targetPath.startsWith("~/teams/")) {
      try {
        const team = (await loadTeams()).find(
          (t) => `~/teams/${teamFileName(t.name)}` === targetPath,
        );
        if (!team) return;
        appendOutput(
          <div
            style={{
              border: "1px dashed var(--neon-cyan)",
              padding: "10px",
              margin: "10px 0",
            }}
          >
            <h3 style={{ margin: "0 0 10px 0" }}>
              <TeamIcon
                name={team.icon || "GiSpaceship"}
                color={team.color || "var(--fg)"}
                size={18}
              />{" "}
              {team.name}
            </h3>
            <div style={{ color: "var(--neon-amber)" }}>
              Score: {team.score}
            </div>
          </div>,
        );
      } catch {
        appendOutput("No se pudo leer el equipo.", "error");
      }
      return;
    }
  },

  intro: (args, { appendOutput }) => {
    if (replayIntro()) return;
    appendOutput(NO_MOTION, "system");
  },

  logout: async (args, { appendOutput }) => {
    const { signOut } = await import("next-auth/react");
    appendOutput("Cerrando sesión...");
    await signOut({ redirect: false });
    appendOutput("Sesión cerrada. Volviendo al inicio...", "system");
    window.location.href = "/";
  },

  scoreboard: async (args, { appendOutput }) => {
    try {
      const board = await loadScoreboard();
      // Ready before it comes in; without the logos it still opens.
      await loadIcons().catch(() => {});
      foldViews();
      appendOutput(
        <div style={{ margin: "16px 0" }}>
          <ScoreboardView
            initial={board}
            entrance={newEntrance("next-command")}
          />
        </div>,
        "view",
      );
    } catch {
      appendOutput("No se pudo cargar la clasificación.", "error");
    }
  },

  rules: async (args, { appendOutput }) => {
    try {
      const text = await loadRules();
      foldViews();
      appendOutput(
        <div style={{ margin: "16px 0" }}>
          <RulesView text={text} entrance={newEntrance("next-command")} />
        </div>,
        "view",
      );
    } catch {
      appendOutput("No se pudieron cargar las reglas.", "error");
    }
  },

  anuncios: async (args, { appendOutput }) => {
    try {
      const { announcements = [] } = (await fetchCached(
        "/api/announcements",
      )) as { announcements?: Announcement[] };
      foldViews();
      appendOutput(
        <div style={{ margin: "16px 0" }}>
          <AnnouncementsView
            announcements={announcements}
            entrance={newEntrance("next-command")}
          />
        </div>,
        "view",
      );
    } catch {
      appendOutput("No se pudieron cargar los anuncios.", "error");
    }
  },

  perfil: async (args, { appendOutput, session }) => {
    if (!session?.user) {
      appendOutput("Inicia sesión para ver tu perfil.", "error");
      return;
    }
    try {
      const profile = await loadProfile(session.user.isAdmin === true);
      // Without its drawing the profile still opens, and asks for it again.
      const path = await loadIconPath(profile.logo.icon).catch(() => "");
      foldViews();
      appendOutput(
        <div style={{ margin: "16px 0" }}>
          <ProfileView
            initial={profile}
            initialPath={path}
            entrance={newEntrance("next-command")}
          />
        </div>,
        "view",
      );
    } catch {
      appendOutput("No se pudo leer tu perfil.", "error");
    }
  },

  /** The name it had before; the event may still be played in teams. */
  team: (args, ctx) => COMMAND_REGISTRY.perfil(args, ctx),

  passwd: async (args, ctx) => {
    if (!ctx.session?.user) {
      ctx.appendOutput("Inicia sesión para cambiar tu contraseña.", "error");
      return;
    }
    if (args[0] !== undefined) {
      ctx.appendOutput("Uso: passwd", "error");
      return;
    }

    const { setTerminalPrompt } = await import("./parser");

    let currentPassword = "";

    setTerminalPrompt(ctx, "Contraseña actual: ", "password", (input) => {
      currentPassword = input;
      ctx.appendOutput("Escribe la nueva contraseña:");
      setTerminalPrompt(
        ctx,
        "Nueva contraseña: ",
        "password",
        async (input) => {
          const newPassword = input;
          ctx.appendOutput("Confirma la nueva contraseña:", "system");
          setTerminalPrompt(
            ctx,
            "Confirmar contraseña: ",
            "password",
            async (confirm) => {
              if (confirm !== newPassword) {
                ctx.appendOutput("Las contraseñas no coinciden.", "error");
                return;
              }

              ctx.dispatch({ type: "SET_PROCESSING", payload: true });
              try {
                const res = await fetch("/api/auth/password", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ currentPassword, newPassword }),
                });
                const data = await res.json();
                if (!res.ok)
                  throw new Error(
                    serverMessage(
                      data.error,
                      "No se pudo cambiar la contraseña",
                    ),
                  );

                ctx.appendOutput(
                  <div style={{ color: "var(--success)" }}>
                    Contraseña cambiada. Vuelve a iniciar sesión.
                  </div>,
                );
                // The server already closed every session of this account.
                const { signOut } = await import("next-auth/react");
                await new Promise((resolve) => setTimeout(resolve, 1500));
                await signOut({ callbackUrl: "/auth/signin" });
              } catch (e: unknown) {
                const msg = e instanceof Error ? e.message : "Unknown error";
                ctx.appendOutput(`Error: ${msg}`, "error");
              } finally {
                ctx.dispatch({ type: "SET_PROCESSING", payload: false });
              }
            },
          );
        },
      );
    });
  },

  challenges: async (args, { appendOutput }) => {
    try {
      const data = (await fetchCached("/api/challenges")) as {
        categories: string[];
        challengesByCategory: Record<
          string,
          {
            id: string;
            title: string;
            difficulty: string;
            points: number;
            isSolved: boolean;
          }[]
        >;
      };

      if (!data.categories || data.categories.length === 0) {
        appendOutput("Todavía no hay retos.");
        return;
      }

      appendOutput(
        <div style={{ margin: "10px 0" }}>
          <h2
            style={{
              color: "var(--neon-cyan)",
              marginBottom: "16px",
              textTransform: "uppercase",
              letterSpacing: "2px",
            }}
          >
            CTF Challenges
          </h2>
          {data.categories.map((category) => (
            <div key={category} style={{ marginBottom: "20px" }}>
              <h3
                style={{
                  color: "var(--fg)",
                  borderBottom: "1px solid var(--fg-muted)",
                  paddingBottom: "4px",
                  marginBottom: "8px",
                }}
              >
                /challenges/{category}
              </h3>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))",
                  gap: "10px",
                }}
              >
                {data.challengesByCategory[category].map((c) => (
                  <div
                    key={c.id}
                    style={{
                      border: `1px solid ${c.isSolved ? "var(--fg-muted)" : "var(--gray-600)"}`,
                      padding: "10px",
                      display: "flex",
                      flexDirection: "column",
                      background: "rgba(0,0,0,0.3)",
                    }}
                  >
                    <strong
                      style={{
                        color: c.isSolved
                          ? "var(--fg-muted)"
                          : "var(--gray-300)",
                      }}
                    >
                      {c.title} {c.isSolved && "✓"}
                    </strong>
                    <div
                      style={{
                        fontSize: "12px",
                        color: "var(--neon-amber)",
                        marginTop: "4px",
                      }}
                    >
                      {c.difficulty} | {c.points} pts
                    </div>
                    <div
                      style={{
                        fontSize: "12px",
                        color: "var(--gray-400)",
                        marginTop: "8px",
                      }}
                    >
                      Run: `cat challenges/{category}/{c.id}.txt`
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>,
        "view",
      );
    } catch {
      appendOutput("No se pudieron cargar los retos.", "error");
    }
  },

  submit: async (args, ctx) => {
    if (!ctx.session?.user) {
      ctx.appendOutput("Inicia sesión para enviar flags.", "error");
      return;
    }

    if (args.length !== 2) {
      ctx.appendOutput("Uso: submit <id_del_reto> <flag>", "error");
      return;
    }
    const [challengeId, flag] = args;

    ctx.dispatch({ type: "SET_PROCESSING", payload: true });
    try {
      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId, flag }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(serverMessage(data.error, "No se pudo enviar la flag"));

      if (data.correct) {
        ctx.appendOutput(
          <div style={{ color: "var(--success)" }}>
            {data.alreadySubmitted ? (
              "Esa flag ya estaba registrada."
            ) : (
              <>
                ¡Flag correcta!
                <br />
                Ganaste {data.points} puntos.
              </>
            )}
          </div>,
        );
        invalidateCache("/api/challenges");
        invalidateCache("/api/leaderboard");
        invalidateCache("/api/teams");
        markSolved(challengeId);
        if (!data.alreadySubmitted) celebrate(data.points);
      } else {
        ctx.appendOutput(
          <div style={{ color: "var(--neon-amber)" }}>
            [FAILED] Flag incorrecta.
          </div>,
        );
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      ctx.appendOutput(`Error: ${msg}`, "error");
    } finally {
      ctx.dispatch({ type: "SET_PROCESSING", payload: false });
    }
  },

  hint: async (args, ctx) => {
    if (!ctx.session?.user) {
      ctx.appendOutput("Inicia sesión para ver las pistas.", "error");
      return;
    }

    const challengeId = args[0];
    if (!challengeId) {
      ctx.appendOutput(
        "Uso: hint <id_del_reto> lista las pistas; hint <id_del_reto> <n> compra la pista n",
        "error",
      );
      return;
    }

    try {
      const res = await fetch(
        `/api/hints?challengeId=${encodeURIComponent(challengeId)}`,
      );
      const data = await res.json();
      if (!res.ok)
        throw new Error(
          serverMessage(data.error, "No se pudieron cargar las pistas"),
        );

      const hints = (data.hints || []) as {
        id: string;
        cost: number;
        purchased: boolean;
        content: string | null;
      }[];

      if (hints.length === 0) {
        ctx.appendOutput("Este reto no tiene pistas.");
        return;
      }

      // hint <id> <n> — purchase (or re-show) hint #n
      if (args[1] !== undefined) {
        const index = Number.parseInt(args[1], 10);
        const target = Number.isInteger(index) ? hints[index - 1] : undefined;
        if (!target) {
          ctx.appendOutput(
            `No existe la pista ${args[1]}: este reto tiene ${hints.length}.`,
            "error",
          );
          return;
        }

        if (target.purchased) {
          ctx.appendOutput(
            <div style={{ whiteSpace: "pre-wrap" }}>
              <span style={{ color: "var(--fg-dim)" }}>
                Pista {index} (ya comprada):{" "}
              </span>
              {target.content}
            </div>,
          );
          return;
        }

        const buyRes = await fetch("/api/hints", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ hintId: target.id }),
        });
        const buyData = await buyRes.json();
        if (!buyRes.ok)
          throw new Error(
            serverMessage(buyData.error, "No se pudo comprar la pista"),
          );

        // Team score changed — drop caches that display it
        invalidateCache("/api/leaderboard");
        invalidateCache("/api/teams");

        ctx.appendOutput(
          <div style={{ whiteSpace: "pre-wrap" }}>
            <span style={{ color: "var(--neon-amber)" }}>
              Pista {index} desbloqueada
              {buyData.cost > 0 ? ` (-${buyData.cost} pts)` : " (gratis)"}:{" "}
            </span>
            {buyData.content}
          </div>,
        );
        return;
      }

      // hint <id> — list hints with purchase state
      ctx.appendOutput(
        <div style={{ lineHeight: 1.7 }}>
          {hints.map((h, i) =>
            h.purchased ? (
              <div key={h.id} style={{ whiteSpace: "pre-wrap" }}>
                <span style={{ color: "var(--success)" }}>
                  [{i + 1}] comprada:{" "}
                </span>
                {h.content}
              </div>
            ) : (
              <div key={h.id} style={{ color: "var(--fg-muted)" }}>
                [{i + 1}] bloqueada — {h.cost > 0 ? `${h.cost} pts` : "gratis"}.
                Usa: `hint {challengeId} {i + 1}`
              </div>
            ),
          )}
        </div>,
      );
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      ctx.appendOutput(`Error: ${msg}`, "error");
    }
  },
};
