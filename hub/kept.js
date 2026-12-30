// @ts-check
import { copyTiming, keptCache, workerPath } from "./offline-worker.js";

export const keptRoutes = Object.freeze(["/api/trains", "/api/forecast/here", "/api/bins"]);
export const keptMostChars = 200_000;
export const openWaitMs = 5_000;
export const copyOpenMs = 1_000;
export const askMostMs = 60_000;
export const cardWaitMs = 5_000;
export const keptTitle = "The phone's copy for no signal";
export const keptHolds = "The last train times, weather and bin days this phone read, shown with their time when it can't reach the hub";
export const keptKeeps = "until newer ones replace them, or logging out, guest mode, a lockdown or Forget clears them";

/**
 * @typedef {{ at: string, reply: unknown }} Kept
 * @typedef {{ caches?: CacheStorage, now?: () => number, guest: () => boolean | null, loggedIn: () => boolean, locked?: (locked: boolean) => void }} KeptNeeds
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {number} ms
 * @returns {AbortSignal}
 */
export function within(ms) {
  const control = new AbortController();
  setTimeout(() => control.abort(new Error("the hub took too long")), ms);
  return control.signal;
}

/**
 * @param {any} scope
 * @returns {boolean}
 */
export function fromCopy(scope) {
  const page = scope.performance?.getEntriesByType?.("navigation")?.[0];
  return Array.isArray(page?.serverTiming) && page.serverTiming.some((/** @type {{ name: string }} */ one) => one.name === copyTiming);
}

/**
 * @param {any} scope
 * @param {boolean} openedKept
 * @returns {boolean}
 */
export function backOnline(scope, openedKept) {
  if (!openedKept && !fromCopy(scope)) return false;
  const doc = scope.document;
  const typing = doc?.activeElement?.tagName === "INPUT" || doc?.activeElement?.tagName === "TEXTAREA" || [...(doc?.querySelectorAll?.("dialog") ?? [])].some((one) => one.open === true);
  const last = Number(scope.sessionStorage?.getItem(copyTiming) ?? 0);
  if (typing || Date.now() - last < 300_000 || typeof scope.location?.reload !== "function") return false;
  scope.sessionStorage?.setItem(copyTiming, String(Date.now()));
  scope.location.reload();
  return true;
}

/**
 * @param {string} route
 * @returns {boolean}
 */
export function keepable(route) {
  return keptRoutes.includes(route);
}

/**
 * @param {string[]} routes
 * @returns {{ trains: boolean, forecastHere: boolean, bins: boolean }}
 */
