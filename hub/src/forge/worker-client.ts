import type { Design } from "./model.js";
import { engineFailed, workerFile, type Answer, type Ask, type Envelope } from "./protocol.js";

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
  const ask = (body: Ask): Promise<Answer> =>
    new Promise((done) => {
      const id = next;
      next += 1;
      waiting.set(id, done);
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
    draw: (design: Design) => ask({ kind: "draw", design }),
    file: (design: Design, as: "stl" | "3mf") => ask({ kind: "export", design, as }),
    ask,
    stop: fail,
  };
}
