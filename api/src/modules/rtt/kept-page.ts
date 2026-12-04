export type KeptPage<Value> = {
  read(key: string, fresh: () => Promise<Value>, good: (value: Value) => boolean, again?: (last: Value) => Promise<Value>): Promise<Value>;
  forget(): void;
};

export function createKeptPage<Value>(rereadMs: number | ((value: Value) => number), now: () => number = Date.now): KeptPage<Value> {
  const gapOf = (value: Value) => (typeof rereadMs === "number" ? rereadMs : rereadMs(value));
  let last: { key: string; at: number; value: Value; good: boolean } | null = null;
  return {
    async read(key, fresh, good, again) {
      const at = now();
      if (last !== null && last.key === key) {
        if (at - last.at < gapOf(last.value)) return last.value;
        const held = last;
        const value = await (again !== undefined && held.good ? again(held.value) : fresh());
        const ok = good(value);
        if (!ok && held.good) {
          last = { ...held, at };
          return held.value;
        }
        last = { key, at, value, good: ok };
        return value;
      }
      const value = await fresh();
      last = { key, at, value, good: good(value) };
      return value;
    },
    forget() {
      last = null;
    },
  };
}
