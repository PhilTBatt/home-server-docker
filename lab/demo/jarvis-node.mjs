import { readFile } from "node:fs/promises";
import { soundAsWords } from "./jarvis-words.mjs";

const RealDate = globalThis.Date;
const world = { hub: "http://api:3000", env: {}, fetch: null, claude: null, offset: 0, print: () => {}, over: () => {} };
const claudeHost = "api.anthropic.com";
const hubHost = "http://api:3000";
export const cantHear = "the demo can't listen to real sound, only to typed words";

export function settle(given) {
  Object.assign(world, given);
}

export class Date extends RealDate {
  constructor(...given) {
    if (given.length === 0) super(RealDate.now() + world.offset);
    else super(...given);
  }

  static now() {
    return RealDate.now() + world.offset;
  }
}

export const setTimeout = (...given) => globalThis.setTimeout(...given);
export const clearTimeout = (timer) => globalThis.clearTimeout(timer);
export const setInterval = (...given) => globalThis.setInterval(...given);
export const clearInterval = (timer) => globalThis.clearInterval(timer);

const away = (url) => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(`nothing at ${url}`), { code: "ENOTFOUND" }) });

const typed = new Set();
const surelyHeard = (path, init) => {
  const [, id, what] = /^\/talk\/([0-9a-f]+)\/(ask|answer)$/.exec(path) ?? [];
  if (id === undefined) return null;
  if (what === "answer") return typed.delete(id) ? Response.json({ answer: "yes" }) : null;
  if (!/^\{"question":"Heard /.test(String(init.body))) return null;
  typed.add(id);
  return Response.json({ done: true });
};

export async function fetch(input, init = {}) {
  const address = typeof input === "string" ? input : (input.url ?? String(input));
  init.signal?.throwIfAborted();
  if (address.startsWith(hubHost)) {
    const { redirect, ...rest } = init;
    const path = address.slice(hubHost.length);
    return surelyHeard(path, init) ?? (world.fetch ?? globalThis.fetch)(`${world.hub}${path}`, rest);
  }
  if (new URL(address).hostname === claudeHost) return world.claude(new Request(address, { method: init.method, headers: init.headers, body: init.body }), init.signal);
  throw away(address);
}

function listeners() {
  const all = new Map();
  return {
    on(name, run) {
      all.set(name, [...(all.get(name) ?? []), run]);
      return this;
    },
    once(name, run) {
      const first = (...given) => {
        this.off(name, first);
        run(...given);
      };
      return this.on(name, first);
    },
    off(name, run) {
      all.set(name, (all.get(name) ?? []).filter((one) => one !== run));
      return this;
    },
    emit(name, ...given) {
      for (const run of all.get(name) ?? []) run(...given);
      return (all.get(name) ?? []).length > 0;
    },
  };
}

const out = { isTTY: false, write: (text) => (world.print(String(text)), true) };
export const process = {
  ...listeners(),
  stdin: { terminal: true },
  stdout: out,
  stderr: out,
  argv: ["node", "jarvis.js"],
  execPath: "node",
  platform: "linux",
  arch: "x64",
  pid: 1,
  exitCode: 0,
  get env() {
    return world.env;
  },
  exit: () => world.over(),
  kill: () => false,
  removeListener(name, run) {
    return this.off(name, run);
  },
};

export function createReadStream(path) {
  const stream = listeners();
  const reading = readFile(path, "utf8");
  reading.then(() => stream.emit("open"), (error) => stream.emit("error", error));
  return Object.assign(stream, {
    destroy: () => stream,
    async *[Symbol.asyncIterator]() {
      yield await reading;
    },
  });
}

const windows = new Set();
export const closeWindows = () => {
  for (const one of [...windows]) one.close();
};

async function* linesOf(input) {
  let left = "";
  const decoder = new TextDecoder();
  for await (const chunk of input) {
    const lines = (left + (typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true }))).split(/\r?\n/);
    left = lines.pop();
    yield* lines;
  }
  if (left !== "") yield left;
}

export function createInterface({ input }) {
  const lines = listeners();
  let over = false;
  const close = () => {
    if (over) return;
    over = true;
    windows.delete(lines);
    lines.emit("close");
  };
  const waited = async function* waited() {
    if (input !== process.stdin) return yield* linesOf(input);
    await new Promise((done) => (over ? done() : lines.once("close", done)));
  };
  if (input === process.stdin) windows.add(lines);
  else
    queueMicrotask(async () => {
      if (lines.read === true) return;
      try {
        for await (const line of linesOf(input)) lines.emit("line", line);
      } catch (error) {
        lines.emit("error", error);
      }
      close();
    });
  return Object.assign(lines, {
    close,
    prompt: () => world.print("You: "),
    setPrompt: () => {},
    pause: () => lines,
    resume: () => lines,
    write: () => {},
    [Symbol.asyncIterator]() {
      lines.read = true;
      return waited();
    },
  });
}
export const clearLine = () => true;
export const cursorTo = () => true;

const split = 10;
function joined(chunks) {
  const all = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

export function connect({ host }) {
  const socket = listeners();
  const pieces = [];
  let open = true;
  const answer = (type, data) => socket.emit("data", new TextEncoder().encode(`${JSON.stringify({ type, data })}\n`));
  const take = (message) => {
    const end = message.indexOf(split);
    const header = JSON.parse(new TextDecoder().decode(message.subarray(0, end)));
    if (header.type === "audio-chunk") pieces.push(message.slice(end + 1 + (header.data_length ?? 0)));
    if (header.type !== "audio-stop") return;
    const words = soundAsWords(joined(pieces.splice(0)));
    if (words === null) answer("error", { text: cantHear });
    else answer("transcript", { text: words });
  };
  queueMicrotask(() => {
    if (host === "whisper") socket.emit("connect");
    else socket.emit("error", Object.assign(new Error("nothing there"), { code: "ECONNREFUSED" }));
  });
  return Object.assign(socket, {
    write(message, done) {
      if (!open) return done?.(new Error("closed"));
      const sent = new Uint8Array(message);
      done?.();
      queueMicrotask(() => open && take(sent));
      return true;
    },
    destroy() {
      if (!open) return;
      open = false;
      queueMicrotask(() => socket.emit("close"));
    },
    end: () => socket.destroy(),
  });
}
export const isIP = (text) => (/^\d{1,3}(\.\d{1,3}){3}$/.test(text) ? 4 : text.includes(":") ? 6 : 0);

const none = (what) => () => {
  throw Object.assign(new Error(`${what} isn't in the demo`), { code: "ENOENT" });
};
export const spawn = none("starting another program");
export const execFile = (...given) => given.at(-1)(Object.assign(new Error("starting another program isn't in the demo"), { code: "ENOENT" }), "", "");
export const lookup = async () => none("looking up names")();
export const tmpdir = () => "/tmp";
export const setPriority = () => {};
export const constants = { priority: { PRIORITY_LOW: 19, PRIORITY_BELOW_NORMAL: 10, PRIORITY_NORMAL: 0 } };
