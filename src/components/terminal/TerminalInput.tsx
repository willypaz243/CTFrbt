"use client";

import React, { useState, useEffect, useRef } from "react";
import { HOST_NAME } from "@/lib/brand";
import { useTerminal } from "@/lib/terminal/TerminalContext";
import { useSession } from "next-auth/react";
import { useIntroPhase } from "../Intro";

export default function TerminalInput() {
  const { state, submitInput, appendOutput } = useTerminal();
  const { data: session } = useSession();
  const [input, setInput] = useState("");
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Text typed for one prompt must not carry over to the next, nor stay
  // readable when a password prompt is cancelled.
  useEffect(() => {
    setInput("");
  }, [state.inputMode, state.promptPrefix]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-focus logic
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // Do not steal focus if the user clicked on an interactive element
      if (target.closest("input, textarea, button, a")) return;

      // Small delay to allow text selection if user is dragging
      setTimeout(() => {
        if (!window.getSelection()?.toString()) {
          inputRef.current?.focus({ preventScroll: true });
        }
      }, 50);
    };

    document.addEventListener("click", handleGlobalClick);
    inputRef.current?.focus({ preventScroll: true });

    return () => document.removeEventListener("click", handleGlobalClick);
  }, []);

  // The entry hides the window, and nothing hidden can have the focus.
  const introPhase = useIntroPhase();
  useEffect(() => {
    if (introPhase === "opening")
      inputRef.current?.focus({ preventScroll: true });
  }, [introPhase]);

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (state.isProcessing) return;
      const cmd = input;
      setInput("");
      setHistoryIndex(-1);
      await submitInput(cmd);
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (state.isProcessing || state.inputMode !== "command") return;
      try {
        const { completeLine } = await import("@/lib/terminal/commands");
        const result = await completeLine(input, state.cwd);
        // Ignored if the line changed while the names were loading.
        if (inputRef.current?.value !== input) return;
        setInput(result.input);
        if (result.options.length > 0)
          appendOutput(result.options.join("   "), "system");
      } catch {
        /* No names to complete with: leave the line as it is. */
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      // ArrowUp history logic here - naive implementation:
      // just extract the previous commands from history array
      const cmdHistory = state.history.filter((b) => b.type === "command");
      if (cmdHistory.length > 0) {
        const nextIndex = historyIndex + 1;
        if (nextIndex < cmdHistory.length) {
          setHistoryIndex(nextIndex);
          // Commands format is: "user@host:cwd$ command"
          // We need to extract just the command.
          const raw = cmdHistory[cmdHistory.length - 1 - nextIndex]
            .content as string;
          const extracted = raw.split("$ ").slice(1).join("$ ");
          setInput(extracted);
        }
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIndex > 0) {
        const cmdHistory = state.history.filter((b) => b.type === "command");
        const nextIndex = historyIndex - 1;
        setHistoryIndex(nextIndex);
        const raw = cmdHistory[cmdHistory.length - 1 - nextIndex]
          .content as string;
        const extracted = raw.split("$ ").slice(1).join("$ ");
        setInput(extracted);
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setInput("");
      }
    }
  };

  const isPassword = state.inputMode === "password";
  const userPrefix =
    state.promptPrefix ||
    `${session?.user?.alias || "guest"}@${HOST_NAME}:${state.cwd}$ `;

  return (
    <div
      className="terminal-prompt-line"
      style={{
        display: "flex",
        gap: "10px",
        marginTop: "10px",
        alignItems: "center",
      }}
    >
      <span
        className="prompt-prefix"
        style={{ color: "var(--fg)", whiteSpace: "nowrap" }}
      >
        {userPrefix}
      </span>
      <input
        ref={inputRef}
        type={isPassword ? "password" : "text"}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={handleKeyDown}
        // Not disabled: that would drop the focus after every command.
        readOnly={state.isProcessing}
        autoComplete="off"
        spellCheck="false"
        style={{
          flex: 1,
          minWidth: 0, // or a phone gets a horizontal bar
          background: "transparent",
          border: "none",
          color: "var(--fg)",
          fontFamily: "var(--font-mono)",
          fontSize: "1rem",
          outline: "none",
        }}
      />
    </div>
  );
}
