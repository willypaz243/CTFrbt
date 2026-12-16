"use client";

import React, {
  createContext,
  useReducer,
  useContext,
  useCallback,
  useRef,
} from "react";
import {
  TerminalAction,
  TerminalContextType,
  TerminalState,
  OutputBlock,
} from "./types";
import {
  answerPrompt,
  clearTerminalPrompt,
  hasActivePrompt,
  parseCommand,
  promptEcho,
} from "./parser";
import { EVENT_ART, HOST_NAME, PLATFORM_NAME } from "@/lib/brand";
import { foldOnCommand, forgetOrigin } from "./entrance";
import { useSession } from "next-auth/react";

const MAX_HISTORY = 30; // Cantidad de comandos a mantener (cada uno genera 2 bloques: eco + salida)

const initialState: TerminalState = {
  history: [
    {
      id: "init-1",
      type: "system",
      content: (
        <div style={{ marginBottom: "15px" }}>
          <div
            style={{
              padding: "20px",
              border: "1px solid var(--border)",
              maxWidth: "fit-content",
              marginBottom: "15px",
            }}
          >
            <pre
              style={{
                fontSize: "clamp(6px, 1.5vw, 12px)",
                color: "var(--fg-dim)",
                lineHeight: 1.5,
                margin: 0,
              }}
            >
              {EVENT_ART}
            </pre>
          </div>
          <div style={{ marginBottom: "20px", maxWidth: "600px" }}>
            <h1
              style={{
                fontSize: "28px",
                fontWeight: 700,
                marginBottom: "16px",
                letterSpacing: "1px",
                color: "var(--fg)",
              }}
            >
              Bienvenido a {PLATFORM_NAME}
            </h1>
            <p
              style={{
                color: "var(--fg-muted)",
                fontSize: "15px",
                lineHeight: 1.7,
                margin: 0,
              }}
            >
              Plataforma Capture The Flag con estética de terminal. Explora los
              retos con comandos, envía flags y sube en la clasificación.
            </p>
          </div>
          <div style={{ color: "var(--fg)", marginTop: "16px" }}>
            Escribe &apos;help&apos; para ver los comandos disponibles.
          </div>
        </div>
      ),
    },
  ],
  cwd: "~",
  inputMode: "command",
  isProcessing: false,
  promptPrefix: "",
};

function terminalReducer(
  state: TerminalState,
  action: TerminalAction,
): TerminalState {
  switch (action.type) {
    case "APPEND_BLOCK": {
      const newHistory = [...state.history, action.payload];
      const maxBlocks = MAX_HISTORY * 2 + 1; // +1 por el welcome

      if (newHistory.length <= maxBlocks) {
        return { ...state, history: newHistory };
      }

      // Mantener últimos MAX_HISTORY * 2 bloques (el welcome se descarta al truncar)
      const trimmed = newHistory.slice(newHistory.length - MAX_HISTORY * 2);
      return { ...state, history: trimmed };
    }
    case "CLEAR_HISTORY":
      return { ...state, history: [] };
    case "SET_CWD":
      return { ...state, cwd: action.payload };
    case "SET_INPUT_MODE":
      return { ...state, inputMode: action.payload };
    case "SET_PROCESSING":
      return { ...state, isProcessing: action.payload };
    case "SET_PROMPT_PREFIX":
      return { ...state, promptPrefix: action.payload };
    default:
      return state;
  }
}

const TerminalContext = createContext<TerminalContextType | undefined>(
  undefined,
);

export function TerminalProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(terminalReducer, initialState);
  // Output IDs are local React keys, not security tokens. Keep the counter
  // across history clears without requiring HTTPS-only browser APIs.
  const nextOutputId = useRef(0);
  const { data: session } = useSession();

  const appendOutput = useCallback(
    (
      content: React.ReactNode | string,
      type: OutputBlock["type"] = "output",
    ) => {
      dispatch({
        type: "APPEND_BLOCK",
        payload: {
          id: `output-${nextOutputId.current++}`,
          type,
          content,
        },
      });
    },
    [],
  );

  const clearHistory = useCallback(() => {
    dispatch({ type: "CLEAR_HISTORY" });
  }, []);

  const executeCommand = useCallback(
    async (cmdInput: string) => {
      const trimmed = cmdInput.trim();
      if (!trimmed) return;

      const ctx = { state, dispatch, appendOutput, clearHistory, session };

      // Navigating while a prompt is open cancels it: the command must not
      // be taken as the answer (it could end up as a new password).
      if (hasActivePrompt()) {
        clearTerminalPrompt(ctx);
        appendOutput("Solicitud cancelada.", "system");
      }

      foldOnCommand();

      // Echo command back to terminal
      appendOutput(
        `${session?.user?.alias || "guest"}@${HOST_NAME}:${state.cwd}$ ${trimmed}`,
        "command",
      );

      dispatch({ type: "SET_PROCESSING", payload: true });

      try {
        await parseCommand(trimmed, ctx);
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : "Command failed";
        appendOutput(`Error: ${msg}`, "error");
      } finally {
        dispatch({ type: "SET_PROCESSING", payload: false });
      }
    },
    [state, appendOutput, clearHistory, session],
  );

  const submitInput = useCallback(
    async (input: string) => {
      forgetOrigin();
      if (!hasActivePrompt()) return executeCommand(input);
      if (!input) return;
      // "system" blocks are not offered by the arrow-key history.
      appendOutput(
        promptEcho(state.promptPrefix, state.inputMode, input),
        "system",
      );
      answerPrompt(input, {
        state,
        dispatch,
        appendOutput,
        clearHistory,
        session,
      });
    },
    [state, appendOutput, clearHistory, session, executeCommand],
  );

  return (
    <TerminalContext.Provider
      value={{
        state,
        dispatch,
        executeCommand,
        submitInput,
        clearHistory,
        appendOutput,
      }}
    >
      {children}
    </TerminalContext.Provider>
  );
}

export function useTerminal() {
  const context = useContext(TerminalContext);
  if (context === undefined) {
    throw new Error("useTerminal must be used within a TerminalProvider");
  }
  return context;
}
