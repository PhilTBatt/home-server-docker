import type { SnapAsk } from "./breaking.js";
import type { Design } from "./model.js";
import { engineFailed, engineStopped, workerFile, type Answer, type Ask, type Drop, type Envelope } from "./protocol.js";

export type WorkerLike = { postMessage(message: unknown): void; terminate(): void; onmessage: ((event: { data: unknown }) => void) | null; onerror: ((event: unknown) => void) | null };
export const quietMs = 120_000;
export type Forge = ReturnType<typeof createForge>;

export function createForge(start: () => WorkerLike = () => new Worker(workerFile, { type: "module" }) as unknown as WorkerLike, quiet = quietMs) {
  let worker: WorkerLike | null = null;
  let answered = false;
  let watch: ReturnType<typeof setTimeout> | null = null;
  let next = 1;
  const waiting = new Map<number, (answer: Answer) => void>();
  const unwatch = () => {
    if (watch !== null) clearTimeout(watch);
    watch = null;
  };
  const fail = () => {
    const words = answered ? engineStopped : engineFailed;
    const left = [...waiting.values()];
    unwatch();
    waiting.clear();
    worker?.terminate();
    worker = null;
    answered = false;
    for (const done of left) done({ kind: "failed", words });
  };
  const listen = () => {
    if (watch === null && waiting.size > 0) watch = setTimeout(fail, quiet);
  };
  const live = (): WorkerLike => {
    if (worker !== null) return worker;
    const made = start();
    made.onmessage = (event) => {
      const { id, body } = event.data as Envelope<Answer>;
      const done = waiting.get(id);
      waiting.delete(id);
      answered = true;
      unwatch();
      listen();
      done?.(body);
    };
    made.onerror = () => {
      if (worker === made) fail();
    };
    worker = made;
    return made;
  };
  const ask = (body: Ask, stop?: AbortSignal): Promise<Answer> =>
    new Promise((done) => {
      const id = next;
      next += 1;
      const dropped = () => {
        if (!waiting.delete(id)) return;
        if (waiting.size === 0) unwatch();
        worker?.postMessage({ id, body: { kind: "drop" } } satisfies Envelope<Drop>);
        done({ kind: "failed", words: "Stopped." });
      };
      waiting.set(id, done);
      if (stop?.aborted === true) {
        waiting.delete(id);
        return done({ kind: "failed", words: "Stopped." });
      }
      stop?.addEventListener("abort", dropped, { once: true });
      try {
        live().postMessage({ id, body } satisfies Envelope<Ask>);
        listen();
      } catch {
        fail();
      }
    });
  return {
    build: (design: Design) => ask({ kind: "build", design }),
    check: (design: Design) => ask({ kind: "check", design }),
    run: (design: Design) => ask({ kind: "run", design }),
    mark: (design: Design, about: SnapAsk, stop?: AbortSignal) => ask({ kind: "mark", design, ask: about }, stop),
    snap: (design: Design, about: SnapAsk, stop?: AbortSignal) => ask({ kind: "snap", design, ask: about }, stop),
    draw: (design: Design) => ask({ kind: "draw", design }),
    file: (design: Design, as: "stl" | "3mf") => ask({ kind: "export", design, as }),
    ask,
    stop: fail,
  };
}
