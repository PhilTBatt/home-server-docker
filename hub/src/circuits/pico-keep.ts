type Bytes = { whole: Uint8Array; copy: Uint8Array; after: number };

function bytesOf(buffer: ArrayBuffer): Bytes {
  const whole = new Uint8Array(buffer);
  const after = whole[whole.length - 1] ?? 0;
  let end = whole.length;
  while (end > 0 && whole[end - 1] === after) end -= 1;
  return { whole, copy: whole.slice(0, end), after };
}

export function keep(roots: readonly object[]): () => void {
  const seen = new Set<object>();
  const waiting: object[] = [];
  const buffers: Bytes[] = [];
  const lists: { list: unknown[]; was: unknown[] }[] = [];
  const maps: { map: Map<unknown, unknown>; was: [unknown, unknown][] }[] = [];
  const sets: { set: Set<unknown>; was: unknown[] }[] = [];
  const things: { thing: Record<string, unknown>; keys: string[]; was: unknown[] }[] = [];
  const look = (value: unknown): void => {
    if (typeof value !== "object" || value === null || seen.has(value)) return;
    seen.add(value);
    waiting.push(value);
  };
  roots.forEach(look);
  for (let one = waiting.pop(); one !== undefined; one = waiting.pop()) {
    if (ArrayBuffer.isView(one)) look(one.buffer);
    else if (one instanceof ArrayBuffer) buffers.push(bytesOf(one));
    else if (Array.isArray(one)) {
      const was: unknown[] = one.slice();
      was.forEach(look);
      lists.push({ list: one, was });
    } else if (one instanceof Map) {
      const was = [...one] as [unknown, unknown][];
      was.flat().forEach(look);
      maps.push({ map: one, was });
    } else if (one instanceof Set) {
      const was: unknown[] = [...one];
      was.forEach(look);
      sets.push({ set: one, was });
    } else {
      const thing = one as Record<string, unknown>;
      const keys = Object.keys(thing);
      const was = keys.map((key) => thing[key]);
      was.forEach(look);
      things.push({ thing, keys, was });
    }
  }
  return () => {
    for (const { whole, copy, after } of buffers) {
      whole.set(copy);
      whole.fill(after, copy.length);
    }
    for (const { list, was } of lists) {
      list.length = was.length;
      for (let at = 0; at < was.length; at += 1) {
        if (at in was) list[at] = was[at];
        else delete list[at];
      }
    }
    for (const { map, was } of maps) {
      map.clear();
      for (const [key, value] of was) map.set(key, value);
    }
    for (const { set, was } of sets) {
      set.clear();
      for (const value of was) set.add(value);
    }
    for (const { thing, keys, was } of things) keys.forEach((key, at) => void (thing[key] = was[at]));
  };
}
