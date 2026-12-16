import { fetchCached } from "./cache";

export async function loadRules(): Promise<string> {
  const { rules } = (await fetchCached("/api/rules")) as { rules?: string };
  return rules ?? "";
}

const NUMBER = /^\d+\s*[.)-]\s*/;

/**
 * The text is written by hand in the panel. With numbers, a line without one
 * goes on with the rule above; without numbers, every line is a rule.
 */
export function parseRules(text: string): { intro: string; rules: string[] } {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const numbered = lines.some((line) => NUMBER.test(line));
  const rules: string[] = [];
  const intro: string[] = [];
  for (const line of lines) {
    if (!numbered || NUMBER.test(line)) rules.push(line.replace(NUMBER, ""));
    else if (rules.length > 0) rules[rules.length - 1] += `\n${line}`;
    else intro.push(line);
  }
  return { intro: intro.join("\n"), rules };
}
