import { describe, expect, it, vi } from "vitest";
import {
  foldOnCommand,
  foldViews,
  newEntrance,
  setFolded,
} from "@/lib/terminal/entrance";

describe("folding the views of the history", () => {
  it("folds the profile with any command and a challenge with a view", () => {
    const challenge = newEntrance();
    const profile = newEntrance("next-command");

    foldOnCommand();
    expect([challenge.folded, profile.folded]).toEqual([false, true]);
    foldViews();
    expect(challenge.folded).toBe(true);
  });

  it("folds a view that is not on screen, and one opened again", () => {
    const view = newEntrance("next-command"); // never mounted: no onFold
    foldOnCommand();
    expect(view.folded).toBe(true);

    view.onFold = vi.fn();
    setFolded(view, false);
    foldOnCommand();
    expect(view.onFold).toHaveBeenLastCalledWith(true);
  });
});
