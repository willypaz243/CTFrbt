"use client";

import ExpiryCountdown from "@/components/ExpiryCountdown";
import FlagHelpTooltip from "@/components/ui/FlagHelpTooltip";
import { useSortableTable } from "@/hooks/useSortableTable";
import type { ChallengeFileInfo, FileVisibility } from "@/lib/uploads";
import type { FormEvent } from "react";
import { Fragment, useEffect, useMemo, useState } from "react";

export interface ChallengeContainerConfig {
  dockerfile: string;
  flagContent: string | null;
  ttlMinutes: number | null;
  buildState: "QUEUED" | "BUILDING" | "READY" | "FAILED" | string;
  buildId: string | null;
  imageDigest: string | null;
  buildLog: string | null;
  pendingState: string | null;
  pendingDigest: string | null;
  pendingLog: string | null;
  testState: string | null;
  testAccessUrl: string | null;
  testExpiresAt: string | null;
}

export interface Challenge {
  id: string;
  title: string;
  category: string;
  points: number;
  difficulty: string;
  isActive: boolean;
  isLocked: boolean;
  dynamicFlags: boolean;
  multipleFlags?: boolean;
  containerConfig?: ChallengeContainerConfig | null;
  files?: ChallengeFileInfo[];
  _count: { submissions: number };
}

export interface ChallengeHint {
  content: string;
  cost: number;
}

export interface ChallengeForm {
  title: string;
  description: string;
  points: number;
  flag: string;
  category: string;
  difficulty: string;
  link: string;
  hints: ChallengeHint[];
  mode: "static" | "dynamic";
  dockerfile: string;
  dynamicFlags: boolean;
}

export interface BuildStatus {
  state: "QUEUED" | "BUILDING" | "READY" | "FAILED" | string;
  log: string | null;
}

interface ChallengesManagementProps {
  challenges: Challenge[];
  showForm: boolean;
  form: ChallengeForm;
  formFiles: File[];
  creating: boolean;
  buildStatus: BuildStatus | null;
  categoryOptions: string[];
  uploadingId: string | null;
  testBusyId: string | null;
  rebuildBusyId: string | null;
  ttlBusyId: string | null;
  onToggleForm: () => void;
  onFormChange: (form: ChallengeForm) => void;
  onFormFilesChange: (files: File[]) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onToggleChallenge: (id: string, isActive: boolean) => void;
  onDeleteChallenge: (id: string, title: string) => void;
  onUploadFiles: (
    challengeId: string,
    files: File[],
    purpose: FileVisibility,
  ) => void;
  onDeleteFile: (challengeId: string, fileId: string) => void;
  onStartTest: (challengeId: string) => void;
  onStopTest: (challengeId: string) => void;
  onRebuild: (
    challengeId: string,
    dockerfile: string,
  ) => Promise<string | null>;
  onSaveTtl: (
    challengeId: string,
    ttlMinutes: number | null,
  ) => Promise<string | null>;
  onToggleDynamicFlags: (
    challengeId: string,
    dynamicFlags: boolean,
  ) => Promise<void>;
  dynamicFlagsBusyId: string | null;
  flagContentBusyId: string | null;
  onSaveFlagContent: (
    challengeId: string,
    flagContent: string | null,
  ) => Promise<string | null>;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Files of one visibility that belong to a challenge row. */
function filesFor(
  challenge: Challenge,
  visibility: FileVisibility,
): ChallengeFileInfo[] {
  return (challenge.files ?? []).filter(
    (file) => file.visibility === visibility,
  );
}

/**
 * Expandable panel section: lists the files of one visibility and lets the
 * admin upload (with that `purpose`) or remove them.
 */
function ChallengeFilesPanel({
  challenge,
  files,
  purpose,
  title,
  hint,
  uploading,
  onUploadFiles,
  onDeleteFile,
}: {
  challenge: Challenge;
  files: ChallengeFileInfo[];
  purpose: FileVisibility;
  title: string;
  hint: string;
  uploading: boolean;
  onUploadFiles: (
    challengeId: string,
    files: File[],
    purpose: FileVisibility,
  ) => void;
  onDeleteFile: (challengeId: string, fileId: string) => void;
}) {
  return (
    <div style={{ padding: "10px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "6px",
        }}
      >
        <span style={{ fontSize: "12px", fontWeight: 600 }}>{title}</span>
        <label
          className="btn"
          style={{
            fontSize: "11px",
            padding: "4px 8px",
            cursor: uploading ? "default" : "pointer",
            margin: 0,
          }}
        >
          {uploading ? "Uploading..." : "Upload files"}
          <input
            type="file"
            multiple
            hidden
            disabled={uploading}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              if (picked.length > 0)
                onUploadFiles(challenge.id, picked, purpose);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <div
        style={{
          fontSize: "11px",
          color: "var(--fg-dim)",
          marginBottom: "8px",
        }}
      >
        {hint}
      </div>
      {files.length === 0 ? (
        <span style={{ fontSize: "12px", color: "var(--fg-dim)" }}>
          No files uploaded yet.
        </span>
      ) : (
        files.map((file) => (
          <div
            key={file.id}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              marginBottom: "4px",
              fontSize: "12px",
            }}
          >
            <span style={{ fontFamily: "var(--font-mono)" }} title={file.name}>
              {file.storedName}
            </span>
            <span style={{ color: "var(--fg-dim)" }}>
              {formatSize(file.size)}
            </span>
            <button
              type="button"
              className="btn"
              style={{
                fontSize: "11px",
                padding: "2px 6px",
                marginLeft: "auto",
              }}
              onClick={() => onDeleteFile(challenge.id, file.id)}
            >
              Remove
            </button>
          </div>
        ))
      )}
    </div>
  );
}

