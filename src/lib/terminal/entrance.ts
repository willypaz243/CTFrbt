/**
 * How a view comes in: it grows out of whatever opened it, a card under the
 * mouse or the line typed in the console. Everything runs once and stops.
 */
export type Entrance = {
  /** Where the click was; without it, the view comes out of its command. */
  origin: DOMRect | null;
  /** Coming back to the terminal shows the view already assembled. */
  played: boolean;
  /** Reduced to one line; kept here to survive hiding the terminal. */
  folded: boolean;
  /** When it folds on its own. */
  folding: Folding;
  /** Set by the view while it is on screen. */
  onFold: ((folded: boolean) => void) | null;
};

/** With another view or, if it is not needed while typing, any command. */
type Folding = "next-view" | "next-command";

const CLICK_LASTS_MS = 5000;
let clicked: { rect: DOMRect; at: number } | null = null;

/** Call it right before running the command that a click stands for. */
export function rememberOrigin(element: Element) {
  clicked = { rect: element.getBoundingClientRect(), at: Date.now() };
}

/** The command was typed: an earlier click has nothing to do with it. */
export function forgetOrigin() {
  clicked = null;
}

// Views still open, even those not on screen: a command can also be run from
// the admin panel, where the terminal and its history are not mounted.
const openViews = new Set<Entrance>();

export function newEntrance(folding: Folding = "next-view"): Entrance {
  const recent = clicked && Date.now() - clicked.at < CLICK_LASTS_MS;
  const origin = recent ? clicked!.rect : null;
  clicked = null;
  const entrance: Entrance = {
    origin,
    played: false,
    folded: false,
    folding,
    onFold: null,
  };
  openViews.add(entrance);
  return entrance;
}

export function setFolded(entrance: Entrance, folded: boolean) {
  entrance.folded = folded;
  if (folded) openViews.delete(entrance);
  else openViews.add(entrance);
  entrance.onFold?.(folded);
}

/**
 * Folds what was open before showing something new. Run it right before adding
 * the new view, so the terminal measures the final heights when it scrolls.
 */
export function foldViews() {
  for (const view of [...openViews]) setFolded(view, true);
}

/** A command is about to run. */
export function foldOnCommand() {
  for (const view of [...openViews])
    if (view.folding === "next-command") setFolded(view, true);
}

export function prefersStill(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const EASE = "cubic-bezier(.2,.7,.2,1)";

/** The echoed command above a view, inside the terminal history. */
function commandLine(view: Element): Element | null {
  let node: Element | null = view;
  while (node && !node.previousElementSibling) node = node.parentElement;
  return node?.previousElementSibling ?? null;
}

export const GROW_MS = 230;

/** The pieces of an entrance. `cancel` leaves everything in its final state. */
export function createEntrance(color: string) {
  const animations: Animation[] = [];
  const extras: Element[] = [];
  let frame = 0;

  const animate = (
    element: Element,
    frames: Keyframe[],
    duration: number,
    delay: number,
  ) => {
    const animation = element.animate(frames, {
      duration,
      delay,
      easing: EASE,
      fill: "backwards",
    });
    animations.push(animation);
    return animation;
  };

  const enter = (
    element: Element,
    delay: number,
    from: Keyframe,
    duration = 160,
  ) => {
    animate(element, [{ opacity: 0, ...from }, {}], duration, delay);
  };

  return {
    /**
     * An outline travels from the origin and becomes the frame of `view`;
     * its crosses then go from the center to the corners.
     */
    framed(view: Element, entrance: Entrance, spread = 90) {
      view.querySelectorAll('[data-part="corner"]').forEach((corner, i) => {
        const x = i % 2 ? -spread : spread;
        const y = i % 4 < 2 ? spread : -spread;
        const transform = `translate(${x}px, ${y}px)`;
        enter(corner, GROW_MS, { transform }, 200);
      });
      const target = view.querySelector<HTMLElement>('[data-part="frame"]');
      if (!target) return;
      const from =
        entrance.origin ?? commandLine(view)?.getBoundingClientRect();
      if (!from) return;
      const ghost = document.createElement("div");
      ghost.style.cssText = `position:fixed;left:0;top:0;z-index:9999;pointer-events:none;border:2px solid ${color};`;
      document.body.append(ghost);
      extras.push(ghost);
      animate(
        target,
        [{ borderColor: "transparent" }, { borderColor: "transparent" }],
        GROW_MS,
        0,
      );
      let start: number | null = null;
      const step = (now: number) => {
        start ??= now;
        const t = Math.min(1, (now - start) / GROW_MS);
        const eased = 1 - (1 - t) ** 3;
        // Read every frame: the terminal is still scrolling to the view.
        const to = target.getBoundingClientRect();
        const mix = (a: number, b: number) => a + (b - a) * eased;
        ghost.style.transform = `translate(${mix(from.left, to.left)}px, ${mix(from.top, to.top)}px)`;
        ghost.style.width = `${mix(from.width, to.width)}px`;
        ghost.style.height = `${mix(from.height, to.height)}px`;
        if (t < 1) frame = requestAnimationFrame(step);
        else ghost.remove();
      };
      step(performance.now());
    },

    /** Moves an element into place. */
    enter,

    /** A block of color covers the element, turns black and uncovers it. */
    reveal(element: HTMLElement, delay: number) {
      const cover = document.createElement("span");
      cover.setAttribute("aria-hidden", "true");
      cover.style.cssText =
        "position:absolute;inset:0;z-index:2;pointer-events:none;animation:none;";
      element.append(cover);
      extras.push(cover);
      animate(element, [{ opacity: 0 }, { opacity: 0 }], delay, 0);
      for (const child of element.children) {
        if (child !== cover)
          animate(child, [{ opacity: 0 }, { opacity: 0 }], delay + 190, 0);
      }
      animate(
        cover,
        [
          { clipPath: "inset(0 100% 0 0)", background: color },
          { clipPath: "inset(0)", background: color, offset: 0.4 },
          { clipPath: "inset(0)", background: "#000", offset: 0.6 },
          { clipPath: "inset(0 0 0 100%)", background: "#000" },
        ],
        340,
        delay,
      ).finished.then(
        () => cover.remove(),
        () => {},
      );
    },

    cancel() {
      cancelAnimationFrame(frame);
      for (const animation of animations) animation.cancel();
      for (const extra of extras) extra.remove();
    },
  };
}
