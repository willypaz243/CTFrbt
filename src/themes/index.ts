export const THEMES = ["christmas"] as const;

export type ThemeName = (typeof THEMES)[number];

/** Seasonal theme selected with the THEME env var; null when unset or unknown. */
export function activeTheme(
  raw: string | undefined = process.env.THEME,
): ThemeName | null {
  const name = raw?.trim().toLowerCase();
  return THEMES.find((theme) => theme === name) ?? null;
}
