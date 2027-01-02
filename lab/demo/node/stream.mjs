import { Buffer } from "./buffer.mjs";
import { EventEmitter } from "./events.mjs";

const soon = (run) => queueMicrotask(run);
const early = () => Object.assign(new Error("Premature close"), { code: "ERR_STREAM_PREMATURE_CLOSE" });

class Stream extends EventEmitter {
  constructor() {
    super();
    this.destroyed = false;
    this.closed = false;
    this.errored = null;
  }
  destroy(error) {
    if (this.destroyed) return this;
    this.destroyed = true;
    this.errored = error ?? null;
    const over = (bad) => soon(() => {
      const wrong = bad ?? error;
      if (wrong) this.emit("error", wrong);
      this.closed = true;
      this.emit("close");
    });
    if (this._destroy === undefined) over(null);
    else this._destroy(error ?? null, over);
    return this;
  }
}

const readable = {
  startReading(options = {}) {
    this.queue = [];
    this.flowing = null;
    this.ended = false;
    this.readableEnded = false;
    this.readableObjectMode = options.objectMode === true || options.readableObjectMode === true;
    this.decoder = null;
    this.reading = false;
    if (options.read !== undefined) this._read = options.read;
    if (options.encoding) this.setEncoding(options.encoding);
  },
  setEncoding(encoding) {
    this.decoder = /^utf-?8$/i.test(encoding) ? new TextDecoder() : { decode: (piece) => (piece === undefined ? "" : Buffer.over(piece).toString(encoding)) };
    return this;
  },
  push(piece, encoding) {
    if (piece === null) {
      const last = this.decoder?.decode();
      if (last) this.queue.push(last);
      this.ended = true;
    } else {
      const bytes = this.readableObjectMode || this.decoder !== null ? piece : typeof piece === "string" ? Buffer.from(piece, encoding) : piece;
      this.queue.push(this.decoder !== null && typeof bytes !== "string" ? this.decoder.decode(bytes, { stream: true }) : bytes);
    }
    this.reading = false;
    this.move();
    return this.queue.length < 16;
  },
  move() {
    if (this.moving) return;
    this.moving = true;
    soon(() => {
      this.moving = false;
      if (this.destroyed) return;
      while (this.flowing && this.queue.length > 0) this.emit("data", this.queue.shift());
      if (this.queue.length > 0) return void this.emit("readable");
      if (this.ended) {
        if (this.readableEnded || (this.flowing === null && this.listenerCount("readable") === 0)) return;
        this.readableEnded = true;
        this.emit("end");
        if (this.writableFinished !== false) this.destroy();
        return;
      }
      if (this.flowing && !this.reading && this._read !== undefined) {
        this.reading = true;
        this._read(65536);
      }
    });
  },
  read() {
    const piece = this.queue.shift() ?? null;
    if (piece === null) {
      if (!this.reading && !this.ended && this._read !== undefined) {
        this.reading = true;
        this._read(65536);
      }
      if (this.ended) this.move();
    }
    return piece;
  },
  resume() {
    this.flowing = true;
    this.move();
    return this;
  },
  pause() {
    this.flowing = false;
    return this;
  },
  isPaused() {
    return this.flowing === false;
  },
  pipe(to, options = {}) {
    this.on("data", (piece) => {
      if (to.write(piece) === false) {
        this.pause();
        to.once("drain", () => this.resume());
      }
    });
    if (options.end !== false) this.once("end", () => to.end());
    to.emit("pipe", this);
    return to;
  },
  unpipe() {
    this.removeAllListeners("data");
    return this.pause();
  },
  async *[Symbol.asyncIterator]() {
    let wake = null;
    let wrong = null;
    const nudge = () => wake?.();
    const bad = (error) => {
      wrong = error;
      nudge();
    };
    this.on("readable", nudge);
    this.on("end", nudge);
    this.on("close", nudge);
    this.on("error", bad);
    try {
      for (;;) {
        if (wrong !== null) throw wrong;
        const piece = this.read();
        if (piece !== null) {
          yield piece;
          continue;
        }
        if (this.readableEnded) return;
        if (this.destroyed) throw this.errored ?? early();
        await new Promise((done) => (wake = done));
        wake = null;
      }
    } finally {
      this.off("readable", nudge);
      this.off("end", nudge);
      this.off("close", nudge);
      this.destroy();
    }
  },
};
const writable = {
  startWriting(options = {}) {
    this.writable = true;
    this.writableEnded = false;
    this.writableFinished = false;
    this.writableNeedDrain = false;
    this.writableObjectMode = options.objectMode === true || options.writableObjectMode === true;
    this.waiting = [];
    this.writing = false;
    if (options.write !== undefined) this._write = options.write;
    if (options.final !== undefined) this._final = options.final;
  },
  write(piece, encoding, done) {
    const tell = typeof encoding === "function" ? encoding : done;
    if (this.writableEnded || this.destroyed) {
      const error = Object.assign(new Error("write after end"), { code: this.destroyed ? "ERR_STREAM_DESTROYED" : "ERR_STREAM_WRITE_AFTER_END" });
      soon(() => tell?.(error));
      if (!this.destroyed) this.destroy(error);
      return false;
    }
    this.waiting.push([typeof piece === "string" && !this.writableObjectMode ? Buffer.from(piece, typeof encoding === "string" ? encoding : "utf8") : piece, tell]);
    this.drainOn();
    this.writableNeedDrain = this.waiting.length > 15;
    return !this.writableNeedDrain;
  },
  drainOn() {
    if (this.writing || this.destroyed) return;
    const next = this.waiting.shift();
    if (next === undefined) {
      if (this.writableNeedDrain) {
        this.writableNeedDrain = false;
        soon(() => this.emit("drain"));
      }
      if (this.writableEnded && !this.writableFinished && !this.finishing) {
        this.finishing = true;
        const over = (error) => {
          if (error) return void this.destroy(error);
          this.writableFinished = true;
          this.emit("finish");
          if (this.readableEnded !== false) this.destroy();
        };
        if (this._final === undefined) soon(() => over());
        else this._final(over);
      }
      return;
    }
    this.writing = true;
    this._write(next[0], "buffer", (error) => soon(() => {
      this.writing = false;
      next[1]?.(error);
      if (error) return void this.destroy(error);
      this.drainOn();
    }));
  },
  end(piece, encoding, done) {
    const tell = [piece, encoding, done].find((one) => typeof one === "function");
    if (piece !== undefined && piece !== null && typeof piece !== "function") this.write(piece, typeof encoding === "string" ? encoding : undefined);
    if (tell !== undefined) this.once("finish", tell);
    this.writableEnded = true;
    this.drainOn();
    return this;
  },
  cork() {},
  uncork() {},
  setDefaultEncoding() {
    return this;
  },
};
const give = (kind, ...parts) => {
  for (const part of parts) Object.defineProperties(kind.prototype, Object.fromEntries(Reflect.ownKeys(part).map((name) => [name, { ...Object.getOwnPropertyDescriptor(part, name), enumerable: false }])));
};
const flowsOn = (kind) => {
  const on = EventEmitter.prototype.on;
  kind.prototype.on = function onStream(name, run) {
    on.call(this, name, run);
    if (name === "data" && this.flowing !== false) this.resume();
    if (name === "readable") this.move();
    return this;
  };
  kind.prototype.addListener = kind.prototype.on;
};

