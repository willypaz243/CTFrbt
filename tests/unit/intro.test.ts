import { afterEach, describe, expect, it, vi } from "vitest";
import { introLook } from "@/themes/intro";
import { REPLAY_EVENT } from "@/lib/intro/replay";
import {
  BLINK_SECONDS,
  LETTERS_SECONDS,
  TIMES,
  WORD_BLOCKS,
  WORD_COLUMNS,
  WORD_ROWS,
  barProgress,
  fallen,
  introLayout,
  isOpen,
} from "@/lib/intro/scene";
import { COMMAND_REGISTRY, type CommandContext } from "@/lib/terminal/commands";

describe("entry", () => {
  it("is short and goes in order", () => {
    const moments = Object.values(TIMES);
    expect(moments).toEqual([...moments].sort((a, b) => a - b));
    expect(TIMES.end).toBeLessThan(5);
    expect(TIMES.letters + LETTERS_SECONDS).toBeLessThan(TIMES.bar);
  });

  it("never flashes more than twice, over a second apart", () => {
    expect(TIMES.open - TIMES.blink).toBeGreaterThan(1);
    expect(BLINK_SECONDS).toBeLessThan(0.1);
  });

  it("keeps every block inside the word", () => {
    for (const { x, y } of WORD_BLOCKS) {
      expect(x).toBeLessThan(WORD_COLUMNS);
      expect(y).toBeLessThan(WORD_ROWS);
    }
  });

  it.each([
    [320, 568],
    [390, 844],
    [1280, 720],
    [1920, 1080],
    [3440, 1440],
  ])("fits in %ix%i without the word touching the bar", (width, height) => {
    const { unit, left, top, bar } = introLayout(width, height);
    expect(left).toBeGreaterThan(0);
    // Room for what a theme puts on top.
    expect(top - 4 * unit).toBeGreaterThan(0);
    expect(left + WORD_COLUMNS * unit).toBeLessThan(width);
    expect(top + WORD_ROWS * unit).toBeLessThan(bar.y);
    expect(bar.y + bar.height).toBeLessThan(height);
  });

  it("dresses up only with a theme", () => {
    expect(introLook(null)).toEqual({
      extra: [],
      stripe: null,
      lights: ["#ffffff"],
    });
    // The hat sits on the word, inside the room left above it.
    for (const { x, y } of introLook("christmas").extra) {
      expect(x).toBeLessThan(4);
      expect(y).toBeLessThan(0);
      expect(y).toBeGreaterThanOrEqual(-4);
    }
  });

  it("fills the bar in jumps that never go back", () => {
    expect(barProgress(TIMES.bar - 0.01)).toBe(0);
    let before = 0;
    for (let time = TIMES.bar; time < TIMES.pull; time += 0.01) {
      expect(barProgress(time)).toBeGreaterThanOrEqual(before);
      before = barProgress(time);
    }
    expect(before).toBe(1);
  });

  it("takes every piece to the center before it opens", () => {
    for (const delay of [0, 0.5, 1]) {
      expect(fallen(TIMES.pull, delay)).toBe(0);
      expect(fallen(TIMES.open, delay)).toBe(1);
    }
  });

  it("uncovers the whole screen before the window arrives", () => {
    const widths = Math.hypot(0.5, 0.5) / 0.62; // a square screen's corner
    expect(isOpen(TIMES.open - 0.01, 0, 0)).toBe(false);
    expect(isOpen(TIMES.end - 0.5, widths, 1)).toBe(true);
  });
});

describe("intro command", () => {
  afterEach(() => vi.unstubAllGlobals());

  const run = async (still: boolean) => {
    const dispatchEvent = vi.fn();
    const appendOutput = vi.fn();
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: still }),
      dispatchEvent,
    });
    await COMMAND_REGISTRY.intro([], {
      appendOutput,
    } as unknown as CommandContext);
    return { dispatchEvent, appendOutput };
  };

  it("plays the entry again", async () => {
    const { dispatchEvent } = await run(false);
    expect(dispatchEvent.mock.calls[0][0].type).toBe(REPLAY_EVENT);
  });

  it("says why when the device asks for no motion", async () => {
    const { dispatchEvent, appendOutput } = await run(true);
    expect(dispatchEvent).not.toHaveBeenCalled();
    expect(appendOutput).toHaveBeenCalledWith(
      expect.stringContaining("animaciones"),
      "system",
    );
  });
});
