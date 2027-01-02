import { channel } from "node:diagnostics_channel";
import dgram from "node:dgram";
import dns from "node:dns";
import fs from "node:fs";
import http from "node:http";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import net from "node:net";
import os from "node:os";
import { join, resolve } from "node:path";
import timersPromises from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { installClock } from "./clock.mjs";
import { createHouse, minuteMs } from "./house.mjs";
import { tokens } from "./settings.mjs";
import { whereIs } from "./story.mjs";

const plan = JSON.parse(process.env.WEEK_PLAN);
const real = { fs: { ...fs }, promises: { ...fs.promises }, fetch: globalThis.fetch };
const clock = installClock(globalThis, plan.now);
const disk = { full: false, refused: 0 };
const meter = { on: () => false };
const metering = () => meter.on();
const ticks = { at: null, all: 0, busy: 0 };
function meterFile(path) {
  const second = Math.floor(clock.now() / 1000);
  if (path === "/sys/class/thermal") return ["thermal_zone0"];
  if (path === "/sys/class/hwmon") return [];
  if (path === "/sys/class/thermal/thermal_zone0/temp") return `${(30 + (second % 40)) * 1000}\n`;
  if (path === "/proc/loadavg") return "0.50 0.40 0.30 1/500 12345\n";
  if (path === "/proc/meminfo") return `MemTotal:        8388608 kB\nSwapTotal:       4194304 kB\nSwapFree:        ${4194304 - (second % 3600) * 1024} kB\n`;
  if (path !== "/proc/stat") return null;
  const gone = ticks.at === null ? 1 : Math.max(0, second - ticks.at);
  ticks.at = second;
  ticks.all += gone * 400;
  ticks.busy += gone * 4 * (10 + (second % 80));
  return `cpu  ${ticks.busy} 0 0 ${ticks.all - ticks.busy} 0 0 0 0 0 0\ncpu0 0 0 0 0 0 0 0 0 0 0\n`;
}
const tops = ["/data", "/deals", "/expiry", "/memory", "/brain", "/chores", "/spotify", "/google", "/projector", "/decisions", "/var/log/wifi-watchdog", "/var/lib/home-hub"];

function moved(path) {
  if (typeof path !== "string") return path;
  const whole = resolve(path);
  const top = tops.find((one) => whole === one || whole.startsWith(`${one}/`));
  return top === undefined ? path : join(plan.root, whole);
}
const kept = (path) => typeof path === "string" && resolve(path).startsWith(resolve(plan.root));
function stamp(path) {
  if (!kept(path)) return;
  const at = clock.now() / 1000;
  try {
    real.fs.utimesSync(path, at, at);
  } catch {
    return;
  }
}
function noRoom(call, path) {
  disk.refused += 1;
  return Object.assign(new Error(`ENOSPC: no space left on device, ${call}`), { code: "ENOSPC", errno: -28, syscall: call, path });
}
const writes = { writeFile: true, appendFile: true };
for (const name of Object.keys(real.promises)) {
  const was = real.promises[name];
  if (typeof was !== "function") continue;
  fs.promises[name] = async (...args) => {
    const made = metering() && (name === "readFile" || name === "readdir") ? meterFile(args[0]) : null;
    if (made !== null) return made;
    const to = [...args];
    if (name !== "symlink") to[0] = moved(to[0]);
    if (["rename", "copyFile", "link", "cp", "symlink"].includes(name)) to[1] = moved(to[1]);
    if (disk.full && kept(to[0]) && writes[name]) {
      if (name === "writeFile") await was(to[0], "", typeof to[2] === "object" ? { mode: to[2]?.mode } : undefined);
      throw noRoom("write", args[0]);
    }
    if (disk.full && kept(to[0]) && name === "mkdir") throw noRoom("mkdir", args[0]);
    if (disk.full && kept(to[1]) && name === "copyFile") throw noRoom("copyfile", args[1]);
    const given = await was.apply(real.promises, to);
    if (name === "statfs" && disk.full) return { ...given, bfree: 0, bavail: 0 };
    if (name === "statfs" && metering()) return { ...given, bsize: 1024 ** 3, blocks: 4000, bfree: 3900 - (Math.floor(clock.now() / 1000) % 3600), bavail: 3900 - (Math.floor(clock.now() / 1000) % 3600) };
    if (writes[name] || name === "copyFile") stamp(name === "copyFile" ? to[1] : to[0]);
    if (name === "open" && /[wa+]/.test(String(to[1] ?? "r")) && kept(to[0])) {
      for (const way of ["write", "writeFile", "appendFile"]) {
        const plain = given[way].bind(given);
        given[way] = async (...more) => {
          if (disk.full) throw noRoom("write", args[0]);
          const done = await plain(...more);
          stamp(to[0]);
          return done;
        };
      }
    }
    return given;
  };
}
for (const name of Object.keys(real.fs)) {
  const was = real.fs[name];
  if (typeof was !== "function" || ["promises"].includes(name) || /^[A-Z_]/.test(name)) continue;
  fs[name] = (...args) => {
    if (typeof args[0] !== "string") return was.apply(fs, args);
    const to = [...args];
    if (!name.startsWith("symlink")) to[0] = moved(to[0]);
    if (typeof to[1] === "string" && /^(rename|copyFile|link|cp|symlink)/.test(name)) to[1] = moved(to[1]);
    if (disk.full && kept(to[0]) && /^(writeFile|appendFile|mkdir)Sync$/.test(name)) throw noRoom("write", args[0]);
    const given = was.apply(fs, to);
    if (/^(writeFile|appendFile)Sync$/.test(name)) stamp(to[0]);
    return given;
  };
}
fs.realpathSync.native = (path, ...more) => real.fs.realpathSync.native(moved(path), ...more);

