import type { ScreenHere, ScreenPost, ScreenReply, Show, ShowReply, ShownReply } from "./types.js";

export const screenWaitMs = 25_000;
export const screenHereMs = 35_000;
export const shownWaitMs = 4_000;
export const phoneGoneMs = 90_000;
export const mostOldScreens = 100;

export type LightDesk = {
  screen(post: ScreenPost, signal: AbortSignal): Promise<ScreenReply | null>;
  show(show: Show): ShowReply;
  shown(seq: number, signal: AbortSignal): Promise<ShownReply | null>;
  sweep(): void;
  clear(): void;
  waiting(): number;
};

type Up = ScreenHere & { id: string; painted: number; at: number };

export function createLightDesk(now: () => number = () => Date.now()): LightDesk {
  let seq = Math.max(1, Math.floor(now()));
  let nth = seq;
  let showing: Show = { kind: "ready" };
  let phoneAt = now();
  let up: Up | null = null;
  const old = new Set<string>();
  const waiters = new Set<() => void>();

  const stir = () => {
    for (const look of [...waiters]) look();
  };

  function put(show: Show): void {
    seq += 1;
    showing = show;
    stir();
  }

  function sweep(): void {
    if (showing.kind !== "ready" && Math.abs(now() - phoneAt) >= phoneGoneMs) put({ kind: "ready" });
  }

  function here(): ScreenHere | null {
    return up !== null && Math.abs(now() - up.at) < screenHereMs ? { width: up.width, height: up.height, nth: up.nth } : null;
  }

  function until(done: () => boolean, ms: number, signal: AbortSignal): Promise<void> {
    if (done() || signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const end = () => {
        clearTimeout(timer);
        waiters.delete(look);
        signal.removeEventListener("abort", end);
        resolve();
      };
      const look = () => {
        if (done()) end();
      };
      const timer = setTimeout(end, ms);
      waiters.add(look);
      signal.addEventListener("abort", end, { once: true });
    });
  }

  function retire(id: string): void {
    old.add(id);
    for (const first of old) {
      if (old.size <= mostOldScreens) break;
      old.delete(first);
    }
  }

  function takes(post: ScreenPost): boolean {
    if (up?.id === post.id) return true;
    return !old.has(post.id) && (post.seen === 0 || here() === null);
  }

  return {
    async screen(post, signal) {
      sweep();
      if (!takes(post)) return { gone: true };
      if (up !== null && up.id !== post.id) retire(up.id);
      if (up === null || up.id !== post.id) nth += 1;
      up = { nth, id: post.id, width: post.width, height: post.height, painted: post.seen, at: now() };
      stir();
      const gone = () => up !== null && up.id !== post.id;
      await until(() => gone() || seq !== post.seen, screenWaitMs, signal);
      if (signal.aborted) return null;
      return gone() ? { gone: true } : { seq, show: showing };
    },
    show(show) {
      phoneAt = now();
      put(show);
      return { seq, screen: here() };
    },
    async shown(asked, signal) {
      sweep();
      if (asked === seq) phoneAt = now();
      const painted = () => seq === asked && up?.painted === asked && here() !== null;
      await until(() => painted() || seq !== asked, shownWaitMs, signal);
      return signal.aborted ? null : { shown: painted(), screen: here() };
    },
    sweep,
    clear() {
      up = null;
      if (showing.kind !== "ready") put({ kind: "ready" });
      else stir();
    },
    waiting: () => waiters.size,
  };
}
