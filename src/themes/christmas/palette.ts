export const COLORS = {
  white: "#f4f8ff",
  red: "#e0483e",
  green: "#35b860",
  gold: "#f0c04c",
} as const;

export type FlakeColor = keyof typeof COLORS;

/** Mostly white; the rest is split between red, green and gold. */
export function pickColor(
  random: () => number,
  whiteShare: number,
): FlakeColor {
  if (random() < whiteShare) return "white";
  const r = random();
  return r < 0.36 ? "red" : r < 0.7 ? "green" : "gold";
}
