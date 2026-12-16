/** A flag that was just accepted, for the message and for the theme. */
export interface Solve {
  points: number;
  /** The challenge has other flags left to send. */
  partial: boolean;
}

const listeners = new Set<(solve: Solve) => void>();

export function celebrate(points: number, partial = false): void {
  listeners.forEach((listener) => listener({ points, partial }));
}

export function onCelebrate(listener: (solve: Solve) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const LOOKALIKE: Record<string, string> = {
  A: "4",
  C: "(",
  E: "3",
  F: "7",
  G: "6",
  L: "1",
  O: "0",
  S: "5",
  T: "7",
};
const ANY = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** Swaps some letters, as if the text were badly received. */
export function flipLetters(
  text: string,
  chance: number,
  random: () => number = Math.random,
): string {
  return [...text]
    .map((letter) => {
      if (random() >= chance) return letter;
      const twin = LOOKALIKE[letter];
      return twin && random() < 0.6
        ? twin
        : ANY[Math.floor(random() * ANY.length)];
    })
    .join("");
}