export function keptFeatures(routes) {
  return { trains: routes.includes("/api/trains"), forecastHere: routes.includes("/api/forecast/here"), bins: routes.includes("/api/bins") };
}

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const dayName = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function keptAge(at, now) {
  const then = Date.parse(at);
  if (Number.isNaN(then)) return "earlier";
  const time = clock.format(then);
  const today = dayKey.format(now);
  if (dayKey.format(then) === today) return time;
  const before = new Date(`${today}T12:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  if (dayKey.format(then) === before.toISOString().slice(0, 10)) return `yesterday ${time}`;
  return `${dayName.format(then)} ${time}`;
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function keptNote(at, now) {
  return `As of ${keptAge(at, now)}: couldn't reach the hub.`;
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function keptLine(at, now) {
  return `As of ${keptAge(at, now)}`;
}

/**
 * @param {unknown} value
 * @returns {value is Kept}
 */
function isKept(value) {
  return isObject(value) && typeof value.at === "string" && !Number.isNaN(Date.parse(value.at)) && "reply" in value;
}

/**
 * @param {KeptNeeds} given
 */
export function createKept(given) {
  const now = given.now ?? Date.now;
  /** @type {Map<string, string>} */
  const waiting = new Map();
  /** @type {{ seen: boolean | null }} */
  const lock = { seen: null };
  let modeRead = false;
  let turn = 0;
  let locksHeard = 0;
  let toldLocked = false;

  const box = async () => (given.caches === undefined ? null : await given.caches.open(keptCache).catch(() => null));

  const forget = async () => {
    turn += 1;
    waiting.clear();
    await given.caches?.delete(keptCache).catch(() => false);
  };

  /**
   * @param {boolean | null} locked
   */
  const lockSeen = (locked) => {
    const was = lock.seen;
    locksHeard += 1;
    lock.seen = locked;
    if (locked === true) void forget();
    if (locked === null || (locked ? was === true : !toldLocked)) return;
    toldLocked = locked;
    given.locked?.(locked);
  };

  /** @returns {boolean | null} */
  const may = () => {
    const guest = given.guest();
    if (guest === true || lock.seen === true || !given.loggedIn()) return false;
    return guest === false && lock.seen === false && modeRead ? true : null;
  };

  /**
   * @param {string} route
   * @param {string} text
   */
  const write = async (route, text) => {
    const mine = turn;
    if (may() !== true) return false;
    const cache = await box();
    if (cache === null || mine !== turn) return false;
    return cache.put(route, new Response(text, { headers: { "content-type": "application/json" } })).then(() => true, () => false);
  };

  /**
   * @param {string} route
   * @returns {Promise<Kept | null>}
   */
  const look = async (route) => {
    if (!keepable(route) || given.guest() === true || lock.seen === true) return null;
    const cache = await box();
    const found = cache === null ? undefined : await cache.match(route).catch(() => undefined);
    /** @type {unknown} */
    const body = found === undefined ? null : await found.json().catch(() => null);
    return isKept(body) ? { at: body.at, reply: body.reply } : null;
  };

  const settle = async () => {
    if (given.guest() === true) await forget();
    const ok = may();
    if (ok === false) waiting.clear();
    if (ok !== true) return;
    const all = [...waiting];
    waiting.clear();
    for (const [route, text] of all) await write(route, text);
  };

  return {
    away: false,
    /**
     * @param {string} route
     * @param {unknown} reply
     * @returns {Promise<boolean>}
     */
    async keep(route, reply) {
      if (!keepable(route) || (isObject(reply) && reply.guest === true)) return false;
      const text = JSON.stringify({ at: new Date(now()).toISOString(), reply });
      if (text.length > keptMostChars) return false;
      const ok = may();
      if (ok === false) {
        waiting.clear();
        return false;
      }
      if (ok === null) {
        waiting.set(route, text);
        return false;
      }
      return write(route, text);
    },
    settle,
    asleep() {
      lock.seen = lock.seen === true ? true : null;
      modeRead = false;
    },
    async modeRead() {
      modeRead = true;
      await settle();
    },
    /**
     * @param {(input: string, init?: RequestInit) => Promise<Response>} ask
     */
    async askLock(ask) {
      const before = locksHeard;
      const response = await ask("/api/lockdown", { cache: "no-store", signal: within(cardWaitMs) }).catch(() => null);
      /** @type {unknown} */
      const reply = response?.ok === true ? await response.json().catch(() => null) : null;
      const locked = response?.status === 404 ? false : isObject(reply) && typeof reply.locked === "boolean" ? reply.locked : null;
      if (locked === true || before === locksHeard) lockSeen(locked);
      await settle();
    },
    /**
     * @param {string} route
     * @returns {Promise<Kept | null>}
     */
    async read(route) {
      modeRead = false;
      return look(route);
    },
    async held() {
      /** @type {string[]} */
      const routes = [];
      /** @type {string | null} */
      let oldest = null;
      for (const route of keptRoutes) {
        const one = await look(route);
        if (one === null) continue;
        routes.push(route);
        if (oldest === null || Date.parse(one.at) < Date.parse(oldest)) oldest = one.at;
      }
      return { routes, oldest };
    },
    forget,
    lockSeen,
  };
}

/**
 * @param {any} scope
 */
export function startWorker(scope) {
  const workers = scope.navigator?.serviceWorker;
  if (workers === undefined || scope.isSecureContext !== true) return;
  const whole = () => workers.controller?.postMessage("whole");
  if (scope.document?.readyState === "complete") whole();
  else scope.addEventListener("load", whole, { once: true });
  Promise.resolve(workers.register(workerPath, { type: "module", scope: "/", updateViaCache: "none" })).catch(() => undefined);
}