/**
 * Dockerfile editor for a dynamic challenge: save a modified Dockerfile to
 * kick a rolling rebuild — the active image keeps serving until the new
 * build is READY.
 */
function DockerfilePanel({
  challenge,
  busy,
  ttlBusy,
  flagContentBusy,
  onRebuild,
  onSaveTtl,
  onSaveFlagContent,
}: {
  challenge: Challenge;
  busy: boolean;
  ttlBusy: boolean;
  flagContentBusy: boolean;
  onRebuild: (
    challengeId: string,
    dockerfile: string,
  ) => Promise<string | null>;
  onSaveTtl: (
    challengeId: string,
    ttlMinutes: number | null,
  ) => Promise<string | null>;
  onSaveFlagContent: (
    challengeId: string,
    flagContent: string | null,
  ) => Promise<string | null>;
}) {
  const config = challenge.containerConfig!;
  const [draft, setDraft] = useState(config.dockerfile);
  const [contentDraft, setContentDraft] = useState(config.flagContent ?? "");
  const [ttlDraft, setTtlDraft] = useState(
    config.ttlMinutes == null ? "" : String(config.ttlMinutes),
  );
  const [buildMessage, setBuildMessage] = useState("");
  const [buildError, setBuildError] = useState(false);
  const [ttlMessage, setTtlMessage] = useState("");
  const [ttlError, setTtlError] = useState(false);
  const [contentMessage, setContentMessage] = useState("");
  const [contentError, setContentError] = useState(false);
  const rebuilding = config.pendingState === "BUILDING";
  const initialBuildRunning =
    config.buildState === "QUEUED" || config.buildState === "BUILDING";
  const failedLog =
    config.pendingState === "FAILED"
      ? config.pendingLog
      : config.buildState === "FAILED"
        ? config.buildLog
        : null;
  return (
    <div style={{ marginBottom: "10px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          marginBottom: "6px",
        }}
      >
        <span style={{ fontSize: "12px", fontWeight: 600 }}>Dockerfile</span>
        <span
          style={{
            fontSize: "11px",
            fontFamily: "var(--font-mono)",
            color: failedLog
              ? "var(--danger)"
              : rebuilding || initialBuildRunning
                ? "var(--fg-muted)"
                : "var(--success)",
          }}
        >
          {rebuilding
            ? "rebuilding…"
            : failedLog
              ? "last build failed"
              : initialBuildRunning
                ? config.buildState
                : "READY"}
        </span>
        <button
          type="button"
          className="btn"
          style={{
            marginLeft: "auto",
            cursor: busy || rebuilding ? "default" : "pointer",
            minHeight: 42,
            padding: "10px 16px",
            fontSize: 13,
          }}
          disabled={busy || rebuilding || initialBuildRunning}
          onClick={async () => {
            setBuildError(false);
            setBuildMessage("Saving Dockerfile…");
            try {
              const error = await onRebuild(challenge.id, draft);
              setBuildError(!!error);
              setBuildMessage(
                error ||
                  "Dockerfile saved. New instances will use the rebuilt image; running instances are unchanged.",
              );
            } catch {
              setBuildError(true);
              setBuildMessage("Could not save Dockerfile. Please retry.");
            }
          }}
        >
          {busy
            ? "Saving…"
            : rebuilding || initialBuildRunning
              ? "Building…"
              : "Save & rebuild"}
        </button>
      </div>
      <p
        role="status"
        style={{
          fontSize: 13,
          margin: "8px 0",
          color: buildError || failedLog ? "var(--danger)" : "var(--fg-dim)",
        }}
      >
        {failedLog
          ? "Build failed. See the details below and retry."
          : rebuilding || initialBuildRunning
            ? "Building image… Status updates automatically."
            : buildMessage}
      </p>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "end",
          gap: 12,
          margin: "16px 0",
        }}
      >
        <label style={{ fontSize: 14 }}>
          Instance lifetime (minutes)
          <input
            className="form-input"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            placeholder="Default"
            value={ttlDraft}
            disabled={ttlBusy}
            onChange={(e) => {
              setTtlDraft(e.target.value);
              setTtlMessage("");
            }}
            style={{
              display: "block",
              width: 200,
              maxWidth: "100%",
              minHeight: 42,
              fontSize: 16,
              marginTop: 8,
            }}
          />
        </label>
        <button
          type="button"
          className="btn"
          disabled={ttlBusy}
          style={{ minHeight: 42, padding: "10px 16px" }}
          onClick={async () => {
            const value = ttlDraft.trim() === "" ? null : Number(ttlDraft);
            if (
              value !== null &&
              (!Number.isInteger(value) || value < 1 || value > 2147483647)
            ) {
              setTtlError(true);
              setTtlMessage(
                "Enter a positive whole number of minutes, or leave empty.",
              );
              return;
            }
            setTtlMessage("Saving…");
            setTtlError(false);
            try {
              const error = await onSaveTtl(challenge.id, value);
              setTtlError(!!error);
              setTtlMessage(
                error ||
                  "Saved. Applies to newly started instances; existing timers stay unchanged.",
              );
            } catch {
              setTtlError(true);
              setTtlMessage("Could not save TTL. Please retry.");
            }
          }}
        >
          {ttlBusy ? "Saving…" : "Save TTL"}
        </button>
        <p
          style={{
            width: "100%",
            margin: 0,
            fontSize: 12,
            color: "var(--fg-dim)",
          }}
        >
          Saved duration:{" "}
          {config.ttlMinutes == null
            ? "event end + 15 minutes (no expiry if no end is set)"
            : `${config.ttlMinutes} minutes`}
          . Leave empty to use the default. Saving does not reset running
          instances.
        </p>
        <p
          role="status"
          style={{
            width: "100%",
            margin: 0,
            fontSize: 13,
            color: ttlError ? "var(--danger)" : "var(--success)",
          }}
        >
          {ttlMessage}
        </p>
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "end",
          gap: 12,
          margin: "16px 0",
        }}
      >
        <label style={{ fontSize: 14 }}>
          Flag content
          <input
            className="form-input"
            type="text"
            placeholder="none"
            value={contentDraft}
            disabled={flagContentBusy}
            onChange={(e) => {
              setContentDraft(e.target.value);
              setContentMessage("");
            }}
            style={{
              display: "block",
              width: 200,
              maxWidth: "100%",
              minHeight: 42,
              fontSize: 16,
              marginTop: 8,
            }}
          />
        </label>
        <button
          type="button"
          className="btn"
          disabled={flagContentBusy}
          style={{ minHeight: 42, padding: "10px 16px" }}
          onClick={async () => {
            const value =
              contentDraft.trim() === "" ? null : contentDraft.trim();
            if (value !== null && !/^[a-zA-Z0-9_-]+$/.test(value)) {
              setContentError(true);
              setContentMessage(
                "Only letters, digits, - and _ are allowed, or leave empty.",
              );
              return;
            }
            setContentMessage("Saving…");
            setContentError(false);
            try {
              const error = await onSaveFlagContent(challenge.id, value);
              setContentError(!!error);
              setContentMessage(
                error ||
                  "Saved. Applies to flags not yet issued; flags already given to teams stay unchanged.",
              );
            } catch {
              setContentError(true);
              setContentMessage("Could not save flag content. Please retry.");
            }
          }}
        >
          {flagContentBusy ? "Saving…" : "Save content"}
        </button>
        <p
          style={{
            width: "100%",
            margin: 0,
            fontSize: 12,
            color: "var(--fg-dim)",
          }}
        >
          Saved content: {config.flagContent ?? "none"}. With per-team flags the
          generated flag is{" "}
          <span style={{ fontFamily: "var(--font-mono)" }}>
            {"{prefix}{content-random}"}
          </span>
          ; without it, every team shares{" "}
          <span style={{ fontFamily: "var(--font-mono)" }}>
            {"{prefix}{content}"}
          </span>
          .
        </p>
        <p
          role="status"
          style={{
            width: "100%",
            margin: 0,
            fontSize: 13,
            color: contentError ? "var(--danger)" : "var(--success)",
          }}
        >
          {contentMessage}
        </p>
      </div>
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        spellCheck={false}
        style={{
          width: "100%",
          boxSizing: "border-box",
          minHeight: "120px",
          fontFamily: "var(--font-mono)",
          fontSize: "12px",
        }}
      />
      {rebuilding && (
        <div
          style={{ fontSize: "11px", color: "var(--fg-dim)", marginTop: "4px" }}
        >
          The current image keeps serving while the new one builds.
        </div>
      )}
      {failedLog && (
        <pre
          style={{
            marginTop: "6px",
            maxHeight: "180px",
            overflow: "auto",
            fontSize: "11px",
            background: "var(--bg-muted, transparent)",
            padding: "6px",
          }}
        >
          {failedLog.slice(-4000)}
        </pre>
      )}
    </div>
  );
}

