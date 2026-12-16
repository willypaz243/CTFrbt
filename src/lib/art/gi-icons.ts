import type { ReactElement } from "react";
import type { IconType } from "react-icons";

type IconPack = Record<string, IconType>;

export const DEFAULT_ICON = "GiSpaceship";
export const DEFAULT_COLOR = "#ffffff";
export const COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

/** The shape of every name in the pack; nothing else may reach it. */
export const ICON_REGEX = /^Gi[A-Z0-9][A-Za-z0-9]{0,61}$/;

let pack: Promise<IconPack> | null = null;

/** The whole pack is large: it is downloaded once, when a logo is needed. */
export function loadIcons(): Promise<IconPack> {
  pack ??= import("react-icons/gi").then(
    (module) => module as unknown as IconPack,
    (error) => {
      pack = null; // let the next view try again
      throw error;
    },
  );
  return pack;
}

export const findIcon = (icons: IconPack, name: string): IconType | null =>
  ICON_REGEX.test(name) ? (icons[name] ?? null) : null;

/** The outline of an icon, to draw it as pixels. */
export function iconPath(icon: IconType): string {
  const svg = icon({}) as ReactElement<{
    children: ReactElement<{ d?: string }>[];
  }>;
  return [svg.props.children]
    .flat()
    .map((child) => child.props.d ?? "")
    .join(" ");
}

export async function loadIconPath(name: string): Promise<string> {
  const icons = await loadIcons();
  return iconPath(findIcon(icons, name) ?? icons[DEFAULT_ICON]);
}

/** A player's color, lightened when black text or lines would be lost in it. */
export function visibleAccent(color: string): string {
  const hex = COLOR_REGEX.test(color) ? color : DEFAULT_COLOR;
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
  if (light >= 90) return hex;
  const lighter = rgb.map((part) => Math.round(part * 0.45 + 255 * 0.55));
  return `#${lighter.map((part) => part.toString(16)).join("")}`;
}
