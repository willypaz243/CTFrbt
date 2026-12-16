import { SYMBOLS, cellLook, type Grid, type Material } from "./scene";

/** Every symbol in every color, drawn once; frames only copy from here. */
export function drawSymbols(
  materials: Pick<Material, "tones">[],
  cell: number,
  font: string,
): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = cell * SYMBOLS.length;
  sheet.height = cell * materials.length;
  const ctx = sheet.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.font = `700 ${cell * 1.06}px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  materials.forEach(({ tones }, row) =>
    tones.forEach((color, i) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * cell, row * cell, cell, cell);
      ctx.clip();
      ctx.fillStyle = color;
      if (SYMBOLS[i] === ".") {
        const dot = Math.max(1, cell * 0.24);
        const gap = (cell - dot) / 2;
        ctx.fillRect(i * cell + gap, row * cell + gap, dot, dot);
      } else {
        ctx.fillText(SYMBOLS[i], (i + 0.5) * cell, (row + 0.55) * cell);
      }
      ctx.restore();
    }),
  );
  return sheet;
}

/** Repaints only the cells that changed since the last time. */
export function paintGrid(
  ctx: CanvasRenderingContext2D,
  sheet: HTMLCanvasElement,
  { cells, columns }: Grid,
  painted: Uint8Array,
  cell: number,
): void {
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === painted[i]) continue;
    painted[i] = cells[i];
    const x = (i % columns) * cell;
    const y = Math.floor(i / columns) * cell;
    ctx.clearRect(x, y, cell, cell);
    if (!cells[i]) continue;
    const { material, level } = cellLook(cells[i]);
    ctx.drawImage(
      sheet,
      level * cell,
      material * cell,
      cell,
      cell,
      x,
      y,
      cell,
      cell,
    );
  }
}

/** The font of the platform, ready for a canvas. */
export function symbolFont(): string {
  const family = getComputedStyle(document.body)
    .getPropertyValue("--font-roboto-mono")
    .trim();
  return family ? `${family}, monospace` : "monospace";
}