export class Readable extends Stream {
  constructor(options) {
    super();
    this.readable = true;
    this.startReading(options);
    if (options?.destroy !== undefined) this._destroy = options.destroy;
  }
  static from(source, options = {}) {
    const steps = typeof source === "string" || source instanceof Uint8Array ? [source][Symbol.iterator]() : (source[Symbol.asyncIterator] ?? source[Symbol.iterator]).call(source);
    return new Readable({
      objectMode: true,
      ...options,
      read() {
        Promise.resolve(steps.next()).then(({ done, value }) => this.push(done ? null : value), (error) => this.destroy(error));
      },
      destroy(error, over) {
        Promise.resolve(steps.return?.()).then(() => over(error), () => over(error));
      },
    });
  }
  static fromWeb(source) {
    const reader = source.getReader();
    return new Readable({
      read() {
        reader.read().then(({ done, value }) => this.push(done ? null : Buffer.over(value)), (error) => this.destroy(error));
      },
      destroy(error, over) {
        reader.cancel(error).then(() => over(error), () => over(error));
      },
    });
  }
}
give(Readable, readable);
flowsOn(Readable);

export class Writable extends Stream {
  constructor(options) {
    super();
    this.startWriting(options);
    if (options?.destroy !== undefined) this._destroy = options.destroy;
  }
}
give(Writable, writable);

