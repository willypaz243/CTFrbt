"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { ANNOUNCEMENT_COLOR, type Notification } from "@/lib/notifications";
import { createEntrance, prefersStill } from "@/lib/terminal/entrance";
import { Hat } from "@/themes/christmas/Lights";
import effects from "./effects.module.css";
import styles from "./NotificationToast.module.css";

const FREEZE_COLOR = "#ffb000";

export default function NotificationToast({
  notification,
  onDismiss,
}: {
  notification: Notification;
  onDismiss: (notification: Notification) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isAnnouncement = notification.type === "announcement";
  const color = isAnnouncement ? ANNOUNCEMENT_COLOR : FREEZE_COLOR;

  useLayoutEffect(() => {
    const toast = ref.current;
    if (!toast || prefersStill()) return;
    const show = createEntrance(color);
    const [bar, body] = toast.querySelectorAll<HTMLElement>("[data-part]");
    show.reveal(bar, 0);
    show.enter(body, 180, { transform: "translateY(-10px)" }, 200);
    return show.cancel;
  }, [color]);

  const close = () => {
    const done = () => onDismiss(notification);
    if (!ref.current || prefersStill()) return done();
    ref.current
      .animate([{}, { opacity: 0, transform: "translateX(24px)" }], {
        duration: 200,
        fill: "forwards",
      })
      .finished.then(done, done);
  };

  return (
    <div
      ref={ref}
      className={`${effects.still} ${styles.toast}`}
      style={
        {
          "--c": color,
          "--time": `${notification.autoHideDelay}ms`,
        } as CSSProperties
      }
    >
      {isAnnouncement && <Hat />}
      <div className={styles.bar} data-part="bar">
        <b>!</b>
        <strong>{isAnnouncement ? notification.title : "aviso"}</strong>
        <button onClick={close} aria-label="Cerrar el aviso" title="Cerrar">
          X
        </button>
      </div>
      <div className={styles.body} data-part="body">
        <p>{isAnnouncement ? notification.content : notification.message}</p>
        {/* Closes it when it runs out; it waits under the mouse or away. */}
        <i className={styles.time} onAnimationEnd={close} />
      </div>
    </div>
  );
}
