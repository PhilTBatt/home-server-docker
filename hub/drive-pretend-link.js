// @ts-check
import { bootWord, limits, times, wheelKinds } from "./drive-shared.js";

/** @typedef {import("./drive-shared.js").Order} Order */
/** @typedef {ReturnType<typeof import("./drive-pretend-robot.js").createRobot>} Robot */
/** @typedef {{ v: 1, n: number, want: boolean, wide: number, quality: number, everyMs: number }} Told */
/** @typedef {"robot" | "room"} Seen */
/** @typedef {{ slow: boolean, lost: boolean, dead: boolean }} Trouble */
/** @typedef {{ aSecond: number, makeMs: number | null, wanted: boolean }} Pace */

export const eyes = Object.freeze({ robot: { id: "pretend-robot", name: "Robot" }, room: { id: "pretend-room", name: "Room" } });
export const waits = Object.freeze({ robotMs: 2500, readyMs: times.readyWaitMs + 8000, frameMs: 8000, againMs: 1000, refusedMs: 2000, offMs: 250, lateMs: 500, leastMs: 10 });
export const slowBy = Object.freeze({ leastMs: 60, mostMs: 130 });
export const tooSlow = Object.freeze({ fromMs: 170, untilMs: 130, roomEveryMs: 600, forMs: 3000, leaveOut: 4 });
export const takenWords = "A pretend robot has started somewhere else, so this one has stopped";
const overMs = 2500;
const awayWords = "Can't reach the hub";
const wrongWords = "The hub's answer made no sense, so the robot's staying still";

class Lost extends Error {}

/**
 * @param {unknown} value
 * @param {string} names
 * @returns {Record<string, any> | null}
 */
function exactly(value, names) {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== names) return null;
  return /** @type {Record<string, any>} */ (value);
}

const count = (/** @type {unknown} */ value) => Number.isInteger(value) && Number(value) >= 0;
const share = (/** @type {unknown} */ value) => typeof value === "number" && value >= -1 && value <= 1;

/**
 * @param {unknown} value
 * @returns {Order | null}
 */
export function readOrder(value) {
  const order = exactly(value, "drive,flip,go,n,on,slide,spin,top,trim,v,wheels");
  if (order === null || order.v !== 1 || !count(order.n) || typeof order.on !== "boolean" || typeof order.go !== "boolean") return null;
  if (!share(order.drive) || !share(order.slide) || !share(order.spin) || !wheelKinds.includes(order.wheels)) return null;
  if (typeof order.top !== "number" || !(order.top >= 0 && order.top <= limits.topMost)) return null;
  if (!Array.isArray(order.trim) || order.trim.length !== 3 || !order.trim.every((one) => Number.isInteger(one) && Math.abs(one) <= limits.trimMost)) return null;
  if (!Array.isArray(order.flip) || order.flip.length !== 3 || !order.flip.every((one) => typeof one === "boolean")) return null;
  return /** @type {Order} */ (order);
}

/**
 * @param {unknown} value
 * @returns {Told | null}
 */
export function readTold(value) {
  const told = exactly(value, "everyMs,n,quality,v,want,wide");
  if (told === null || told.v !== 1 || !count(told.n) || typeof told.want !== "boolean") return null;
  if (!Number.isInteger(told.wide) || told.wide < 64 || told.wide > 1920) return null;
  if (typeof told.quality !== "number" || !(told.quality > 0 && told.quality <= 1) || typeof told.everyMs !== "number" || !(told.everyMs >= 0 && told.everyMs <= 60000)) return null;
  return /** @type {Told} */ (told);
}

