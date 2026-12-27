import type { FastifyReply } from "fastify";

export type Waits = { stir(): void; until(ready: () => boolean, ms: number, reply: Pick<FastifyReply, "raw">): Promise<boolean>; close(): void; size(): number };

export function createWaits(): Waits {
  const waiting = new Set<() => void>();
  let stirred = false;
  let closed = false;
  const lookAll = (): void => {
    for (const look of [...waiting]) look();
  };
  return {
    stir() {
      if (stirred || waiting.size === 0) return;
      stirred = true;
      queueMicrotask(() => {
        stirred = false;
        lookAll();
      });
    },
    until(ready, ms, reply) {
      if (closed || ready()) return Promise.resolve(true);
      return new Promise((resolve) => {
        const finish = (here: boolean): void => {
          if (!waiting.delete(look)) return;
          clearTimeout(timer);
          reply.raw.off("close", gone);
          resolve(here);
        };
        const look = (): void => {
          if (closed || ready()) finish(true);
        };
        const gone = (): void => finish(false);
        const timer = setTimeout(() => finish(true), ms);
        waiting.add(look);
        reply.raw.on("close", gone);
      });
    },
    close() {
      closed = true;
      lookAll();
    },
    size: () => waiting.size,
  };
}
