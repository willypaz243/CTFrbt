"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import type { IconType } from "react-icons";
import { loadIcons } from "@/lib/art/gi-icons";
import { hintAll } from "@/components/ui/hint";

interface IconData {
  name: string;
  component: IconType;
}

interface TeamIconSelectorProps {
  value: string;
  color: string;
  onChange: (iconName: string) => void;
}

const BASE_GRID_WIDTH = 64;

// Lit when it can be used, so it reads as a button and not as text.
const pagerStyle = (enabled: boolean): React.CSSProperties => ({
  background: enabled ? "var(--fg)" : "transparent",
  border: `1px solid ${enabled ? "var(--fg)" : "var(--border)"}`,
  color: enabled ? "#000" : "var(--fg-dim)",
  fontFamily: "var(--font-mono)",
  fontSize: "12px",
  fontWeight: 700,
  cursor: enabled ? "pointer" : "not-allowed",
  padding: "4px 10px",
});

let iconCatalogPromise: Promise<IconData[]> | null = null;

function loadIconCatalog(): Promise<IconData[]> {
  if (!iconCatalogPromise) {
    iconCatalogPromise = loadIcons().then((moduleIcons) => {
      return Object.keys(moduleIcons)
        .filter((name) => name.startsWith("Gi"))
        .map((name) => ({
          name,
          component: moduleIcons[name],
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    });
  }
  return iconCatalogPromise;
}

function formatLabel(name: string): string {
  return name
    .replace(/^Gi/, "")
    .replace(/([A-Z])/g, " $1")
    .trim();
}

export default function TeamIconSelector({
  value,
  color,
  onChange,
}: TeamIconSelectorProps) {
  const [icons, setIcons] = useState<IconData[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const loadIcons = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const catalog = await loadIconCatalog();
        setIcons(catalog);
      } catch {
        iconCatalogPromise = null; // opening it again retries
        setLoadError("No se pudieron cargar los iconos");
      }
      setLoading(false);
    };
    loadIcons();
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const updateWidth = () => {
      setContainerWidth(containerRef.current!.offsetWidth);
    };

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(containerRef.current);
    updateWidth();

    return () => observer.disconnect();
  }, []);

  const cols = useMemo(
    () =>
      containerWidth > 0
        ? Math.max(1, Math.floor(containerWidth / BASE_GRID_WIDTH))
        : 5,
    [containerWidth],
  );

  const pageSize = cols * 5;

  const filteredIcons = useMemo(() => {
    const query = searchQuery.toLowerCase();
    const filtered = icons.filter((icon) =>
      icon.name.toLowerCase().includes(query),
    );
    const currentPage = (page - 1) * pageSize;
    return {
      items: filtered.slice(currentPage, currentPage + pageSize),
      total: filtered.length,
    };
  }, [icons, searchQuery, page, pageSize]);

  const totalPages =
    filteredIcons.total > 0
      ? Math.ceil(filteredIcons.total / pageSize) || 1
      : 1;

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  // Once the icons are there, the search and the next page blink.
  const ready = !loading && icons.length > 0;
  useEffect(() => {
    if (ready) return hintAll(containerRef.current, 300);
  }, [ready]);

  const handlePrev = () => setPage((p) => Math.max(1, p - 1));
  const handleNext = () => setPage((p) => Math.min(totalPages, p + 1));

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    setPage(1);
  };

  const handleIconClick = useCallback(
    (name: string) => {
      onChange(name);
    },
    [onChange],
  );

  // Arrows change the page, except while typing in the search.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === "ArrowLeft") handlePrev();
    else if (e.key === "ArrowRight") handleNext();
  };

  return (
    <div ref={containerRef} onKeyDown={handleKeyDown}>
      <input
        type="text"
        className="form-input"
        value={searchQuery}
        onChange={handleSearchChange}
        placeholder="Buscar en inglés: chess, skull, dragon..."
        aria-label="Buscar iconos"
        data-hint
        style={{ fontSize: "13px", marginBottom: "10px" }}
        disabled={loading}
      />

      {loadError && (
        <p style={{ color: "var(--danger)", fontSize: "12px" }}>{loadError}</p>
      )}

      {loading ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "120px",
            fontSize: "12px",
            color: "var(--fg-dim)",
          }}
        >
          Cargando iconos...
        </div>
      ) : filteredIcons.total === 0 ? (
        <p style={{ fontSize: "12px", color: "var(--fg-dim)" }}>
          Ningún icono coincide con la búsqueda.
        </p>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gap: "8px",
            }}
          >
            {filteredIcons.items.map((icon) => {
              const Icon = icon.component;
              const isSelected = icon.name === value;
              return (
                <button
                  key={icon.name}
                  type="button"
                  onClick={() => handleIconClick(icon.name)}
                  aria-label={formatLabel(icon.name)}
                  title={formatLabel(icon.name)}
                  style={{
                    width: "56px",
                    height: "56px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: isSelected
                      ? "2px solid var(--accent)"
                      : "1px solid var(--border)",
                    background: isSelected
                      ? "rgba(255, 255, 255, 0.05)"
                      : "transparent",
                    cursor: "pointer",
                    transition: "border-color 0.15s ease",
                  }}
                >
                  <Icon
                    style={{
                      fontSize: "28px",
                      color: isSelected ? color : "var(--fg-dim)",
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginTop: "10px",
              fontSize: "12px",
              color: "var(--fg-dim)",
              fontFamily: "var(--font-mono)",
            }}
          >
            <button
              type="button"
              onClick={handlePrev}
              disabled={page <= 1}
              aria-label="Página anterior"
              title="Página anterior (←)"
              className="icon-pager"
              style={pagerStyle(page > 1)}
            >
              ◀ anterior
            </button>
            <span>
              página {page} de {totalPages}
            </span>
            <button
              type="button"
              onClick={handleNext}
              disabled={page >= totalPages}
              aria-label="Página siguiente"
              title="Página siguiente (→)"
              data-hint
              className="icon-pager"
              style={pagerStyle(page < totalPages)}
            >
              siguiente ▶
            </button>
          </div>
        </>
      )}
    </div>
  );
}
