import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAway, watchPresence } from "@/lib/presence";

const root = { toggleAttribute: vi.fn() };
const page = Object.assign(new EventTarget(), {
  hidden: false,
  focused: true,
  hasFocus: () => page.focused,
  documentElement: root,
});
const screen = new EventTarget();

const leave = () => {
  page.focused = false;
  screen.dispatchEvent(new Event("blur"));
};
const comeBack = () => {
  page.focused = true;
  screen.dispatchEvent(new Event("focus"));
};
const hide = (hidden: boolean) => {
  page.hidden = hidden;
  page.dispatchEvent(new Event("visibilitychange"));
};

let changes: boolean[];
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", screen);
  Object.assign(page, { hidden: false, focused: true });
  changes = [];
  stop = watchPresence(() => changes.push(isAway()));
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("presence", () => {
  it("rests a second after leaving and continues at once", () => {
    leave();
    vi.advanceTimersByTime(900);
    expect(isAway()).toBe(false);
    vi.advanceTimersByTime(200);
    expect(isAway()).toBe(true);
    comeBack();
    expect(isAway()).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it("does not cut anything when just passing through another window", () => {
    for (let i = 0; i < 200; i++) {
      leave();
      vi.advanceTimersByTime(400);
      comeBack();
    }
    vi.advanceTimersByTime(5000);
    expect(changes).toEqual([]);
  });

  it("always ends running after leaving many times", () => {
    for (let i = 0; i < 200; i++) {
      leave();
      vi.advanceTimersByTime(1500);
      comeBack();
    }
    expect(isAway()).toBe(false);
    expect(changes).toHaveLength(400);
    expect(root.toggleAttribute).toHaveBeenLastCalledWith("data-away", false);
  });

  it("rests at once in a hidden tab and keeps resting until it is used", () => {
    leave();
    hide(true);
    expect(isAway()).toBe(true);
    hide(false);
    vi.advanceTimersByTime(2000);
    expect(isAway()).toBe(true);
    comeBack();
    expect(isAway()).toBe(false);
  });

  it("stays running when something inside the page takes the focus", () => {
    screen.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(2000);
    expect(changes).toEqual([]);
  });

  it("leaves nothing behind when nobody listens", () => {
    leave();
    stop();
    vi.advanceTimersByTime(2000);
    expect(isAway()).toBe(false);
    expect(changes).toEqual([]);
  });
});
