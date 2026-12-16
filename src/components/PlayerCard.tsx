"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useSession } from "next-auth/react";
import { loadIconPath, visibleAccent } from "@/lib/art/gi-icons";
import {
  LOGO_CHANGED,
  cleanLogo,
  readAdminLogo,
} from "@/lib/terminal/admin-logo";
import { fetchCached } from "@/lib/terminal/cache";

// The icon pack is heavy and this card is always there: the outline is kept.
const KEY = "logoOutline";

async function outlineOf(icon: string): Promise<string> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (kept?.icon === icon && typeof kept.path === "string") return kept.path;
  } catch {
    /* it is downloaded again */
  }
  const path = await loadIconPath(icon);
  try {
    localStorage.setItem(KEY, JSON.stringify({ icon, path }));
  } catch {
    /* the browser does not let us keep it */
  }
  return path;
}

/** Who is playing: logo, name and color. Opens the profile. */
export default function PlayerCard({
  onOpen,
}: {
  onOpen: (from: Element) => void;
}) {
  const { data: session } = useSession();
  const user = session?.user;
  const isAdmin = user?.isAdmin === true;
  const [logo, setLogo] = useState({ color: "", path: "" });

  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const { team } = (await fetchCached("/api/teams")) as { team: unknown };
        const { icon, color } =
          isAdmin && !team ? readAdminLogo() : cleanLogo(team);
        if (current) setLogo((before) => ({ ...before, color }));
        const path = await outlineOf(icon);
        if (current) setLogo({ color, path });
      } catch {
        /* the name is enough to open the profile */
      }
    };
    void load();
    window.addEventListener(LOGO_CHANGED, load);
    return () => {
      current = false;
      window.removeEventListener(LOGO_CHANGED, load);
    };
  }, [isAdmin]);

  if (!user) return null;
  return (
    <button
      className="player-card"
      style={{ "--c": visibleAccent(logo.color) } as CSSProperties}
      onClick={(e) => onOpen(e.currentTarget)}
      title="Ver tu perfil"
    >
      <svg viewBox="0 0 512 512" aria-hidden="true">
        <path d={logo.path} />
      </svg>
      <span>
        <strong>{user.name}</strong>
        <small>@{user.alias}</small>
      </span>
    </button>
  );
}
