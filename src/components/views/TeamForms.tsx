"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { serverMessage } from "@/lib/server-messages";
import styles from "./TeamForms.module.css";

/** Create a team or join one with its code. Only in an event with teams. */
export default function TeamForms({ onTeam }: { onTeam: () => void }) {
  const [teamName, setTeamName] = useState("");
  const [teamCode, setTeamCode] = useState("");
  const [sending, setSending] = useState(false);

  const send = async (
    body: { action: "create" | "join"; teamName?: string; teamCode?: string },
    failed: string,
  ) => {
    setSending(true);
    try {
      const res = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(serverMessage(data.error, failed));
        return;
      }
      toast.success(
        body.action === "create"
          ? `Equipo "${data.team.name}" creado. Código: ${data.team.code}`
          : `Te uniste a "${data.team.name}"`,
      );
      onTeam();
    } catch {
      toast.error(failed);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <p data-part="text">
        No estás en un equipo: crea uno o entra con el código de otro.
      </p>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void send(
            { action: "create", teamName },
            "No se pudo crear el equipo",
          );
        }}
      >
        <label htmlFor="team-name" data-part="key">
          nuevo
        </label>
        <input
          id="team-name"
          value={teamName}
          onChange={(e) => setTeamName(e.target.value)}
          placeholder="Nombre del equipo"
          maxLength={32}
          autoComplete="off"
          required
        />
        <button disabled={sending}>Crear</button>
      </form>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void send(
            { action: "join", teamCode },
            "No se pudo entrar al equipo",
          );
        }}
      >
        <label htmlFor="team-code" data-part="key">
          código
        </label>
        <input
          id="team-code"
          value={teamCode}
          onChange={(e) => setTeamCode(e.target.value)}
          placeholder="Código de invitación"
          autoComplete="off"
          required
        />
        <button disabled={sending}>Unirse</button>
      </form>
    </>
  );
}
