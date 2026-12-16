"use client";

import { useEffect, useState } from "react";
import LoadingSpinner1 from "./LoadingSpinner1";
import LoadingSpinner2 from "./LoadingSpinner2";
import LoadingSpinner3 from "./LoadingSpinner3";
import LoadingSpinner4 from "./LoadingSpinner4";
import styles from "./LoadingSpinner.module.css";
import { takeLoader } from "./loaderChoice";

export default function LoadingSpinner() {
  const [spinner, setSpinner] = useState<number | null>(null);

  useEffect(() => {
    setSpinner(takeLoader());
  }, []);

  // The stage is there from the start, so nothing jumps when one is chosen.
  return (
    <div className={styles.stage} role="status" aria-label="Cargando">
      <div className={styles.box}>
        {spinner === 0 && <LoadingSpinner1 />}
        {spinner === 1 && <LoadingSpinner2 />}
        {spinner === 2 && <LoadingSpinner3 />}
        {spinner === 3 && <LoadingSpinner4 />}
      </div>
    </div>
  );
}