/**
 * Test instance controls for a dynamic challenge (admin-only): start a
 * short-lived instance from the built image, show its access URL, stop it.
 */
function TestInstancePanel({
  challenge,
  busy,
  onStartTest,
  onStopTest,
}: {
  challenge: Challenge;
  busy: boolean;
  onStartTest: (challengeId: string) => void;
  onStopTest: (challengeId: string) => void;
}) {
  const config = challenge.containerConfig!;
  const running =
    config.testState === "RUNNING" || config.testState === "STARTING";

  return (
    <div
      style={{
        marginTop: "10px",
        paddingTop: "8px",
        borderTop: "1px solid var(--border, #333)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          fontSize: "12px",
        }}
      >
        <span style={{ fontWeight: 600 }}>Test instance:</span>
        {running ? (
          <>
            <span
              style={{
                color: "var(--success)",
                fontFamily: "var(--font-mono)",
              }}
            >
              {config.testState}
            </span>
            {config.testAccessUrl ? (
              <a
                href={config.testAccessUrl}
                target="_blank"
                rel="noreferrer"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {config.testAccessUrl}
              </a>
            ) : (
              <span style={{ color: "var(--fg-dim)" }}>no exposed ports</span>
            )}
            {config.testExpiresAt && (
              <span style={{ color: "var(--fg-dim)" }}>
                <ExpiryCountdown
                  expiresAt={config.testExpiresAt}
                  label="Time remaining:"
                />
              </span>
            )}
            <button
              type="button"
              className="btn"
              style={{
                fontSize: "11px",
                padding: "2px 6px",
                marginLeft: "auto",
              }}
              disabled={busy}
              onClick={() => onStopTest(challenge.id)}
            >
              {busy ? "Stopping..." : "Stop test"}
            </button>
          </>
        ) : (
          <>
            {config.testState && (
              <span
                style={{
                  color: "var(--fg-muted)",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {config.testState}
              </span>
            )}
            {config.buildState === "READY" ? (
              <button
                type="button"
                className="btn"
                style={{
                  fontSize: "11px",
                  padding: "2px 6px",
                  marginLeft: "auto",
                }}
                disabled={busy}
                onClick={() => onStartTest(challenge.id)}
              >
                {busy ? "Starting..." : "Start test"}
              </button>
            ) : (
              <span style={{ color: "var(--fg-dim)", marginLeft: "auto" }}>
                image not built
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function ChallengesManagement({
  challenges,
  showForm,
  form,
  formFiles,
  creating,
  buildStatus,
  categoryOptions,
  uploadingId,
  testBusyId,
  rebuildBusyId,
  ttlBusyId,
  onToggleForm,
  onFormChange,
  onFormFilesChange,
  onSubmit,
  onToggleChallenge,
  onDeleteChallenge,
  onUploadFiles,
  onDeleteFile,
  onStartTest,
  onStopTest,
  onRebuild,
  onSaveTtl,
  onToggleDynamicFlags,
  dynamicFlagsBusyId,
  flagContentBusyId,
  onSaveFlagContent,
}: ChallengesManagementProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [flagPrefix, setFlagPrefix] = useState("flag");
  const [teamFlagHelp, setTeamFlagHelp] = useState(false);

  useEffect(() => {
    fetch("/api/game", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setFlagPrefix(data.gameConfig?.flagPrefix ?? "flag"))
      .catch(() => {});
  }, []);

  const flagHint = form.flag
    ? `${form.flag}${form.dynamicFlags ? "-<random-key>" : ""}`
    : form.dynamicFlags
      ? "<random-key>"
      : "<flag-content>";
  const sortAccessors = useMemo(
    () => ({
      title: (c: Challenge) => c.title,
      category: (c: Challenge) => c.category,
      points: (c: Challenge) => c.points,
      difficulty: (c: Challenge) => c.difficulty,
      solves: (c: Challenge) => c._count.submissions,
      status: (c: Challenge) => c.isActive,
    }),
    [],
  );

  const { sortedData, getSortIndicator, getThProps } = useSortableTable(
    challenges,
    { key: "title", direction: "asc" },
    sortAccessors,
  );

  return (
    <>
      {/* Challenges header */}
      <div
        style={{
          marginBottom: "16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h2 style={{ fontSize: "16px", fontWeight: 600 }}>
          Challenges ({challenges.length})
        </h2>
        <button className="btn" onClick={onToggleForm}>
          {showForm ? "Cancel" : "+ New Challenge"}
        </button>
      </div>

      {/* New challenge form */}
      {showForm && (
        <div className="card" style={{ marginBottom: "16px" }}>
          <form onSubmit={onSubmit}>
            <div style={{ marginBottom: "10px" }}>
              <select
                className="form-input"
                value={form.mode}
                onChange={(e) =>
                  onFormChange({
                    ...form,
                    mode: e.target.value === "dynamic" ? "dynamic" : "static",
                    dynamicFlags:
                      e.target.value === "dynamic" ? form.dynamicFlags : false,
                  })
                }
                style={{ maxWidth: "320px" }}
              >
                <option value="static">Static challenge</option>
                <option value="dynamic">Dynamic challenge (Dockerfile)</option>
              </select>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "10px",
                marginBottom: "10px",
              }}
            >
              <input
                type="text"
                className="form-input"
                value={form.title}
                onChange={(e) =>
                  onFormChange({ ...form, title: e.target.value })
                }
                placeholder="Title"
                required
              />
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  justifyContent: "center",
                }}
              >
                <input
                  type="text"
                  className="form-input"
                  value={form.flag}
                  onChange={(e) =>
                    onFormChange({ ...form, flag: e.target.value })
                  }
                  placeholder={`flag-content${form.dynamicFlags ? " (Optional)" : ""}`}
                  pattern={
                    form.dynamicFlags || form.mode === "dynamic"
                      ? "[a-zA-Z0-9_-]+"
                      : undefined
                  }
                  required={!form.dynamicFlags}
                />
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--fg-dim)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    {`${flagPrefix}{${flagHint}}`}
                  </span>
                  {form.mode === "dynamic" && (
                    <>
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          color: "var(--fg-muted)",
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={form.dynamicFlags}
                          onChange={(e) =>
                            onFormChange({
                              ...form,
                              dynamicFlags: e.target.checked,
                            })
                          }
                        />
                        Flag por equipo
                      </label>
                      <FlagHelpTooltip
                        open={teamFlagHelp}
                        onToggle={() => setTeamFlagHelp((v) => !v)}
                        align="right"
                        ariaLabel="Como funciona la flag por equipo"
                        text={
                          <>
                            Con el toggle activado, cada equipo recibe su propia
                            flag al arrancar la instancia, con el formato{" "}
                            <span style={{ fontFamily: "var(--font-mono)" }}>
                              {`${flagPrefix}{flag-content-<random-key>}`}
                            </span>
                            , donde el contenido es lo que escribas en el campo
                            (opcional: si lo dejas vacio la flag es solo{" "}
                            <span style={{ fontFamily: "var(--font-mono)" }}>
                              {`${flagPrefix}{<random-key>}`}
                            </span>
                            ). La flag es unica de ese equipo: una flag robada
                            de otro equipo no puntua. Solo se entrega dentro de
                            la instancia, nunca en la plataforma. Con el toggle
                            apagado, todos los equipos comparten una unica flag
                            global con el formato{" "}
                            <span style={{ fontFamily: "var(--font-mono)" }}>
                              {`${flagPrefix}{flag-content}`}
                            </span>{" "}
                            (el contenido es obligatorio).
                          </>
                        }
                      />
                    </>
                  )}
                </div>
              </div>
            </div>
            <textarea
              className="form-input"
              value={form.description}
              onChange={(e) =>
                onFormChange({ ...form, description: e.target.value })
              }
              placeholder="Description"
              required
              rows={4}
              style={{ marginBottom: "10px", resize: "vertical" }}
            />
            {form.mode === "dynamic" && (
              <textarea
                className="form-input"
                value={form.dockerfile}
                onChange={(e) =>
                  onFormChange({ ...form, dockerfile: e.target.value })
                }
                placeholder={"Dockerfile\nFROM alpine:3.20\n..."}
                required
                rows={6}
                style={{
                  marginBottom: "10px",
                  resize: "vertical",
                  fontFamily: "var(--font-mono)",
                  fontSize: "12px",
                }}
              />
            )}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr 1fr 1fr",
                gap: "10px",
                marginBottom: "10px",
              }}
            >
              <input
                type="number"
                className="form-input"
                value={form.points}
                onChange={(e) =>
                  onFormChange({ ...form, points: Number(e.target.value) })
                }
                placeholder="Points"
                required
                min={1}
              />
              <input
                type="text"
                className="form-input"
                list="admin-category-options"
                value={form.category}
                onChange={(e) =>
                  onFormChange({ ...form, category: e.target.value })
                }
                placeholder="Category"
                required
              />
              <datalist id="admin-category-options">
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <select
                className="form-input"
                value={form.difficulty}
                onChange={(e) =>
                  onFormChange({ ...form, difficulty: e.target.value })
                }
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="insane">Insane</option>
              </select>
              <input
                type="url"
                className="form-input"
                value={form.link}
                onChange={(e) =>
                  onFormChange({ ...form, link: e.target.value })
                }
                placeholder="Link (optional)"
              />
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                marginBottom: "10px",
              }}
            >
              <label
                className="btn"
                style={{
                  fontSize: "12px",
                  padding: "6px 12px",
                  cursor: "pointer",
                  margin: 0,
                }}
              >
                {formFiles.length > 0 ? "Add more files" : "Upload files"}
                <input
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    onFormFilesChange([...formFiles, ...picked]);
                    e.target.value = "";
                  }}
                />
              </label>
              {formFiles.map((file, index) => (
                <span
                  key={`${file.name}-${index}`}
                  style={{
                    fontSize: "12px",
                    color: "var(--fg-dim)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {file.name} ({formatSize(file.size)})
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: "11px", padding: "2px 6px" }}
                    onClick={() =>
                      onFormFilesChange(formFiles.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </button>
                </span>
              ))}
              {formFiles.length > 0 && (
                <span style={{ fontSize: "11px", color: "var(--fg-dim)" }}>
                  {form.mode === "dynamic"
                    ? "Van al contexto de build de la imagen: en el Dockerfile, COPY cada archivo por su nombre exacto."
                    : "Serán adjuntos descargables por los equipos."}
                </span>
              )}
            </div>
            <div
              style={{
                marginBottom: "10px",
                padding: "10px",
                border: "1px solid var(--border)",
                borderRadius: "4px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "6px",
                }}
              >
                <span style={{ fontSize: "12px", fontWeight: 600 }}>Hints</span>
                <button
                  type="button"
                  className="btn"
                  style={{ fontSize: "11px", padding: "4px 8px" }}
                  onClick={() =>
                    onFormChange({
                      ...form,
                      hints: [...form.hints, { content: "", cost: 0 }],
                    })
                  }
                >
                  + Add hint
                </button>
              </div>
              {form.hints.length === 0 && (
                <span style={{ fontSize: "12px", color: "var(--fg-dim)" }}>
                  No hints yet.
                </span>
              )}
              {form.hints.map((hint, index) => (
                <div
                  key={index}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 80px auto",
                    gap: "8px",
                    alignItems: "center",
                    marginBottom: "6px",
                  }}
                >
                  <input
                    type="text"
                    className="form-input"
                    value={hint.content}
                    onChange={(e) => {
                      const hints = [...form.hints];
                      hints[index] = { ...hint, content: e.target.value };
                      onFormChange({ ...form, hints });
                    }}
                    placeholder={`Hint ${index + 1} content`}
                  />
                  <input
                    type="number"
                    className="form-input"
                    value={hint.cost}
                    onChange={(e) => {
                      const hints = [...form.hints];
                      hints[index] = { ...hint, cost: Number(e.target.value) };
                      onFormChange({ ...form, hints });
                    }}
                    placeholder="Cost"
                    min={0}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: "11px", padding: "4px 8px" }}
                    onClick={() =>
                      onFormChange({
                        ...form,
                        hints: form.hints.filter((_, i) => i !== index),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            {buildStatus && (
              <div
                style={{
                  marginBottom: "10px",
                  padding: "10px",
                  border: "1px solid var(--border)",
                  borderRadius: "4px",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: 600,
                    marginBottom: "6px",
                  }}
                >
                  Image build:{" "}
                  <span
                    style={{
                      color:
                        buildStatus.state === "FAILED"
                          ? "var(--danger)"
                          : "var(--fg-muted)",
                    }}
                  >
                    {buildStatus.state}
                  </span>
                </div>
                {buildStatus.log && (
                  <pre
                    style={{
                      margin: 0,
                      maxHeight: "180px",
                      overflow: "auto",
                      fontSize: "11px",
                      fontFamily: "var(--font-mono)",
                      color: "var(--fg-dim)",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {buildStatus.log.slice(-4000)}
                  </pre>
                )}
              </div>
            )}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={creating}
            >
              {creating
                ? buildStatus
                  ? `Building image (${buildStatus.state})...`
                  : "Creating..."
                : "Create Challenge"}
            </button>
          </form>
        </div>
      )}

      {/* Challenges table */}
      <table className="table">
        <thead>
          <tr>
            <th {...getThProps("title")}>Title{getSortIndicator("title")}</th>
            <th {...getThProps("category")}>
              Category{getSortIndicator("category")}
            </th>
            <th {...getThProps("points", { textAlign: "right" })}>
              Pts{getSortIndicator("points")}
            </th>
            <th {...getThProps("difficulty")}>
              Diff{getSortIndicator("difficulty")}
            </th>
            <th {...getThProps("solves", { textAlign: "right" })}>
              Solves{getSortIndicator("solves")}
            </th>
            <th {...getThProps("status")}>
              Status{getSortIndicator("status")}
            </th>
            <th>Container</th>
            <th style={{ textAlign: "right", width: "220px" }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {sortedData.map((c) => (
            <Fragment key={c.id}>
              <tr>
                <td style={{ fontWeight: 500 }}>
                  {c.title}
                  {c.dynamicFlags && (
                    <span
                      title="Una flag unica por equipo"
                      style={{
                        marginLeft: "8px",
                        fontSize: "11px",
                        fontFamily: "var(--font-mono)",
                        color: "var(--accent)",
                        border: "1px solid var(--accent)",
                        padding: "1px 6px",
                      }}
                    >
                      flags por equipo
                    </span>
                  )}
                </td>
                <td>{c.category}</td>
                <td style={{ textAlign: "right" }}>{c.points}</td>
                <td>{c.difficulty}</td>
                <td style={{ textAlign: "right" }}>{c._count.submissions}</td>
                <td>
                  <span
                    style={{
                      color: c.isActive ? "var(--success)" : "var(--danger)",
                      fontSize: "12px",
                    }}
                  >
                    {c.isActive ? "Active" : "Inactive"}
                  </span>
                </td>
                <td>
                  {c.containerConfig ? (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(expandedId === c.id ? null : c.id)
                        }
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "var(--fg-muted)",
                          cursor: "pointer",
                          fontSize: "12px",
                          fontFamily: "var(--font-mono)",
                          padding: 0,
                        }}
                        title="Manage files (build context)"
                      >
                        {expandedId === c.id ? "▾" : "▸"}
                      </button>
                      <span
                        title={c.containerConfig.imageDigest ?? undefined}
                        style={{
                          fontSize: "12px",
                          fontFamily: "var(--font-mono)",
                          color:
                            c.containerConfig.buildState === "READY"
                              ? "var(--success)"
                              : c.containerConfig.buildState === "FAILED"
                                ? "var(--danger)"
                                : "var(--fg-muted)",
                        }}
                      >
                        {c.containerConfig.buildState}
                      </span>
                    </span>
                  ) : (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(expandedId === c.id ? null : c.id)
                        }
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "var(--fg-muted)",
                          cursor: "pointer",
                          fontSize: "12px",
                          fontFamily: "var(--font-mono)",
                          padding: 0,
                        }}
                        title="Manage attachments"
                      >
                        {expandedId === c.id ? "▾" : "▸"}
                      </button>
                      <span
                        style={{ fontSize: "12px", color: "var(--fg-dim)" }}
                      >
                        —
                      </span>
                    </span>
                  )}
                </td>
                <td>
                  <div className="row-actions">
                    {(c.containerConfig || c.dynamicFlags) && (
                      <button
                        onClick={() =>
                          onToggleDynamicFlags(c.id, !c.dynamicFlags)
                        }
                        disabled={dynamicFlagsBusyId === c.id}
                        title={
                          c.dynamicFlags
                            ? "Todos los equipos comparten una unica flag"
                            : "Cada equipo recibe su propia flag"
                        }
                        style={{
                          background: "transparent",
                          border: "none",
                          color: c.dynamicFlags
                            ? "var(--accent)"
                            : "var(--fg-dim)",
                          cursor:
                            dynamicFlagsBusyId === c.id ? "default" : "pointer",
                          fontSize: "12px",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {dynamicFlagsBusyId === c.id
                          ? "team flags…"
                          : c.dynamicFlags
                            ? "team flags: on"
                            : "team flags: off"}
                      </button>
                    )}
                    <button
                      className="btn btn-sm"
                      onClick={() => onToggleChallenge(c.id, c.isActive)}
                    >
                      {c.isActive ? "desactivar" : "activar"}
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => onDeleteChallenge(c.id, c.title)}
                    >
                      eliminar
                    </button>
                  </div>
                </td>
              </tr>
              {expandedId === c.id && (
                <tr>
                  <td
                    colSpan={8}
                    style={{ background: "var(--bg-muted, transparent)" }}
                  >
                    {c.containerConfig && (
                      <>
                        <DockerfilePanel
                          key={c.id}
                          challenge={c}
                          busy={rebuildBusyId === c.id}
                          ttlBusy={ttlBusyId === c.id}
                          flagContentBusy={flagContentBusyId === c.id}
                          onRebuild={onRebuild}
                          onSaveTtl={onSaveTtl}
                          onSaveFlagContent={onSaveFlagContent}
                        />
                        <ChallengeFilesPanel
                          challenge={c}
                          files={filesFor(c, "BUILD")}
                          purpose="BUILD"
                          title="Files (image build context)"
                          hint="The Dockerfile must COPY these files by their exact (stored) name. They never appear as player attachments."
                          uploading={uploadingId === c.id}
                          onUploadFiles={onUploadFiles}
                          onDeleteFile={onDeleteFile}
                        />
                      </>
                    )}
                    <ChallengeFilesPanel
                      challenge={c}
                      files={filesFor(c, "ATTACHMENT")}
                      purpose="ATTACHMENT"
                      title="Files (player attachments)"
                      hint="Descargables por los equipos desde la ficha del reto; nunca entran al contexto de build."
                      uploading={uploadingId === c.id}
                      onUploadFiles={onUploadFiles}
                      onDeleteFile={onDeleteFile}
                    />
                    {c.containerConfig && (
                      <TestInstancePanel
                        challenge={c}
                        busy={testBusyId === c.id}
                        onStartTest={onStartTest}
                        onStopTest={onStopTest}
                      />
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </>
  );
}
