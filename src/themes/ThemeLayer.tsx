"use client";

import dynamic from "next/dynamic";
import { Component, type ComponentType, type ReactNode } from "react";
import type { ThemeName } from ".";

/**
 * Behind the window, around it, in the screens without challenges, and over
 * everything when a flag is accepted.
 */
type Place = "backdrop" | "frame" | "scene" | "solved";

// Each theme is its own chunk: it is only downloaded when active.
const LAYERS: Record<ThemeName, Record<Place, ComponentType>> = {
  christmas: {
    backdrop: dynamic(() => import("./christmas/Snow"), { ssr: false }),
    frame: dynamic(() => import("./christmas/Garland"), { ssr: false }),
    scene: dynamic(() => import("./christmas/Tree"), { ssr: false }),
    solved: dynamic(() => import("./christmas/Burst"), { ssr: false }),
  },
};

// A theme is decoration: if it fails to load or render it disappears and the
// platform keeps working.
class ThemeBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function ThemeLayer({
  theme,
  place,
}: {
  theme: ThemeName;
  place: Place;
}) {
  const Layer = LAYERS[theme][place];
  return (
    <ThemeBoundary>
      <Layer />
    </ThemeBoundary>
  );
}