export class Duplex extends Stream {
  constructor(options) {
    super();
    this.readable = true;
    this.startReading(options);
    this.startWriting(options);
    if (options?.destroy !== undefined) this._destroy = options.destroy;
  }
}
give(Duplex, readable, writable);
flowsOn(Duplex);

export class Transform extends Duplex {
  constructor(options) {
    super(options);
    if (options?.transform !== undefined) this._transform = options.transform;
    if (options?.flush !== undefined) this._flush = options.flush;
  }
  _read() {
    this.reading = false;
  }
  _write(piece, encoding, done) {
    this._transform(piece, encoding, (error, made) => {
      if (made !== undefined && made !== null) this.push(made);
      done(error);
    });
  }
  _final(done) {
    const over = (error, made) => {
      if (made !== undefined && made !== null) this.push(made);
      if (!error) this.push(null);
      done(error);
    };
    if (this._flush === undefined) over();
    else this._flush(over);
  }
}
export class PassThrough extends Transform {
  _transform(piece, encoding, done) {
    done(null, piece);
  }
}

export function finished(stream, options, done) {
  const tell = typeof options === "function" ? options : done;
  let told = false;
  const over = (error) => {
    if (told) return;
    told = true;
    tell.call(stream, error);
  };
  const reads = stream.readable !== undefined && options?.readable !== false;
  const writes = stream.writableEnded !== undefined && options?.writable !== false;
  const check = () => {
    if ((!reads || stream.readableEnded) && (!writes || stream.writableFinished)) over();
  };
  stream.on("end", check);
  stream.on("finish", check);
  stream.on("error", over);
  stream.on("close", () => {
    check();
    over(stream.errored ?? early());
  });
  if (stream.closed) soon(() => (check(), over(stream.errored ?? early())));
  return () => (told = true);
}
export function pipeline(...given) {
  const list = Array.isArray(given[0]) ? given[0] : given;
  const done = typeof given.at(-1) === "function" ? given.pop() : () => undefined;
  let left = list.length;
  let told = false;
  for (const one of list) {
    finished(one, (error) => {
      left -= 1;
      if (told || (!error && left > 0)) return;
      told = true;
      if (error) for (const other of list) other.destroy(error);
      done(error);
    });
  }
  return list.reduce((from, to) => from.pipe(to));
}
export const addAbortSignal = (signal, stream) => {
  signal.addEventListener("abort", () => stream.destroy(signal.reason), { once: true });
  return stream;
};
export const promises = {
  finished: (stream, options) => new Promise((done, refuse) => finished(stream, options ?? {}, (error) => (error ? refuse(error) : done()))),
  pipeline: (...list) => new Promise((done, refuse) => pipeline(...list, (error) => (error ? refuse(error) : done()))),
};
Object.assign(Stream, { Stream, Readable, Writable, Duplex, Transform, PassThrough, finished, pipeline, addAbortSignal, promises });
export { Stream };
export default Stream;
