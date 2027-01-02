import type { Made, Step, Where, Why } from "./scan.js";

export type ToScanWorker =
  | { kind: "look"; id: number; bitmap: ImageBitmap }
  | { kind: "keep"; id: number; camera: number; bitmap: ImageBitmap }
  | { kind: "drop"; id: number }
  | { kind: "clear" }
  | { kind: "make"; line: number }
  | { kind: "lend"; line: number; port: MessagePort }
  | { kind: "borrow"; port: MessagePort };
export type FromScanWorker =
  | { kind: "looked"; id: number; where: Where | null }
  | { kind: "kept"; id: number; where: Where | null }
  | { kind: "step"; step: Step; share: number }
  | { kind: "made"; made: Made }
  | { kind: "failed"; why: Why }
  | { kind: "short" };
export type Making = { ok: true; made: Made } | { ok: false; why: Why | "broke" | "cancelled" };

export type WorkerLike = { postMessage(message: ToScanWorker, moved: Transferable[]): void; terminate(): void; onmessage: ((event: { data: FromScanWorker }) => void) | null; onerror: ((event: unknown) => void) | null };
export type Link = ReturnType<typeof createLink>;

export const openWorker = (): WorkerLike => new Worker(new URL("./scan-worker.js", import.meta.url), { type: "module" }) as unknown as WorkerLike;

export function createLink(broke: () => void, open: () => WorkerLike = openWorker, channel: () => { port1: MessagePort; port2: MessagePort } = () => new MessageChannel()) {
  let keeper: WorkerLike | null = null;
  let next = 1;
  const waiting = new Map<number, (where: Where | null) => void>();
  let maker: { worker: WorkerLike; done: (out: Making) => void; tell: (step: Step, share: number) => void } | null = null;

  const end = (out: Making) => {
    const was = maker;
    maker = null;
    was?.worker.terminate();
    was?.done(out);
  };
  const settle = () => {
    const left = [...waiting.values()];
    waiting.clear();
    for (const done of left) done(null);
  };
  const stop = () => {
    const was = keeper;
    keeper = null;
    was?.terminate();
    end({ ok: false, why: "cancelled" });
    settle();
  };
  const fail = () => {
    stop();
    broke();
  };
  const live = (): WorkerLike => {
    if (keeper !== null) return keeper;
    const made = open();
    made.onmessage = ({ data }) => {
      if (data.kind === "short") return end({ ok: false, why: "broke" });
      if (data.kind !== "looked" && data.kind !== "kept") return;
      const done = waiting.get(data.id);
      waiting.delete(data.id);
      done?.(data.where);
    };
    made.onerror = () => {
      if (keeper === made) fail();
    };
    keeper = made;
    return made;
  };
  const ask = (message: ToScanWorker & { id: number; bitmap: ImageBitmap }): Promise<Where | null> =>
    new Promise((done) => {
      waiting.set(message.id, done);
      try {
        live().postMessage(message, [message.bitmap]);
      } catch {
        message.bitmap.close();
        fail();
      }
    });
  const number = (): number => next++;

  return {
    look: (bitmap: ImageBitmap): Promise<Where | null> => ask({ kind: "look", id: number(), bitmap }),
    async keep(bitmap: ImageBitmap, camera: number): Promise<{ id: number; where: Where | null }> {
      const id = number();
      return { id, where: await ask({ kind: "keep", id, camera, bitmap }) };
    },
    drop: (id: number) => keeper?.postMessage({ kind: "drop", id }, []),
    clear: () => keeper?.postMessage({ kind: "clear" }, []),
    make(line: number, tell: (step: Step, share: number) => void): Promise<Making> {
      end({ ok: false, why: "cancelled" });
      return new Promise((done) => {
        try {
          const worker = open();
          maker = { worker, done, tell };
          worker.onmessage = ({ data }) => {
            if (maker?.worker !== worker) return;
            if (data.kind === "step") maker.tell(data.step, data.share);
            else if (data.kind === "made") end({ ok: true, made: data.made });
            else if (data.kind === "failed") end({ ok: false, why: data.why });
          };
          worker.onerror = () => {
            if (maker?.worker === worker) end({ ok: false, why: "broke" });
          };
          const { port1, port2 } = channel();
          worker.postMessage({ kind: "borrow", port: port2 }, [port2]);
          live().postMessage({ kind: "lend", line, port: port1 }, [port1]);
        } catch {
          if (maker === null) done({ ok: false, why: "broke" });
          else end({ ok: false, why: "broke" });
        }
      });
    },
    cancel: () => end({ ok: false, why: "cancelled" }),
    close: stop,
  };
}
