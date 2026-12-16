"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import toast from "react-hot-toast";
import TeamIconSelector from "@/components/admin/TeamIconSelector";
import ArtFrame from "@/components/ui/ArtFrame";
import effects from "@/components/ui/effects.module.css";
import { hintAll } from "@/components/ui/hint";
import { PALETTE } from "@/lib/art/challenge-look";
import { COLOR_REGEX, loadIconPath, visibleAccent } from "@/lib/art/gi-icons";
import { serverMessage } from "@/lib/server-messages";
import { invalidateCache } from "@/lib/terminal/cache";
import {
  GROW_MS,
  createEntrance,
  prefersStill,
  type Entrance,
} from "@/lib/terminal/entrance";
import {
  announceLogo,
  cleanLogo,
  saveAdminLogo,
  type Logo,
} from "@/lib/terminal/admin-logo";
import { useFolded } from "@/lib/terminal/useFolded";
import { loadProfile, type Profile } from "@/lib/terminal/profile";
import Sheet from "./Sheet";
import TeamForms from "./TeamForms";
import styles from "./ProfileView.module.css";

interface Props {
  /** Outline of the player's logo. */
  initialPath: string;
  entrance: Entrance;
}

export function ProfileView({
  initial,
  ...props
}: Props & { initial: Profile }) {
  const { data: session } = useSession();
  const [profile, setProfile] = useState(initial);
  const isAdmin = session?.user?.isAdmin === true;

  const reload = useCallback(async () => {
    try {
      setProfile(await loadProfile(isAdmin));
    } catch {
      /* keep what is on screen */
    }
  }, [isAdmin]);

  if (profile.team || profile.admin)
    return (
      <PlayerProfile
        {...props}
        profile={profile}
        setProfile={setProfile}
        reload={reload}
      />
    );
  return (
    <Sheet
      title="perfil"
      note={`@${session?.user?.alias}`}
      color={visibleAccent(profile.logo.color)}
      entrance={props.entrance}
    >
      {profile.individual ? (
        <p>Tu cuenta no compite: no tiene puntos ni logo.</p>
      ) : (
        <TeamForms
          onTeam={() => {
            for (const url of ["teams", "leaderboard", "challenges"])
              invalidateCache(`/api/${url}`);
            props.entrance.played = false; // now there is a profile to show
            announceLogo();
            void reload();
          }}
        />
      )}
    </Sheet>
  );
}

