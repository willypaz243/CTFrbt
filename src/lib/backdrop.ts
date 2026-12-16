// Like a game in the background: while the window covers it, the backdrop is
// drawn fewer times per second.
const VISIBLE_FPS = 30;
const COVERED_FPS = 10;

let covered = true;

export function setBackdropCovered(value: boolean): void {
  covered = value;
}

/**
 * Draw only when this number changes. Everything in the backdrop draws in the
 * same frame, so the page is repainted once and not once per layer.
 */
export function backdropTick(now: number): number {
  return Math.floor(now / backdropFrameMs());
}

/** Milliseconds between drawings. */
export function backdropFrameMs(): number {
  return 1000 / (covered ? COVERED_FPS : VISIBLE_FPS);
}
