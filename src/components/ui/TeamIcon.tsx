"use client";

import { useEffect, useState } from "react";
import type { IconType } from "react-icons";
import { findIcon, loadIcons } from "@/lib/art/gi-icons";

interface TeamIconProps {
  name: string;
  color?: string;
  size?: number;
  fallback?: React.ReactNode;
}

export default function TeamIcon({
  name,
  color = "var(--fg)",
  size = 20,
  fallback = null,
}: TeamIconProps) {
  const [IconComponent, setIconComponent] = useState<IconType | null>(null);

  useEffect(() => {
    let isMounted = true;
    loadIcons().then(
      (icons) => isMounted && setIconComponent(() => findIcon(icons, name)),
      () => {},
    );
    return () => {
      isMounted = false;
    };
  }, [name]);

  if (!IconComponent) {
    return <>{fallback}</>;
  }

  return (
    <IconComponent
      style={{
        fontSize: `${size}px`,
        color: color,
        width: `${size}px`,
        height: `${size}px`,
      }}
    />
  );
}
