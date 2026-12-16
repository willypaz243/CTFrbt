export const REPLAY_EVENT = "scesi:intro";

export const NO_MOTION = "Tu dispositivo tiene las animaciones desactivadas.";

/** Plays the entry again; false when the device asks for no motion. */
export function replayIntro(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  window.dispatchEvent(new Event(REPLAY_EVENT));
  return true;
}
