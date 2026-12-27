import { useEffect, useRef } from "preact/hooks";

type View = {
  history: Pick<History, "state" | "pushState" | "back">;
  addEventListener: (type: "popstate", work: () => void) => void;
  setTimeout: (work: () => void, ms: number) => unknown;
};

type Arrived = { location: Pick<Location, "pathname" | "search" | "hash">; history: Pick<History, "state" | "replaceState">; addEventListener?: (type: "click", work: (event: MouseEvent) => void, first: boolean) => void };

export const oneTapMs = 1000;
export const backLink = 'a[aria-label="Back to the hub"]';

const isOver = (state: unknown): boolean => typeof state === "object" && state !== null && (state as { over?: unknown }).over === true;
const isInApp = (state: unknown): boolean => typeof state === "object" && state !== null && (state as { app?: unknown }).app === true;

export function arrive(view: Arrived): void {
  if (new URLSearchParams(view.location.search).get("from") === "app") view.history.replaceState({ app: true }, "", `${view.location.pathname}${view.location.hash}`);
  let tapped = -Infinity;
  const once = (event: MouseEvent): void => {
    if ((event.target as Partial<Element> | null)?.closest?.(backLink) == null) return;
    if (event.timeStamp - tapped >= oneTapMs) {
      tapped = event.timeStamp;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  view.addEventListener?.("click", once, true);
}

export function stepsToApp(state: unknown): number | null {
  return !isInApp(state) ? null : isOver(state) ? -2 : -1;
}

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
      view.history.pushState(isInApp(view.history.state) ? { over: true, app: true } : { over: true }, "");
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

export function goBack(event: MouseEvent): void {
  const steps = stepsToApp(history.state);
  if (steps === null || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  history.go(steps);
}
