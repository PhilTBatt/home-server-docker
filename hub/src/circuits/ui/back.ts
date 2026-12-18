import { useEffect, useRef } from "preact/hooks";

type View = {
  history: Pick<History, "state" | "pushState" | "back">;
  addEventListener: (type: "popstate", work: () => void) => void;
  setTimeout: (work: () => void, ms: number) => unknown;
};

const isOver = (state: unknown): boolean => typeof state === "object" && state !== null && (state as { over?: unknown }).over === true;

export function createBack(view: View) {
  const layers: { close: () => void }[] = [];
  let step = isOver(view.history.state);
  let leaving = false;
  const settle = () => {
    if (leaving || step === layers.length > 0) return;
    if (step) {
      step = false;
      leaving = true;
      view.history.back();
    } else {
      step = true;
      view.history.pushState({ over: true }, "");
    }
  };
  const later = () => {
    view.setTimeout(settle, 0);
  };
  view.addEventListener("popstate", () => {
    if (!leaving) {
      step = isOver(view.history.state);
      layers[layers.length - 1]?.close();
    }
    leaving = false;
    later();
  });
  if (step) later();
  return (close: () => void): (() => void) => {
    const layer = { close };
    layers.push(layer);
    later();
    return () => {
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
      later();
    };
  };
}

let opened: ReturnType<typeof createBack> | null = null;

export function useBack(open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    opened ??= createBack(window);
    if (!open) return undefined;
    return opened(() => latest.current());
  }, [open]);
}
