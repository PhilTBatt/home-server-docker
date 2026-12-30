import type { ScreenAsk, Trouble } from "./api.js";
import type { Screen, Show } from "./types.js";

export type ScreenState = { kind: "showing"; show: Show } | { kind: "gone" } | ({ kind: "lost" } & Trouble);
export type ScreenDeps = {
  ask: ScreenAsk;
  size: () => Screen;
  newId: () => string;
  paint: (state: ScreenState) => Promise<void>;
  wait: (ms: number, signal: AbortSignal) => Promise<void>;
};

export const firstWaitMs = 1_000;
export const mostWaitMs = 15_000;

export function waitAfter(failures: number): number {
  return Math.min(mostWaitMs, firstWaitMs * 2 ** Math.max(0, failures - 1));
}

export function createScreenLoop({ ask, size, newId, paint, wait }: ScreenDeps) {
  let turn: AbortController | null = null;

  const run = async (signal: AbortSignal): Promise<void> => {
    const id = newId();
    const mine = size();
    let seen = 0;
    let failures = 0;
    await paint({ kind: "showing", show: { kind: "ready" } });
    while (!signal.aborted) {
      const got = await ask(id, mine, seen, signal);
      if (signal.aborted) return;
      if (got.kind === "gone") {
        await paint({ kind: "gone" });
        return;
      }
      if (got.kind === "trouble") {
        failures += 1;
        seen = 0;
        await paint({ kind: "lost", words: got.words, login: got.login });
        if (got.login) return;
        await wait(waitAfter(failures), signal);
        continue;
      }
      failures = 0;
      await paint({ kind: "showing", show: got.show });
      if (signal.aborted) return;
      seen = got.seq;
    }
  };

  const stop = (): void => {
    turn?.abort();
    turn = null;
  };

  return {
    start(): void {
      stop();
      turn = new AbortController();
      void run(turn.signal);
    },
    stop,
  };
}

export type ScreenLoop = ReturnType<typeof createScreenLoop>;
