import { describe, expect, it } from "vitest";
import { parseRules } from "@/lib/terminal/rules";

describe("parseRules", () => {
  it("takes one rule per line, without its own number", () => {
    expect(parseRules("1. uno\n2) dos\r\n\n 3 - tres ")).toEqual({
      intro: "",
      rules: ["uno", "dos", "tres"],
    });
  });

  it("numbers plain lines", () => {
    expect(parseRules("uno\ndos").rules).toEqual(["uno", "dos"]);
  });

  it("keeps the lines that go on with a rule, and what comes before", () => {
    expect(parseRules("Hola\n1. uno\nsigue\n2. 10 pistas")).toEqual({
      intro: "Hola",
      rules: ["uno\nsigue", "10 pistas"],
    });
  });

  it("has nothing without text", () => {
    expect(parseRules(" \n")).toEqual({ intro: "", rules: [] });
  });
});
