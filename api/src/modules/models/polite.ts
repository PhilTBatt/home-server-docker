export type Polite = { run<T>(work: () => Promise<T>): Promise<T>; waiting(): number };

export const politeMostWaiting = 6;

export class PoliteBusy extends Error {
  constructor() {
    super("too many questions are already waiting");
    this.name = "PoliteBusy";
  }
}

export function createPolite(options: { gapMs: number; now?: () => number; wait?: (ms: number) => Promise<void>; mostWaiting?: number }): Polite {
  const now = options.now ?? Date.now;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const most = options.mostWaiting ?? politeMostWaiting;
  let last: number | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  return {
    run(work) {
      if (waiting >= most) return Promise.reject(new PoliteBusy());
      waiting++;
      const turn = async () => {
        try {
          const left = last === null ? 0 : last + options.gapMs - now();
          if (left > 0) await wait(left);
          last = now();
          return await work();
        } finally {
          last = now();
          waiting--;
        }
      };
      const next = queue.then(turn, turn);
      queue = next.catch(() => undefined);
      return next;
    },
    waiting: () => waiting,
  };
}
