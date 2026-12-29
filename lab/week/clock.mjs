export function installClock(target, start) {
  const real = {
    Date: target.Date,
    setTimeout: target.setTimeout.bind(target),
    clearTimeout: target.clearTimeout.bind(target),
    performance: target.performance,
    perfNow: target.performance.now.bind(target.performance),
  };
  const RealDate = real.Date;
  const began = start;
  let now = start;
  let live = null;
  let made = 0;
  let firing = 0;
  const waiting = new Map();
  const heap = [];

  const read = () => (live === null ? now : Math.max(now, live.at + (real.perfNow() - live.real)));

  const before = (a, b) => a.due < b.due || (a.due === b.due && a.order < b.order);
  const push = (one) => {
    let at = heap.push(one) - 1;
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (!before(heap[at], heap[up])) break;
      [heap[at], heap[up]] = [heap[up], heap[at]];
      at = up;
    }
  };
  const pop = () => {
    const first = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let at = 0;
      for (;;) {
        const left = at * 2 + 1;
        const right = left + 1;
        let least = at;
        if (left < heap.length && before(heap[left], heap[least])) least = left;
        if (right < heap.length && before(heap[right], heap[least])) least = right;
        if (least === at) break;
        [heap[at], heap[least]] = [heap[least], heap[at]];
        at = least;
      }
    }
    return first;
  };
  const nextDue = () => {
    while (heap.length > 0 && waiting.get(heap[0].id) !== heap[0]) pop();
    return heap.length === 0 ? null : heap[0];
  };

  class Clock {
    constructor(id) {
      this.id = id;
      this.held = true;
    }
    ref() {
      this.held = true;
      return this;
    }
    unref() {
      this.held = false;
      return this;
    }
    hasRef() {
      return this.held;
    }
    refresh() {
      const one = waiting.get(this.id);
      if (one !== undefined) add(this, one.run, one.args, one.every, one.wait);
      return this;
    }
    close() {
      waiting.delete(this.id);
      return this;
    }
    [Symbol.toPrimitive]() {
      return this.id;
    }
    [Symbol.dispose]() {
      waiting.delete(this.id);
    }
  }
  const spanOf = (value) => {
    const ms = Number(value);
    return ms >= 1 && ms <= 2147483647 ? Math.trunc(ms) : 1;
  };
  const add = (clock, run, args, every, wait) => {
    const one = { id: clock.id, clock, run, args, every, wait, due: read() + wait, order: ++made };
    waiting.set(clock.id, one);
    push(one);
  };
  const start_ = (run, wait, args, every) => {
    if (typeof run !== "function") throw new TypeError("a timer needs a function");
    const clock = new Clock(++made);
    add(clock, run, args, every, spanOf(wait));
    return target.document === undefined ? clock : clock.id;
  };
  const stop = (clock) => {
    if (clock === undefined || clock === null) return;
    waiting.delete(typeof clock === "object" ? clock.id : Number(clock));
  };
  const fire = (one) => {
    if (one.every) {
      one.due = Math.max(one.due + one.wait, now);
      one.order = ++made;
      push(one);
    } else waiting.delete(one.id);
    firing += 1;
    try {
      one.run.apply(target.document === undefined ? one.clock : target, one.args);
    } catch (error) {
      real.setTimeout(() => {
        throw error;
      }, 0);
    }
  };

  function FakeDate(...given) {
    if (new.target === undefined) return new RealDate(read()).toString();
    return Reflect.construct(RealDate, given.length === 0 ? [read()] : given, new.target === FakeDate ? FakeDate : new.target);
  }
  FakeDate.prototype = RealDate.prototype;
  Object.defineProperty(FakeDate, "now", { value: () => Math.floor(read()), writable: true, configurable: true });
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  Object.defineProperty(FakeDate, "name", { value: "Date" });
  Object.defineProperty(FakeDate, "length", { value: 7 });
  Object.defineProperty(RealDate.prototype, "constructor", { value: FakeDate, writable: true, configurable: true });

  target.Date = FakeDate;
  target.setTimeout = (run, wait, ...args) => start_(run, wait, args, false);
  target.setInterval = (run, wait, ...args) => start_(run, wait, args, true);
  target.clearTimeout = stop;
  target.clearInterval = stop;
  const perfNow = () => read() - began;
  Object.defineProperty(real.performance, "now", { value: perfNow, writable: true, configurable: true });
  if (typeof target.requestAnimationFrame === "function") {
    const frame = target.requestAnimationFrame.bind(target);
    target.requestAnimationFrame = (run) => frame(() => run(perfNow()));
  }
  target.AbortSignal.timeout = (ms) => {
    const stopper = new target.AbortController();
    target.setTimeout(() => stopper.abort(new target.DOMException("The operation was aborted due to timeout", "TimeoutError")), ms);
    return stopper.signal;
  };

  const settledOnce = () => new Promise((done) => real.setTimeout(done, 0));

  return {
    now: read,
    real,
    fired: () => firing,
    timers: () => waiting.size,
    timersBy: () => {
      const by = {};
      for (const one of waiting.values()) {
        const key = `${one.every ? "every" : "once"} ${one.wait}`;
        by[key] = (by[key] ?? 0) + 1;
      }
      return by;
    },
    async advance(to, settle = settledOnce) {
      if (live !== null) throw new Error("the clock is running by itself");
      for (;;) {
        const next = nextDue();
        if (next === null || next.due > to) break;
        pop();
        now = Math.max(now, next.due);
        fire(next);
        await settle();
      }
      now = Math.max(now, to);
      await settle();
    },
    run() {
      if (live !== null) return;
      live = { at: now, real: real.perfNow(), stop: false };
      const mine = live;
      const beat = () => {
        if (mine.stop) return;
        const at = read();
        for (let most = 0; most < 5000; most += 1) {
          const next = nextDue();
          if (next === null || next.due > at) break;
          pop();
          now = Math.max(now, next.due);
          fire(next);
        }
        real.setTimeout(beat, 4);
      };
      beat();
    },
    hold() {
      if (live === null) return;
      now = read();
      live.stop = true;
      live = null;
    },
    move(to) {
      now = Math.max(now, to);
    },
  };
}
