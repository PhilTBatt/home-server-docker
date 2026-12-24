// @ts-check

/** @returns {{ context: any, calls: Record<string, number>, texts: string[] }} */
export function standInCanvas() {
  /** @type {Record<string, number>} */
  const calls = {};
  /** @type {string[]} */
  const texts = [];
  /** @type {any} */
  const known = { canvas: { width: 1920, height: 1080 } };
  const context = new Proxy(known, {
    get: (from, name) => {
      const key = String(name);
      if (Object.hasOwn(from, key)) return from[key];
      return (/** @type {any[]} */ ...given) => {
        calls[key] = (calls[key] ?? 0) + 1;
        if (key === "fillText") texts.push(String(given[0]));
        if (key === "measureText") return { width: String(given[0]).length * 14 };
        if (key === "createImageData" || key === "getImageData") return { width: given[0], height: given[1], data: new Uint8ClampedArray(16) };
        if (key.startsWith("create")) return { addColorStop: () => undefined };
        return undefined;
      };
    },
    set: (from, name, value) => {
      from[String(name)] = value;
      return true;
    },
  });
  return { context, calls, texts };
}

/** @param {number} [from] */
export function handClock(from = 1_000_000) {
  let at = from;
  let id = 0;
  /** @type {Map<number, () => void>} */
  const frames = new Map();
  /** @type {Map<number, { run: () => void, due: number }>} */
  const timers = new Map();
  return {
    now: () => at,
    move: (/** @type {number} */ ms) => void (at += ms),
    ask: (/** @type {() => void} */ run) => {
      frames.set(++id, run);
      return id;
    },
    cancel: (/** @type {number} */ one) => void frames.delete(one),
    later: (/** @type {() => void} */ run, /** @type {number} */ ms) => {
      timers.set(++id, { run, due: at + ms });
      return id;
    },
    unlater: (/** @type {any} */ one) => void timers.delete(one),
    waiting: () => frames.size + timers.size,
    frames: () => frames.size,
    pass(/** @type {number} */ ms, step = 16) {
      for (let gone = 0; gone < ms; gone += step) {
        at += step;
        for (const [one, timer] of [...timers]) {
          if (timer.due > at || !timers.delete(one)) continue;
          timer.run();
        }
        const due = [...frames];
        frames.clear();
        for (const [, run] of due) run();
      }
    },
  };
}
