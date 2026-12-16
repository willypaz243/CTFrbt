import { PLAIN_LOOK, type IntroLook } from "@/lib/intro/scene";
import type { ThemeName } from ".";
import { CHRISTMAS_ENTRY } from "./christmas/entry";

/** Small, and needed from the first frame: it is not downloaded apart. */
const LOOKS: Record<ThemeName, IntroLook> = {
  christmas: CHRISTMAS_ENTRY,
};

export const introLook = (theme: ThemeName | null): IntroLook =>
  theme ? LOOKS[theme] : PLAIN_LOOK;