const refusedOut = (where) => Object.assign(new Error(`connect ENETUNREACH ${where}`), { code: "ENETUNREACH", syscall: "connect" });
const reached = [];
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connectHere(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === "object" && first !== null ? (first.path ?? first.host ?? "127.0.0.1") : typeof args[1] === "string" ? args[1] : "127.0.0.1";
  if (host === "127.0.0.1" || host === "::1" || host === "localhost") return connect.apply(this, args);
  if (reached.length < 50) reached.push(String(host));
  queueMicrotask(() => this.destroy(refusedOut(host)));
  return this;
};
const noName = async (name) => {
  throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${name}`), { code: "ENOTFOUND", syscall: "getaddrinfo" });
};
dns.promises.lookup = noName;
dgram.Socket.prototype.send = function sendNowhere(...args) {
  const done = args.at(-1);
  if (typeof done === "function") queueMicrotask(() => done(refusedOut("udp")));
};
const listen = net.Server.prototype.listen;
let port = null;
net.Server.prototype.listen = function listenHere(...args) {
  const done = args.find((one) => typeof one === "function");
  this.once("listening", () => {
    if (this instanceof http.Server || port === null) port = this.address().port;
  });
  return listen.call(this, { port: 0, host: "127.0.0.1" }, done);
};
timersPromises.setTimeout = (ms, value, options) => new Promise((done, refuse) => {
  const timer = globalThis.setTimeout(() => done(value), ms);
  options?.signal?.addEventListener("abort", () => {
    globalThis.clearTimeout(timer);
    refuse(options.signal.reason);
  }, { once: true });
});
syncBuiltinESMExports();

const swaps = {
  "/modules/lab/printer.js": [/tick\(now\) \{/, "tick(now) { return globalThis.weekPrinter(standIn, now);"],
  "/modules/lab/boards.js": [/export function labReadings\(id, turn\) \{/, "export function labReadings(id, turn) { return globalThis.weekReadings(id, turn);"],
};
registerHooks({
  load(url, context, next) {
    const given = next(url, context);
    const swap = Object.entries(swaps).find(([end]) => url.endsWith(end))?.[1];
    if (swap === undefined) return given;
    const source = String(given.source);
    if (!swap[0].test(source)) throw new Error(`${url} has changed, so the week can't run it`);
    return { ...given, source: source.replace(swap[0], swap[1]) };
  },
});

const dist = (path) => import(pathToFileURL(join(plan.api, "dist", path)).href);
const [clockKit, rtt, lab] = await Promise.all([dist("modules/rtt/clock.js"), dist("modules/rtt/stand-in.js"), dist("modules/lab/fixtures.js")]);
const house = createHouse({ ...clockKit, ...rtt, fixtureFor: lab.fixtureFor });
house.set(plan.house);
meter.on = () => house.state.meter !== false;
const memory = { total: os.totalmem, free: os.freemem };
os.totalmem = () => (metering() ? 8192 * 1024 ** 2 : memory.total());
os.freemem = () => (metering() ? (8000 - (Math.floor(clock.now() / 1000) % 7200)) * 1024 ** 2 : memory.free());
syncBuiltinESMExports();

let printing = null;
globalThis.weekPrinter = (printer, now) => {
  printer.cameraFrame();
  const asked = house.state.print;
  if (asked === undefined || asked === null || now < asked.from) return;
  if (printing?.from !== asked.from) {
    printing = { from: asked.from, next: asked.from + asked.stepMs, over: now >= asked.from + asked.stepMs * (asked.layers + 2) };
    if (!printing.over) printer.startPrint(asked.name, "finish", asked.layers);
  }
  while (!printing.over && now >= printing.next) {
    printing.over = !printer.step();
    printing.next += asked.stepMs;
  }
};
globalThis.weekReadings = (id) => {
  const now = clock.now();
  const spot = whereIs(house.state.phil, now);
  const before = whereIs(house.state.phil, now - 2 * minuteMs);
  const wave = Math.sin(now / (4 * 60 * minuteMs));
  const indoors = spot.place === "home";
  if (id === "room") return { temp: Math.round((19.5 + wave) * 10) / 10, humidity: Math.round((48 + wave * 4) * 10) / 10, motion: indoors && spot.awake, light: indoors && spot.awake ? 320 : 4 };
  if (id === "filament-box") return { temp: Math.round((21 + wave) * 10) / 10, humidity: Math.round((22 + wave * 3) * 10) / 10 };
  if (id === "room-door") return { open: indoors !== (before.place === "home") };
  return { open: false };
};

