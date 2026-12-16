import { seeded } from "@/lib/logo/points";
import { clamp } from "@/lib/logo/scene";
import {
  BLINK_SECONDS,
  LETTERS_SECONDS,
  TIMES,
  WORD_BLOCKS,
  barProgress,
  fallen,
  introLayout,
  isOpen,
  type IntroLook,
} from "./scene";

const MAX_DPR = 1.5;
const MAX_STEP = 0.05; // seconds; a slow start must not skip the entry
const LIGHT = "#dcdcdc";
const DOT_PX = 3;
const BAR_PIECES = 40;
const WAVE_SPEED = 1.5; // logo widths per second

/**
 * Draws the entry over the backdrop: the word loads, falls to the center and
 * the cover opens in blocks. Returns how to stop it.
 */
export function startIntro(
  canvas: HTMLCanvasElement,
  look: IntroLook,
  { onOpen, onEnd }: { onOpen: () => void; onEnd: () => void },
): () => void {
  const context = canvas.getContext("2d");
  if (!context) {
    onEnd();
    return () => {};
  }
  const ctx = context;
  const random = seeded();
  const blocks = [...WORD_BLOCKS, ...look.extra].map((block, i) => ({
    ...block,
    // The theme arrives once the word is almost complete.
    from:
      TIMES.letters +
      LETTERS_SECONDS * (i < WORD_BLOCKS.length ? random() : 1 + random() / 7),
    delay: random(),
  }));
  const delays = Array.from({ length: 4096 }, random);
  let width = 1;
  let height = 1;
  let dpr = 1;
  let spacing = 1;
  let logo = 1; // px
  let layout = introLayout(1, 1);
  let handle = 0;
  let last = 0;
  let time = 0;
  let opened = false;

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    spacing = clamp(width * 0.04, 34, 54); // same as .dot-grid
    logo = Math.min(width * 0.62, height * 1.12); // same as ScesiLogo
    layout = introLayout(width, height);
  };

  const eachDot = (draw: (x: number, y: number, i: number) => void) => {
    let i = 0;
    for (let y = (height / 2) % spacing; y < height; y += spacing) {
      for (let x = (width / 2) % spacing; x < width; x += spacing) {
        draw(x, y, i++);
      }
    }
  };
  const square = (x: number, y: number, size: number) =>
    ctx.fillRect(x - size / 2, y - size / 2, size, size);

  /** One flash with the colors of the screen inverted. */
  const blink = () => {
    ctx.fillStyle = LIGHT;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
    eachDot((x, y) => square(x, y, DOT_PX));
  };

  const drawStripes = (filled: number) => {
    const { x, y, height: tall } = layout.bar;
    const step = tall * 1.1;
    ctx.fillStyle = look.stripe ?? LIGHT;
    for (let at = ((time * 36) % step) - 2 * step; at < filled; at += step) {
      ctx.beginPath();
      ctx.moveTo(x + at, y + tall);
      ctx.lineTo(x + at + tall * 0.55, y + tall);
      ctx.lineTo(x + at + tall * 1.35, y);
      ctx.lineTo(x + at + tall * 0.8, y);
      ctx.fill();
    }
  };

  const drawLoading = () => {
    const { unit, left, top, bar } = layout;
    ctx.shadowColor = "rgba(255, 255, 255, 0.55)";
    ctx.shadowBlur = 10 * dpr;
    for (const { x, y, color, from } of blocks) {
      if (time < from) continue;
      ctx.fillStyle = color;
      // The extra half pixel closes the seams.
      ctx.fillRect(left + x * unit, top + y * unit, unit + 0.5, unit + 0.5);
    }
    ctx.shadowBlur = 0;

    const outline = 2 * (bar.width + bar.height);
    const drawn = clamp((time - TIMES.letters) / LETTERS_SECONDS) * outline;
    ctx.strokeStyle = "#d8d8d8";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([drawn, outline]);
    ctx.strokeRect(bar.x, bar.y, bar.width, bar.height);
    ctx.setLineDash([]);

    const filled = bar.width * barProgress(time);
    if (!filled) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bar.x, bar.y, filled, bar.height);
    ctx.clip();
    ctx.fillStyle = "#fff";
    ctx.fillRect(bar.x, bar.y, filled, bar.height);
    if (look.stripe) drawStripes(filled);
    ctx.restore();
  };

  const drawFall = () => {
    const centerX = width / 2;
    const centerY = height / 2;
    const fall = (
      x: number,
      y: number,
      wide: number,
      tall: number,
      delay: number,
    ) => {
      const gone = fallen(time, delay);
      const left = 1 - gone;
      const dx = x + wide / 2 - centerX;
      const dy = y + tall / 2 - centerY;
      const cos = Math.cos(gone * 1.9) * left;
      const sin = Math.sin(gone * 1.9) * left;
      const size = 0.25 + 0.75 * left;
      ctx.fillRect(
        centerX + dx * cos - dy * sin - (wide * size) / 2,
        centerY + dx * sin + dy * cos - (tall * size) / 2,
        wide * size,
        tall * size,
      );
    };
    const { unit, left, top, bar } = layout;
    for (const { x, y, color, delay } of blocks) {
      ctx.fillStyle = color;
      fall(left + x * unit, top + y * unit, unit, unit, delay);
    }
    const piece = bar.width / BAR_PIECES;
    for (let i = 0; i < BAR_PIECES; i++) {
      ctx.fillStyle = i % 4 > 1 && look.stripe ? look.stripe : "#fff";
      fall(bar.x + i * piece, bar.y, piece, bar.height, delays[i]);
    }

    const glow = ((time - TIMES.pull) / (TIMES.open - TIMES.pull)) ** 2;
    const radius = Math.min(width, height) * 0.3;
    const light = ctx.createRadialGradient(
      centerX,
      centerY,
      0,
      centerX,
      centerY,
      radius,
    );
    light.addColorStop(0, `rgba(255, 255, 255, ${glow})`);
    light.addColorStop(0.12, `rgba(255, 255, 255, ${glow / 2})`);
    light.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = light;
    square(centerX, centerY, radius * 2);
  };

  /** What the wave has not reached yet stays covered. */
  const drawCover = () => {
    // Whole device pixels, so no lines show between blocks.
    const size = Math.max(12, Math.round((logo / 104) * 3 * dpr));
    const columns = Math.ceil(canvas.width / size);
    const rows = Math.ceil(canvas.height / size);
    let covered = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const distance =
          Math.hypot(
            (column + 0.5) * size - canvas.width / 2,
            (row + 0.5) * size - canvas.height / 2,
          ) /
          (logo * dpr);
        const delay = delays[(row * 131 + column * 977) % delays.length];
        if (isOpen(time, distance, delay)) continue;
        covered = true;
        ctx.fillRect(column * size, row * size, size, size);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!covered) return;
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    eachDot((x, y) => square(x, y, DOT_PX));
    ctx.globalCompositeOperation = "source-over";
  };

  const drawWave = () => {
    const seconds = time - TIMES.open;
    const reach = seconds * WAVE_SPEED * logo;
    const thick = spacing * 3 + seconds * 240;
    const fade = Math.exp(-seconds * 0.9);
    eachDot((x, y, i) => {
      const behind = reach - Math.hypot(x - width / 2, y - height / 2);
      if (behind < 0 || behind > thick) return;
      const light = Math.sin((behind / thick) * Math.PI) * fade;
      ctx.globalAlpha = light;
      ctx.fillStyle =
        look.lights[Math.floor(delays[i % delays.length] * look.lights.length)];
      square(x, y, DOT_PX + spacing * 0.3 * light);
    });
    ctx.globalAlpha = 1;
  };

  const isBlinking = () =>
    [TIMES.blink, TIMES.open].some(
      (from) => time >= from && time < from + BLINK_SECONDS,
    );

  const render = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (time >= TIMES.open && !opened) {
      opened = true;
      canvas.style.background = "none"; // from here on it only covers in parts
      onOpen();
    }
    if (isBlinking()) blink();
    else if (opened) {
      drawCover();
      drawWave();
    } else if (time >= TIMES.pull) drawFall();
    else if (time >= TIMES.letters) drawLoading();
  };

  const stop = () => {
    cancelAnimationFrame(handle);
    window.removeEventListener("resize", resize);
  };
  const end = () => {
    stop();
    onEnd();
  };
  const frame = (now: number) => {
    time += Math.min((now - last) / 1000, MAX_STEP);
    last = now;
    if (time >= TIMES.end) return end();
    handle = requestAnimationFrame(frame);
    try {
      render();
    } catch (error) {
      console.warn("Intro disabled:", error);
      end();
    }
  };

  resize();
  window.addEventListener("resize", resize);
  last = performance.now();
  handle = requestAnimationFrame(frame);
  return stop;
}
