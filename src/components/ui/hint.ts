/**
 * Lights a control the way the mouse does, twice and quickly, so people see
 * what they can touch; then it stops. The look is each control's own
 * `[data-lit]` rule, next to its `:hover`.
 */
export function hintBlink(element: Element, delay = 0): () => void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return () => {};
  let step = 0;
  const tick = () => {
    element.toggleAttribute("data-lit", step % 2 === 0);
    step += 1;
    if (step < 4) timer = window.setTimeout(tick, 350);
  };
  let timer = window.setTimeout(tick, delay);
  return () => {
    window.clearTimeout(timer);
    element.removeAttribute("data-lit");
  };
}

/** Lights every `[data-hint]` inside `root`; returns how to stop them. */
export function hintAll(root: ParentNode | null | undefined, delay = 0) {
  const stops = [...(root?.querySelectorAll("[data-hint]") ?? [])].map(
    (element) => hintBlink(element, delay),
  );
  return () => stops.forEach((stop) => stop());
}
