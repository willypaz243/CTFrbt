"use client";

import { useEffect, useRef } from "react";
import { onCelebrate } from "@/lib/celebration";
import { BURST_S, createBurst, drawPiece, pieceAt } from "./burst";

const MAX_DPR = 1.5;
const FLASH_S = 0.4;

/** Throws the pieces from the middle of the screen; returns how to stop. */
function explode(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const { innerWidth: width, innerHeight: height } = window;
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const images = new Map<string, HTMLCanvasElement>();
  const pieces = createBurst(width <= 768 ? 0.6 : 1).map((piece) => {
    const key = `${piece.drawing}${piece.tint}`;
    const image = images.get(key) ?? drawPiece(piece.drawing, piece.tint, dpr);
    images.set(key, image);
    return { piece, image };
  });
  const start = performance.now();
  let handle = 0;

  const clear = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  const frame = (now: number) => {
    const time = Math.max(0, now - start) / 1000;
    clear();
    if (time >= BURST_S) {
      canvas.width = 0; // gives the memory back until the next one
      return;
    }
    handle = requestAnimationFrame(frame);
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    if (time < FLASH_S) {
      const reach = (120 + 500 * (time / FLASH_S)) * dpr;
      const flash = ctx.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        reach,
      );
      flash.addColorStop(0, "#fff3c8");
      flash.addColorStop(0.35, "#ffc62e66");
      flash.addColorStop(1, "#ffc62e00");
      ctx.globalAlpha = 0.6 * (1 - time / FLASH_S);
      ctx.fillStyle = flash;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    for (const { piece, image } of pieces) {
      const { x, y, angle, alpha } = pieceAt(piece, time);
      if (!alpha) continue;
      ctx.setTransform(1, 0, 0, 1, centerX + x * dpr, centerY + y * dpr);
      ctx.rotate(angle);
      ctx.scale(piece.scale, piece.scale);
      ctx.globalAlpha = alpha;
      ctx.drawImage(image, -image.width / 2, -image.height / 2);
    }
  };
  handle = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(handle);
    clear();
  };
}

/** Lights and Christmas things that jump out when a flag is accepted. */
export default function Burst() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let stop = () => {};
    const unlisten = onCelebrate(() => {
      stop();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      if (ref.current) stop = explode(ref.current);
    });
    return () => {
      unlisten();
      stop();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      width={0}
      height={0}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        zIndex: 9001, // just over the message
        pointerEvents: "none",
        animation: "none",
      }}
    />
  );
}
