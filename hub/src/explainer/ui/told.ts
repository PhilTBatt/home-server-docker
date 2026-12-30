import { useLayoutEffect, useState } from "preact/hooks";
import type { Told } from "../play.js";

export type Telling = ReturnType<typeof createTelling>;
export const atStart: Told = { t: 0, playing: false, moment: 0, ended: false };

export function createTelling() {
  let now = atStart;
  const heard = new Set<() => void>();
  return {
    now: () => now,
    tell(next: Told) {
      now = next;
      for (const work of [...heard]) work();
    },
    hear(work: () => void) {
      heard.add(work);
      return () => void heard.delete(work);
    },
  };
}

export function useTold(telling: Telling): Told {
  const [told, setTold] = useState(telling.now());
  useLayoutEffect(() => {
    setTold(telling.now());
    return telling.hear(() => setTold(telling.now()));
  }, [telling]);
  return told;
}
