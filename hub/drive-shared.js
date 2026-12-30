// @ts-check

/**
 * @typedef {"two" | "three"} Wheels
 * @typedef {"nunchuk" | "pad" | "touch" | "keys" | "tilt" | "controller" | "handheld"} SticksKind
 * @typedef {{ v: 1, boot: string, n: number, kind: SticksKind, go: boolean, drive: number, slide: number, spin: number, buttons: number }} Sticks
 * @typedef {{ x: number, y: number, turn: number }} Place
 * @typedef {{ a: number, mm: number | null }} Echo
 * @typedef {{ told: number[], felt: (boolean | null)[] }} Live
 * @typedef {{ v: 1, boot: string, n: number, got: number, pretend: boolean, wheels: number[], stopped: "quiet" | "near" | "tipped" | "low" | null, sweep: Echo[], at: Place | null, battery: number | null, live?: Live | null }} Report
 * @typedef {{ v: 1, n: number, on: boolean, go: boolean, drive: number, slide: number, spin: number, top: number, wheels: Wheels, trim: number[], flip: boolean[] }} Order
 * @typedef {{ wheels: Wheels, top: number, trim: number[], flip: boolean[] }} Setup
 * @typedef {{ id: string, name: string, kind: "phone" | "board" | "pretend", live: boolean, ageMs: number | null }} Eye
 * @typedef {{ i: number, a: number, mm: number | null, at: Place | null, ageMs: number }} Heard
 * @typedef {{ id: string, name: string, pretend: boolean, there: boolean, ageMs: number, backMs: number | null }} RobotSeen
 * @typedef {{ id: string, name: string, kind: SticksKind, go: boolean, drive: number, slide: number, spin: number }} Driver
 * @typedef {"off" | "no-robot" | "quiet" | "near" | "tipped" | "low" | "menu" | "let-go"} Stopped
 * @typedef {{ v: 1, n: number, on: boolean, want: "real" | "pretend", robot: RobotSeen | null, driver: Driver | null, stopped: Stopped | null, setup: Setup, menu: boolean, view: string | null, cameras: Eye[], wheels: number[], at: Place | null, battery: number | null, echoes: Heard[], live: Live | null, wiring: boolean }} Look
 */

export const times = Object.freeze({
  sticksEveryMs: 50,
  sticksOldMs: 300,
  handOverMs: 500,
  robotWaitMs: 100,
  robotRestMs: 1000,
  robotStopMs: 400,
  robotGoneMs: 2500,
  rampUpMs: 250,
  rampDownMs: 100,
  lookEveryMs: 100,
  lookWaitMs: 10000,
  readyWaitMs: 20000,
  eyeGoneMs: 25000,
  watchedMs: 3000,
  pictureWaitMs: 2000,
  pictureOldMs: 1500,
  pictureForgetMs: 5000,
  echoKeptMs: 3000,
  idleOffMs: 600000,
});

export const limits = Object.freeze({
  sticksASecond: 40,
  pictureBytes: 200 * 1024,
  pictureWide: 640,
  pictureQuality: 0.55,
  pictureEveryMs: 80,
  sweepMost: 9,
  echoesMost: 60,
  topLeast: 20,
  topMost: 100,
  topStep: 20,
  topUsual: 60,
  trimMost: 100,
  pulseMostUs: 3000,
});

export const buttons = Object.freeze({ swap: 1, menu: 2, slower: 4, faster: 8, leave: 16 });
export const buttonsMost = 2 ** 31 - 1;
export const wheelKinds = Object.freeze(/** @type {Wheels[]} */ (["two", "three"]));
export const wheelNames = Object.freeze({ two: ["left", "right"], three: ["front left", "front right", "back"] });
export const wheelsAt = Object.freeze({ three: [-60, 60, 180] });
export const sticksKinds = Object.freeze(/** @type {SticksKind[]} */ (["nunchuk", "pad", "touch", "keys", "tilt", "controller", "handheld"]));

export const stopWords = Object.freeze({
  "off": "Drive mode is off",
  "no-robot": "Can't hear the robot",
  "quiet": "Stopped: lost the signal",
  "near": "Something's in the way",
  "tipped": "It's tipped over",
  "low": "Its battery is low",
  "menu": "Stopped while the menu's open",
  "let-go": "Hold to drive",
});

