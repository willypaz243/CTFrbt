import type { Decoration } from "@/lib/logo/scene";
import type { ThemeName } from ".";

/** What each theme puts on the logo, downloaded only when it is active. */
const DECORATIONS: Record<ThemeName, () => Promise<Decoration>> = {
  christmas: () => import("./christmas/hat").then((m) => m.default()),
};

export const loadDecoration = (theme: ThemeName) => DECORATIONS[theme]();
