"use client";

import { useEffect, useRef } from "react";
import { backdropTick } from "@/lib/backdrop";
import { isAway, watchPresence } from "@/lib/presence";
import { STRIDE, letterPoints } from "@/lib/logo/points";
import {
  BASE_MATERIALS,
  clamp,
  clearGrid,
  createGrid,
  drawPoints,
  restingPose,
  type Decoration,
} from "@/lib/logo/scene";
import { drawSymbols, paintGrid, symbolFont } from "@/lib/logo/symbols";
import type { ThemeName } from "@/themes";
import { loadDecoration } from "@/themes/logo";

const WEBSITE = "https://www.scesi.org";
const MAX_DPR = 1.5;
const MAX_STEP = 0.12; // seconds; a paused tab must not make it jump
const COLUMNS = 104; // cells per logo width
const MIN_CELL = 5; // px
const STILL_TIME = 8; // the moment shown with reduced motion
const DRAG_PX = 6; // less than this is a click
const HOVER_TONES = ["#5e0000", "#8f0000", "#c00000", "#e60000", "#ff2020"];

function startLogo(
  canvas: HTMLCanvasElement,
  theme: ThemeName | null,
): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const font = symbolFont();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const letters = letterPoints();
  let decoration: Decoration | null = null;
  let materials = BASE_MATERIALS;
  let grid = createGrid(1, 1, 1);
  let painted = new Uint8Array(1);
  let cell = 1; // device px
  let symbols: HTMLCanvasElement;
  let hovered = false;
  let handle = 0;
  let last = 0;
  let tick = 0;
  let time = 0;
  let disposed = false;

  // Turned by hand; on release it goes back by itself.
  const hand = { x: 0, y: 0, speed: 0 };
  let grab: { x: number; y: number; moved: number } | null = null;
  // The tip of the hat arrives late to each turn.
  const tip = { turn: 0, swing: 0, speed: 0 };

  const loadSymbols = () => {
    const [letter, ...rest] = materials;
    const tones = hovered ? HOVER_TONES : letter.tones;
    symbols = drawSymbols([{ ...letter, tones }, ...rest], cell, font);
    painted.fill(255); // repaint everything
  };

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const { innerWidth, innerHeight } = window;
    const size = Math.max(1, Math.min(innerWidth * 0.62, innerHeight * 1.12));
    cell = Math.round(Math.max(MIN_CELL, size / COLUMNS) * dpr);
    const columns = Math.ceil((Math.min(innerWidth, size * 1.4) * dpr) / cell);
    const rows = Math.ceil((Math.min(innerHeight, size * 0.95) * dpr) / cell);
    grid = createGrid(columns, rows, (size * dpr) / cell);
    painted = new Uint8Array(columns * rows);
    canvas.width = columns * cell;
    canvas.height = rows * cell;
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;
    loadSymbols();
  };

  const moveHat = (turn: number, seconds: number) => {
    const speed = seconds ? clamp((turn - tip.turn) / seconds, -4, 4) : 0;
    const step = Math.min(seconds, 0.05);
    tip.turn = turn;
    tip.speed += ((-speed * 0.32 - tip.swing) * 26 - tip.speed * 3.2) * step;
    tip.swing += tip.speed * step;
  };

  const paint = () => paintGrid(ctx, symbols, grid, painted, cell);

  const render = (seconds: number) => {
    if (!grab) {
      hand.x += hand.speed;
      hand.speed *= 0.93;
      const back = Math.exp(-seconds * 0.9);
      hand.x = Math.atan2(Math.sin(hand.x), Math.cos(hand.x)) * back;
      hand.y *= back;
    }
    const pose = restingPose(time);
    pose.turnY += hand.x;
    pose.turnX += hand.y;
    moveHat(pose.turnY, seconds);
    clearGrid(grid);
    const snowy = decoration?.snowy ?? false;
    const draw = (data: Float32Array, count: number) =>
      drawPoints(grid, data, count, pose, time, materials, snowy);
    draw(letters, letters.length / STRIDE);
    if (decoration) {
      const { data, count } = decoration.points(time, tip.swing);
      draw(data, count);
    }
    paint();
  };

  const frame = (now: number) => {
    handle = requestAnimationFrame(frame);
    // While it is being turned it answers at once.
    if (!grab && backdropTick(now) === tick) return;
    tick = backdropTick(now);
    const gap = now - last;
    last = now;
    const seconds = Math.min(gap / 1000, MAX_STEP);
    time += seconds;
    try {
      render(seconds);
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
    if (motion.matches) {
      time = STILL_TIME;
      render(0);
    } else if (isAway()) {
      render(0);
    } else {
      last = performance.now();
      handle = requestAnimationFrame(frame);
    }
  };

  const onResize = () => {
    resize();
    if (!handle) update();
  };

  /** Over the figure itself, not over the empty space around it. */
  const isOver = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const column = Math.floor(
      ((event.clientX - box.left) / box.width) * grid.columns,
    );
    const row = Math.floor(
      ((event.clientY - box.top) / box.height) * grid.rows,
    );
    for (let y = row - 1; y <= row + 1; y++) {
      for (let x = column - 1; x <= column + 1; x++) {
        if (x < 0 || x >= grid.columns) continue;
        if (grid.cells[y * grid.columns + x]) return true;
      }
    }
    return false;
  };

  const setHovered = (value: boolean) => {
    if (value === hovered) return;
    hovered = value;
    canvas.style.cursor = value ? "pointer" : "";
    loadSymbols();
    if (!handle) paint();
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || !isOver(event)) return;
    grab = { x: event.clientX, y: event.clientY, moved: 0 };
    canvas.setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (!grab) {
      setHovered(event.pointerType === "mouse" && isOver(event));
      return;
    }
    const dx = event.clientX - grab.x;
    const dy = event.clientY - grab.y;
    grab = {
      x: event.clientX,
      y: event.clientY,
      moved: grab.moved + Math.abs(dx) + Math.abs(dy),
    };
    if (motion.matches || grab.moved < DRAG_PX) return;
    hand.speed = dx * 0.008;
    hand.x += hand.speed;
    hand.y = clamp(hand.y + dy * 0.006, -0.9, 0.9);
  };
  const onUp = () => {
    const clicked = grab && grab.moved < DRAG_PX;
    grab = null;
    if (clicked) window.open(WEBSITE, "_blank", "noopener,noreferrer");
  };
  const onCancel = () => {
    grab = null;
  };
  const onLeave = () => setHovered(false);

  const dispose = () => {
    disposed = true;
    stop();
    window.removeEventListener("resize", onResize);
    unwatch();
    motion.removeEventListener("change", update);
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onCancel);
    canvas.removeEventListener("pointerleave", onLeave);
  };

  // It is decoration: if it fails it disappears and the platform keeps working.
  const fail = (error: unknown) => {
    dispose();
    canvas.style.display = "none";
    console.warn("Logo disabled:", error);
  };

  const unwatch = watchPresence(update);
  try {
    resize();
    update();
  } catch (error) {
    fail(error);
    return dispose;
  }
  window.addEventListener("resize", onResize);
  motion.addEventListener("change", update);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("pointerleave", onLeave);

  if (theme) {
    loadDecoration(theme)
      .then((loaded) => {
        if (disposed) return;
        decoration = loaded;
        materials = [...BASE_MATERIALS, ...loaded.materials];
        loadSymbols();
        if (!handle) update();
      })
      .catch((error) => console.warn("Logo without theme:", error));
  }
  return dispose;
}

/** SCESI in 3D made of symbols, behind the window. A click opens its website. */
export default function ScesiLogo({ theme }: { theme: ThemeName | null }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (ref.current) return startLogo(ref.current, theme);
  }, [theme]);

  return (
    <div
      className="dot-grid"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
      }}
    >
      <canvas
        ref={ref}
        role="img"
        aria-label="Logo de SCESI"
        style={{ touchAction: "none", animation: "none" }}
      />
    </div>
  );
}