/** @param {() => number} now */
export function createPace(now) {
  /** @type {Record<Seen, { sent: number[], made: number, makeMs: number | null, since: number | null }>} */
  const each = { robot: { sent: [], made: 0, makeMs: null, since: null }, room: { sent: [], made: 0, makeMs: null, since: null } };
  let slow = false;
  const both = () => [each.robot, each.room].every((one) => one.since !== null && now() - one.since >= tooSlow.forMs && one.makeMs !== null);
  return {
    /** @param {Seen} eye @param {boolean} on */
    wanted(eye, on) {
      if (on === (each[eye].since !== null)) return;
      each[eye] = { ...each[eye], sent: [], since: on ? now() : null };
    },
    /** @param {Seen} eye @param {number} ms */
    made(eye, ms) {
      each[eye].made += 1;
      if (each[eye].made <= tooSlow.leaveOut) return;
      const was = each[eye].makeMs;
      each[eye].makeMs = was === null ? ms : was + 0.2 * (ms - was);
    },
    /** @param {Seen} eye */
    went(eye) {
      each[eye].sent = [...each[eye].sent, now()].filter((at) => now() - at <= overMs);
    },
    slow() {
      const cost = (each.robot.makeMs ?? 0) + (each.room.makeMs ?? 0);
      slow = both() && cost > (slow ? tooSlow.untilMs : tooSlow.fromMs);
      return slow;
    },
    /** @param {Seen} eye @returns {Pace} */
    of(eye) {
      const { sent, makeMs, since } = each[eye];
      if (since === null) return { aSecond: 0, makeMs: null, wanted: false };
      const over = Math.min(overMs, Math.max(1000, now() - since));
      return { aSecond: Math.round((sent.filter((at) => now() - at <= over).length / over) * 10000) / 10, makeMs: makeMs === null ? null : Math.round(makeMs), wanted: true };
    },
  };
}

/**
 * @param {{
 *   robot: Robot,
 *   take: (eye: Seen, wide: number, quality: number, words: string) => Promise<ArrayBuffer | null>,
 *   fetch: (address: string, init: RequestInit) => Promise<Response>,
 *   now?: () => number, wait?: (run: () => void, ms: number) => any, unwait?: (timer: any) => void, random?: () => number,
 *   changed?: () => void, onStop?: (words: string) => void,
 * }} parts
 */
