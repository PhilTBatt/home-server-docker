// @ts-check
import { wordsWhile } from "./drive-himself.js";
import { createHimself } from "./drive-himself-panel.js";
import { createMap } from "./drive-map.js";
import { newsMs, raceWords, readRace, trackOf } from "./drive-race.js";
import { bootWord, limits, readLook, stopWords, times } from "./drive-shared.js";
import { notBuiltWords, wiringOf } from "./drive-wiring-now.js";

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {import("./drive-shared.js").Eye} Eye */
/** @typedef {import("./drive-shared.js").SticksKind} SticksKind */
/** @typedef {(path: string, init?: RequestInit) => Promise<Response>} Ask */
/** @typedef {"lost" | "switch" | "guests" | "locked" | "login"} Trouble */
/** @typedef {{ width: number, height: number, close?: () => void }} Picture */
/** @typedef {{ n: number, picture: Picture, ageMs: number, backMs: number, gotAt: number }} Shot */
/** @typedef {{ id: string, lanes: number, gapMs: number }} Watched */
/** @typedef {{ big: string, small: string, firm: boolean }} Words */
/** @typedef {{ x: number, y: number, w: number, h: number }} Box */
/** @typedef {import("./drive-wiring-now.js").WiredLook} WiredLook */
/** @typedef {{ drawWiring: (box: HTMLElement, look: WiredLook) => void, forgetWiring: (box: HTMLElement) => void }} WiringFile */
/**
 * @typedef {{
 *   now: () => number, frame: (run: () => void) => number, unframe: (id: number) => void,
 *   later: (run: () => void, ms: number) => any, unlater: (timer: any) => void,
 *   picture: (body: Blob) => Promise<Picture>,
 * }} Clock
 */

export const viewLanes = 2;
export const nextGapMs = 250;
export const giveUpMs = 6000;
export const quietMs = 4000;
export const tickMs = 125;
export const factsMs = 400;
export const slowFromMs = 250;
export const slowUntilMs = 200;
export const lostAfterMs = 1500;
export const silentMs = 2500;
export const answerMs = 2000;
export const cropMost = 1.34;
export const cropAll = 1.65;
export const tallFrom = 1.1;
export const wiredShare = 0.6;
export const underShare = 0.55;
export const underFrom = 600;
export const wiringFile = "./dist/drive-wiring.js";
const recentTrips = 40;

/** @type {Record<Trouble, readonly [string, string]>} */
export const troubleWords = {
  lost: ["Can't reach the hub", "Still trying"],
  switch: ["Drive mode is switched off", "On the server, DRIVE_MODE has to be on in api/.env"],
  guests: ["Not while guests are here", "Drive mode stays off until they've gone"],
  locked: ["The hub is locked down", "Drive mode stays off until it's unlocked"],
  login: ["You're not logged in", "Log in to the hub on this device, and it comes back here"],
};

/** @typedef {SticksKind | "nunchuk-stick"} Hold */

/** @type {Partial<Record<Hold, string>>} */
export const holdWords = {
  nunchuk: "Hold Z, and tilt it",
  "nunchuk-stick": "Hold Z, and push the stick",
  pad: "Hold the right trigger, and use the left stick",
  controller: "Hold A, and use the joystick",
  handheld: "Hold L or R, and use the Circle Pad",
  keys: "Hold Space, and steer with W, A, S and D",
  touch: "Put a thumb on the left stick",
  tilt: "Put a thumb on the left stick, and tilt the phone",
};

export const againWords = "Let go, then hold again";

/** @type {Partial<Record<import("./drive-shared.js").Stopped, string>>} */
export const helpWords = {
  "no-robot": "It should come back by itself. If it doesn't, turn it off and on",
  "quiet": "It carries on when it hears the hub again",
  "near": "Back away from it, or turn",
  "tipped": "Stand it back up",
  "low": "Change its batteries",
  "menu": "It's on any phone or laptop with drive mode open",
};

/** @param {number} status @returns {Trouble} */
export function troubleOf(status) {
  if (status === 401 || status === 403) return "login";
  if (status === 404) return "switch";
  if (status === 409) return "guests";
  if (status === 423) return "locked";
  return "lost";
}

/** @param {Look | null} look @returns {Eye | null} */
export function nextEye(look) {
  if (look === null || look.cameras.length < 2) return null;
  const at = look.cameras.findIndex((eye) => eye.id === look.view);
  return look.cameras[(at + 1) % look.cameras.length] ?? null;
}

/** @param {number} newest @param {Iterable<number>} asking @returns {number} */
export function nextAfter(newest, asking) {
  const taken = new Set(asking);
  let after = newest;
  while (taken.has(after)) after += 1;
  return after;
}

/** @param {number} w @param {number} h */
const isUpright = (w, h) => h > w * tallFrom;

/** @param {{ w: number, h: number, him: "driving" | "ended" | null, touch: boolean }} now @returns {"beside" | "under" | null} */
export function wiresPlace({ w, h, him, touch }) {
  if (him === null || (him === "ended" && isUpright(w, h))) return "beside";
  return !touch && !isUpright(w, h) && h >= underFrom ? "under" : null;
}

