"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import {
  NOTIFICATION_POLL_INTERVAL_MS,
  createAnnouncementNotification,
  createFreezeWarningNotification,
  isFreezeWarningActive,
  unseenAnnouncements,
  type Announcement,
  type Notification,
} from "@/lib/notifications";

// Kept in the browser: reloading does not bring back what was already closed.
const KEY = "seenAnnouncements";
const MAX_SEEN = 100;

function readSeen(): string[] {
  try {
    const seen: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(seen)
      ? seen.filter((id) => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

// Closed since the page loaded, even if the browser does not let us store it.
const closed = new Set<string>();

function remember(notification: Notification) {
  closed.add(notification.id);
  if (notification.type !== "announcement") return;
  try {
    const seen = [...readSeen(), notification.announcementId];
    localStorage.setItem(KEY, JSON.stringify(seen.slice(-MAX_SEEN)));
  } catch {
    /* it will be shown again after reloading */
  }
}

export function useNotifications() {
  const { data: session } = useSession();
  const isAdmin = session?.user?.isAdmin === true;
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const dismiss = useCallback((notification: Notification) => {
    remember(notification);
    setNotifications((prev) => prev.filter((n) => n.id !== notification.id));
  }, []);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        const [gameRes, announcementsRes] = await Promise.all([
          fetch("/api/game", { cache: "no-store" }),
          fetch("/api/announcements", { cache: "no-store" }),
        ]);
        if (!gameRes.ok || !announcementsRes.ok) return;
        const { gameConfig } = await gameRes.json();
        const { announcements = [] } = (await announcementsRes.json()) as {
          announcements?: Announcement[];
        };
        if (!mounted) return;

        const current: Notification[] = unseenAnnouncements(
          announcements,
          readSeen(),
        ).map(createAnnouncementNotification);
        const freeze = isFreezeWarningActive(
          gameConfig?.endTime ?? null,
          gameConfig?.leaderboardFreezeMinutes ?? 0,
          Date.now(),
        );
        if (freeze.active && !isAdmin)
          current.unshift(
            createFreezeWarningNotification(
              freeze.minutesRemaining,
              freeze.freezeAt,
            ),
          );
        setNotifications(current.filter(({ id }) => !closed.has(id)));
      } catch (error) {
        console.error("Failed to fetch notifications:", error);
      }
    };

    void load();
    const timer = setInterval(load, NOTIFICATION_POLL_INTERVAL_MS);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [isAdmin]);

  return { notifications, dismiss };
}
