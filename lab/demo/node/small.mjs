import { EventEmitter } from "./events.mjs";
import { Transform } from "./stream.mjs";
import { Buffer } from "./buffer.mjs";

const notFound = (name) => Object.assign(new Error(`getaddrinfo ENOTFOUND ${name}`), { code: "ENOTFOUND", syscall: "getaddrinfo" });
export const totalmem = () => 8_160_000_000;
export const freemem = () => 2_900_000_000;
export const uptime = () => 4 * 86_400 + 5_000;
export const tmpdir = () => "/tmp";
export const homedir = () => "/home/demo";
export const hostname = () => "demo-hub";
export const platform = () => "linux";
export const networkInterfaces = () => ({ lo: [{ address: "127.0.0.1", family: "IPv4", internal: true }] });
export const cpus = () => [{}, {}, {}, {}];
export const loadavg = () => [0.6, 0.5, 0.4];
export const type = () => "Linux";
export const release = () => "demo";
export const arch = () => "x64";
export const EOL = "\n";

export const isMainThread = true;
export const threadId = 0;
export const parentPort = null;
export const workerData = null;
export class Worker extends EventEmitter {
  constructor() {
    super();
    queueMicrotask(() => {
      if (this.listenerCount("error") > 0) this.emit("error", new Error("The demo has no second program"));
      this.emit("exit", 1);
    });
  }
  postMessage() {}
  async terminate() {
    return 1;
  }
  ref() {}
  unref() {}
}
export function spawn() {
  const made = Object.assign(new EventEmitter(), { stdin: new Transform(), stdout: new Transform(), stderr: new Transform(), kill: () => true, pid: undefined });
  queueMicrotask(() => made.emit("error", Object.assign(new Error("spawn ENOENT"), { code: "ENOENT", syscall: "spawn" })));
  return made;
}
export const execFile = (...args) => void queueMicrotask(() => args.at(-1)?.(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" })));
export const fork = spawn;
export const exec = execFile;
export function createSocket() {
  const made = new EventEmitter();
  return Object.assign(made, {
    bind: (...args) => void queueMicrotask(() => (args.find((one) => typeof one === "function")?.(), made.emit("listening"))),
    send: (...args) => void queueMicrotask(() => args.at(-1)?.(Object.assign(new Error("send ENETUNREACH"), { code: "ENETUNREACH", syscall: "send" }))),
    close: (done) => done?.(),
    setBroadcast() {},
    unref() {},
    ref() {},
    address: () => ({ address: "127.0.0.1", port: 1 }),
  });
}
const lookupNone = async (name) => {
  throw notFound(name);
};
export const lookup = (name, options, done) => {
  const tell = [options, done].find((one) => typeof one === "function");
  if (tell === undefined) return lookupNone(name);
  queueMicrotask(() => tell(notFound(name)));
};
export class Resolver {
  setServers() {}
  cancel() {}
}
for (const name of ["resolve", "resolve4", "resolve6", "resolveTxt", "resolveMx", "reverse"]) Resolver.prototype[name] = lookupNone;
export const promises = { lookup: lookupNone, Resolver };

const channels = new Map();
class Channel {
  constructor(name) {
    this.name = name;
    this.runs = new Set();
  }
  get hasSubscribers() {
    return this.runs.size > 0;
  }
  publish(message) {
    for (const run of this.runs) run(message, this.name);
  }
  subscribe(run) {
    this.runs.add(run);
  }
  unsubscribe(run) {
    return this.runs.delete(run);
  }
}
export const channel = (name) => channels.get(name) ?? channels.set(name, new Channel(name)).get(name);
export const subscribe = (name, run) => channel(name).subscribe(run);
export const unsubscribe = (name, run) => channel(name).unsubscribe(run);
export const tracingChannel = (name) => {
  const names = ["start", "end", "asyncStart", "asyncEnd", "error"];
  const made = Object.fromEntries(names.map((one) => [one, channel(`tracing:${name}:${one}`)]));
  return Object.assign(made, { get hasSubscribers() { return names.some((one) => made[one].hasSubscribers); }, traceSync: (run, _, self, ...args) => run.apply(self, args), tracePromise: (run, _, self, ...args) => run.apply(self, args) });
};
export class AsyncResource {
  constructor(name) {
    this.type = name;
  }
  runInAsyncScope(run, self, ...args) {
    return run.apply(self, args);
  }
  emitDestroy() {
    return this;
  }
  static bind(run) {
    return run;
  }
}
export class AsyncLocalStorage {
  run(value, run, ...args) {
    this.value = value;
    return run(...args);
  }
  getStore() {
    return this.value;
  }
}
export const performance = globalThis.performance;
export const createRequire = () => () => {
  throw Object.assign(new Error("Cannot find module"), { code: "MODULE_NOT_FOUND" });
};
export const syncBuiltinESMExports = () => undefined;
export const http2none = {};
export class StringDecoder {
  constructor(encoding = "utf8") {
    this.encoding = encoding;
    this.decoder = new TextDecoder();
  }
  write(piece) {
    return this.encoding.startsWith("utf") ? this.decoder.decode(piece, { stream: true }) : Buffer.from(piece).toString(this.encoding);
  }
  end(piece) {
    const text = piece === undefined ? "" : this.write(piece);
    return `${text}${this.encoding.startsWith("utf") ? this.decoder.decode() : ""}`;
  }
}

const table = Int32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});
export function crc32(value, before = 0) {
  const bytes = typeof value === "string" ? Buffer.from(value) : value;
  let sum = ~before;
  for (const byte of bytes) sum = (sum >>> 8) ^ table[(sum ^ byte) & 255];
  return ~sum >>> 0;
}
async function through(kind, bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(kind);
  return Buffer.from(await new Response(stream).arrayBuffer());
}
const zip = (make) => (value, options, done) => {
  const tell = done ?? options;
  through(make(), value).then((made) => tell(null, made), (error) => tell(Object.assign(error, { code: "Z_DATA_ERROR" })));
};
export const inflateRaw = zip(() => new DecompressionStream("deflate-raw"));
export const deflateRaw = zip(() => new CompressionStream("deflate-raw"));
export const inflate = zip(() => new DecompressionStream("deflate"));
export const deflate = zip(() => new CompressionStream("deflate"));
export const gunzip = zip(() => new DecompressionStream("gzip"));
export const gzip = zip(() => new CompressionStream("gzip"));
export function createInflateRaw() {
  const kind = new DecompressionStream("deflate-raw");
  const writer = kind.writable.getWriter();
  const reader = kind.readable.getReader();
  let reading = null;
  return new Transform({
    transform(piece, _, done) {
      reading ??= (async () => {
        for (let got = await reader.read(); !got.done; got = await reader.read()) this.push(Buffer.over(got.value));
      })();
      reading.catch(() => undefined);
      writer.write(piece).then(() => done(), done);
    },
    flush(done) {
      writer.close().then(() => reading).then(() => done(), done);
    },
  });
}
function stored(bytes) {
  const out = [];
  for (let at = 0; at < Math.max(1, bytes.length); at += 65535) {
    const part = bytes.subarray(at, at + 65535);
    const head = Buffer.alloc(5);
    head[0] = at + 65535 >= bytes.length ? 1 : 0;
    head.writeUInt16LE(part.length, 1);
    head.writeUInt16LE(65535 - part.length, 3);
    out.push(head, part);
  }
  return Buffer.concat(out);
}
export const deflateRawSync = (value) => stored(Buffer.from(value));
export function deflateSync(value) {
  let one = 1;
  let two = 0;
  for (const byte of value) {
    one = (one + byte) % 65521;
    two = (two + one) % 65521;
  }
  const end = Buffer.alloc(4);
  end.writeUInt32BE(((two << 16) | one) >>> 0);
  return Buffer.concat([Buffer.from([0x78, 0x01]), stored(Buffer.from(value)), end]);
}
export const constants = {};
export default { totalmem, freemem, uptime, tmpdir, homedir, hostname, platform, networkInterfaces, cpus, loadavg, type, release, arch, EOL, isMainThread, threadId, parentPort, workerData, Worker, spawn, execFile, fork, exec, createSocket, lookup, Resolver, promises, channel, subscribe, unsubscribe, tracingChannel, AsyncResource, AsyncLocalStorage, performance, createRequire, syncBuiltinESMExports, StringDecoder, crc32, inflateRaw, deflateRaw, inflate, deflate, gunzip, gzip, createInflateRaw, deflateRawSync, deflateSync, constants };
