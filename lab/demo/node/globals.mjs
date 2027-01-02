import { Buffer } from "./buffer.mjs";

const began = performance.now();
const numbers = new Map();
class Timer {
  constructor(start, stop, run, args, wait) {
    Object.assign(this, { start, stop, run, args, wait });
    this.begin();
  }
  begin() {
    this.number = this.start.call(globalThis, this.run, this.wait, ...this.args);
  }
  ref() {
    return this;
  }
  unref() {
    return this;
  }
  hasRef() {
    return true;
  }
  refresh() {
    this.stop.call(globalThis, this.number);
    this.begin();
    return this;
  }
  close() {
    this.stop.call(globalThis, this.number);
  }
  [Symbol.toPrimitive]() {
    numbers.set(this.number, this);
    return this.number;
  }
}
const { setTimeout: later, clearTimeout: notLater, setInterval: often, clearInterval: notOften } = globalThis;
const stopper = (stop) => (timer) => (timer instanceof Timer ? timer.close() : stop.call(globalThis, timer));
globalThis.setTimeout = (run, wait, ...args) => new Timer(later, notLater, run, args, wait);
globalThis.setInterval = (run, wait, ...args) => new Timer(often, notOften, run, args, wait);
globalThis.clearTimeout = stopper(notLater);
globalThis.clearInterval = stopper(notOften);
globalThis.setImmediate = (run, ...args) => setTimeout(run, 0, ...args);
globalThis.clearImmediate = globalThis.clearTimeout;
globalThis.Buffer = Buffer;
globalThis.global = globalThis;
const hrtime = (before) => {
  const now = performance.now() - began;
  const whole = [Math.floor(now / 1000), Math.floor((now % 1000) * 1e6)];
  return before === undefined ? whole : [whole[0] - before[0] - (whole[1] < before[1] ? 1 : 0), (whole[1] - before[1] + 1e9) % 1e9];
};
hrtime.bigint = () => BigInt(Math.round((performance.now() - began) * 1e6));
const nothing = () => globalThis.process;
globalThis.process = {
  env: {}, argv: ["node", "/app/dist/server.js"], execArgv: [], execPath: "/usr/bin/node", pid: 7, ppid: 1, platform: "linux", arch: "x64", version: "v26.0.0", versions: { node: "26.0.0" }, exitCode: undefined, title: "demo",
  cwd: () => "/app", uptime: () => (performance.now() - began) / 1000, hrtime,
  nextTick: (run, ...args) => queueMicrotask(() => run(...args)),
  memoryUsage: Object.assign(() => ({ rss: 190_000_000, heapTotal: 120_000_000, heapUsed: 90_000_000, external: 4_000_000, arrayBuffers: 2_000_000 }), { rss: () => 190_000_000 }),
  cpuUsage: () => ({ user: Math.round((performance.now() - began) * 80), system: Math.round((performance.now() - began) * 20) }),
  getuid: () => 1000, getgid: () => 1000, umask: () => 0o22, emitWarning() {}, binding() {}, features: {}, release: { name: "node" },
  exit(code) {
    throw new Error(`The hub stopped itself (${code ?? 0})`);
  },
  kill: () => true,
  stdout: { write: (text) => (globalThis.demoLog?.(text), true), isTTY: false, fd: 1, on() {}, once() {}, removeListener() {} },
  stderr: { write: (text) => (globalThis.demoLog?.(text), true), isTTY: false, fd: 2, on() {}, once() {}, removeListener() {} },
  on: nothing, once: nothing, off: nothing, emit: () => false, removeListener: nothing, addListener: nothing, listenerCount: () => 0, listeners: () => [],
};
