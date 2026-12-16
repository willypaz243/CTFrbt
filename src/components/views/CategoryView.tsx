"use client";

import { useEffect, useState, useCallback, type CSSProperties } from "react";
import { useTerminal } from "@/lib/terminal/TerminalContext";
import toast from "react-hot-toast";
import { ChallengeData } from "@/components/ChallengeView";
import ChallengeCard from "./ChallengeCard";
import styles from "./ChallengeCard.module.css";
import { categoryColor, challengeArtPaths } from "@/lib/art/challenge-look";
import { fetchCached } from "@/lib/terminal/cache";
import { subscribeSolved } from "@/lib/terminal/solved";
import { rememberOrigin } from "@/lib/terminal/entrance";
import { quotePath } from "@/lib/terminal/paths";

export function CategoryView({ category }: { category: string }) {
  const [challenges, setChallenges] = useState<ChallengeData[]>([]);
  const [artPaths, setArtPaths] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const { executeCommand } = useTerminal();

  const loadChallenges = useCallback(async () => {
    try {
      const data = (await fetchCached("/api/challenges")) as {
        challengesByCategory?: Record<string, ChallengeData[]>;
      };
      const byCategory = data.challengesByCategory || {};
      const { default: icons } = await import("@/lib/art/challenge-icons.json");
      setArtPaths(challengeArtPaths(byCategory, icons));
      setChallenges(byCategory[category] || []);
    } catch {
      toast.error("No se pudieron cargar los retos");
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    loadChallenges();
    return subscribeSolved(() => void loadChallenges());
  }, [loadChallenges]);

  if (loading) {
    return (
      <div
        style={{ color: "var(--fg-dim)", fontSize: "14px", padding: "10px 0" }}
      >
        Cargando retos de {category}...
      </div>
    );
  }

  if (challenges.length === 0) {
    return (
      <div
        style={{ color: "var(--fg-dim)", fontSize: "14px", padding: "10px 0" }}
      >
        No hay retos disponibles en {category}.
      </div>
    );
  }

  const solvedCount = challenges.filter((c) => c.isSolved).length;

  return (
    <div
      style={
        {
          margin: "10px 0 20px",
          maxWidth: "1400px",
          "--c": categoryColor(category),
        } as CSSProperties
      }
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          marginBottom: "12px",
        }}
      >
        <h2
          style={{
            fontSize: "16px",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "1px",
          }}
        >
          {category}
        </h2>
        <div className={styles.progress} aria-hidden="true">
          {challenges.map((c, i) => (
            <i key={c.id} data-on={i < solvedCount} />
          ))}
        </div>
        <span style={{ fontSize: "12px", color: "var(--fg-dim)" }}>
          {solvedCount} de {challenges.length} resueltos
        </span>
      </div>

      <div className={styles.grid}>
        {challenges.map((challenge) => (
          <ChallengeCard
            key={challenge.id}
            challenge={challenge}
            artPath={artPaths[challenge.id]}
            onOpen={(card) => {
              rememberOrigin(card);
              executeCommand(
                `cat ${quotePath(`~/challenges/${category}/${challenge.id}.txt`)}`,
              );
            }}
          />
        ))}
      </div>
    </div>
  );
}