/** @param {number} w @param {number} h @param {boolean} [wired] @param {boolean} [under] @returns {Box} */
export function areaOf(w, h, wired = false, under = false) {
  if (wired && under) return { x: 0, y: 0, w: Math.round(w * wiredShare), h: Math.round(h * underShare) };
  if (wired) return isUpright(w, h) ? { x: 0, y: 0, w, h: Math.round(Math.min(w * 0.75, h * 0.4)) } : { x: 0, y: 0, w: Math.round(w * wiredShare), h };
  return isUpright(w, h) ? { x: 0, y: 0, w, h: Math.round(Math.min(w, h * 0.5)) } : { x: 0, y: 0, w, h };
}

/**
 * @param {{ width: number, height: number }} picture
 * @param {Box} area
 * @returns {Box}
 */
export function fitIn(picture, area) {
  const whole = Math.min(area.w / picture.width, area.h / picture.height);
  const filled = Math.max(area.w / picture.width, area.h / picture.height);
  const scale = filled / whole > cropAll ? whole * cropMost : filled;
  const w = picture.width * scale;
  const h = picture.height * scale;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

/** @param {Shot} shot @param {number} now @returns {number} */
export function ageOf(shot, now) {
  return shot.ageMs + shot.backMs + Math.max(0, now - shot.gotAt);
}

export function createTrips() {
  /** @type {number[]} */
  let trips = [];
  return {
    /** @param {number} ms */
    note(ms) {
      trips.push(ms);
      if (trips.length > recentTrips) trips = trips.slice(-recentTrips);
    },
    least: () => (trips.length === 0 ? 0 : Math.min(...trips)),
  };
}

/** @param {number} ms @returns {string} */
export function delayWords(ms) {
  if (ms < 1000) return `${Math.max(10, Math.round(ms / 10) * 10)} ms`;
  return `${Math.round(ms / 100) / 10} s`;
}

/**
 * @param {{ look: Look | null, trouble: Trouble | null, ageMs: number | null, hold: Hold | null, menus?: boolean, again?: boolean }} now
 * @returns {Words}
 */
export function saysFor({ look, trouble, ageMs, hold, menus = false, again = false }) {
  if (trouble !== null) return { big: troubleWords[trouble][0], small: troubleWords[trouble][1], firm: true };
  if (look === null) return { big: "", small: "Finding the hub", firm: true };
  if (!look.on) return { big: stopWords.off, small: "Say “enter drive mode”", firm: true };
  const eye = look.cameras.find((one) => one.id === look.view) ?? null;
  const old = ageMs !== null && ageMs > times.pictureOldMs;
  const seconds = ageMs === null ? 0 : Math.max(2, Math.round(ageMs / 1000));
  const picture = eye === null ? "No camera is on yet" : ageMs === null ? `Waiting for a picture from ${eye.name}` : old ? `This picture is ${seconds} seconds old` : "";
  if (look.stopped === null) return { big: picture, small: "", firm: picture !== "" };
  if (look.stopped === "menu" && menus) return { big: "", small: "", firm: true };
  if (look.stopped === "let-go" && again) return { big: againWords, small: "", firm: true };
  if (look.stopped === "let-go") return { big: stopWords["let-go"], small: picture || (hold === null ? "" : (holdWords[hold] ?? "")), firm: picture !== "" };
  if (look.stopped === "no-robot" && look.robot === null && look.want !== "pretend") return { big: stopWords["no-robot"], small: "Turn it on, or pick the pretend one in Menu", firm: true };
  const pretend = look.stopped === "no-robot" && look.want === "pretend";
  return { big: stopWords[look.stopped], small: pretend ? "The pretend one runs on the screen that started it" : (helpWords[look.stopped] ?? picture), firm: true };
}

/** @returns {Clock} */
export function ownClock() {
  return {
    now: () => performance.now(),
    frame: (run) => requestAnimationFrame(run),
    unframe: (id) => cancelAnimationFrame(id),
    later: (run, ms) => setTimeout(run, ms),
    unlater: (timer) => clearTimeout(timer),
    picture: (body) => createImageBitmap(body),
  };
}

/**
 * @param {{ ask: Ask, clock: Clock, trips: ReturnType<typeof createTrips>, heard: (look: Look) => void, failed: (trouble: Trouble) => void, raced?: (n: number) => void }} parts
 */
export function createLooks({ ask, clock, trips, heard, failed, raced }) {
  let round = 0;
  let after = -1;
  /** @type {AbortController | null} */
  let cut = null;
  let fresh = false;
  /** @type {(() => void) | null} */
  let wake = null;

  /** @param {number} ms */
  const nap = (ms) => new Promise((done) => {
    const timer = clock.later(() => done(undefined), ms);
    wake = () => {
      clock.unlater(timer);
      done(undefined);
    };
  });

  /** @param {number} mine */
  const follow = async (mine) => {
    let misses = 0;
    while (round === mine) {
      const askedAt = clock.now();
      /** @type {number} */
      let wait = times.lookEveryMs;
      const stop = new AbortController();
      cut = stop;
      const giveUp = clock.later(() => stop.abort(), times.lookWaitMs + giveUpMs);
      try {
        const reply = await ask(`/api/drive/live?after=${after}`, { cache: "no-store", signal: stop.signal });
        const tripMs = clock.now() - askedAt;
        const look = reply.ok ? readLook(await reply.json()) : null;
        if (round !== mine) return;
        if (look === null) {
          misses++;
          after = -1;
          failed(reply.ok ? "lost" : troubleOf(reply.status));
        } else {
          const late = misses === 0 && look.n < after && tripMs < times.lookWaitMs * 0.9;
          misses = 0;
          trips.note(tripMs);
          if (!late) {
            after = look.n;
            heard(look);
            raced?.(Number(reply.headers.get("x-race")));
          }
        }
      } catch {
        if (round !== mine) return;
        after = -1;
        if (!fresh) {
          misses++;
          failed("lost");
        }
      } finally {
        fresh = false;
        clock.unlater(giveUp);
      }
      if (misses > 0) wait = Math.min(5000, 500 * 2 ** Math.min(4, misses - 1));
      await nap(Math.max(0, askedAt + wait - clock.now()));
    }
  };

  return {
    start() {
      after = -1;
      void follow(++round);
    },
    stop() {
      round++;
      cut?.abort();
      wake?.();
    },
    again() {
      if (cut === null || cut.signal.aborted) return;
      fresh = true;
      cut.abort();
    },
    /** @param {number} n */
    seen(n) {
      after = Math.max(after, n);
    },
  };
}

/**
 * @param {{ ask: Ask, clock: Clock, trips: ReturnType<typeof createTrips>, heard: (id: string) => void, failed: (trouble: Trouble) => void, screen?: string }} parts
 */
export function createEyes({ ask, clock, trips, heard, failed, screen }) {
  /**
   * @typedef {{ id: string, lanes: number, gapMs: number, on: boolean, running: Set<number>, asking: Map<number, number>, newest: number, taken: number, put: number, shot: Shot | null, cut: AbortController, wakes: Set<() => void> }} Kept
   */
  /** @type {Map<string, Kept>} */
  const eyes = new Map();

  /** @param {Kept} eye @param {number} ms */
  const nap = (eye, ms) => new Promise((done) => {
    if (ms <= 0 || !eye.on) return done(undefined);
    const wake = () => {
      clock.unlater(timer);
      eye.wakes.delete(wake);
      done(undefined);
    };
    const timer = clock.later(wake, ms);
    eye.wakes.add(wake);
  });

  /** @param {Kept} eye @param {Shot} shot */
  const put = (eye, shot) => {
    eye.shot?.picture.close?.();
    eye.shot = shot;
    heard(eye.id);
  };

  let told = false;
  /** @param {Kept} eye @returns {Record<string, string>} */
  const telling = (eye) => {
    if (screen === undefined || eye.lanes < viewLanes || eye.shot === null) return {};
    told = true;
    return { "x-screen": screen, "x-seen-ms": String(Math.min(99_999, Math.round(ageOf(eye.shot, clock.now())))) };
  };

  /** @param {Kept} eye @param {number} lane @returns {Promise<number>} */
  const once = async (eye, lane) => {
    const askedAt = clock.now();
    const after = nextAfter(eye.newest, eye.asking.values());
    eye.asking.set(lane, after);
    const stop = new AbortController();
    const cut = () => stop.abort();
    eye.cut.signal.addEventListener("abort", cut);
    const giveUp = clock.later(cut, times.pictureWaitMs + giveUpMs);
    try {
      const reply = await ask(`/api/drive/cameras/${encodeURIComponent(eye.id)}/frame?after=${after}`, { cache: "no-store", headers: telling(eye), signal: stop.signal });
      const headsAt = clock.now();
      if (reply.status !== 200) {
        eye.newest = -1;
        if (reply.status === 204) return askedAt + 200;
        if (reply.status !== 404 && eye.on) failed(troubleOf(reply.status));
        return askedAt + 500;
      }
      trips.note(headsAt - askedAt);
      const n = Number(reply.headers.get("x-frame"));
      if (!Number.isInteger(n) || n <= eye.newest || n === eye.shot?.n) {
        if (n === eye.shot?.n) eye.newest = Math.max(n, eye.newest);
        await reply.body?.cancel();
        return askedAt + eye.gapMs;
      }
      eye.newest = n;
      const taken = ++eye.taken;
      const body = await reply.blob();
      const gotAt = clock.now();
      const age = Number(reply.headers.get("x-age-ms"));
      eye.asking.delete(lane);
      if (body.size > limits.pictureBytes * 2) return askedAt + 500;
      const picture = await clock.picture(body);
      if (!eye.on || taken < eye.put) picture.close?.();
      else {
        eye.put = taken;
        put(eye, { n, picture, ageMs: Number.isFinite(age) ? Math.max(0, age) : 0, backMs: trips.least() / 2 + gotAt - headsAt, gotAt });
      }
      return askedAt + eye.gapMs;
    } catch {
      return askedAt + 500;
    } finally {
      eye.asking.delete(lane);
      eye.cut.signal.removeEventListener("abort", cut);
      clock.unlater(giveUp);
    }
  };

  /** @param {Kept} eye @param {number} lane */
  const run = async (eye, lane) => {
    eye.running.add(lane);
    while (eye.on && lane < eye.lanes) {
      const again = await once(eye, lane);
      await nap(eye, again - clock.now());
    }
    eye.running.delete(lane);
  };

  /** @param {Kept} eye */
  const drop = (eye) => {
    eye.on = false;
    eye.cut.abort();
    for (const wake of [...eye.wakes]) wake();
    eye.shot?.picture.close?.();
    eye.shot = null;
    eyes.delete(eye.id);
  };

  return {
    /** @param {readonly Watched[]} wanted */
    watch(wanted) {
      for (const eye of [...eyes.values()]) if (!wanted.some((one) => one.id === eye.id)) drop(eye);
      for (const { id, lanes, gapMs } of wanted) {
        const eye = eyes.get(id) ?? { id, lanes, gapMs, on: true, running: new Set(), asking: new Map(), newest: -1, taken: 0, put: 0, shot: null, cut: new AbortController(), wakes: new Set() };
        eyes.set(id, eye);
        if (lanes > eye.lanes || gapMs < eye.gapMs) for (const wake of [...eye.wakes]) wake();
        Object.assign(eye, { lanes, gapMs });
        for (let lane = 0; lane < lanes; lane++) if (!eye.running.has(lane)) void run(eye, lane);
      }
    },
    /** @param {string | null} id @returns {Shot | null} */
    shot: (id) => (id === null ? null : (eyes.get(id)?.shot ?? null)),
    /** @param {string} id */
    forget(id) {
      const eye = eyes.get(id);
      if (eye === undefined) return;
      eye.shot?.picture.close?.();
      eye.shot = null;
    },
    watched: () => [...eyes.keys()],
    away() {
      for (const eye of [...eyes.values()]) drop(eye);
      if (!told || screen === undefined) return;
      told = false;
      void ask("/api/drive", { cache: "no-store", headers: { "x-screen": screen, "x-seen-ms": "gone" }, keepalive: true }).catch(() => undefined);
    },
  };
}

/** @param {string} tag @param {string} name @param {string} [words] @returns {HTMLElement} */
function made(tag, name, words) {
  const one = document.createElement(tag);
  one.className = name;
  if (words !== undefined) one.textContent = words;
  return one;
}

/** @param {HTMLElement} element @param {string} words */
function say(element, words) {
  if (element.textContent !== words) element.textContent = words;
}

/**
 * @param {{
 *   host: HTMLElement, ask: Ask, clock?: Clock, changes?: boolean,
 *   heard?: (look: Look) => void, troubled?: (trouble: Trouble | null) => void, himStop?: () => Promise<boolean>, himChanged?: () => void,
 *   hold?: () => Hold | null, holds?: (kind: SticksKind) => Hold, again?: () => boolean, hidden?: () => boolean, wiring?: () => Promise<WiringFile>, size?: () => { w: number, h: number, sharp: number },
 * }} parts
 */
export function createView({ host, ask: askHub, clock = ownClock(), changes = false, heard, troubled, himStop, himChanged, hold = () => null, holds = (kind) => kind, again = () => false, hidden = () => document.hidden, wiring = () => import(wiringFile), size, peek }) {
  const root = made("div", "drv");
  const picture = /** @type {HTMLCanvasElement} */ (made("canvas", "drv-picture"));
  const over = made("div", "drv-over");
  const next = made(changes ? "button" : "div", "drv-next");
  const nextPicture = /** @type {HTMLCanvasElement} */ (made("canvas", "drv-next-picture"));
  const nextName = made("span", "drv-next-name");
  const facts = made("div", "drv-facts");
  const who = made("span", "drv-who");
  const delay = made("span", "drv-delay");
  const top = made("span", "drv-top");
  const race = made("span", "drv-race");
  const map = /** @type {HTMLCanvasElement} */ (made("canvas", "drv-map"));
  const wires = made("div", "drv-wiring");
  const words = made("div", "drv-words");
  const big = made("p", "drv-big");
  const small = made("p", "drv-small");
  if (changes) next.setAttribute("type", "button");
  words.setAttribute("role", "status");
  map.setAttribute("role", "img");
  map.setAttribute("aria-label", "A rough map of what the robot has heard round it");
  next.append(nextPicture, nextName);
  facts.append(who, race, delay, top);
  words.append(big, small);
  over.append(wires, next, facts, map);
  root.append(picture, over, words);
  next.hidden = true;
  delay.hidden = true;
  race.hidden = true;
  wires.hidden = true;

  const rough = createMap();
  const trips = createTrips();
  /** @type {Look | null} */
  let look = null;
  /** @type {Trouble | null} */
  let trouble = null;
  /** @type {import("./drive-race.js").Race | null} */
  let raceNow = null;
  let raceAsking = false;
  let racesTaken = 0;
  let lapFrom = 0;
  let newsAt = -Infinity;
  let troubleSince = -Infinity;
  let missedAt = Infinity;
  let heardAt = -Infinity;
  let checkedAt = -Infinity;
  let running = false;
  let blind = false;
  let frame = 0;
  /** @type {any} */
  let ticker = null;
  let drawnPicture = "";
  let drawnNext = "";
  let drawnPeek = "";
  let mapOwed = true;
  let smoothMs = 0;
  let slow = false;
  let factsAt = -Infinity;
  let factsKey = "";
  let changedAt = -Infinity;
  let mapKey = "";
  let mapChangedAt = -Infinity;
  let wordsKey = "";
  let wordsAt = -Infinity;
  /** @type {{ w: number, h: number, sharp: number }} */
  let box = { w: 0, h: 0, sharp: 1 };
  let wired = false;
  let laidWired = false;
  let under = false;
  let laidUnder = false;
  let factsHigh = 0;
  let wiresKey = "";
  /** @type {WiringFile | "asking" | "missing" | null} */
  let drawer = null;
  /** @type {import("./drive-map.js").MapColours | null} */
  let colours = null;
  /** @type {Map<string, number>} */
  const turns = new Map();
  const turnOf = (/** @type {string | null | undefined} */ id) => turns.get(id ?? "") ?? 0;

  const measured = () => {
    if (size !== undefined) return size();
    const { width, height } = host.getBoundingClientRect();
    return { w: host.clientWidth || width, h: host.clientHeight || height, sharp: (width / Math.max(1, host.clientWidth)) * (globalThis.devicePixelRatio || 1) };
  };

  const laid = () => {
    const now = measured();
    const high = wired ? facts.offsetHeight || 0 : 0;
    if (high !== factsHigh) {
      factsHigh = high;
      root.style.setProperty("--drv-facts", `${high}px`);
    }
    if (now.w === box.w && now.h === box.h && now.sharp === box.sharp && wired === laidWired && under === laidUnder) return;
    box = now;
    laidWired = wired;
    laidUnder = under;
    const area = areaOf(box.w, box.h, wired, under);
    const tall = isUpright(box.w, box.h);
    root.classList.toggle("drv-wired-under", under);
    root.classList.toggle("drv-tall", tall);
    root.style.setProperty("--drv-u", `${Math.min(box.w / 1280, box.h / 720)}px`);
    root.style.setProperty("--drv-w", `${box.w / 100}px`);
    root.style.setProperty("--drv-h", `${box.h / 100}px`);
    root.style.setProperty("--drv-area", `${area.h}px`);
    root.style.setProperty("--drv-area-w", `${area.w}px`);
    const sharp = Math.min(box.sharp, 1280 / Math.max(1, box.w));
    Object.assign(picture, { width: Math.max(1, Math.round(area.w * sharp)), height: Math.max(1, Math.round(area.h * sharp)) });
    picture.style.width = `${area.w}px`;
    picture.style.height = `${area.h}px`;
    drawnPicture = "";
    drawnNext = "";
    mapOwed = true;
  };

  const readColours = () => {
    const style = getComputedStyle(root);
    const one = (/** @type {string} */ name, /** @type {string} */ usual) => style.getPropertyValue(name).trim() || usual;
    return { back: one("--drv-glass", "#080c13"), line: one("--drv-ring", "#4d658c"), soft: one("--drv-soft", "#a9b8ca"), ink: one("--drv-ink", "#e4ecf5"), accent: one("--drv-accent", "#5fd4f4"), ghost: one("--drv-ghost", "#ffb84d") };
  };

  const liveMs = () => {
    const shot = eyes.shot(look?.view ?? null);
    return shot === null ? null : ageOf(shot, clock.now());
  };

  /** @param {HTMLCanvasElement} canvas @param {Shot | null} shot @param {Box} area @param {number} [turn] */
  const paintShot = (canvas, shot, area, turn = 0) => {
    const k = canvas.getContext("2d", { alpha: false });
    if (k === null) return;
    const onSide = turn % 2 === 1;
    const to = shot === null ? null : fitIn(onSide ? { width: shot.picture.height, height: shot.picture.width } : shot.picture, area);
    if (to === null || to.w < area.w - 1 || to.h < area.h - 1) {
      k.fillStyle = "#05070b";
      k.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (to === null || shot === null) return;
    const image = /** @type {CanvasImageSource} */ (/** @type {unknown} */ (shot.picture));
    if (turn === 0) return void k.drawImage(image, to.x, to.y, to.w, to.h);
    const [w, h] = onSide ? [to.h, to.w] : [to.w, to.h];
    k.setTransform([1, 0, -1, 0][turn], [0, 1, 0, -1][turn], [0, -1, 0, 1][turn], [1, 0, -1, 0][turn], to.x + to.w / 2, to.y + to.h / 2);
    k.drawImage(image, -w / 2, -h / 2, w, h);
    k.setTransform(1, 0, 0, 1, 0, 0);
  };

  /** @param {string | null} id @returns {Shot | null} */
  const freshOf = (id) => {
    const shot = eyes.shot(id);
    if (id === null || shot === null || ageOf(shot, clock.now()) <= times.pictureForgetMs) return shot;
    eyes.forget(id);
    return null;
  };

  const paintPeek = () => {
    if (peek === undefined) return;
    const view = look?.on === true ? look.view : null;
    const shot = freshOf(view);
    const wide = Math.max(1, Math.round((peek.clientWidth || 320) * Math.min(2, box.sharp)));
    const high = Math.round((wide * 9) / 16);
    const key = `${view} ${shot?.n ?? ""} ${turnOf(view)} ${wide}`;
    if (key !== drawnPeek) {
      drawnPeek = key;
      if (peek.width !== wide || peek.height !== high) Object.assign(peek, { width: wide, height: high });
      paintShot(peek, shot, { x: 0, y: 0, w: wide, h: high }, turnOf(view));
    }
    peek.classList.toggle("drv-peek-old", shot !== null && ageOf(shot, clock.now()) > times.pictureOldMs);
  };

  const paintPictures = () => {
    if (blind) return paintPeek();
    const now = clock.now();
    const view = look?.on === true ? look.view : null;
    const shot = freshOf(view);
    const key = `${view} ${shot?.n ?? ""} ${turnOf(view)}`;
    if (key !== drawnPicture) {
      const first = shot !== null && drawnPicture.split(" ")[0] !== String(view);
      drawnPicture = key;
      paintShot(picture, shot, { x: 0, y: 0, w: picture.width, h: picture.height }, turnOf(view));
      if (shot !== null) {
        const age = ageOf(shot, now);
        smoothMs = first || smoothMs === 0 ? age : smoothMs + 0.15 * (age - smoothMs);
      }
    }
    root.classList.toggle("drv-old", shot !== null && ageOf(shot, now) > times.pictureOldMs);
    const beside = look?.on === true ? nextEye(look) : null;
    const nextShot = freshOf(beside?.id ?? null);
    const old = nextShot !== null && ageOf(nextShot, now) > times.pictureOldMs;
    const nextKey = beside === null ? "" : `${beside.id} ${nextShot?.n ?? ""} ${turnOf(beside.id)} ${beside.name}`;
    if (nextKey !== drawnNext) {
      drawnNext = nextKey;
      next.hidden = beside === null;
      if (beside !== null) {
        const wide = Math.max(1, Math.round((nextPicture.clientWidth || 160) * Math.min(2, box.sharp)));
        const high = Math.round((wide * 3) / 4);
        if (nextPicture.width !== wide || nextPicture.height !== high) Object.assign(nextPicture, { width: wide, height: high });
        paintShot(nextPicture, nextShot, { x: 0, y: 0, w: wide, h: high }, turnOf(beside.id));
        say(nextName, beside.name);
        if (changes) next.setAttribute("aria-label", `Change the view to ${beside.name}`);
      }
    }
    next.classList.toggle("drv-next-old", old || nextShot === null);
  };

  const lapMs = () => (raceNow === null || raceNow.lapMs === null ? null : clock.now() - lapFrom);

  /** @param {unknown} got @param {number} [askedAt] */
  const takeRace = (got, askedAt = clock.now()) => {
    const next = readRace(got);
    if (next === null || look?.on !== true) return;
    if (raceNow !== null && next.last !== null && next.last.i !== raceNow.last?.i) newsAt = clock.now();
    else if (next.last === null) newsAt = -Infinity;
    raceNow = next;
    racesTaken += 1;
    if (next.lapMs !== null) lapFrom = (askedAt + clock.now()) / 2 - next.lapMs;
    mapOwed = true;
    wake();
  };

  /** @param {number} n */
  const raced = async (n) => {
    if (raceAsking || look?.on !== true || !(n > 0) || raceNow?.n === n) return;
    raceAsking = true;
    const askedAt = clock.now();
    const taken = racesTaken;
    const stop = new AbortController();
    const giveUp = clock.later(() => stop.abort(), giveUpMs);
    try {
      const reply = await ask("/api/drive/race", { cache: "no-store", signal: stop.signal });
      const got = reply.ok ? await reply.json() : null;
      if (taken === racesTaken) takeRace(got, askedAt);
    } catch {
      return;
    } finally {
      clock.unlater(giveUp);
      raceAsking = false;
    }
  };

  const paintRace = () => {
    const news = clock.now() - newsAt < newsMs;
    const words = raceWords(raceNow, lapMs(), news);
    say(race, words);
    race.hidden = words === "";
    race.classList.toggle("drv-news", news && raceNow?.last?.kind === "best");
  };

  const paintMap = () => {
    if (!mapOwed || look?.on !== true) return;
    mapOwed = false;
    const k = map.getContext("2d");
    if (k === null) return;
    const across = Math.max(1, Math.round((map.clientWidth || 200) * Math.min(2, box.sharp)));
    if (map.width !== across || map.height !== across) Object.assign(map, { width: across, height: across });
    colours ??= readColours();
    rough.paint(k, across, clock.now(), colours, trackOf(raceNow, lapMs()));
  };

  /** @returns {WiredLook | null} */
  const wiredLook = () => {
    /** @type {WiredLook | null} */
    const now = look;
    if (!running || blind || hidden() || now === null || !now.on || now.wiring !== true) return null;
    return trouble === "lost" ? { ...now, robot: null } : now;
  };

  const placeNow = () => {
    const { w, h } = measured();
    return wiresPlace({ w, h, him: himself.on() ? "driving" : himself.ended() === null ? null : "ended", touch: root.closest(".drv-touch") !== null });
  };

  const askWiring = async () => {
    drawer = "asking";
    try {
      drawer = await wiring();
    } catch {
      drawer = "missing";
    }
    wake();
  };

  const wiringFailed = () => {
    if (drawer !== null && typeof drawer === "object") {
      try {
        drawer.forgetWiring(wires);
      } catch {
        wires.replaceChildren();
      }
    }
    drawer = "missing";
  };

  const forgetWires = () => {
    wired = false;
    under = false;
    wiresKey = "";
    if (drawer !== null && typeof drawer === "object") {
      try {
        drawer.forgetWiring(wires);
      } catch {
        drawer = null;
      }
    } else if (drawer === "missing") drawer = null;
    wires.replaceChildren();
    wires.hidden = true;
    root.classList.remove("drv-wired");
    laid();
  };

  const paintWires = () => {
    const now = wiredLook();
    const place = now === null ? null : placeNow();
    if (now === null || place === null) {
      if (wired) forgetWires();
      return;
    }
    if (!wired || under !== (place === "under")) {
      wired = true;
      under = place === "under";
      wires.hidden = false;
      root.classList.add("drv-wired");
      laid();
    }
    if (root.closest(".drv-menu-up") !== null) return;
    if (drawer === null) void askWiring();
    if (drawer !== null && typeof drawer === "object") {
      try {
        const key = JSON.stringify(wiringOf(now));
        if (key === wiresKey) return;
        drawer.drawWiring(wires, now);
        wiresKey = key;
      } catch {
        wiringFailed();
      }
    }
    if (drawer === "missing" && wiresKey !== notBuiltWords) {
      wiresKey = notBuiltWords;
      wires.replaceChildren(made("p", "drv-wire-none", notBuiltWords));
    }
  };

  const paintFacts = () => {
    const now = clock.now();
    const live = liveMs();
    const shown = live === null ? null : live > times.pictureOldMs / 2 ? live : smoothMs;
    const was = slow;
    slow = shown !== null && shown > (slow ? slowUntilMs : slowFromMs);
    const key = `${look?.view} ${look?.driver?.id} ${look?.driver?.go} ${look?.setup.top} ${look?.menu} ${look?.stopped} ${look?.cameras.length} ${slow}`;
    if (key !== factsKey) {
      factsKey = key;
      changedAt = now;
      factsAt = -Infinity;
    }
    if (now - factsAt >= factsMs || was !== slow) {
      factsAt = now;
      say(who, look?.driver ? `${look.driver.name} ${look.menu ? "has the menu" : "is driving"}` : "Nobody's driving");
      who.classList.toggle("drv-on", look?.driver?.go === true);
      say(top, `Top speed ${look?.setup.top ?? limits.topUsual}%`);
      delay.hidden = shown === null;
      delay.classList.toggle("drv-slow", slow);
      if (shown !== null) say(delay, slow ? `Slow signal, ${delayWords(shown)}` : delayWords(shown));
    }
    const at = rough.place();
    const seat = at === null ? "" : `${Math.round(at.x / 20)} ${Math.round(at.y / 20)} ${Math.round(at.turn / 4)}`;
    if (seat !== mapKey) {
      mapKey = seat;
      mapChangedAt = now;
    }
    root.classList.toggle("drv-quiet", now - changedAt > quietMs);
    root.classList.toggle("drv-map-quiet", now - Math.max(changedAt, mapChangedAt) > quietMs);
  };

  const paintWords = () => {
    const now = clock.now();
    const said = wordsWhile(himself.on(), look, (is) => saysFor({ look: is, trouble, ageMs: liveMs(), hold: look?.driver ? holds(look.driver.kind) : hold(), menus: changes, again: again() }));
    const key = `${said.big}\n${said.small.replace(/\d+/, "")}`;
    if (key !== wordsKey) {
      wordsKey = key;
      wordsAt = now;
    }
    say(big, said.big);
    say(small, said.small);
    words.hidden = said.big === "" && said.small === "";
    words.classList.toggle("drv-words-quiet", !said.firm && now - Math.max(wordsAt, changedAt) > quietMs);
    root.classList.toggle("drv-away", trouble !== null || look?.on !== true);
  };

  const paint = () => {
    frame = 0;
    if (!running) return;
    paintWires();
    paintPictures();
    paintMap();
    paintFacts();
    paintRace();
    paintWords();
  };

  const wake = () => {
    if (running && frame === 0) frame = clock.frame(paint);
  };

  /** @returns {Watched[]} */
  const wanted = () => {
    if (look === null || !look.on || hidden() || (trouble === "lost" && clock.now() - troubleSince > lostAfterMs)) return [];
    if (blind) return peek === undefined || look.view === null ? [] : [{ id: look.view, lanes: 1, gapMs: nextGapMs }];
    const beside = nextEye(look);
    return [
      ...(look.view === null ? [] : [{ id: look.view, lanes: viewLanes, gapMs: 0 }]),
      ...(beside === null || beside.id === look.view ? [] : [{ id: beside.id, lanes: 1, gapMs: nextGapMs }]),
    ];
  };

  const tick = () => {
    if (!running) return;
    const now = clock.now();
    laid();
    if (rough.busy(now) || (raceNow?.racing === true && lapMs() !== null)) mapOwed = true;
    if (now - missedAt > lostAfterMs) setTrouble("lost");
    if (look?.on === true && look.robot?.there === true && !hidden() && now - heardAt > silentMs) {
      if (checkedAt < heardAt) {
        checkedAt = now;
        looks.again();
      } else if (now - checkedAt > answerMs) setTrouble("lost");
    }
    eyes.watch(wanted());
    wake();
    ticker = clock.later(tick, tickMs);
  };

  /** @param {Trouble | null} is */
  const setTrouble = (is) => {
    if (trouble === is) return;
    trouble = is;
    troubleSince = clock.now();
    himself.trouble(is);
    if (is !== null && is !== "lost") {
      eyes.watch([]);
      rough.clear();
      look = null;
      raceNow = null;
      paintWires();
    }
    troubled?.(is);
    wake();
  };

  /** @param {Look} now */
  const take = (now) => {
    if (!running) return;
    look = now;
    heardAt = clock.now();
    himself.drive(now.on);
    if (!now.on) {
      smoothMs = 0;
      raceNow = null;
    }
    rough.hear(now, clock.now());
    mapOwed = true;
    setTrouble(null);
    eyes.watch(wanted());
    heard?.(now);
    wake();
  };

  const himself = createHimself({
    root,
    ask: askHub,
    clock,
    awake: () => running && !hidden(),
    stop: himStop,
    changed() {
      wake();
      himChanged?.();
    },
  });
  const ask = himself.hears;
  const screen = bootWord();
  const eyes = createEyes({ ask, clock, trips, screen, heard: wake, failed: (is) => (is === "lost" ? undefined : setTrouble(is)) });
  const rest = () => {
    himself.rest(hidden(), blind);
    if (peek !== undefined && (!blind || hidden())) {
      drawnPeek = "";
      paintShot(peek, null, { x: 0, y: 0, w: peek.width, h: peek.height });
    }
    if (!blind && !hidden()) return wake();
    eyes.away();
    paintWires();
    drawnPicture = "";
    drawnNext = "";
    paintShot(picture, null, { x: 0, y: 0, w: picture.width, h: picture.height });
    paintShot(nextPicture, null, { x: 0, y: 0, w: nextPicture.width, h: nextPicture.height });
  };

  const looks = createLooks({
    ask,
    clock,
    trips,
    heard(now) {
      missedAt = Infinity;
      take(now);
    },
    raced: (n) => void raced(n),
    failed(is) {
      if (is !== "lost") missedAt = Infinity;
      else if (missedAt === Infinity) missedAt = clock.now();
      if (is !== "lost" || look === null) setTrouble(is);
    },
  });

  return {
    root,
    next,
    facts,
    start() {
      if (running) return;
      running = true;
      if (root.parentNode !== host) host.append(root);
      document.addEventListener("visibilitychange", rest);
      looks.start();
      tick();
    },
    stop() {
      if (!running) return;
      running = false;
      document.removeEventListener("visibilitychange", rest);
      looks.stop();
      himself.away();
      eyes.away();
      paintWires();
      missedAt = Infinity;
      if (frame !== 0) clock.unframe(frame);
      frame = 0;
      clock.unlater(ticker);
      rough.clear();
      look = null;
      raceNow = null;
      trouble = null;
      drawnPicture = "";
      drawnNext = "";
      smoothMs = 0;
      slow = false;
      wordsKey = "";
      factsKey = "";
    },
    /** @param {Look} now */
    take(now) {
      if (look !== null && now.n < look.n) return;
      looks.seen(now.n);
      take(now);
    },
    screen,
    /** @param {boolean} on */
    blind(on) {
      if (blind === on) return;
      blind = on;
      rest();
    },
    stir() {
      changedAt = clock.now();
      wake();
    },
    wake,
    look: () => look,
    turn() {
      const id = look?.on === true ? look.view : null;
      if (id === null) return;
      turns.set(id, (turnOf(id) + 1) % 4);
      wake();
    },
    race: () => raceNow,
    takeRace,
    trouble: () => trouble,
    ageMs: liveMs,
    slow: () => slow,
    himself,
    map: rough,
    eyes,
  };
}
