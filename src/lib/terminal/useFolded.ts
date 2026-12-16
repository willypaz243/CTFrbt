import { useCallback, useEffect, useState } from "react";
import { setFolded, type Entrance } from "./entrance";

/** Whether a view of the history is folded, and how to change it. */
export function useFolded(entrance: Entrance) {
  const [folded, setState] = useState(entrance.folded);

  useEffect(() => {
    setState(entrance.folded);
    entrance.onFold = setState;
    return () => {
      entrance.onFold = null;
    };
  }, [entrance]);

  const fold = useCallback(
    (value: boolean) => setFolded(entrance, value),
    [entrance],
  );
  return [folded, fold] as const;
}
