// Authors write challenge texts with a little Markdown. Only the few marks
// they use are read; everything else stays as plain text (never HTML).

export type Inline = { kind: "text" | "code" | "bold"; text: string };
export type Block =
  | { kind: "text"; lines: Inline[][] }
  | { kind: "quote"; lines: Inline[][] }
  | { kind: "code"; text: string };

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/;

export function parseInline(line: string): Inline[] {
  return line
    .split(INLINE)
    .filter(Boolean)
    .map((part) => {
      if (part.length > 2 && part.startsWith("`") && part.endsWith("`"))
        return { kind: "code", text: part.slice(1, -1) };
      if (part.length > 4 && part.startsWith("**") && part.endsWith("**"))
        return { kind: "bold", text: part.slice(2, -2) };
      return { kind: "text", text: part };
    });
}

// Blank lines at the edges of a block become the gap between blocks.
function trimBlank(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  return lines.slice(start, end);
}

export function parseChallengeText(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trimStart().startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```"))
        body.push(lines[i++]);
      i++; // closing fence, if any
      blocks.push({ kind: "code", text: body.join("\n") });
    } else if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]))
        body.push(lines[i++].replace(/^\s*> ?/, ""));
      blocks.push({ kind: "quote", lines: body.map(parseInline) });
    } else {
      const body: string[] = [];
      while (
        i < lines.length &&
        !/^\s*>/.test(lines[i]) &&
        !lines[i].trimStart().startsWith("```")
      )
        body.push(lines[i++]);
      const kept = trimBlank(body);
      if (kept.length)
        blocks.push({ kind: "text", lines: kept.map(parseInline) });
    }
  }
  return blocks;
}