export function createLink({ robot, take, fetch: ask, now = () => performance.now(), wait = (run, ms) => setTimeout(run, ms), unwait = (timer) => clearTimeout(timer), random = Math.random, changed = () => undefined, onStop = () => undefined }) {
  /** @type {Trouble} */
  const trouble = { slow: false, lost: false, dead: false };
  const pace = createPace(now);
  /** @type {Set<AbortController>} */
  const open = new Set();
  /** @type {Map<AbortController, Seen>} */
  const lookers = new Map();
  /** @type {Set<() => void>} */
  const sleepers = new Set();
  let going = true;
  let steady = 0;
  let claimed = false;
  /** @type {string | null} */
  let problem = null;

  /** @param {string | null} words */
  const say = (words) => {
    if (problem === words) return;
    problem = words;
    changed();
  };
  const wake = () => {
    for (const up of [...sleepers]) up();
  };
  const nap = (/** @type {number} */ ms) =>
    new Promise((/** @type {(value?: unknown) => void} */ done) => {
      const up = () => {
        unwait(timer);
        sleepers.delete(up);
        done();
      };
      const timer = wait(up, ms);
      sleepers.add(up);
    });
  const drag = () => (trouble.slow ? nap(slowBy.leastMs + random() * (slowBy.mostMs - slowBy.leastMs)) : undefined);
  const stop = (/** @type {string | null} */ why) => {
    if (!going) return;
    going = false;
    for (const one of open) one.abort();
    wake();
    if (why !== null) onStop(why);
  };

  /**
   * @param {string} address
   * @param {{ type: string, body: BodyInit }} sent
   * @param {number} most
   * @param {Seen | null} eye
   * @returns {Promise<{ code: number, body: unknown }>}
   */
  const post = async (address, { type, body }, most, eye) => {
    const cut = new AbortController();
    open.add(cut);
    if (eye !== null) lookers.set(cut, eye);
    const late = wait(() => cut.abort(), most);
    try {
      await drag();
      if (trouble.lost || cut.signal.aborted) throw new Lost();
      const reply = await ask(`/api/drive${address}`, { method: "POST", headers: { "content-type": type }, body, signal: cut.signal, cache: "no-store" });
      const text = await reply.text();
      await drag();
      if (trouble.lost || cut.signal.aborted) throw new Lost();
      try {
        return { code: reply.status, body: JSON.parse(text) };
      } catch {
        return { code: reply.status, body: null };
      }
    } finally {
      unwait(late);
      open.delete(cut);
      lookers.delete(cut);
    }
  };
  const json = (/** @type {object} */ body) => ({ type: "application/json", body: JSON.stringify(body) });

  /** @param {{ code: number, body: unknown }} reply @returns {string} */
  const refused = ({ code, body }) => {
    if (code === 401) return "This device isn't logged in to the hub";
    if (code === 502 || code === 504) return awayWords;
    const error = exactly(body, "error")?.error;
    return typeof error === "string" && error !== "" ? error.slice(0, 160) : `The hub said no (${code})`;
  };

  const rest = () => {
    steady = 0;
    for (const cut of [...lookers.keys()]) cut.abort();
  };
  const awake = () => steady >= 2;

  const drive = async () => {
    while (going) {
      const began = now();
      try {
        const reply = await post("/robot", json(robot.report()), waits.robotMs, null);
        if (!going) return;
        const order = reply.code === 200 ? readOrder(reply.body) : null;
        if (order === null) {
          say(reply.code === 200 ? wrongWords : refused(reply));
          rest();
          await nap(reply.code === 200 ? waits.againMs : waits.refusedMs);
          continue;
        }
        const was = awake();
        say(null);
        if (order.go && now() - began > waits.lateMs) continue;
        robot.obey(order);
        if (order.on) steady += 1;
        else rest();
        if (was !== awake()) {
          changed();
          wake();
        }
        const least = order.on ? waits.leastMs : waits.offMs;
        if (now() - began < least) await nap(least - (now() - began));
      } catch {
        if (!going) return;
        say(trouble.lost ? null : awayWords);
        await nap(trouble.lost ? 100 : waits.againMs);
      }
    }
  };

  /** @param {Seen} eye */
  const look = async (eye) => {
    const { id, name } = eyes[eye];
    const boot = bootWord();
    let after = -1;
    /** @type {Told | null} */
    let told = null;
    while (going) {
      if (!awake() || (eye === "robot" ? trouble.dead : !claimed && !trouble.dead)) {
        told = null;
        pace.wanted(eye, false);
        await nap(1000);
        continue;
      }
      const began = now();
      try {
        /** @type {{ code: number, body: unknown }} */
        let reply;
        if (told?.want !== true) {
          pace.wanted(eye, false);
          reply = await post(`/cameras/${id}/ready`, json({ v: 1, boot, name, kind: "pretend", after }), waits.readyMs, eye);
          if (eye === "robot" && !claimed) {
            claimed = true;
            wake();
          }
        } else {
          pace.wanted(eye, true);
          const slow = pace.slow();
          const picture = await take(eye, told.wide, told.quality, slow && eye === "room" ? "This device is too slow to do both cameras well" : "");
          if (picture === null) {
            told = null;
            await nap(waits.againMs);
            continue;
          }
          pace.made(eye, now() - began);
          reply = await post(`/cameras/${id}/frame?boot=${boot}`, { type: "image/jpeg", body: picture }, waits.frameMs, eye);
          if (reply.code === 200) pace.went(eye);
        }
        if (!going) return;
        if (reply.code === 410) return stop(takenWords);
        told = reply.code === 200 ? readTold(reply.body) : null;
        if (told === null) {
          await nap(reply.code === 409 ? 200 : waits.againMs);
          continue;
        }
        const same = told.n === after;
        after = told.n;
        if (!told.want) {
          if (same && now() - began < waits.offMs) await nap(waits.offMs);
          continue;
        }
        const every = pace.slow() && eye === "room" ? Math.max(told.everyMs, tooSlow.roomEveryMs) : told.everyMs;
        if (now() - began < every) await nap(every - (now() - began));
      } catch {
        if (!going) return;
        await nap(trouble.lost ? 100 : 500);
      }
    }
  };

  void drive();
  void look("robot");
  void look("room");

  return {
    stop: () => stop(null),
    /** @param {Partial<Trouble>} next */
    trouble(next) {
      Object.assign(trouble, next);
      if (next.lost === true) for (const one of open) one.abort();
      if (next.dead === true) for (const [cut, eye] of lookers) if (eye === "robot") cut.abort();
      wake();
    },
    look: () => ({ on: awake(), problem, slow: pace.slow(), dead: trouble.dead, robot: pace.of("robot"), room: pace.of("room") }),
  };
}
