import { describe, expect, it } from "vitest";
import { parseChallengeText, parseInline } from "@/lib/challenge-text";

describe("challenge text", () => {
  it("reads inline code and bold, and leaves the rest as text", () => {
    expect(parseInline("usa `nc host 1337` y **rápido** ya")).toEqual([
      { kind: "text", text: "usa " },
      { kind: "code", text: "nc host 1337" },
      { kind: "text", text: " y " },
      { kind: "bold", text: "rápido" },
      { kind: "text", text: " ya" },
    ]);
    expect(parseInline("un ` suelto y ** sueltos")).toEqual([
      { kind: "text", text: "un ` suelto y ** sueltos" },
    ]);
  });

  it("groups quotes and code blocks, keeping lines", () => {
    const text =
      "Intro\nsegunda\n\n> cita uno\n>cita dos\n\n```\na  b\n<b>x</b>\n```\nfin";
    expect(parseChallengeText(text)).toEqual([
      {
        kind: "text",
        lines: [
          [{ kind: "text", text: "Intro" }],
          [{ kind: "text", text: "segunda" }],
        ],
      },
      {
        kind: "quote",
        lines: [
          [{ kind: "text", text: "cita uno" }],
          [{ kind: "text", text: "cita dos" }],
        ],
      },
      { kind: "code", text: "a  b\n<b>x</b>" },
      { kind: "text", lines: [[{ kind: "text", text: "fin" }]] },
    ]);
  });

  it("keeps plain texts and an unclosed fence readable", () => {
    expect(parseChallengeText("solo texto\r\n\r\notra")).toEqual([
      {
        kind: "text",
        lines: [
          [{ kind: "text", text: "solo texto" }],
          [],
          [{ kind: "text", text: "otra" }],
        ],
      },
    ]);
    expect(parseChallengeText("```\nsin cierre")).toEqual([
      { kind: "code", text: "sin cierre" },
    ]);
    expect(parseChallengeText("")).toEqual([]);
  });
});
