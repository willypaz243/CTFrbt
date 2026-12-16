import { describe, expect, it, vi } from "vitest";
import { celebrate, flipLetters, onCelebrate } from "@/lib/celebration";

describe("celebrate", () => {
  it("tells whoever is listening, and nobody after that", () => {
    const listener = vi.fn();
    const stop = onCelebrate(listener);
    celebrate(250);
    celebrate(50, true);
    stop();
    celebrate(100);
    expect(listener.mock.calls).toEqual([
      [{ points: 250, partial: false }],
      [{ points: 50, partial: true }],
    ]);
  });
});

describe("flipLetters", () => {
  it("leaves the text alone when nothing has to change", () => {
    expect(flipLetters("RESUELTO", 0)).toBe("RESUELTO");
  });

  it("uses the number that looks like the letter", () => {
    expect(flipLetters("RETO", 1, () => 0.5)).toBe("S370");
  });

  it("never changes how long the text is", () => {
    for (let i = 0; i < 500; i++)
      expect(flipLetters("RESUELTO", 0.5)).toMatch(/^[A-Z0-9]{8}$/);
  });
});
