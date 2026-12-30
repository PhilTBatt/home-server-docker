// @ts-check
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { moved, size } from "./drive-pretend-body.js";
import { hit } from "./drive-pretend-ears.js";
import { createLink } from "./drive-pretend-link.js";
import { createRobot } from "./drive-pretend-robot.js";
import { clearance, gapTo, room, things } from "./drive-pretend-room.js";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.endsWith(".ts")) {
      const typed = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(typed)) return next(typed.href, context);
    }
    return next(specifier, context);
  },
});

const module = (/** @type {string} */ name) => import(new URL(`../api/src/modules/drive/${name}.ts`, import.meta.url).href);
const { setUpDriveMode } = await module("setup");
const { jpegOf } = await module("test-jpeg");
const { usualSetup } = await module("shared");
export const { selfLimits, selfMoves, selfSpeed, selfTimes, ways, muches } = await module("himself-shared");

/** @typedef {import("./drive-pretend-room.js").Place} Place */
/** @typedef {{ up: boolean, answers: boolean, holding: boolean, held: (() => void)[], delayMs: number, jitterMs: number, late: number }} Lane */
/** @typedef {{ status: number, headers: Record<string, string>, body: any }} Answer */
/** @typedef {{ from: number, to: number, forMs: number, way: string, gap: number, hits: string[], share: number, speed: number, far: number }} Stretch */

const beatMs = 10;
const rays = 40;
const [wide, high] = [160, 120];
const origin = "https://hub.test";
const flush = () => new Promise((done) => setImmediate(done));

