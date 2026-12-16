import { COLORS, pickColor } from "@/themes/christmas/palette";

const TERMINAL_CHARS = Array.from("█▓▒░■▲▼◆●○◇→←↑↓↖↗↘↙♣♦♥♠♫☼►◄↻↺∴∵§¶†‡•‣⁂⁎⁑⁕");
// Snowflakes, stars, carol notes and ornaments.
const CHRISTMAS_CHARS = Array.from("❄❅❆✻✼*✦✧★☆✶❉❋♪♫•◆♦");

/** Particles around each loading image. */
export const PARTICLE_COUNT = 30;

export interface ParticleStyle {
  char: () => string;
  color: () => string;
}

const pick = (chars: string[]) =>
  chars[Math.floor(Math.random() * chars.length)];

/**
 * Glyphs and colors for the loader particles. With the Christmas theme
 * (`data-theme` on <html>) they turn into snow and ornaments in its palette.
 * Call it on the client: it reads the document.
 */
export function particleStyle(): ParticleStyle {
  if (document.documentElement.dataset.theme === "christmas") {
    return {
      char: () => pick(CHRISTMAS_CHARS),
      color: () => COLORS[pickColor(Math.random, 0.55)],
    };
  }
  return { char: () => pick(TERMINAL_CHARS), color: () => "#ffffff" };
}
