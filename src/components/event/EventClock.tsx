"use client";

import { useEffect, useState } from "react";
import { clockParts, eventClock, eventDate } from "@/lib/event-clock";
import { useEventState } from "./EventState";
import styles from "./EventClock.module.css";

/**
 * How long until the event starts or ends, for who has not signed in yet.
 * During a pause the whole window is the pause screen.
 */
export default function EventClock() {
  const { config, clockOffset } = useEventState();
  const [now, setNow] = useState(0);

  useEffect(() => {
    const tick = () => setNow(Date.now() + clockOffset);
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [clockOffset]);

  const clock = config && now > 0 ? eventClock(config, now) : null;
  if (!config || !clock) return null;
  const { label, left } = clock;
  return (
    <div>
      <p className={styles.label}>{label}</p>
      {left !== null && (
        <div className={styles.parts} role="timer" aria-live="off">
          {clockParts(left).map(([value, unit]) => (
            <span key={unit}>
              <b>{value}</b>
              <small>{unit}</small>
            </span>
          ))}
        </div>
      )}
      <p className={styles.date}>{eventDate(config)}</p>
    </div>
  );
}