const told = (what, message) => channel(`undici:request:${what}`).publish(message);
globalThis.fetch = async (input, init) => {
  const asked = new Request(input, init);
  const url = new URL(asked.url);
  const host = (asked.headers.get("x-lab-target") ?? url.hostname).toLowerCase();
  const body = asked.method === "GET" || asked.method === "HEAD" ? "" : await asked.text();
  init?.signal?.throwIfAborted();
  const request = { origin: `https://${host}` };
  told("create", { request });
  if (house.state.slow > 0) await new Promise((done) => globalThis.setTimeout(done, house.state.slow));
  init?.signal?.throwIfAborted();
  const reply = house.answer({ method: asked.method, host, path: url.pathname, query: url.searchParams, body, headers: Object.fromEntries(asked.headers) }, clock.now());
  if (reply === "refused") {
    told("error", { request, error: refusedOut(host) });
    throw Object.assign(new TypeError("fetch failed"), { cause: refusedOut(host) });
  }
  told("headers", { request, response: { statusCode: reply.status } });
  return new Response(reply.body, { status: reply.status, headers: reply.headers });
};

const faults = [];
process.on("uncaughtException", (error) => faults.push({ at: clock.now(), kind: "uncaught", what: String(error?.stack ?? error).slice(0, 2000) }));
process.on("unhandledRejection", (error) => faults.push({ at: clock.now(), kind: "unhandled", what: String(error?.stack ?? error).slice(0, 2000) }));

const immediate = () => new Promise((done) => setImmediate(done));
const busy = () => process.getActiveResourcesInfo().some((one) => one === "FSReqCallback" || one === "FSReqPromise" || one === "FileHandleCloseReq" || one === "Worker" || one === "HASHREQUEST" || one === "JOBREQUEST");
async function settle() {
  let quiet = 0;
  while (quiet < 3) {
    await immediate();
    quiet = busy() ? 0 : quiet + 1;
  }
}

const heapNow = () => {
  globalThis.gc?.();
  globalThis.gc?.();
  const use = process.memoryUsage();
  return { heapMb: Math.round(use.heapUsed / 1e5) / 10, rssMb: Math.round(use.rss / 1e5) / 10, otherMb: Math.round((use.external + use.arrayBuffers) / 1e5) / 10 };
};
let jarvisTold = 0;
async function tellJarvis() {
  jarvisTold = clock.now();
  await real.fetch(`http://127.0.0.1:${port}/wall/jarvis`, { method: "POST", headers: { authorization: `Bearer ${tokens.jarvis}`, "content-type": "application/json" }, body: JSON.stringify({ activity: "waiting", muted: false, heard: null, said: null, lookUp: null }) }).then((reply) => reply.arrayBuffer()).catch(() => undefined);
}
const doing = {
  async advance({ to }) {
    while (clock.now() < to) {
      if (clock.now() - jarvisTold >= 20_000) await tellJarvis();
      await clock.advance(Math.min(to, clock.now() + 20_000), settle);
    }
    return { now: clock.now() };
  },
  run: async () => {
    await tellJarvis();
    clock.run();
    return {};
  },
  hold: async () => (clock.hold(), { now: clock.now() }),
  house: async ({ patch }) => (house.set(patch), {}),
  disk: async ({ full }) => ((disk.full = full), { refused: disk.refused }),
  look: async () => ({ now: clock.now(), ...heapNow(), timers: clock.timers(), timersBy: clock.timersBy(), fired: clock.fired(), sent: house.state.sent.splice(0), faults: faults.splice(0), asked: house.state.asked, missed: house.state.missed, reached: reached.splice(0), beats: house.state.beats }),
  stop: async () => {
    setTimeout(() => process.exit(0), 5);
    clock.run();
    return {};
  },
};
process.on("message", async ({ id, what, ...rest }) => {
  try {
    process.send({ id, done: await doing[what](rest) });
  } catch (error) {
    process.send({ id, failed: String(error?.stack ?? error).slice(0, 2000) });
  }
});
process.on("disconnect", () => process.exit(0));

clock.run();
await dist("server.js").catch((error) => {
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(1);
});
const waitForPort = async () => {
  for (let tries = 0; port === null && tries < 500; tries += 1) await new Promise((done) => clock.real.setTimeout(done, 20));
};
await waitForPort();
clock.hold();
await settle();
process.send({ ready: true, port, now: clock.now() });
