"use client";

import { useEffect } from "react";
import { useNotifications } from "@/hooks/useNotifications";
import { watchPresence } from "@/lib/presence";
import NotificationToast from "./NotificationToast";
import styles from "./NotificationToast.module.css";

export default function NotificationPortal() {
  const { notifications, dismiss } = useNotifications();

  // Their time only runs while the person is here to read them.
  useEffect(() => watchPresence(() => {}), []);

  return (
    <div className={styles.corner} role="status">
      {notifications.map((notification) => (
        <NotificationToast
          key={notification.id}
          notification={notification}
          onDismiss={dismiss}
        />
      ))}
    </div>
  );
}
