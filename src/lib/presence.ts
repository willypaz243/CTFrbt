// Whether this window is the one being used. While it is not, the decoration
// rests: people spend most of an event in other tools.
const AWAY_MS = 1000; // passing through another window must not cut anything

let away = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export const isAway = () => away;

function setAway(value: boolean): void {
  clearTimeout(timer);
  if (value === away) return;
  away = value;
  // The screen effects rest from globals.css.
  document.documentElement.toggleAttribute("data-away", away);
  listeners.forEach((listener) => listener());
}

function check(): void {
  clearTimeout(timer);
  if (document.hidden) setAway(true);
  else if (document.hasFocus()) setAway(false);
  else timer = setTimeout(() => setAway(!document.hasFocus()), AWAY_MS);
}

/** Calls `listener` when the person leaves or comes back. */
export function watchPresence(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("focus", check);
    window.addEventListener("blur", check);
    document.addEventListener("visibilitychange", check);
    check();
  }
  listeners.add(listener);
  return () => {
    if (!listeners.delete(listener) || listeners.size > 0) return;
    window.removeEventListener("focus", check);
    window.removeEventListener("blur", check);
    document.removeEventListener("visibilitychange", check);
    setAway(false);
  };
}
