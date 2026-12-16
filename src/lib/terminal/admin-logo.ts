import {
  COLOR_REGEX,
  DEFAULT_COLOR,
  DEFAULT_ICON,
  ICON_REGEX,
} from "@/lib/art/gi-icons";

export interface Logo {
  icon: string;
  color: string;
}

// Logos belong to teams and admins have none: theirs stays in their browser.
const KEY = "adminLogo";

/** What is stored can be edited by hand, so each part is checked. */
export function cleanLogo(value: unknown): Logo {
  const { icon, color } = (value ?? {}) as Partial<Record<string, unknown>>;
  return {
    icon:
      typeof icon === "string" && ICON_REGEX.test(icon) ? icon : DEFAULT_ICON,
    color:
      typeof color === "string" && COLOR_REGEX.test(color)
        ? color
        : DEFAULT_COLOR,
  };
}

export function readAdminLogo(): Logo {
  try {
    return cleanLogo(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return cleanLogo(null);
  }
}

export function saveAdminLogo(logo: Logo) {
  localStorage.setItem(KEY, JSON.stringify(logo));
}

/** The logo is also in the corner of the window, which reads it again. */
export const LOGO_CHANGED = "logo-changed";
export const announceLogo = () => window.dispatchEvent(new Event(LOGO_CHANGED));