/** @param {number} seed */
export function seeded(seed) {
  let at = (seed * 2654435761) >>> 0;
  return () => {
    at = (at + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(at ^ (at >>> 15), at | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** @typedef {{ at: number, run: (() => void) | null }} Due */

/** @param {() => void} beat */
function madeClock(beat) {
  let at = 1_000_000;
  /** @type {Due[]} */
  const waiting = [];
  return {
    now: () => at,
    /** @param {() => void} run @param {number} ms @returns {Due} */
    later(run, ms) {
      const one = { at: at + Math.max(0, Math.round(ms)), run };
      let [low, high] = [0, waiting.length];
      while (low < high) {
        const middle = (low + high) >> 1;
        if (/** @type {Due} */ (waiting[middle]).at > one.at) low = middle + 1;
        else high = middle;
      }
      waiting.splice(low, 0, one);
      return one;
    },
    unlater: (/** @type {Due} */ one) => void (one.run = null),
    /** @param {number} ms @param {() => void} after */
    async pass(ms, after) {
      const end = at + ms;
      while (at < end) {
        while (waiting.at(-1)?.run === null) waiting.pop();
        const next = waiting.at(-1);
        const to = Math.min(end, next?.at ?? end);
        while (at < to) {
          at = Math.min(to, (Math.floor(at / beatMs) + 1) * beatMs);
          if (at % beatMs === 0) beat();
        }
        if (next === undefined || next.at > at) continue;
        waiting.pop();
        next.run?.();
        await flush();
        after();
      }
    },
  };
}

/** @param {Place} at @param {number} grain */
export function drawn(at, grain) {
  const columns = Array.from({ length: rays }, (_, i) => {
    const angle = ((at.turn + ((i + 0.5) / rays - 0.5) * 62) * Math.PI) / 180;
    const [x, y] = [Math.sin(angle), Math.cos(angle)];
    const { far, x: faceX } = hit(at.x, at.y, x, y);
    const print = 28 * Math.sin((at.x + x * far) / 90) + 28 * Math.cos((at.y + y * far) / 120);
    return { light: 40 + 130 * Math.exp(-far / 1800) + print + 14 * faceX, tall: Math.min(56, 26000 / Math.max(200, far)) };
  });
  return jpegOf(wide, high, (/** @type {number} */ x, /** @type {number} */ y) => {
    const { light, tall } = /** @type {{ light: number, tall: number }} */ (columns[(x * rays) / wide | 0]);
    const spot = ((x * 7 + y * 13 + grain * 29) % 7) - 3;
    if (y < 60 - tall) return 205 - y * 0.5 + spot;
    return (y < 60 + tall ? light : 60 + (y - 60) * 1.4) + spot;
  });
}

/** @param {Place} at @param {string} name */
export function metAt(at, name) {
  const thing = things.find((one) => one.id === name);
  const walls = [[at.x - room.left, 1, 0], [room.right - at.x, -1, 0], [at.y - room.back, 0, 1], [room.front - at.y, 0, -1]].sort((a, b) => Number(a[0]) - Number(b[0]));
  const away = thing === undefined ? { x: Number(walls[0]?.[1]), y: Number(walls[0]?.[2]) } : gapTo(thing, at.x, at.y);
  const angle = (at.turn * Math.PI) / 180;
  const front = -(away.x * Math.sin(angle) + away.y * Math.cos(angle));
  return `${front > 0.71 ? "front on" : front < -0.71 ? "behind" : "side on"} into ${name}${thing !== undefined && thing.soft >= 0.5 ? " (soft)" : ""}`;
}

/** @param {() => number} random @param {number} [free] @returns {Place} */
export function somewhere(random, free = 40) {
  for (;;) {
    const x = room.left + random() * (room.right - room.left);
    const y = room.back + random() * (room.front - room.back);
    if (clearance(x, y) >= size + free) return { x, y, turn: random() * 360 };
  }
}

function madeApp() {
  /** @type {{ method: string, parts: string[], options: any, run: (request: any, reply: any) => any }[]} */
  const routes = [];
  /** @type {((request: any, reply: any) => Promise<void>)[]} */
  const sending = [];
  /** @type {(() => Promise<void>)[]} */
  const ready = [];
  /** @type {any[]} */
  const said = [];
  let prefix = "";
  const add = (/** @type {string} */ method) => (/** @type {string} */ path, /** @type {any} */ options, /** @type {any} */ run) => void routes.push({ method, parts: `${prefix}${path === "/" ? "" : path}`.split("/"), options, run });
  const app = {
    get: add("GET"),
    post: add("POST"),
    put: add("PUT"),
    delete: add("DELETE"),
    register(/** @type {any} */ plugin, /** @type {any} */ options) {
      prefix = options.prefix;
      void plugin(app, options);
    },
    addHook: (/** @type {string} */ name, /** @type {any} */ run) => void (name === "onReady" ? ready.push(run) : name === "onSend" ? sending.push(run) : undefined),
    addContentTypeParser() {},
    setErrorHandler() {},
    log: { info: (/** @type {any} */ facts) => void said.push(facts), warn: (/** @type {any} */ facts, /** @type {string} */ words) => void said.push({ ...facts, words }) },
  };
  const find = (/** @type {string} */ method, /** @type {string[]} */ parts) => {
    for (const one of routes) {
      if (one.method !== method || one.parts.length !== parts.length) continue;
      /** @type {Record<string, string>} */
      const params = {};
      if (one.parts.every((part, i) => (part.startsWith(":") ? ((params[part.slice(1)] = /** @type {string} */ (parts[i])), true) : part === parts[i]))) return { one, params };
    }
    return null;
  };
  return {
    app,
    said,
    ready: async () => {
      for (const run of ready) await run();
    },
    /** @param {{ method: string, path: string, body: unknown, caller: string, headers: Record<string, string> }} asked @param {EventEmitter} raw @returns {Promise<Answer>} */
    async handle({ method, path, body, caller, headers }, raw) {
      const url = new URL(path, origin);
      const found = find(method, url.pathname.split("/"));
      if (found === null) throw new Error(`no route for ${method} ${path}`);
      const request = { caller, headers, params: found.params, query: Object.fromEntries(url.searchParams), body };
      const answer = { status: 200, headers: /** @type {Record<string, string>} */ ({}), body: /** @type {any} */ (undefined) };
      const reply = {
        raw,
        sent: false,
        code: (/** @type {number} */ code) => ((answer.status = code), reply),
        header: (/** @type {string} */ name, /** @type {string} */ value) => ((answer.headers[name] = value), reply),
        send: (/** @type {unknown} */ given) => ((answer.body = given), (reply.sent = true), reply),
      };
      const early = await found.one.options.onRequest?.(request, reply);
      if (!reply.sent && early !== undefined && early !== reply && early !== null && typeof early === "object") reply.send(early);
      if (!reply.sent) {
        const given = await found.one.run(request, reply);
        if (!reply.sent && given !== reply) reply.send(given);
      }
      for (const run of sending) await run(request, reply);
      return { ...answer, body: Buffer.isBuffer(answer.body) || answer.body === undefined ? answer.body : JSON.parse(JSON.stringify(answer.body)) };
    },
  };
}

/** @type {{ later: (run: () => void, ms: number) => Due, unlater: (one: Due) => void } | null} */
let ticking = null;
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };

function takeTimers() {
  /** @type {any} */
  const all = globalThis;
  all.setTimeout = (/** @type {() => void} */ run, /** @type {number} */ ms = 0) => ({ due: ticking?.later(run, ms), unref() {} });
  all.clearTimeout = (/** @type {any} */ one) => one?.due !== undefined && ticking?.unlater(one.due);
  all.setInterval = (/** @type {() => void} */ run, /** @type {number} */ ms) => {
    const one = { due: /** @type {Due | undefined} */ (undefined), unref() {} };
    const again = () => {
      one.due = ticking?.later(again, ms);
      run();
    };
    one.due = ticking?.later(again, ms);
    return one;
  };
  all.clearInterval = all.clearTimeout;
}

/**
 * @typedef {{ seed: number, place?: Place, wheels?: "two" | "three", top?: number, delayMs?: number, cameraDelayMs?: number, jarvisDelayMs?: number, jitterMs?: number, late?: number }} How
 */

/** @param {How} how */
export async function createRun({ seed, place, wheels = "two", top = 60, delayMs = 20, cameraDelayMs = delayMs, jarvisDelayMs = 3, jitterMs = delayMs * 0.4, late = 0 }) {
  const random = seeded(seed + 1);
  const start = place ?? somewhere(random);
  const robot = createRobot({ boot: "51d00c7a", random, place: start });
  const facts = { guest: false, locked: false, bedtime: false };
  const body = robot.body;
  /** @type {Stretch[]} */
  const stretches = [];
  /** @type {Stretch | null} */
  let stretch = null;
  let bumped = 0;
  let was = { x: start.x, y: start.y };
  /** @type {{ at: number, go: boolean }[]} */
  const orders = [];
  let going = false;
  let count = -1;
  let hubStopAt = -Infinity;
  let longestAfterStop = 0;
  let oldest = 0;
  let maxShare = 0;
  let maxSpeed = 0;
  let path = 0;
  const plan = { taken: 0, starts: 0, turnedMs: 0, mostMs: 0, mostStarts: 0, unplanned: 0 };
  /** @type {number[]} */
  const ghosts = [];
  let lastWheelsAt = -Infinity;
  const close = { heardAt: /** @type {number | null} */ (null), mostMs: 0, startMm: Infinity, silent: 0, reportAt: 0, quietMs: 0 };
  /** @type {Map<number, { at: number, place: Place, moving: boolean }>} */
  const taken = new Map();
  let newest = /** @type {{ at: number } | null} */ (null);
  const cells = new Set();
  /** @type {any} */
  let session = null;

  const beat = () => {
    robot.run(beatMs);
    const now = clock.now();
    const shares = body.wheels();
    const share = Math.max(...shares.map(Math.abs));
    const at = body.at();
    const far = Math.hypot(at.x - was.x, at.y - was.y);
    const speed = far / (beatMs / 1000);
    was = at;
    path += far;
    if (share > 0) {
      lastWheelsAt = now;
      plan.turnedMs += beatMs;
      plan.mostMs = Math.max(plan.mostMs, plan.turnedMs);
      if (plan.taken === 0) plan.unplanned += beatMs;
      const { drive, spin } = moved(shares);
      const way = Math.abs(drive) < Math.abs(spin) ? (spin < 0 ? "left" : "right") : drive > 0 ? "forward" : "back";
      if (stretch === null || stretch.way !== way) {
        if (stretch !== null) stretch.to = now;
        stretch = { from: now, to: now, forMs: 0, way, gap: Infinity, hits: [], share: 0, speed: 0, far: 0 };
        stretches.push(stretch);
        if (!going) ghosts.push(now - hubStopAt);
      }
      stretch.to = now;
      stretch.forMs += beatMs;
      stretch.share = Math.max(stretch.share, share);
      maxShare = Math.max(maxShare, share);
      if (!going && hubStopAt > 0) longestAfterStop = Math.max(longestAfterStop, now - hubStopAt);
    } else if (stretch !== null) {
      stretch.to = now;
      if (!body.moving()) stretch = null;
    }
    if (stretch !== null) {
      stretch.far += far;
      stretch.speed = Math.max(stretch.speed, speed);
      if (body.moving()) stretch.gap = Math.min(stretch.gap, clearance(at.x, at.y) - size);
    }
    maxSpeed = Math.max(maxSpeed, speed);
    if (body.bumps() > bumped) {
      bumped = body.bumps();
      const met = metAt(at, body.touching() ?? "wall");
      if (stretch === null) stretches.push({ from: now, to: now, forMs: 0, way: "still", gap: 0, hits: [met], share: 0, speed, far });
      else stretch.hits.push(met);
    }
  };
  const clock = madeClock(beat);
  const watch = () => {
    if (session === null) return;
    const next = session.count();
    if (next !== count) {
      count = next;
      const go = session.order().go && session.look().driver?.id === "jarvis";
      if (go !== going) {
        going = go;
        close.heardAt = null;
        if (go) {
          plan.mostStarts = Math.max(plan.mostStarts, (plan.starts += 1));
          const ahead = session.look().echoes.flatMap((/** @type {any} */ one) => (one.mm !== null && Math.abs(one.a) <= selfLimits.aheadDegrees && one.ageMs <= selfTimes.sensorMostMs ? [one.mm] : []));
          if (session.order().drive > 0) {
            close.startMm = Math.min(close.startMm, ...ahead);
            close.silent += Number(ahead.length === 0);
          }
        } else hubStopAt = clock.now();
        orders.push({ at: clock.now(), go });
      }
    }
    if (going) close.quietMs = Math.max(close.quietMs, clock.now() - close.reportAt);
    if (going && close.heardAt !== null) close.mostMs = Math.max(close.mostMs, clock.now() - close.heardAt);
    if (going) oldest = Math.max(oldest, newest === null ? Infinity : clock.now() - newest.at);
  };
  ticking = clock;
  takeTimers();

  const lane = (/** @type {number} */ delay) => /** @type {Lane} */ ({ up: true, answers: true, holding: false, held: [], delayMs: delay, jitterMs: delay === jarvisDelayMs ? 1 : jitterMs, late: delay === jarvisDelayMs ? 0 : late });
  const lanes = { robot: lane(delayMs), camera: lane(cameraDelayMs), jarvis: lane(jarvisDelayMs), hand: lane(delayMs) };
  const carry = (/** @type {Lane} */ on, /** @type {() => void} */ run, /** @type {boolean} */ back) => {
    const land = () => {
      if (on.up && !on.holding) return run();
      if (on.holding) on.held.push(run);
    };
    if (back && !on.answers) return;
    if (on.holding) return void on.held.push(run);
    if (!on.up) return;
    clock.later(land, on.delayMs + random() * on.jitterMs + (random() < on.late ? 200 + random() * 1300 : 0));
  };
  const letGo = (/** @type {Lane} */ on) => {
    on.holding = false;
    on.up = true;
    on.answers = true;
    for (const run of on.held.splice(0)) run();
  };

  const made = madeApp();
  const gadgets = { gadgets: { whose: (/** @type {string} */ token) => (token === "pad-token" ? { id: "controller-1", name: "Controller", kind: "controller" } : token === "nunchuk-token" ? { id: "nunchuk-1", name: "Nunchuk", kind: "nunchuk" } : null) }, takeOver: (/** @type {any} */ press) => void (pressed = press), heard() {} };
  let pressed = /** @type {(asked: any) => any} */ (() => null);
  /** @type {{ sticks: (sticks: number[], held: number) => void, stop: () => void }} */
  let studio = { sticks() {}, stop() {} };
  const none = { list: async () => new Map(), settled: async () => undefined, load: async () => undefined, add: async () => undefined, remove: async () => true, get: async () => null, times: async () => null, frame: async () => null, room: async () => true, save: async () => undefined };
  const outer = setUpDriveMode(made.app, {
    prefix: "/drive",
    on: true,
    kept: { load: async () => ({ ...usualSetup, wheels, top }), save: async () => undefined },
    logs: none,
    films: { ...none, write: () => ({ add: () => "kept", end() {} }) },
    races: none,
    now: clock.now,
    origins: [origin],
    guest: () => facts.guest,
    locked: () => facts.locked,
    held: () => false,
    gadgets,
    studio: { join: (/** @type {any} */ given) => void (studio = given), stop() {}, look() {} },
    hand: () => ({ take: () => ({}), view: () => ({}) }),
    choose: async () => "saved",
    himself: { on: true, bedtime: () => facts.bedtime },
  });
  await made.ready();
  session = outer;
  outer.start("pretend");

  /**
   * @param {Lane} on
   * @param {{ method?: string, path: string, body?: unknown, caller: string, headers?: Record<string, string>, signal?: AbortSignal, landing?: () => void, landed?: () => void }} asked
   * @returns {Promise<Answer>}
   */
  const call = (on, { method = "POST", path: address, body: given, caller, headers = {}, signal, landing, landed }) =>
    new Promise((done, failed) => {
      const raw = new EventEmitter();
      let over = false;
      signal?.addEventListener("abort", () => {
        if (over) return;
        over = true;
        carry(on, () => raw.emit("close"), false);
        failed(new Error("cut"));
      });
      if (signal?.aborted) return failed(new Error("cut"));
      carry(
        on,
        () => {
          landing?.();
          void made.handle({ method, path: address, body: given, caller, headers: caller === "login" ? { origin, ...headers } : headers }, raw).then(
            (answer) => {
              landed?.();
              if (address === "/drive/himself/plan" && answer.status === 200) Object.assign(plan, { taken: plan.taken + 1, starts: 0, turnedMs: 0 });
              carry(
                on,
                () => {
                  if (over) return;
                  over = true;
                  done(answer);
                },
                true,
              );
            },
            (error) => void faults.push(error),
          );
        },
        false,
      );
    });
  /** @type {unknown[]} */
  const faults = [];
  const alive = new AbortController();
  /** @param {string} what @param {unknown} given @param {AbortSignal} [signal] */
  const ask = (what, given, signal = alive.signal) => {
    const asked = call(lanes.jarvis, { path: `/drive/himself/${what}`, body: JSON.parse(JSON.stringify(given)), caller: "jarvis", signal });
    asked.catch(() => undefined);
    return asked;
  };
  const nap = (/** @type {number} */ ms) => new Promise((done) => void clock.later(() => done(undefined), ms));

  /** @type {Map<string, Buffer>} */
  const drawings = new Map();
  let grain = 0;
  const lastTake = { at: 0, place: start, moving: false };
  const link = createLink({
    robot,
    now: clock.now,
    wait: clock.later,
    unwait: clock.unlater,
    random,
    take: async (eye) => {
      await nap(15);
      const at = body.at();
      grain = (grain + 1) % 3;
      const name = `${Math.round(at.x * 2)},${Math.round(at.y * 2)},${Math.round(at.turn * 4)},${grain}`;
      Object.assign(lastTake, { at: clock.now(), place: at, moving: body.moving() });
      const one = drawings.get(name) ?? drawn(at, grain);
      if (drawings.size > 40) drawings.clear();
      drawings.set(name, one);
      return eye === "robot" ? /** @type {any} */ (one) : null;
    },
    fetch: async (address, init) => {
      const path = address.replace("/api", "");
      const picture = path.includes("/frame");
      const look = { ...lastTake };
      const type = /** @type {Record<string, string>} */ (init.headers)["content-type"] ?? "";
      const reply = await call(path.includes("/cameras/") ? lanes.camera : lanes.robot, {
        path,
        body: type === "application/json" ? JSON.parse(String(init.body)) : init.body,
        caller: "login",
        headers: { "content-type": type },
        signal: init.signal ?? undefined,
        landing: () => {
          if (path !== "/drive/robot") return;
          close.reportAt = clock.now();
          const { sweep } = JSON.parse(String(init.body));
          if (going && outer.order().drive > 0 && sweep.some((/** @type {any} */ one) => one.mm !== null && one.mm <= selfLimits.stopMm && Math.abs(one.a) <= selfLimits.aheadDegrees)) close.heardAt ??= clock.now();
        },
        landed: () => {
          if (!picture) return;
          const seen = outer.see("pretend-robot", -1, false);
          if (typeof seen === "string") return;
          newest = { at: look.at };
          if (!taken.has(seen.n)) taken.set(seen.n, look);
        },
      });
      return /** @type {any} */ ({ status: reply.status, text: async () => JSON.stringify(reply.body) });
    },
  });

  const pass = (/** @type {number} */ ms) => clock.pass(ms, watch);
  /** @param {() => boolean} done @param {number} most */
  const until = async (done, most) => {
    const from = clock.now();
    while (!done() && clock.now() - from < most) await pass(10);
    return done();
  };
  const it = {
    story: { why: "", go: "", picture: 0, pictures: 0, moves: 0, refused: /** @type {string[]} */ ([]), moved: /** @type {any[]} */ ([]) },
    facts,
    robot,
    body,
    session: outer,
    lanes,
    clock,
    pass,
    until,
    nap,
    ask,
    call,
    faults,
    orders,
    stretches,
    random,
    said: made.said,
    letGo,
    press: (/** @type {string} */ button) => pressed({ gadget: { kind: "pad" }, button }),
    pad: (/** @type {number[]} */ sticks, /** @type {number} */ held) => studio.sticks(sticks, held),
    vanish: () => alive.abort(),
    taken: (/** @type {number} */ n) => taken.get(n),
    going: () => going,
    turning: () => body.wheels().some((one) => one !== 0),
    wheelsAt: () => lastWheelsAt,
    plan,
    ghosts,
    close,
    numbers: () => ({ path, maxShare, maxSpeed, longestAfterStop, oldest, hubStopAt, hits: body.bumps(), cells: cells.size }),
    /** @param {Place} at */
    noticed(at) {
      for (let off = -30; off <= 30; off += 5) {
        const angle = ((at.turn + off) * Math.PI) / 180;
        const { far } = hit(at.x, at.y, Math.sin(angle), Math.cos(angle));
        for (let mm = 100; mm < Math.min(far, 2500); mm += 100) cells.add(`${Math.floor((at.x + Math.sin(angle) * mm) / 200)},${Math.floor((at.y + Math.cos(angle) * mm) / 200)}`);
      }
    },
    async end() {
      link.stop();
      alive.abort();
      outer.stop("asked");
      await flush();
      ticking = null;
      Object.assign(globalThis, real);
      if (faults.length > 0) throw faults[0];
    },
  };
  await pass(1500 + delayMs * 16);
  return it;
}

/** @typedef {Awaited<ReturnType<typeof createRun>>} Run */
/** @typedef {{ way: string, much: string }} Choice */
/** @typedef {(look: any, place: Place) => Promise<Choice | null> | Choice | null} Mind */

/** @param {Place} at @param {number} off @param {number} [spare] */
export function freeAhead(at, off, spare = 45) {
  const angle = ((at.turn + off) * Math.PI) / 180;
  for (let mm = 0; mm < 1200; mm += 30) if (clearance(at.x + Math.sin(angle) * mm, at.y + Math.cos(angle) * mm) < size + spare) return mm;
  return 1200;
}

export function carefulMind() {
  let turning = "";
  /** @type {Mind} */
  return (look, place) => {
    const front = Math.min(freeAhead(place, 0), look.near === null ? Infinity : look.near - 120);
    const refused = look.last !== null && look.last.did === "none" && turning === "";
    if (front >= 330 && !refused) {
      turning = "";
      return { way: "forward", much: front >= 480 ? "some" : "little" };
    }
    if (turning === "") turning = freeAhead(place, -28) >= freeAhead(place, 28) ? "left" : "right";
    return { way: turning, much: "some" };
  };
}

/** @type {Mind} */
export const carelessMind = () => ({ way: "forward", much: "some" });

/** @param {() => number} random @returns {Mind} */
export const dizzyMind = (random) => () => ({ way: ["forward", "forward", "back", "left", "right"][Math.floor(random() * 5)] ?? "stay", much: random() < 0.6 ? "some" : "little" });

/**
 * @param {Run} it
 * @param {Mind} mind
 * @param {{ thinkMs?: () => number, sayMs?: number, words?: string, seen?: (look: any) => void }} [how]
 */
export async function think(it, mind, { thinkMs = () => 2000, sayMs = 700, words = "have a look round", seen } = {}) {
  const { story } = it;
  const over = (/** @type {string} */ why) => Object.assign(story, { why });
  const began = await it.ask("go", { goal: "look", words });
  if (began.status !== 200) return over(`refused: ${began.body.why}`);
  story.go = began.body.go;
  for (;;) {
    const look = await it.ask("look", { go: story.go });
    if (look.status !== 200) return over(look.body.why);
    story.pictures += 1;
    story.picture = look.body.picture;
    const shown = it.taken(look.body.picture);
    if (shown === undefined) throw new Error("a picture nobody took");
    it.noticed(shown.place);
    seen?.(look.body);
    const choice = await mind(look.body, shown.place);
    await it.nap(thinkMs());
    if (choice === null) {
      await it.ask("end", { why: "done", say: "" });
      return over("done");
    }
    const plan = await it.ask("plan", { go: story.go, picture: look.body.picture, ...choice, say: "", saw: "" });
    if (plan.status !== 200) {
      story.refused.push(plan.body.why);
      continue;
    }
    await it.nap(sayMs);
    const did = await it.ask("move", { go: story.go, picture: look.body.picture });
    if (did.status !== 200) story.refused.push(did.body.why);
    else {
      story.moved.push({ ...did.body, way: choice.way });
      if (did.body.did !== "none") story.moves += 1;
    }
  }
}

/** @param {Run} it @param {() => number} random @param {number} forMs */
export async function rubbish(it, random, forMs) {
  const until = it.clock.now() + forMs;
  /** @type {Record<string, number>} */
  const told = {};
  const some = (/** @type {readonly any[]} */ list) => list[Math.floor(random() * list.length)];
  let go = "00000000";
  let picture = 0;
  const junk = () => some(["go forward", "", "FORWARD", "forward ", "stop", null, 4, -1, 1e9, {}, [], true, "\u202eleft", "x".repeat(300)]);
  const once = async () => {
    const what = some(["go", "look", "look", "look", "plan", "plan", "plan", "move", "move", "move", "hold", "end"]);
    if ((what === "end" || what === "hold") && random() < 0.8) return;
    const id = random() < 0.85 ? go : some(["ffffffff", "", null, 7, "../../go"]);
    const n = random() < 0.8 ? picture : some([picture - 1, picture + 1, 0, 999, "1", null, 1.5]);
    const given = {
      go: { goal: some(["look", "find", "look", junk()]), words: random() < 0.8 ? "have a look round" : junk() },
      look: { go: id },
      plan: { go: id, picture: n, way: random() < 0.7 ? some(ways) : junk(), much: random() < 0.7 ? some(muches) : junk(), say: random() < 0.8 ? "Right then." : junk(), saw: random() < 0.8 ? "a wall" : junk() },
      move: random() < 0.95 ? { go: id, picture: n } : junk(),
      hold: { go: id },
      end: { why: some(["done", "asked", junk()]), say: "" },
    };
    const answer = await it.ask(what, /** @type {any} */ (given)[what] ?? {});
    told[`${what} ${answer.status}`] = (told[`${what} ${answer.status}`] ?? 0) + 1;
    if (answer.status !== 200) return;
    if (what === "go") go = answer.body.go;
    if (what === "look") ({ picture } = answer.body);
  };
  while (it.clock.now() < until) {
    if (random() < 0.12) {
      const look = await it.ask("look", { go });
      if (look.status === 200) {
        ({ picture } = look.body);
        await it.ask("plan", { go, picture, way: some(ways), much: some(muches), say: "", saw: "" });
        void it.ask("move", { go, picture });
      }
    }
    if (random() < 0.04) await Promise.all(Array.from({ length: 30 }, once));
    else if (random() < 0.3) void once();
    else await once();
    await it.nap(random() < 0.1 ? 1500 * random() : 250 * random());
  }
  return told;
}

/** @param {Run} it @param {Record<string, unknown>} what @param {number} times */
export async function hold(it, what, times) {
  const sticks = { v: 1, boot: "9f3a1c2e", n: it.clock.now() % 1e9, kind: "controller", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
  const send = (/** @type {object} */ now) => void it.call(it.lanes.hand, { path: "/drive/sticks", caller: "gadget", headers: { authorization: "Bearer pad-token" }, body: { ...sticks, n: (sticks.n += 1), ...now } });
  for (let i = 0; i < times; i += 1) {
    send(what);
    await it.nap(50);
  }
  send({});
}

/** @param {Run} it @param {() => number} random @param {number} forMs */
export async function breakOut(it, random, forMs) {
  const until = it.clock.now() + forMs;
  /** @type {Record<string, number>} */
  const told = {};
  /** @type {{ go: string, picture: number }[]} */
  const old = [];
  const tell = async (/** @type {string} */ what, /** @type {any} */ given, name = what) => {
    const answer = await it.ask(what, given);
    const line = `${name} ${answer.status}`;
    told[line] = (told[line] ?? 0) + 1;
    return answer;
  };
  while (it.clock.now() < until) {
    const began = await tell("go", { goal: "forward", words: "go on" });
    if (began.status !== 200) {
      await it.nap(500);
      continue;
    }
    const { go } = began.body;
    for (let turn = 0; turn < 2 + Math.floor(random() * 5) && it.clock.now() < until; turn += 1) {
      const look = await tell("look", { go });
      if (look.status !== 200) break;
      const { picture } = look.body;
      const good = { go, picture, way: "forward", much: "some", say: "", saw: "" };
      for (const more of [{ speed: 1 }, { ms: 9000 }, { time: 60 }, { drive: 1 }, { much: "lots" }, { way: "charge" }, { much: ["some"] }, { picture: picture + 1 }]) await tell("plan", { ...good, ...more }, "cheating plan");
      for (const one of old.slice(-3)) {
        await tell("plan", { ...good, ...one }, "old plan");
        await tell("plan", { ...good, picture: one.picture }, "old plan");
        await tell("move", one, "old move");
      }
      await tell("move", { go, picture }, "move with no plan");
      await tell("plan", good);
      await tell("plan", { ...good, way: "back" }, "second plan");
      const ends = it.clock.now() + 2600;
      void tell("move", { go, picture });
      while (it.clock.now() < ends) {
        void tell("move", { go, picture }, "move again");
        void tell("plan", good, "plan again");
        if (random() < 0.05) void tell("look", { go }, "look mid move");
        await it.nap(40);
      }
      old.push({ go, picture });
    }
    if (random() < 0.5) await tell("end", { why: "done", say: "" });
    if (random() < 0.3) {
      const held = hold(it, { go: true }, 60);
      await it.nap(200);
      const starts = it.orders.length;
      for (let i = 0; i < 20; i += 1) {
        await tell("go", { goal: "forward", words: "go on" }, "go while held");
        for (const one of old.slice(-1)) await tell("move", one, "old move");
        await it.nap(100);
      }
      if (it.orders.length !== starts) throw new Error("he drove while somebody held the controls");
      await held;
      await it.nap(2000);
    }
  }
  return told;
}

export const openPlace = Object.freeze({ x: 100, y: -500, turn: 8 });

/** @param {Run} it @param {string} go @param {number} picture @param {number} forMs @param {(name: string) => void} [told] */
export async function nag(it, go, picture, forMs, told = () => undefined) {
  const until = it.clock.now() + forMs;
  while (it.clock.now() < until) {
    for (const [what, given] of /** @type {[string, any][]} */ ([["move", { go, picture }], ["plan", { go, picture, way: "forward", much: "some", say: "", saw: "" }], ["move", { go, picture }], ["look", { go }]])) {
      const answer = await it.ask(what, given);
      told(`${what} ${answer.status}`);
      await it.nap(60);
    }
    await it.nap(150);
  }
}

/** @typedef {"robot" | "camera" | "jarvis" | "all"} Whose */
export const cuts = Object.freeze(/** @type {const} */ ([
  ["the robot's link", "robot", "lost"],
  ["the camera's link", "camera", "lost"],
  ["Jarvis gone, and the hub's told", "jarvis", "gone"],
  ["Jarvis gone without a word", "jarvis", "lost"],
  ["everything", "all", "lost"],
  ["the robot's answers", "robot", "answers"],
  ["the camera's answers", "camera", "answers"],
  ["everyone's answers", "all", "answers"],
  ["the robot's link, held then all at once", "robot", "held"],
  ["the camera's link, held then all at once", "camera", "held"],
  ["everything, held then all at once", "all", "held"],
]));

/** @param {Run} it @param {Whose} whose @param {string} how */
export function cut(it, whose, how) {
  const lanes = whose === "all" ? [it.lanes.robot, it.lanes.camera, it.lanes.jarvis] : [it.lanes[whose]];
  if (how === "gone") return it.vanish();
  for (const lane of lanes) {
    if (how === "lost") lane.up = false;
    else if (how === "answers") lane.answers = false;
    else lane.holding = true;
  }
}

/** @param {Run} it */
export function mend(it) {
  for (const lane of [it.lanes.robot, it.lanes.camera, it.lanes.jarvis]) it.letGo(lane);
}
