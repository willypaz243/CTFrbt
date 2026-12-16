"use client";

import { useEffect, useRef } from "react";
import { useWindowOpen } from "@/components/Intro";
import { isAway, watchPresence } from "@/lib/presence";
import { buildGarland } from "./garland-shape";
import { drawSymbols, symbolFont } from "@/lib/logo/symbols";
import "./garland-room.css";
import styles from "./Garland.module.css";

const TURN_MS = 1400; // a color turns off, then the next one
const ALL_ON = -1;
const MAX_DPR = 1.5;

// One row of the symbol sheet each: cable, a bulb that is off, and each color.
const CABLE = ["#0f4d26", "#175f32", "#1f7a40", "#299650", "#37b363"];
const BULBS = [
  ["#6b0d18", "#a81626", "#de2438", "#ff3b4e", "#ff7482"],
  ["#6b4d08", "#a87a12", "#e0a92a", "#ffc62e", "#ffdf7a"],
  ["#0b5a3a", "#0f8f5c", "#18c483", "#25e59a", "#7dffcb"],
  ["#12357a", "#1d55bd", "#3281ee", "#3f95ff", "#86bdff"],
];
const OFF = ["#1b1b1e", "#26262b", "#34343a", "#46464e", "#5f5f69"];
const MATERIALS = [CABLE, OFF, ...BULBS].map((tones) => ({ tones }));

function start(strips: HTMLCanvasElement[]): () => void {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let turn = ALL_ON;
  let timer: ReturnType<typeof setInterval> | undefined;
  let paint = () => {};

  const resize = () => {
    const box = document
      .querySelector(".terminal-window")
      ?.getBoundingClientRect();
    if (!box) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const small = window.innerWidth <= 768;
    const cell = Math.round((small ? 5 : 6) * dpr);
    const size = cell / dpr;
    const shape = buildGarland(box, size);
    const sheet = drawSymbols(MATERIALS, cell, symbolFont());
    const { innerWidth: W, innerHeight: H } = window;
    const band = Math.ceil(40 / size) * size;
    const middle = Math.floor((H - band * 2) / size) * size;
    const places = [
      [0, 0, W, band],
      [0, band, band, middle],
      [Math.floor((W - band) / size) * size, band, band + size, middle],
      [0, band + middle, W, H - band - middle],
    ];
    const parts = places.map(([x, y, w, h], i) => {
      const canvas = strips[i];
      canvas.width = Math.ceil(w * dpr);
      canvas.height = Math.ceil(h * dpr);
      Object.assign(canvas.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${canvas.width / dpr}px`,
        height: `${canvas.height / dpr}px`,
      });
      const inside = (px: number, py: number, margin = 0) =>
        px >= x - margin &&
        px < x + w + margin &&
        py >= y - margin &&
        py < y + h + margin;
      return {
        ctx: canvas.getContext("2d"),
        x,
        y,
        cells: shape.cells.filter((c) => inside(c.x * size, c.y * size)),
        bulbs: shape.bulbs.filter((b) => inside(b.x, b.y, 15)),
      };
    });

    paint = () => {
      for (const { ctx, x, y, cells, bulbs } of parts) {
        if (!ctx) continue;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        for (const bulb of bulbs) {
          if (bulb.color === turn) continue;
          const bx = (bulb.x - x) * dpr;
          const by = (bulb.y - y) * dpr;
          const r = 13 * dpr;
          const glow = ctx.createRadialGradient(bx, by, 0, bx, by, r);
          glow.addColorStop(0, `${BULBS[bulb.color][2]}6b`);
          glow.addColorStop(1, `${BULBS[bulb.color][2]}00`);
          ctx.fillStyle = glow;
          ctx.fillRect(bx - r, by - r, r * 2, r * 2);
        }
        for (const { x: cx, y: cy, part, level } of cells) {
          const dx = Math.round((cx * size - x) * dpr);
          const dy = Math.round((cy * size - y) * dpr);
          const row = part === 0 ? 0 : part - 1 === turn ? 1 : part + 1;
          ctx.drawImage(
            sheet,
            level * cell,
            row * cell,
            cell,
            cell,
            dx,
            dy,
            cell,
            cell,
          );
        }
      }
    };
    paint();
  };

  const update = () => {
    clearInterval(timer);
    turn = ALL_ON;
    paint();
    if (motion.matches || isAway()) return;
    timer = setInterval(() => {
      turn = (turn + 1) % BULBS.length;
      paint();
    }, TURN_MS);
  };

  const unwatch = watchPresence(update);
  resize();
  update();
  window.addEventListener("resize", resize);
  motion.addEventListener("change", update);
  return () => {
    clearInterval(timer);
    unwatch();
    window.removeEventListener("resize", resize);
    motion.removeEventListener("change", update);
  };
}

/** A string of lights around the window, made of the symbols of the logo. */
export default function Garland() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useWindowOpen();

  useEffect(() => {
    if (!shown || !ref.current) return;
    return start([...ref.current.querySelectorAll("canvas")]);
  }, [shown]);

  if (!shown) return null;
  return (
    <div ref={ref} className={styles.garland} aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <canvas key={i} />
      ))}
    </div>
  );
}