/**
 * @param {number} value
 * @param {number} low
 * @param {number} high
 * @returns {number}
 */
export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/**
 * @param {number} value
 * @returns {number}
 */
export function tidy(value) {
  const near = Math.round(clamp(Number.isFinite(value) ? value : 0, -1, 1) * 1000) / 1000;
  return near === 0 ? 0 : near;
}

/**
 * @param {Wheels} wheels
 * @param {number} drive
 * @param {number} slide
 * @param {number} spin
 * @returns {number[]}
 */
export function mix(wheels, drive, slide, spin) {
  let out;
  if (wheels === "two") {
    const turn = clamp(spin + slide, -1, 1);
    out = [drive + turn, drive - turn];
  } else {
    out = wheelsAt.three.map((degrees) => {
      const angle = (degrees * Math.PI) / 180;
      return slide * Math.cos(angle) - drive * Math.sin(angle) + spin;
    });
  }
  const most = Math.max(1, ...out.map(Math.abs));
  return out.map((one) => tidy(one / most));
}

/**
 * @param {number} value
 * @param {number} dead
 * @param {number} full
 * @param {number} [curve]
 * @returns {number}
 */
export function bend(value, dead, full, curve = 0.5) {
  const size = Math.abs(value);
  if (size <= dead) return 0;
  const x = clamp((size - dead) / (full - dead), 0, 1);
  return tidy(Math.sign(value) * ((1 - curve) * x + curve * x ** 3));
}

/**
 * @param {number} was
 * @param {number} now
 * @param {number} [share]
 * @returns {number}
 */
export function smooth(was, now, share = 0.2) {
  return was + share * (now - was);
}

/**
 * @param {number | null} ageMs
 * @returns {number}
 */
export function calm(ageMs) {
  if (ageMs === null) return 1;
  return Math.round(clamp(1 - (0.6 * (ageMs - 250)) / 550, 0.4, 1) * 100) / 100;
}

/** @returns {string} */
export function bootWord() {
  return [...crypto.getRandomValues(new Uint8Array(4))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * @param {{ boot: string, n: number, kind: SticksKind, go: boolean, drive: number, slide?: number, spin?: number, buttons?: number }} from
 * @returns {Sticks}
 */
export function sticksOf({ boot, n, kind, go, drive, slide = 0, spin = 0, buttons: down = 0 }) {
  return { v: 1, boot, n, kind, go, drive: tidy(drive), slide: tidy(slide), spin: tidy(spin), buttons: down };
}

/**
 * @param {Heard} echo
 * @returns {{ x: number, y: number } | null}
 */
export function spotOf(echo) {
  if (echo.mm === null) return null;
  const at = echo.at ?? { x: 0, y: 0, turn: 0 };
  const angle = ((at.turn + echo.a) * Math.PI) / 180;
  return { x: Math.round(at.x + echo.mm * Math.sin(angle)), y: Math.round(at.y + echo.mm * Math.cos(angle)) };
}

/**
 * @param {unknown} value
 * @returns {Look | null}
 */
export function readLook(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const look = /** @type {Record<string, unknown>} */ (value);
  const names = "at,battery,cameras,driver,echoes,live,menu,n,on,robot,setup,stopped,v,view,want,wheels,wiring";
  if (Object.keys(look).sort().join(",") !== names || look.v !== 1 || !Number.isInteger(look.n) || typeof look.on !== "boolean" || typeof look.menu !== "boolean" || typeof look.wiring !== "boolean") return null;
  if (!Array.isArray(look.cameras) || !Array.isArray(look.echoes) || !Array.isArray(look.wheels) || typeof look.setup !== "object" || look.setup === null) return null;
  if (look.stopped !== null && !(String(look.stopped) in stopWords)) return null;
  const live = /** @type {Partial<Live> | null} */ (look.live);
  if (live !== null && !(Array.isArray(live?.told) && Array.isArray(live.felt) && live.told.length === live.felt.length)) return null;
  return /** @type {Look} */ (value);
}
