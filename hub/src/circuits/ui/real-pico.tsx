import { useEffect, useState } from "preact/hooks";
import { askHub } from "../api.js";
import type { Serial } from "../code-edit.js";
import { createRealLink, realWords, troubleOf, type RealLink, type RealTrouble, type RealWords } from "../real-pico.js";

let shared: RealLink | null = null;

function link(): RealLink {
  shared ??= createRealLink(
    askHub,
    {
      get(key) {
        try {
          return sessionStorage.getItem(key);
        } catch {
          return null;
        }
      },
      set(key, value) {
        try {
          sessionStorage.setItem(key, value);
        } catch {
          return;
        }
      },
    },
    () => document.hidden,
  );
  return shared;
}

export type RealPico = { words: RealWords; showing: boolean; serial: Serial; error: RealTrouble | null; sent: string | null; run(code: string): void; stop(): void; clear(): void; hide(): void };

export function useRealPico(code: string): RealPico {
  const hub = link();
  const [snap, setSnap] = useState(hub.snapshot);
  useEffect(() => {
    setSnap(hub.snapshot());
    return hub.subscribe(() => setSnap(hub.snapshot()));
  }, []);
  const words = realWords(snap.view, code, snap.asking);
  const run = snap.view.kind === "there" ? snap.view.run : null;
  return {
    words: snap.refused === null ? words : { ...words, says: snap.refused, more: "", bad: true, go: null },
    showing: snap.showing,
    serial: { lines: snap.lines.map((one) => one.text), dropped: run === null ? 0 : run.dropped, open: false, marks: [] },
    error: run !== null && run.state === "crashed" && snap.refused === null ? troubleOf(run.error) : null,
    sent: snap.sent,
    run: (text) => void hub.run(text),
    stop: () => void hub.stop(),
    clear: hub.clear,
    hide: hub.hide,
  };
}

export function RealPicoButton({ real, onRun }: { real: RealPico; onRun: () => void }) {
  return (
    <button type="button" class={`cs-pill cs-real${real.words.live ? " cs-real-on" : ""}`} onClick={() => (real.words.live ? real.stop() : onRun())}>
      {real.words.button}
    </button>
  );
}
