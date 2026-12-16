import type { Block, IntroLook } from "@/lib/intro/scene";

const RED = "#ee2b3c";

// Over the first S; the pompom hangs to the left.
const HAT = ["wrr.", ".rrr", "wwww"];

const hat: Block[] = HAT.flatMap((row, i) =>
  [...row].flatMap((mark, x) =>
    mark === "."
      ? []
      : [{ x, y: i - HAT.length, color: mark === "r" ? RED : "#ffffff" }],
  ),
);

/** A hat on the word, a candy cane bar and colored lights. */
export const CHRISTMAS_ENTRY: IntroLook = {
  extra: hat,
  stripe: "#e0263a",
  lights: ["#ffffff", RED, "#35c46a", "#f2c94c"],
};
