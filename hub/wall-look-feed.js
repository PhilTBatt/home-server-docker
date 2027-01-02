// @ts-check
import { isLookHome, isLookPage } from "./wall-look.js";
import { isPlaces } from "./wall-look-seats.js";

/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look.js").LookHome} LookHome */
/** @typedef {{ page: LookPage | null, tab: string | null, askedAt: number, gotAt: number, failedAt: number | null, asking: boolean, none: boolean, noneFor: string | null, misses: number, bodies: Map<string, number>, thin: Set<string> }} KeptPage */

export const homeEveryMs = 30_000;
export const pageEveryMs = 30_000;
export const placesEveryMs = 15_000;
export const placesSoonMs = 3_000;
export const placesRestMs = 60_000;
export const askAgainMs = 5_000;
export const askAgainMost = 60_000;
export const keptAnswerMs = 90_000;
export const mostKeptPages = 4;
/** @type {Record<string, number>} */
export const quickPages = { bench: 1_500, printer: 4_000, server: 5_000, library: 5_000, music: 10_000, train: 15_000 };

export const neverKept = ["settings"];

export const lightsEveryMs = 700;

/** @param {LookPage | null} page @returns {{ picked: unknown } | null} */
export const roomLights = (page) => {
  const draw = page?.id === "myroom" ? page.tabs[0]?.body?.draw : null;
  return draw?.picked === undefined ? null : { picked: draw.picked };
};

/** @param {string} id @param {string | null} tab @returns {string} */
export function lookAddress(id, tab) {
  return `/api/wall/look/${id}${tab === null ? "" : `?tab=${tab}`}`;
}

/**
 * @param {LookPage | null} was
 * @param {LookPage} got
 * @returns {LookPage}
 */
export function joined(was, got) {
  if (was === null || was.id !== got.id || was.guest !== got.guest) return got;
  const next = { ...got, at: was.at, tabs: got.tabs.map((tab) => (tab.body === null ? { ...tab, body: was.tabs.find((one) => one.id === tab.id)?.body ?? null } : tab)) };
  return JSON.stringify(next) === JSON.stringify(was) ? was : { ...next, at: got.at };
}

/** @param {number} misses @returns {number} */
export function askAgainIn(misses) {
  return Math.min(askAgainMost, askAgainMs * 2 ** Math.max(0, Math.min(10, misses - 1)));
}

/** @param {number} status @returns {boolean} */
function answered(status) {
  return status === 200 || status === 404;
}

