import { useLayoutEffect, useRef } from "preact/hooks";

type Steps = Pick<History, "state" | "back" | "go">;
type View = {
  history: Steps & Pick<History, "pushState">;
  addEventListener: (type: "popstate", work: () => void) => void;
  setTimeout: (work: () => void, ms: number) => unknown;
};

type Arrived = { location: Pick<Location, "pathname" | "search" | "hash">; history: Pick<History, "state" | "replaceState">; addEventListener?: (type: "click", work: (event: MouseEvent) => void, first: boolean) => void };

export const oneTapMs = 1000;
export const stayedMs = 3000;
export const backLink = 'a[aria-label="Back to the hub"]';

const isOver = (state: unknown): boolean => typeof state === "object" && state !== null && (state as { over?: unknown }).over === true;
const deepOf = (state: unknown): number => {
  if (!isOver(state)) return 0;
  const { deep } = state as { deep?: unknown };
  return typeof deep === "number" && Number.isInteger(deep) && deep > 1 ? deep : 1;
};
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

let after: (() => void) | null = null;

const takeBack = (history: Steps, by: number): void => {
  if (by === 1) history.back();
  else history.go(-by);
};

export function pastOver(view: { history: Steps }, work: () => void): void {
  const deep = deepOf(view.history.state);
  if (deep === 0) {
    work();
    return;
  }
  after = work;
  takeBack(view.history, deep);
}

export function stepsToApp(state: unknown): number | null {
  return !isInApp(state) ? null : -1 - deepOf(state);
}

export function createBack(view: View) {
  const layers: { close: () => void; asked: boolean }[] = [];
  let step = deepOf(view.history.state);
  let leaving = false;
  const settle = () => {
    if (leaving) return;
    for (const layer of layers) layer.asked = false;
    if (step > layers.length) {
      const by = step - layers.length;
      step = layers.length;
      leaving = true;
      takeBack(view.history, by);
      return;
    }
    while (step < layers.length) {
      step += 1;
      view.history.pushState({ over: true, ...(step > 1 ? { deep: step } : {}), ...(isInApp(view.history.state) ? { app: true } : {}) }, "");
    }
  };
  const later = () => {
    view.setTimeout(settle, 0);
  };
  view.addEventListener("popstate", () => {
    const was = step;
    step = deepOf(view.history.state);
    leaving = false;
    if (after !== null) {
      if (step > 0) {
        takeBack(view.history, step);
        return;
      }
      const work = after;
      after = null;
      work();
      view.setTimeout(settle, stayedMs);
      return;
    }
    const up = layers.filter((layer) => !layer.asked);
    for (const layer of was > step ? up.slice(step - was).reverse() : []) {
      layer.asked = true;
      layer.close();
    }
    later();
  });
  if (step > 0) later();
  return (close: () => void): (() => void) => {
    const layer = { close, asked: false };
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
  useLayoutEffect(() => {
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
