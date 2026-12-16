"use client";

import { useEffect, useRef } from "react";
import { BODY, DARK, EMPTY, LIGHT, shade, toneColors } from "@/lib/art/shade";

const CELLS = 72;
const ICON_BOX = 512; // every Gi icon is drawn in this box
const MARGIN = 3;
const DRAW_MS = 750;

// Every view of a challenge shades the same drawing: do it once.
const shaded = new Map<string, Uint8Array>();

/** The filled cells of an icon outline. */
function rasterize(path: string): Uint8Array {
  const filled = new Uint8Array(CELLS * CELLS);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = CELLS;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return filled;
  ctx.translate(MARGIN, MARGIN);
  ctx.scale(
    (CELLS - MARGIN * 2 - 2) / ICON_BOX,
    (CELLS - MARGIN * 2 - 2) / ICON_BOX,
  );
  ctx.fill(new Path2D(path));
  const { data } = ctx.getImageData(0, 0, CELLS, CELLS);
  return filled.map((_, i) => (data[i * 4 + 3] > 115 ? 1 : 0));
}

/**
 * Draws an icon outline as small lit squares. With `delay`, it spreads from
 * the center behind a wave of crosses, once; then nothing keeps running.
 */
export default function PixelArt({
  path,
  color,
  cell = 6,
  delay = null,
  className,
}: {
  path: string;
  color: string;
  /** Canvas pixels per cell; more than it is shown at, so it stays sharp. */
  cell?: number;
  /** Milliseconds to wait before drawing; `null` shows it finished. */
  delay?: number | null;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const tones = shaded.get(path) ?? shade(rasterize(path), CELLS);
    shaded.set(path, tones);
    const gap = cell > 2 ? cell / 6 : 0; // too fine to see on small ones
    const colors = toneColors(color);
    const square = (i: number) => {
      if (tones[i] === EMPTY) return;
      const side = cell - gap * (tones[i] >= DARK ? 1 : 3);
      ctx.fillStyle = colors[tones[i]];
      ctx.fillRect(
        (i % CELLS) * cell,
        Math.floor(i / CELLS) * cell,
        side,
        side,
      );
    };
    const clear = () => ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (delay === null) {
      clear();
      for (let i = 0; i < tones.length; i++) square(i);
      return;
    }

    let frame = 0;
    let start: number | null = null;
    const draw = (now: number) => {
      start ??= now + delay;
      const progress = Math.max(0, (now - start) / DRAW_MS);
      const radius = progress * (CELLS * 0.95);
      clear();
      for (let i = 0; i < tones.length; i++) {
        const x = i % CELLS;
        const y = Math.floor(i / CELLS);
        const ahead =
          Math.hypot(x - CELLS / 2, y - CELLS / 2) +
          ((x * 7 + y * 13) % 5) -
          radius;
        if (progress >= 1 || ahead < -8) {
          square(i);
        } else if (ahead <= 0 && (x + y) % 2 === 0) {
          if (tones[i] === EMPTY && (x * y) % 5) continue;
          ctx.strokeStyle = colors[tones[i] === EMPTY ? BODY : LIGHT];
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x * cell, y * cell);
          ctx.lineTo((x + 1) * cell, (y + 1) * cell);
          ctx.moveTo((x + 1) * cell, y * cell);
          ctx.lineTo(x * cell, (y + 1) * cell);
          ctx.stroke();
        }
      }
      if (progress < 1) frame = requestAnimationFrame(draw);
    };
    clear();
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [path, color, cell, delay]);

  return (
    <canvas
      ref={ref}
      width={CELLS * cell}
      height={CELLS * cell}
      className={className}
      aria-hidden="true"
    />
  );
}
