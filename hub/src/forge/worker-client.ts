import type { SnapAsk } from "./breaking.js";
import type { Design } from "./model.js";
import { engineFailed, workerFile, type Answer, type Ask, type Drop, type Envelope } from "./protocol.js";

export type WorkerLike = { postMessage(message: unknown): void; terminate(): void; onmessage: ((event: { data: unknown }) => void) | null; onerror: ((event: unknown) => void) | null };
export type Forge = ReturnType<typeof createForge>;

export function createForge(start: () => WorkerLike = () => new Worker(workerFile, { type: "module" }) as unknown as WorkerLike) {
  let worker: WorkerLike | null = null;
  let next = 1;
  const waiting = new Map<number, (answer: Answer) => void>();
  const fail = () => {
    for (const done of waiting.values()) done({ kind: "failed", words: engineFailed });
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  const live = (): WorkerLike => {
    if (worker !== null) return worker;
    const made = start();
    made.onmessage = (event) => {
      const { id, body } = event.data as Envelope<Answer>;
      const done = waiting.get(id);
      waiting.delete(id);
      done?.(body);
    };
    made.onerror = fail;
    worker = made;
    return made;
  };
  const ask = (body: Ask, stop?: AbortSignal): Promise<Answer> =>
    new Promise((done) => {
      const id = next;
      next += 1;
      const dropped = () => {
        if (!waiting.delete(id)) return;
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
