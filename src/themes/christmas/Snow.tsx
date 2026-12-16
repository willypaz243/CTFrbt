"use client";

import { useEffect, useRef } from "react";
import { backdropFrameMs, backdropTick } from "@/lib/backdrop";
import { isAway, watchPresence } from "@/lib/presence";
import {
  advance,
  CHAR_WIDTH,
  createFlakes,
  density,
  LAYER_NAMES,
  LAYERS,
  LINE_HEIGHT,
  NEAR_GROWTH,
  type Flake,
} from "./flakes";
import { COLORS } from "./palette";

const MAX_STEP = 0.1; // seconds; a paused tab must not make the snow jump
const MAX_DPR = 1.5;
const SAMPLE = 60; // frames between quality checks
const SLOW_DRAW_MS = 8;
const SLOW_PACE = 1.65; // times the expected wait between frames
const THROTTLED_MS = 250; // the browser slowed a covered window, not the machine
const MIN_QUALITY = 0.25;

interface Sprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/** Draws one shape once; frames only copy the resulting image. */
function drawSprite(flake: Flake, dpr: number, font: string): Sprite {
  const { fontSize } = LAYERS[flake.layer];
  const lines = flake.shape.split("\n");
  const glow = flake.layer === "far" ? 0 : fontSize;
  const margin = glow || 2;
  const columns = Math.max(...lines.map((line) => line.length));
  const width = columns * fontSize * CHAR_WIDTH + margin * 2;
  const height = lines.length * fontSize * LINE_HEIGHT + margin * 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * dpr);
  canvas.height = Math.ceil(height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.scale(dpr, dpr);
  ctx.font = `${fontSize}px ${font}`;
  ctx.textBaseline = "top";
  ctx.fillStyle = COLORS[flake.color];
  ctx.shadowColor = COLORS[flake.color];
  ctx.shadowBlur = glow * 0.9 * dpr;
  lines.forEach((line, i) =>
    ctx.fillText(line, margin, margin + i * fontSize * LINE_HEIGHT),
  );
  return { canvas, width, height };
}

function startSnow(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const family = getComputedStyle(document.body)
    .getPropertyValue("--font-roboto-mono")
    .trim();
  const font = family ? `${family}, monospace` : "monospace";
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sprites = new Map<string, Sprite>();
  const screen = { width: 1, height: 1 };
  let dpr = 1;
  let quality = 1;
  let handle = 0;
  let last = 0;
  let tick = 0;
  let time = 0;
  let frames = 0;
  let drawMs = 0;
  let pace = 0;

  const resize = () => {
    const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (nextDpr !== dpr) sprites.clear();
    dpr = nextDpr;
    screen.width = Math.max(1, window.innerWidth);
    screen.height = Math.max(1, window.innerHeight);
    canvas.width = Math.round(screen.width * dpr);
    canvas.height = Math.round(screen.height * dpr);
  };
  resize();
  const flakes = createFlakes(screen);

  const spriteFor = (flake: Flake) => {
    const key = `${flake.layer}|${flake.color}|${flake.shape}`;
    let sprite = sprites.get(key);
    if (!sprite) {
      sprite = drawSprite(flake, dpr, font);
      sprites.set(key, sprite);
    }
    return sprite;
  };

  const limitFor = (name: Flake["layer"]) =>
    Math.round(LAYERS[name].count * density(screen) * quality);

  const drawFlake = (flake: Flake) => {
    const sprite = spriteFor(flake);
    const near = flake.layer === "near";
    const x =
      (flake.x + Math.sin(time * flake.swayRate + flake.phase) * flake.sway) *
      screen.width;
    const growth = near
      ? 1 + NEAR_GROWTH * Math.min(1, Math.max(0, flake.y))
      : 1;
    const k = flake.scale * growth * dpr;
    const angle =
      flake.layer === "far"
        ? 0
        : near
          ? Math.sin(flake.angle) * 0.45
          : flake.angle;
    const cos = Math.cos(angle) * k;
    const sin = Math.sin(angle) * k;
    ctx.globalAlpha = flake.alpha;
    ctx.setTransform(
      cos,
      sin,
      -sin,
      cos,
      x * dpr,
      flake.y * screen.height * dpr,
    );
    ctx.drawImage(
      sprite.canvas,
      -sprite.width / 2,
      -sprite.height / 2,
      sprite.width,
      sprite.height,
    );
  };

  const clear = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const render = () => {
    clear();
    for (const name of LAYER_NAMES) {
      for (const flake of flakes[name]) {
        if (!flake.retired && flake.wait <= 0) drawFlake(flake);
      }
    }
  };

  // Reduced motion: one still frame, with a limited number of small flakes.
  const renderStill = () => {
    clear();
    for (const name of ["far", "middle"] as const) {
      flakes[name].slice(0, limitFor(name)).forEach((flake, i) => {
        drawFlake({ ...flake, x: (i * 0.618) % 1, y: (i * 0.381) % 1 });
      });
    }
  };

  // Slow machine: fewer flakes. It never goes back up, to avoid oscillating.
  const checkQuality = () => {
    if (drawMs / frames > SLOW_DRAW_MS || pace / frames > SLOW_PACE) {
      quality = Math.max(MIN_QUALITY, quality * 0.7);
    }
    frames = drawMs = pace = 0;
  };

  const frame = (now: number) => {
    handle = requestAnimationFrame(frame);
    if (backdropTick(now) === tick) return;
    tick = backdropTick(now);
    const gap = now - last;
    last = now;
    try {
      const began = performance.now();
      const seconds = Math.min(gap / 1000, MAX_STEP);
      time += seconds;
      for (const name of LAYER_NAMES) {
        advance(flakes[name], limitFor(name), seconds, time, screen);
      }
      render();
      if (gap < THROTTLED_MS) {
        frames += 1;
        drawMs += performance.now() - began;
        pace += gap / backdropFrameMs();
      }
      if (frames >= SAMPLE) checkQuality();
    } catch (error) {
      fail(error);
    }
  };

  const stop = () => {
    cancelAnimationFrame(handle);
    handle = 0;
  };

  const update = () => {
    stop();
    if (motion.matches || isAway()) {
      try {
        if (motion.matches) renderStill();
        else render();
      } catch (error) {
        fail(error);
      }
    } else {
      frames = drawMs = pace = 0;
      last = performance.now();
      handle = requestAnimationFrame(frame);
    }
  };

  const onResize = () => {
    resize();
    if (!handle) update();
  };

  const dispose = () => {
    stop();
    window.removeEventListener("resize", onResize);
    unwatch();
    motion.removeEventListener("change", update);
    sprites.clear();
  };

  // Errors inside an animation frame never reach a React boundary.
  const fail = (error: unknown) => {
    dispose();
    canvas.style.display = "none";
    console.warn("Snow disabled:", error);
  };

  window.addEventListener("resize", onResize);
  const unwatch = watchPresence(update);
  motion.addEventListener("change", update);
  update();
  return dispose;
}

/** ASCII snowfall, over the background and under the terminal window. */
export default function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (ref.current) return startSnow(ref.current);
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        zIndex: 1,
        pointerEvents: "none",
        animation: "none",
      }}
    />
  );
}