/** @param {(address: string) => Promise<{ status: number, body: unknown }>} ask @param {() => number} now @param {() => void} heard */
export function createLookFeed(ask, now, heard) {
  /** @type {{ value: LookHome | null, askedAt: number, gotAt: number, asking: boolean, none: boolean, misses: number, asked: boolean }} */
  const home = { value: null, askedAt: -Infinity, gotAt: -Infinity, asking: false, none: false, misses: 0, asked: false };
  /** @type {KeptPage | null} */
  let open = null;
  let round = 0;
  /** @type {{ value: import("./wall-look-seats.js").PlacesNow | null, askedAt: number, gotAt: number, asking: boolean, none: boolean, misses: number, asked: boolean }} */
  const places = { value: null, askedAt: -Infinity, gotAt: -Infinity, asking: false, none: false, misses: 0, asked: false };
  /** @type {Map<string, KeptPage>} */
  const kept = new Map();

  const askHome = async () => {
    home.asking = true;
    home.askedAt = now();
    const started = round;
    try {
      const got = await ask(lookAddress("home", null));
      if (started !== round) return;
      home.misses = answered(got.status) ? 0 : home.misses + 1;
      const read = got.status === 200 && isLookHome(got.body) ? got.body : null;
      home.none = got.status === 404;
      if (read !== null) {
        home.value = { ...read, home: joined(home.value?.home ?? null, read.home) };
        home.gotAt = now();
      }
    } catch {
      if (started === round) home.misses++;
    } finally {
      home.asking = false;
      home.asked ||= started === round;
      heard();
    }
  };

  const askPlaces = async () => {
    places.asking = true;
    places.askedAt = now();
    const started = round;
    try {
      const got = await ask(lookAddress("places", null));
      if (started !== round) return;
      places.misses = answered(got.status) ? 0 : places.misses + 1;
      places.none = got.status === 404;
      if (got.status === 200 && isPlaces(got.body)) {
        if (JSON.stringify(got.body) !== JSON.stringify(places.value)) places.value = got.body;
        places.gotAt = now();
      }
    } catch {
      if (started === round) places.misses++;
    } finally {
      places.asking = false;
      places.asked ||= started === round;
      heard();
    }
  };

  /** @returns {boolean} */
  const placesDue = (/** @type {boolean} */ resting) => {
    const since = now() - places.askedAt;
    if (places.none) return since >= homeEveryMs;
    if (places.value === null || places.misses > 0) return since >= askAgainIn(places.misses);
    if (resting) return since >= placesRestMs;
    return since >= (places.value.places.some((place) => place.tiles.some((tile) => tile.says.length === 0)) && now() - firstAt < homeEveryMs ? placesSoonMs : placesEveryMs);
  };

  /** @param {KeptPage} one @param {string} id @param {string | null} tab */
  const askPage = async (one, id, tab) => {
    one.asking = true;
    one.askedAt = now();
    one.tab = tab;
    const started = round;
    let heardBack = false;
    try {
      const got = await ask(lookAddress(id, tab));
      if (started !== round) return;
      heardBack = answered(got.status);
      one.none = got.status === 404 && typeof got.body === "object" && got.body !== null && /** @type {{ none?: unknown }} */ (got.body).none === true;
      one.noneFor = one.none && /** @type {{ thisTime?: unknown }} */ (got.body).thisTime === true ? (openKey ?? null) : null;
      if (got.status !== 200 || !isLookPage(got.body) || got.body.id !== id) throw new Error("not a page");
      const at = now();
      one.thin = new Set(got.body.tabs.filter((tab) => tab.body === null).map((tab) => tab.id));
      for (const tab of got.body.tabs) if (tab.body !== null) one.bodies.set(tab.id, at);
      const was = one.page === null ? null : { ...one.page, tabs: one.page.tabs.map((tab) => (one.thin.has(tab.id) && at - (one.bodies.get(tab.id) ?? -Infinity) >= keptAnswerMs ? { ...tab, body: null } : tab)) };
      const next = joined(was, got.body);
      one.page = next === was && one.page !== null && was.tabs.every((tab, i) => tab === one.page?.tabs[i]) ? one.page : next;
      one.gotAt = at;
      one.failedAt = null;
      if (one !== open && one.page.guest) kept.delete(id);
    } catch {
      if (started === round) one.failedAt ??= now();
    } finally {
      if (started === round) one.misses = heardBack ? 0 : one.misses + 1;
      one.asking = false;
      if (one === open) heard();
    }
  };

  /** @type {string | null} */
  let openId = null;
  let firstAt = -Infinity;
  /** @type {string | undefined} */
  let openKey;

  return {
    /** @param {{ id: string | null, tab: string | null, home: boolean, places?: boolean, resting?: boolean, key?: string }} want */
    follow(want) {
      const at = now();
      if (want.home && !home.asking && at - home.askedAt >= (home.none || (home.value !== null && at - home.gotAt < homeEveryMs * 2) ? homeEveryMs : askAgainIn(home.misses))) void askHome();
      if (want.places === true && !places.asking && placesDue(want.resting === true)) {
        if (firstAt === -Infinity) firstAt = at;
        void askPlaces();
      }
      if (openId !== null && openId !== want.id && open?.page?.guest === true) kept.delete(openId);
      if (openId !== null && openId !== want.id && neverKept.includes(openId)) kept.delete(openId);
      if (want.id === null) {
        open = null;
        openId = null;
        return;
      }
      if (open === null || openId !== want.id) {
        open = kept.get(want.id) ?? { page: null, tab: null, askedAt: -Infinity, gotAt: -Infinity, failedAt: null, asking: false, none: false, noneFor: null, misses: 0, bodies: new Map(), thin: new Set() };
        openId = want.id;
        open.askedAt = -Infinity;
        open.failedAt = null;
        kept.delete(openId);
        kept.set(openId, open);
        if (kept.size > mostKeptPages) kept.delete([...kept.keys()][0]);
      }
      if (want.key !== undefined && openKey !== undefined && want.key !== openKey) open.askedAt = -Infinity;
      openKey = want.key;
      if (open.asking) return;
      const missing = want.tab !== null && open.page !== null && open.tab !== want.tab && open.thin.has(want.tab);
      const every = open.failedAt !== null ? askAgainIn(open.misses) : (roomLights(open.page)?.picked ?? null) !== null ? lightsEveryMs : (quickPages[want.id] ?? pageEveryMs);
      if (missing || at - open.askedAt >= every) void askPage(open, want.id, want.tab);
    },
    roomAgain() {
      if (roomLights(open?.page ?? null) !== null && open !== null) open.askedAt = -Infinity;
    },
    again() {
      home.askedAt = -Infinity;
      places.askedAt = -Infinity;
      if (open !== null) open.askedAt = -Infinity;
    },
    forget() {
      round++;
      kept.clear();
      home.value = null;
      home.askedAt = home.gotAt = -Infinity;
      home.asked = false;
      places.value = null;
      places.askedAt = places.gotAt = firstAt = -Infinity;
      places.asked = false;
      open = null;
      openId = null;
    },
    home: () => (home.value !== null && now() - home.gotAt < keptAnswerMs ? home.value : null),
    homeNone: () => home.none,
    places: () => (places.value !== null && !places.none && now() - places.gotAt < keptAnswerMs ? places.value : null),
    placesAsked: () => places.asked,
    homeAsked: () => home.asked,
    /** @param {string} id @param {string} [key] @returns {{ page: LookPage | null, failed: boolean, none: boolean }} */
    page: (id, key) => {
      const one = kept.get(id);
      if (one === undefined) return { page: null, failed: false, none: false };
      const none = one.none && (key === undefined || one.noneFor === null || one.noneFor === key);
      const live = one.page !== null && !none && now() - one.gotAt < keptAnswerMs;
      return { page: live ? one.page : null, failed: !live && one.failedAt !== null, none };
    },
  };
}
