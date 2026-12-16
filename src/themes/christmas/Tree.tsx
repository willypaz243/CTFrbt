"use client";

import { useEffect, useRef } from "react";
import { useWindowOpen } from "@/components/Intro";
import {
  BASE_MATERIALS,
  clearGrid,
  createGrid,
  drawPoints,
} from "@/lib/logo/scene";
import { drawSymbols, paintGrid, symbolFont } from "@/lib/logo/symbols";
import { isAway, watchPresence } from "@/lib/presence";
import { drawPiece } from "./burst";
import { TREE_MATERIALS, TREE_READY, christmasTree } from "./tree";
import { createFall } from "./tree-snow";

const COLUMNS = 46;
const ROWS = 58;
const CELL = 7; // px
const FRAME_MS = 50;
const MAX_DPR = 1.5;
const MAX_STEP = 0.12; // seconds; a paused tab must not make it jump
const SPEED = 0.45; // radians per second
const SHAKE = [0, -2.6, 2.4, -2, 1.6, -1.1, 0.7, -0.3, 0]; // degrees
const SHAKE_MS = 650;

function dropSnow(tree: HTMLCanvasElement, dpr: number): void {
  for (const { from, to, scale, spin, delay, duration } of createFall()) {
    const flake = drawPiece("flake", 0, dpr);
    const size = flake.width / dpr;
    const at = ({ x, y }: { x: number; y: number }, angle: number) =>
      `translate(${x * tree.clientWidth - size / 2}px, ${y * tree.clientHeight - size / 2}px) rotate(${angle}deg) scale(${scale})`;
    flake.setAttribute("aria-hidden", "true");
    flake.style.cssText = `position:absolute;inset:0 auto auto 0;width:${size}px;pointer-events:none`;
    tree.after(flake);
    const fall = flake.animate(
      [
        { transform: at(from, 0), opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { opacity: 1, offset: 0.75 },
        { transform: at(to, spin), opacity: 0 },
      ],
      { duration, delay, easing: "ease-in", fill: "both" },
    );
    fall.onfinish = () => flake.remove();
  }
}

function start(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const cell = Math.round((window.innerWidth <= 768 ? 5 : CELL) * dpr);
  canvas.width = COLUMNS * cell;
  canvas.height = ROWS * cell;
  canvas.style.width = `${canvas.width / dpr}px`;
  canvas.style.height = `${canvas.height / dpr}px`;

  const materials = [...BASE_MATERIALS, ...TREE_MATERIALS];
  const sheet = drawSymbols(materials, cell, symbolFont());
  const grid = createGrid(COLUMNS, ROWS, ROWS * 0.82);
  const painted = new Uint8Array(grid.cells.length);
  const tree = christmasTree();
  let time = 0;
  let last = 0;
  let handle = 0;

  const render = () => {
    clearGrid(grid);
    const pose = { turnX: 0.16, turnY: time * SPEED, float: 0.02 };
    drawPoints(grid, tree.data, tree.at(time), pose, 0, materials, false);
    paintGrid(ctx, sheet, grid, painted, cell);
  };

  const frame = (now: number) => {
    handle = requestAnimationFrame(frame);
    if (now - last < FRAME_MS) return;
    time += Math.min((now - last) / 1000, MAX_STEP);
    last = now;
    render();
  };

  const update = () => {
    cancelAnimationFrame(handle);
    if (motion.matches) {
      time = TREE_READY;
      render();
    } else if (!isAway()) {
      last = performance.now();
      handle = requestAnimationFrame(frame);
    }
  };

  // One shake at a time; the snow needs the whole tree.
  const shake = () => {
    if (motion.matches || canvas.getAnimations().length > 0) return;
    canvas.animate(
      SHAKE.map((angle) => ({ transform: `rotate(${angle}deg)` })),
      SHAKE_MS,
    );
    if (time >= TREE_READY) dropSnow(canvas, dpr);
  };

  canvas.addEventListener("click", shake);
  const unwatch = watchPresence(update);
  motion.addEventListener("change", update);
  update();
  return () => {
    cancelAnimationFrame(handle);
    canvas.removeEventListener("click", shake);
    unwatch();
    motion.removeEventListener("change", update);
  };
}

/** A tree that turns, made of the same symbols as the logo. Touched, it shakes. */
export default function Tree() {
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useWindowOpen(); // it grows once someone can see it

  useEffect(() => {
    if (shown && ref.current) return start(ref.current);
  }, [shown]);

  return (
    <div style={{ position: "relative" }}>
      <canvas
        ref={ref}
        aria-hidden="true"
        style={{
          display: "block",
          animation: "none",
          cursor: "pointer",
          transformOrigin: "50% 95%",
          touchAction: "manipulation",
        }}
      />
    </div>
  );
}