function PlayerProfile({
  profile,
  setProfile,
  reload,
  initialPath,
  entrance,
}: Props & {
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
  reload: () => Promise<void>;
}) {
  const { data: session } = useSession();
  const [path, setPath] = useState(initialPath);
  const [folded, fold] = useFolded(entrance);
  const [animated] = useState(() => !entrance.played && !prefersStill());
  // When to draw the logo: with the entrance, again for a new logo, or at once.
  const [delay, setDelay] = useState(animated ? GROW_MS + 70 : null);
  // What is being tried on, until it is saved.
  const [draft, setDraft] = useState<Logo | null>(null);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const opening = useRef(true);

  const { team, admin, logo: saved, individual, challenges } = profile;
  const icon = draft?.icon ?? saved.icon;
  const color =
    draft && COLOR_REGEX.test(draft.color) ? draft.color : saved.color;
  const accent = visibleAccent(color);
  const [entranceColor] = useState(accent);

  // `profile` is a copy from when it was opened: points change meanwhile.
  useEffect(() => {
    if (!folded) void reload();
  }, [folded, reload]);

  useEffect(() => {
    let current = true;
    loadIconPath(icon).then(
      (outline) => current && setPath(outline),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [icon]);

  useLayoutEffect(() => {
    entrance.played = true;
    const root = rootRef.current;
    if (!animated || !root) return;
    const parts = (name: string) =>
      root.querySelectorAll<HTMLElement>(`[data-part="${name}"]`);
    const show = createEntrance(entranceColor);
    show.framed(root, entrance, 130);
    parts("bar").forEach((bar) => show.reveal(bar, GROW_MS + 80));
    parts("stat").forEach((stat, i) =>
      show.reveal(stat, GROW_MS + 200 + i * 65),
    );
    parts("solved").forEach((block, i) =>
      show.enter(
        block,
        GROW_MS + 380 + Math.min(i * 28, 600),
        { transform: "scaleY(0)" },
        110,
      ),
    );
    parts("pane").forEach((pane) => show.enter(pane, GROW_MS + 500, {}));
    return show.cancel;
  }, [animated, entrance, entranceColor]);

  // Each time it is opened, its buttons blink after the entrance; not when
  // coming back to the console, where it is already on screen.
  useEffect(() => {
    const first = opening.current;
    opening.current = false;
    if (folded || (first && !animated)) return;
    return hintAll(rootRef.current, first ? 1000 : 200);
  }, [folded, animated]);

  // The picker opens below: bring all of it into view.
  const customizing = draft !== null;
  useEffect(() => {
    if (!customizing) return;
    paneRef.current?.scrollIntoView({
      behavior: prefersStill() ? "auto" : "smooth",
      block: "nearest",
    });
  }, [customizing]);

  const save = async () => {
    if (!draft) return;
    if (!COLOR_REGEX.test(draft.color)) {
      toast.error("El color debe ser un código como #ff00aa");
      return;
    }
    if (admin) {
      try {
        saveAdminLogo(draft);
      } catch {
        toast.error("El navegador no dejó guardar el logo");
        return;
      }
      setProfile((now) => ({ ...now, logo: draft }));
      setDraft(null);
      announceLogo();
      toast.success("Logo guardado en este navegador");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/teams", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(serverMessage(data.error, "No se pudo guardar"));
        return;
      }
      setProfile((now) => ({
        ...now,
        team: now.team && { ...now.team, ...data.team },
        logo: cleanLogo(data.team),
      }));
      invalidateCache("/api/teams");
      invalidateCache("/api/leaderboard");
      setDraft(null);
      announceLogo();
      toast.success("Logo guardado");
    } catch {
      toast.error("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  // For an admin, what someone has solved; for the rest, what is theirs.
  const isDone = (c: Profile["challenges"][number]) =>
    admin ? c.solveCount > 0 : c.isSolved;
  const solved = challenges.filter(isDone).length;
  const canCustomize =
    !team ||
    individual ||
    team.members.some((m) => m.id === session?.user?.id && m.isTeamLeader);
  const title = team && !individual ? team.name : session?.user?.name;
  const rank = profile.rank ? `#${profile.rank}` : "–";

  return (
    <div style={{ "--c": accent } as CSSProperties}>
      {folded && (
        <button className={styles.folded} onClick={() => fold(false)}>
          <i aria-hidden="true" />
          perfil — abrir
        </button>
      )}
      <section
        ref={rootRef}
        className={`${effects.still} ${styles.profile}`}
        hidden={folded}
        aria-label="Perfil"
      >
        <div className={styles.bar} data-part="bar">
          <b>{admin ? "ADMIN" : rank}</b>
          <h2>{title}</h2>
          <span>@{session?.user?.alias}</span>
          <button
            className={styles.close}
            onClick={() => fold(true)}
            aria-label="Plegar el perfil"
            title="Plegar"
          >
            X
          </button>
        </div>

        <div className={styles.middle}>
          <div className={styles.column}>
            <div className={styles.stat} data-part="stat">
              <b>{team ? team.score : profile.ranked}</b>
              <small>
                {team ? "puntos" : individual ? "participantes" : "equipos"}
              </small>
            </div>
            <div className={styles.stat} data-part="stat">
              {admin ? (
                <>
                  <b>
                    {solved} / {challenges.length}
                  </b>
                  <small>retos con alguna solución</small>
                </>
              ) : (
                <>
                  <b>{rank}</b>
                  <small>
                    puesto de {profile.ranked}
                    {profile.frozen && " (tabla congelada)"}
                  </small>
                </>
              )}
            </div>
          </div>
          <ArtFrame path={path} color={color} size={260} delay={delay} />
          <div className={styles.column}>
            {admin ? (
              <Link
                href="/admin"
                className={`${styles.stat} ${styles.panel}`}
                data-part="stat"
                data-hint
              >
                <b>panel</b>
                <small>administrar el evento</small>
              </Link>
            ) : (
              <div className={styles.stat} data-part="stat">
                <b>
                  {solved} / {challenges.length}
                </b>
                <small>retos resueltos</small>
              </div>
            )}
            {canCustomize ? (
              <button
                className={`${styles.stat} ${styles.customize}`}
                data-part="stat"
                data-hint
                aria-expanded={draft !== null}
                onClick={() => setDraft(draft ? null : saved)}
              >
                <b>personalizar</b>
                <small>logo y color</small>
              </button>
            ) : (
              <div className={styles.stat} data-part="stat">
                <b>{team?.members.length}</b>
                <small>miembros</small>
              </div>
            )}
          </div>
        </div>

        {challenges.length > 0 && (
          <>
            <div className={styles.solved} aria-hidden="true">
              {challenges.map((c) => (
                <i
                  key={c.id}
                  data-part="solved"
                  data-solved={isDone(c)}
                  title={c.title}
                />
              ))}
            </div>
            <p className={styles.note} data-part="pane">
              un bloque por reto{admin && ", encendido si alguien lo resolvió"}
            </p>
          </>
        )}

        {draft && (
          <div className={styles.pane} ref={paneRef}>
            <div className={styles.palette}>
              {PALETTE.map((ready) => (
                <button
                  key={ready}
                  aria-label={`Color ${ready}`}
                  aria-pressed={color.toLowerCase() === ready}
                  style={{ background: ready }}
                  onClick={() => {
                    setDelay(null);
                    setDraft({ ...draft, color: ready });
                  }}
                />
              ))}
            </div>
            <div className={styles.colors}>
              <input
                type="color"
                aria-label="Elegir color"
                value={color}
                onChange={(e) => {
                  setDelay(null);
                  setDraft({ ...draft, color: e.target.value });
                }}
              />
              <input
                type="text"
                className="form-input"
                aria-label="Código del color"
                value={draft.color}
                maxLength={7}
                spellCheck={false}
                onChange={(e) => {
                  setDelay(null);
                  setDraft({ ...draft, color: e.target.value });
                }}
              />
              <button className="btn" onClick={() => setDraft(null)}>
                Cancelar
              </button>
              <button
                className="btn btn-primary"
                disabled={saving}
                onClick={save}
              >
                {saving ? "Guardando..." : "Guardar"}
              </button>
            </div>
            <TeamIconSelector
              value={draft.icon}
              color={color}
              onChange={(name) => {
                setDelay(prefersStill() ? null : 0);
                setDraft({ ...draft, icon: name });
              }}
            />
          </div>
        )}

        {team && !individual && (
          <div className={styles.pane} data-part="pane">
            <ul>
              {team.members.map((m) => (
                <li key={m.id}>
                  {m.name} (@{m.alias}){m.isTeamLeader && " — líder"}
                </li>
              ))}
            </ul>
            <p className={styles.note}>
              Código para invitar: <code>{team.code}</code>
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
