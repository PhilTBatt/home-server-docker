const errorMonitor = Symbol("events.errorMonitor");
export function EventEmitter() {
  EventEmitter.init.call(this);
}
EventEmitter.init = function init() {
  if (this._events === undefined || this._events === Object.getPrototypeOf(this)._events) this._events = Object.create(null);
};
const listOf = (emitter, name) => (emitter._events ??= Object.create(null))[name];
Object.assign(EventEmitter.prototype, {
  _events: undefined,
  on(name, run) {
    return add(this, name, run, false);
  },
  prependListener(name, run) {
    return add(this, name, run, true);
  },
  once(name, run) {
    return add(this, name, onceOf(this, name, run), false);
  },
  prependOnceListener(name, run) {
    return add(this, name, onceOf(this, name, run), true);
  },
  off(name, run) {
    const list = listOf(this, name);
    const at = list?.findLastIndex((one) => one === run || one.listener === run) ?? -1;
    if (at < 0) return this;
    const [gone] = [list[at]];
    const left = list.filter((_, index) => index !== at);
    if (left.length === 0) delete this._events[name];
    else this._events[name] = left;
    if (this._events.removeListener !== undefined) this.emit("removeListener", name, gone.listener ?? gone);
    return this;
  },
  removeAllListeners(name) {
    if (name === undefined) this._events = Object.create(null);
    else if (this._events !== undefined) delete this._events[name];
    return this;
  },
  emit(name, ...args) {
    if (name === "error" && listOf(this, errorMonitor) !== undefined) this.emit(errorMonitor, ...args);
    const list = listOf(this, name);
    if (list === undefined) {
      if (name === "error") throw args[0] instanceof Error ? args[0] : Object.assign(new Error(`Unhandled error. (${args[0]})`), { code: "ERR_UNHANDLED_ERROR", context: args[0] });
      return false;
    }
    for (const run of list) run.apply(this, args);
    return true;
  },
  listeners(name) {
    return (listOf(this, name) ?? []).map((one) => one.listener ?? one);
  },
  rawListeners(name) {
    return [...(listOf(this, name) ?? [])];
  },
  listenerCount(name) {
    return listOf(this, name)?.length ?? 0;
  },
  eventNames() {
    return Reflect.ownKeys(this._events ?? {});
  },
  setMaxListeners() {
    return this;
  },
  getMaxListeners() {
    return 0;
  },
});
EventEmitter.prototype.addListener = EventEmitter.prototype.on;
EventEmitter.prototype.removeListener = EventEmitter.prototype.off;

function add(emitter, name, run, first) {
  if (typeof run !== "function") throw Object.assign(new TypeError('The "listener" argument must be of type function'), { code: "ERR_INVALID_ARG_TYPE" });
  if (listOf(emitter, "newListener") !== undefined) emitter.emit("newListener", name, run.listener ?? run);
  const list = listOf(emitter, name) ?? [];
  emitter._events[name] = first ? [run, ...list] : [...list, run];
  return emitter;
}
function onceOf(emitter, name, run) {
  if (typeof run !== "function") throw Object.assign(new TypeError('The "listener" argument must be of type function'), { code: "ERR_INVALID_ARG_TYPE" });
  let done = false;
  const wrapped = (...args) => {
    if (done) return;
    done = true;
    emitter.off(name, wrapped);
    run.apply(emitter, args);
  };
  wrapped.listener = run;
  return wrapped;
}
export const once = (emitter, name, options = {}) => new Promise((done, refuse) => {
  const over = () => {
    emitter.off(name, good);
    emitter.off("error", bad);
    options.signal?.removeEventListener("abort", left);
  };
  const good = (...args) => (over(), done(args));
  const bad = (error) => (over(), refuse(error));
  const left = () => bad(options.signal.reason);
  if (options.signal?.aborted) return void refuse(options.signal.reason);
  emitter.once(name, good);
  if (name !== "error") emitter.once("error", bad);
  options.signal?.addEventListener("abort", left, { once: true });
});
export const setMaxListeners = () => undefined;
export const getEventListeners = (emitter, name) => emitter.listeners?.(name) ?? [];
Object.assign(EventEmitter, { EventEmitter, once, errorMonitor, setMaxListeners, getEventListeners, defaultMaxListeners: 10, captureRejectionSymbol: Symbol.for("nodejs.rejection") });
export { errorMonitor };
export const defaultMaxListeners = 10;
export default EventEmitter;
