"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useTerminal } from "@/lib/terminal/TerminalContext";
import { findViewAnchor } from "@/lib/terminal/viewport";
import TerminalInput from "./TerminalInput";
import NotificationPortal from "../ui/NotificationPortal";

const PADDING = 20;

export default function TerminalOutput() {
  const { state } = useTerminal();
  const { history, isProcessing } = state;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const lastTarget = useRef<string | null>(null);

  const anchorId = findViewAnchor(history);
  const lastBlock = history[history.length - 1];
  // A command that has not printed yet: hold the position until we know
  // whether it opens a view or prints ordinary output.
  const pending = isProcessing && lastBlock?.type === "command";
  const target = anchorId ? `top:${anchorId}` : `end:${lastBlock?.id ?? ""}`;

  // Only what the last command shows keeps the flickering glow: in a long
  // history, animating every old line takes most of the processor.
  const currentFrom = anchorId
    ? history.findIndex((block) => block.id === anchorId)
    : history.findLastIndex((block) => block.type === "command");

  // Leaves just enough room below a short view for it to reach the top. As
  // the view loads and grows the spacer shrinks, so the position is stable.
  const updateSpacer = useCallback(() => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    const spacer = spacerRef.current;
    if (!scroller || !content || !spacer) return;
    const anchor = anchorRef.current;
    const used = anchor
      ? content.getBoundingClientRect().bottom -
        anchor.getBoundingClientRect().top
      : Infinity;
    const room = scroller.clientHeight - PADDING * 2 - used;
    spacer.style.height = `${Math.max(0, room)}px`;
  }, []);

  useLayoutEffect(() => {
    if (pending || lastTarget.current === target) return;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    updateSpacer();
    const anchor = anchorRef.current;
    const top = anchor
      ? scroller.scrollTop +
        anchor.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top -
        PADDING
      : scroller.scrollHeight;
    const jump =
      lastTarget.current === null ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({ top, behavior: jump ? "auto" : "smooth" });
    lastTarget.current = target;
  }, [pending, target, updateSpacer]);

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (anchorRef.current) updateSpacer();
    });
    if (scrollerRef.current) observer.observe(scrollerRef.current);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [updateSpacer]);

  return (
    <>
      <NotificationPortal />
      <div
        ref={scrollerRef}
        style={{ padding: PADDING, height: "100%", overflowY: "auto" }}
      >
        <div ref={contentRef}>
          {history.map((block, i) => (
            <div
              key={block.id}
              className={i < currentFrom ? "past-output" : undefined}
              ref={block.id === anchorId ? anchorRef : undefined}
              style={{
                marginBottom: block.type === "command" ? "5px" : "15px",
                color:
                  block.type === "error" ? "var(--neon-amber)" : "var(--fg)",
              }}
            >
              {block.content}
            </div>
          ))}
          <TerminalInput />
        </div>
        <div ref={spacerRef} aria-hidden="true" />
      </div>
    </>
  );
}
