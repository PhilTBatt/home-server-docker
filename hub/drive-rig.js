// @ts-check

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {{ path: string, init: RequestInit | undefined, answer: (reply: Response) => void, fail: () => void, open: boolean }} Asked */

export const settle = async () => {
  for (let turn = 0; turn < 12; turn++) await new Promise((done) => setImmediate(done));
};

/** @param {Partial<Look>} [more] @returns {Look} */
export function lookOf(more = {}) {
  return {
    v: 1, n: 1, on: true, want: "real",
    robot: { id: "robot-1", name: "Robot", pretend: false, there: true, ageMs: 40, backMs: 35 },
    driver: null, stopped: "let-go",
    setup: { wheels: "two", top: 60, trim: [0, 0, 0], flip: [false, false, false] },
    menu: false, view: "robot",
    cameras: [{ id: "robot", name: "Robot", kind: "phone", live: true, ageMs: 70 }, { id: "room", name: "Room", kind: "phone", live: true, ageMs: 70 }],
    wheels: [0, 0], at: { x: 0, y: 0, turn: 0 }, battery: null, echoes: [], live: null, wiring: false,
    ...more,
  };
}

/** @param {unknown} body @param {number} [status] */
export const replied = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** @param {number} n @param {number} [ageMs] */
export const pictured = (n, ageMs = 20) => new Response(new Blob([`picture ${n}`]), { status: 200, headers: { "content-type": "image/jpeg", "x-frame": String(n), "x-age-ms": String(ageMs) } });

export function fakeClock() {
  let at = 1000;
  let ids = 0;
  /** @type {Map<number, { at: number, run: () => void }>} */
  const waiting = new Map();
  /** @type {{ name: string, shut: boolean, width: number, height: number, close: () => void }[]} */
  const pictures = [];
  /** @type {((name: string) => Promise<void>) | null} */
  let slowly = null;
  const later = (/** @type {() => void} */ run, /** @type {number} */ ms) => {
    waiting.set(++ids, { at: at + ms, run });
    return ids;
  };
  return {
    pictures,
    /** @param {((name: string) => Promise<void>) | null} by */
    slow: (by) => void (slowly = by),
    waiting: () => waiting.size,
    clock: {
      now: () => at,
      later,
      unlater: (/** @type {number} */ id) => void waiting.delete(id),
      frame: (/** @type {() => void} */ run) => later(run, 16),
      unframe: (/** @type {number} */ id) => void waiting.delete(id),
      picture: async (/** @type {Blob} */ body) => {
        const name = await body.text();
        if (slowly !== null) await slowly(name);
        const one = { name, shut: false, width: 640, height: 480, close: () => void (one.shut = true) };
        pictures.push(one);
        return one;
      },
    },
    /** @param {number} ms */
    async pass(ms) {
      const end = at + ms;
      await settle();
      for (;;) {
        const next = [...waiting].filter(([, one]) => one.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (next === undefined) break;
        waiting.delete(next[0]);
        at = Math.max(at, next[1].at);
        next[1].run();
        await settle();
      }
      at = end;
    },
  };
}

export function fakeHub() {
  /** @type {Asked[]} */
  const asks = [];
  return {
    asks,
    /** @param {string} [part] */
    open: (part = "") => asks.filter((one) => one.open && one.path.includes(part)),
    /** @param {string} path @param {RequestInit} [init] @returns {Promise<Response>} */
    ask: (path, init) => new Promise((done, failed) => {
      /** @type {Asked} */
      const one = {
        path,
        init,
        open: true,
        answer(reply) {
          one.open = false;
          done(reply);
        },
        fail() {
          one.open = false;
          failed(new TypeError("fetch failed"));
        },
      };
      init?.signal?.addEventListener("abort", () => {
        one.open = false;
        failed(new Error("aborted"));
      });
      asks.push(one);
    }),
  };
}

export function fakeCanvas() {
  /** @type {[string, ...unknown[]][]} */
  const calls = [];
  const context = new Proxy(/** @type {Record<string, unknown>} */ ({}), {
    get: (kept, name) => (name in kept ? kept[String(name)] : (/** @type {unknown[]} */ ...given) => void calls.push([String(name), ...given, ...(name === "arc" || name === "fillRect" ? [kept.globalAlpha ?? 1, kept.strokeStyle] : [])])),
    set(kept, name, value) {
      kept[String(name)] = value;
      return true;
    },
  });
  return { calls, context: /** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (context)) };
}
