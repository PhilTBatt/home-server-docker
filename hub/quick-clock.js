// @ts-check

const real = { clearTimeout: globalThis.clearTimeout, clearInterval: globalThis.clearInterval, began: performance.now(), today: Date.now(), Date: globalThis.Date };
const turns = 4;
let skipped = 0;
let count = 0;
let going = false;

class Later {
  /** @param {() => void} run @param {number} ms @param {boolean} again */
  constructor(run, ms, again) {
    this.run = run;
    this.ms = Math.max(1, Math.trunc(Number(ms)) || 0);
    this.again = again;
    this.due = quickNow() + this.ms;
    this.order = count += 1;
  }

  ref() {
    return this;
  }

  unref() {
    return this;
  }
}

/** @type {Set<Later>} */
const waiting = new Set();

export function quickNow() {
  return real.began + skipped;
}

async function go() {
  going = true;
  while (waiting.size > 0) {
    for (let turn = 0; turn < turns; turn += 1) await new Promise((done) => setImmediate(done));
    /** @type {Later | null} */
    let next = null;
    for (const one of waiting) if (next === null || one.due < next.due || (one.due === next.due && one.order < next.order)) next = one;
    if (next === null) break;
    skipped += Math.max(0, next.due - quickNow());
    const one = next;
    setImmediate(() => {
      if (!waiting.has(one)) return;
      if (!one.again) waiting.delete(one);
      one.due += one.ms;
      one.order = count += 1;
      one.run();
    });
  }
  going = false;
}

/** @param {boolean} again */
function later(again) {
  return /** @type {any} */ ((/** @type {(...given: any[]) => void} */ run, /** @type {number} */ ms = 0, /** @type {any[]} */ ...given) => {
    const one = new Later(() => run(...given), ms, again);
    waiting.add(one);
    if (!going) void go();
    return one;
  });
}

/** @param {(one: any) => void} own */
function dropped(own) {
  return /** @type {any} */ ((/** @type {any} */ one) => {
    if (one instanceof Later) waiting.delete(one);
    else own(one);
  });
}

globalThis.setTimeout = later(false);
globalThis.setInterval = later(true);
globalThis.clearTimeout = dropped(real.clearTimeout);
globalThis.clearInterval = dropped(real.clearInterval);
performance.now = quickNow;
globalThis.Date = new Proxy(real.Date, {
  construct: (target, given) => (given.length === 0 ? new target(real.today + skipped) : Reflect.construct(target, given)),
  get: (target, name) => (name === "now" ? () => real.today + Math.round(skipped) : Reflect.get(target, name)),
});
