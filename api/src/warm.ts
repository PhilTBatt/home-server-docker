export type Warm<T> = { get(): Promise<T>; forget(): void };
export type WarmTimes = { everyMs: number; leadMs: number; goodMs: number };

export function keptWarm<T>(read: () => Promise<T>, times: WarmTimes, now: () => number = Date.now, keep: (value: T) => boolean = () => true): Warm<T> {
  let kept: { at: number; value: Promise<T> } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const fresh = (): Promise<T> => {
    const one = { at: now(), value: read() };
    kept = one;
    one.value.then((value) => {
      if (kept === one && !keep(value)) kept = null;
    }, () => {
      if (kept === one) kept = null;
    });
    return one.value;
  };

  return {
    get() {
      const at = now();
      const value = kept === null || at < kept.at || at - kept.at >= times.goodMs ? fresh() : kept.value;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void fresh().catch(() => undefined);
      }, Math.max(0, times.everyMs - times.leadMs));
      timer.unref?.();
      return value;
    },
    forget() {
      kept = null;
    },
  };
}
