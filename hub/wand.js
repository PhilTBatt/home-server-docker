// @ts-check

/**
 * @typedef {{ alpha: number, beta: number, gamma: number }} Reading
 * @typedef {{ yaw: number, pitch: number }} Centre
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ kind: "item" | "card" | "firefly" | "tab" | "spot" | "more" | "place" | "page" | "mail" | "none", key: string | null, title: string }} Pointing
 * @typedef {{ pointing: Pointing | null, open: string | null }} WandState
 * @typedef {{ id: string, title: string, private: boolean, send?: false }} WallPageChoice
 */

export const movesPerSecond = 30;
export const stateEveryMs = 500;
export const yawRange = 25;
export const pitchRange = 15;
export const smoothTauMs = 70;
export const mostTitleChars = 80;
export const mostTakeLines = 8;
export const flickSettings = { rate: 300, still: 140, samples: 2, refractoryMs: 700 };
export const twistSettings = { startDeg: 35, endDeg: 15, mostMs: 1500, refractoryMs: 500, restTauMs: 800 };
export const pointingKinds = ["item", "card", "firefly", "tab", "spot", "more", "place", "page", "mail", "none"];
export const pointingKeyPattern = /^[a-z0-9-]{1,40}$/;
export const backoffSettings = { firstMs: 1000, mostMs: 8000 };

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
 * @param {number} degrees
 * @returns {number}
 */
export function wrapDegrees(degrees) {
  const turned = (((degrees + 180) % 360) + 360) % 360 - 180;
  return turned === -180 ? 180 : turned;
}

/**
 * @param {number} beta
 * @param {number} gamma
 * @param {number} angle
 * @returns {{ pitch: number, roll: number }}
 */
export function screenAxes(beta, gamma, angle) {
  const quarter = ((Math.round(angle / 90) % 4) + 4) % 4;
  if (quarter === 1) return { pitch: -gamma, roll: beta };
  if (quarter === 2) return { pitch: -beta, roll: -gamma };
  if (quarter === 3) return { pitch: gamma, roll: -beta };
  return { pitch: beta, roll: gamma };
}

/**
 * @param {unknown} value
 * @returns {value is Reading}
 */
export function isReading(value) {
  if (typeof value !== "object" || value === null) return false;
  const read = /** @type {Record<string, unknown>} */ (value);
  return [read.alpha, read.beta, read.gamma].every((one) => typeof one === "number" && Number.isFinite(one));
}

/**
 * @param {Reading} reading
 * @param {number} angle
 * @returns {Centre}
 */
export function centreFrom(reading, angle) {
  return { yaw: reading.alpha, pitch: screenAxes(reading.beta, reading.gamma, angle).pitch };
}

/**
 * @param {Reading} reading
 * @param {Centre} centre
 * @param {number} angle
 * @returns {Point}
 */
export function aimFrom(reading, centre, angle) {
  const yaw = wrapDegrees(reading.alpha - centre.yaw);
  const pitch = wrapDegrees(screenAxes(reading.beta, reading.gamma, angle).pitch - centre.pitch);
  return { x: clamp(-yaw / yawRange, -1, 1), y: clamp(-pitch / pitchRange, -1, 1) };
}

/**
 * @param {Point | null} before
 * @param {Point} next
 * @param {number} gapMs
 * @param {number} [tauMs]
 * @returns {Point}
 */
export function smoothPoint(before, next, gapMs, tauMs = smoothTauMs) {
  if (before === null || !(gapMs > 0)) return before ?? next;
  const share = 1 - Math.exp(-Math.min(gapMs, 1000) / tauMs);
  return { x: before.x + (next.x - before.x) * share, y: before.y + (next.y - before.y) * share };
}

/**
 * @param {Point} point
 * @returns {Point}
 */
export function roundPoint(point) {
  return { x: Math.round(point.x * 1000) / 1000, y: Math.round(point.y * 1000) / 1000 };
}

/**
 * @param {number} [perSecond]
 * @returns {{ ready: (now: number) => boolean }}
 */
export function createThrottle(perSecond = movesPerSecond) {
  const gapMs = 1000 / perSecond;
  let last = -Infinity;
  return {
    ready(now) {
      if (now - last < gapMs) return false;
      last = now;
      return true;
    },
  };
}

/**
 * @returns {{ next: (now: number) => number }}
 */
export function createSeq() {
  let last = 0;
  return {
    next(now) {
      last = Math.max(last + 1, Math.floor(now));
      return last;
    },
  };
}

/**
 * @param {typeof backoffSettings} [settings]
 * @returns {{ ready: (now: number) => boolean, failed: (now: number) => void, succeeded: () => void, waitMs: () => number }}
 */
export function createBackoff(settings = backoffSettings) {
  let wait = 0;
  let until = -Infinity;
  return {
    ready(now) {
      return now >= until;
    },
    failed(now) {
      wait = wait === 0 ? settings.firstMs : Math.min(settings.mostMs, wait * 2);
      until = now + wait;
    },
    succeeded() {
      wait = 0;
      until = -Infinity;
    },
    waitMs() {
      return wait;
    },
  };
}

/**
 * @param {typeof flickSettings} [settings]
 * @returns {{ step: (sample: { t: number, pitchRate: number }) => { flick: "flick-up" | "flick-down" | null, still: boolean } }}
 */
export function createFlickDetector(settings = flickSettings) {
  let quietUntil = -Infinity;
  let run = 0;
  let sign = 0;
  return {
    step({ t, pitchRate }) {
      const rate = Number.isFinite(pitchRate) ? pitchRate : 0;
      const resting = t < quietUntil;
      const over = Math.abs(rate) >= settings.rate ? Math.sign(rate) : 0;
      if (over === 0 || resting) {
        run = 0;
        sign = 0;
      } else if (over === sign) {
        run += 1;
      } else {
        sign = over;
        run = 1;
      }
      /** @type {"flick-up" | "flick-down" | null} */
      let flick = null;
      if (!resting && run >= settings.samples) {
        flick = sign > 0 ? "flick-up" : "flick-down";
        quietUntil = t + settings.refractoryMs;
        run = 0;
        sign = 0;
      }
      return { flick, still: flick !== null || t < quietUntil || Math.abs(rate) >= settings.still };
    },
  };
}

/**
 * @param {typeof twistSettings} [settings]
 * @returns {{ step: (sample: { t: number, roll: number }) => { twist: number | null, still: boolean } }}
 */
export function createTwistDetector(settings = twistSettings) {
  /** @type {number | null} */
  let rest = null;
  let lastT = 0;
  let twisting = false;
  let peak = 0;
  let startedAt = 0;
  let quietUntil = -Infinity;
  return {
    step({ t, roll }) {
      if (!Number.isFinite(roll)) return { twist: null, still: twisting };
      if (rest === null) {
        rest = roll;
        lastT = t;
        return { twist: null, still: false };
      }
      const gap = Math.max(0, t - lastT);
      lastT = t;
      const delta = wrapDegrees(roll - rest);
      if (!twisting) {
        if (Math.abs(delta) >= settings.startDeg && t >= quietUntil) {
          twisting = true;
          peak = delta;
          startedAt = t;
          return { twist: null, still: true };
        }
        rest = rest + delta * Math.min(1, gap / settings.restTauMs);
        return { twist: null, still: t < quietUntil };
      }
      if (Math.sign(delta) === Math.sign(peak) && Math.abs(delta) > Math.abs(peak)) peak = delta;
      const back = Math.abs(delta) <= settings.endDeg || Math.sign(delta) !== Math.sign(peak);
      const long = t - startedAt >= settings.mostMs;
      if (!back && !long) return { twist: null, still: true };
      twisting = false;
      quietUntil = t + settings.refractoryMs;
      return { twist: turnsFrom(peak), still: true };
    },
  };
}

/**
 * @param {number} degrees
 * @returns {number}
 */
export function turnsFrom(degrees) {
  return clamp(Math.round((degrees / 360) * 100) / 100, -1, 1);
}

/**
 * @param {{ flick?: typeof flickSettings, twist?: typeof twistSettings }} [settings]
 * @returns {{ motion: (sample: { t: number, pitchRate: number, angle: number }, active: boolean) => { flick: "flick-up" | "flick-down" | null, still: boolean }, tilt: (sample: { t: number, roll: number, angle: number }, active: boolean) => { twist: number | null, still: boolean }, reset: () => void }}
 */
export function createWandGestures(settings = {}) {
  let flicks = createFlickDetector(settings.flick);
  let twists = createTwistDetector(settings.twist);
  /** @type {number | null} */
  let angle = null;
  let wasActive = false;
  const reset = () => {
    flicks = createFlickDetector(settings.flick);
    twists = createTwistDetector(settings.twist);
  };
  /**
   * @param {number} now
   * @param {boolean} active
   * @returns {boolean}
   */
  const watch = (now, active) => {
    if (angle !== null && now !== angle) reset();
    angle = now;
    if (!active) {
      if (wasActive) reset();
      wasActive = false;
      return false;
    }
    wasActive = true;
    return true;
  };
  return {
    motion(sample, active) {
      if (!watch(sample.angle, active)) return { flick: null, still: false };
      return flicks.step({ t: sample.t, pitchRate: sample.pitchRate });
    },
    tilt(sample, active) {
      if (!watch(sample.angle, active)) return { twist: null, still: false };
      return twists.step({ t: sample.t, roll: sample.roll });
    },
    reset,
  };
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} px
 * @param {number} py
 * @returns {number}
 */
export function dialAngle(cx, cy, px, py) {
  return (Math.atan2(px - cx, cy - py) * 180) / Math.PI;
}

/**
 * @param {number} turns
 * @param {number} fromDeg
 * @param {number} toDeg
 * @returns {number}
 */
export function dialTurns(turns, fromDeg, toDeg) {
  return clamp(turns + wrapDegrees(toDeg - fromDeg) / 360, -1, 1);
}

const hidden = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;

/**
 * @param {string} text
 * @param {number} most
 * @returns {string}
 */
export function tidy(text, most) {
  const clean = text.replace(hidden, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= most) return clean;
  let end = most - 1;
  const code = clean.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return `${clean.slice(0, end).trimEnd()}\u2026`;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {Pointing | null}
 */
export function pointingFrom(value) {
  if (!isRecord(value)) return null;
  const kind = value.kind;
  if (typeof kind !== "string" || !pointingKinds.includes(kind)) return null;
  if (value.key !== null && (typeof value.key !== "string" || !pointingKeyPattern.test(value.key))) return null;
  if (typeof value.title !== "string") return null;
  const title = tidy(value.title, mostTitleChars);
  if (kind !== "none" && title === "") return null;
  return { kind: /** @type {Pointing["kind"]} */ (kind), key: value.key, title };
}

/**
 * @param {unknown} reply
 * @returns {WandState | null}
 */
export function wandStateFrom(reply) {
  if (!isRecord(reply)) return null;
  const open = reply.open;
  if (open !== null && (typeof open !== "string" || !/^[a-z]{1,20}$/.test(open))) return null;
  if (reply.pointing === null) return { pointing: null, open };
  const pointing = pointingFrom(reply.pointing);
  return pointing === null ? null : { pointing: pointing.kind === "none" ? null : pointing, open };
}

/**
 * @param {unknown} reply
 * @returns {{ pages: WallPageChoice[], dropped: number } | null}
 */
export function pagesFrom(reply) {
  if (!isRecord(reply) || !Array.isArray(reply.pages)) return null;
  /** @type {WallPageChoice[]} */
  const pages = [];
  let dropped = 0;
  for (const page of reply.pages) {
    if (!isRecord(page) || typeof page.id !== "string" || !/^[a-z]{1,20}$/.test(page.id) || typeof page.title !== "string" || tidy(page.title, mostTitleChars) === "") {
      dropped += 1;
      continue;
    }
    pages.push({ id: page.id, title: tidy(page.title, mostTitleChars), private: page.private === true, ...(page.send === false ? { send: false } : {}) });
  }
  return { pages, dropped };
}

/**
 * @param {readonly WallPageChoice[]} pages
 * @returns {WallPageChoice[]}
 */
export function toSend(pages) {
  return pages.filter((page) => page.send !== false);
}

export const starsPath = "/api/wall/favourites";
export const mostStars = 40;

/**
 * @param {unknown} reply
 * @returns {{ starred: string[], can: string[], read: boolean } | null}
 */
export function starsFrom(reply) {
  if (!isRecord(reply) || !Array.isArray(reply.starred) || !Array.isArray(reply.folders) || reply.starred.length > mostStars) return null;
  const isId = (/** @type {unknown} */ id) => typeof id === "string" && /^[a-z]{1,20}$/.test(id);
  if (!reply.starred.every(isId) || new Set(reply.starred).size !== reply.starred.length) return null;
  /** @type {string[]} */
  const can = [];
  for (const folder of reply.folders) {
    if (!isRecord(folder) || !Array.isArray(folder.pages)) return null;
    for (const page of folder.pages) {
      if (!isRecord(page) || !isId(page.id)) return null;
      can.push(/** @type {string} */ (page.id));
    }
  }
  return { starred: /** @type {string[]} */ (reply.starred), can: [...new Set([...reply.starred, ...can])], read: reply.read !== false };
}

/**
 * @template {{ id: string }} T
 * @param {readonly T[]} pages
 * @param {readonly string[]} starred
 * @returns {T[]}
 */
export function starredRows(pages, starred) {
  return [...starred.flatMap((id) => pages.filter((page) => page.id === id)), ...pages.filter((page) => !starred.includes(page.id))];
}

/**
 * @param {string} title
 * @param {boolean} starred
 * @returns {string}
 */
export function starLabel(title, starred) {
  return starred ? `Take ${title} off your favourites` : `Make ${title} a favourite`;
}

/**
 * @param {string} page
 * @param {boolean} on
 * @returns {{ path: string, init: RequestInit }}
 */
export function starRequest(page, on) {
  return { path: starsPath, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ page, on }) } };
}

/**
 * @param {WandState | null} state
 * @param {readonly WallPageChoice[]} pages
 * @returns {string}
 */
export function pointingText(state, pages) {
  if (state === null) return "Not known yet";
  if (state.pointing !== null) return state.pointing.title;
  if (state.open !== null) return `${pages.find((page) => page.id === state.open)?.title ?? "A page"} (open)`;
  return "Nothing yet";
}

/**
 * @param {Pointing | null} pointing
 * @returns {string | null}
 */
export function pointingHeader(pointing) {
  if (pointing === null || pointing.kind === "none" || pointing.key === null || !pointingKeyPattern.test(pointing.key)) return null;
  return encodeURIComponent(JSON.stringify({ kind: pointing.kind, key: pointing.key, title: tidy(pointing.title, mostTitleChars) }));
}

/**
 * @param {string} key
 * @returns {string}
 */
function labelFor(key) {
  const words = key.replace(/([a-z])Ms$/, "$1").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().trim();
  return words === "" ? "" : words[0].toUpperCase() + words.slice(1);
}

const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const slug = /^[a-z]+(?:[-_][a-z0-9]+)+$/;
const londonTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * @param {number} ms
 * @returns {string}
 */
export function spanText(ms) {
  const seconds = Math.round(Math.abs(ms) / 1000);
  if (seconds < 90) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`;
}

/**
 * @param {string} text
 * @returns {string}
 */
export function plainText(text) {
  const clean = tidy(text, mostTitleChars);
  if (slug.test(clean)) return clean.replace(/[-_]/g, " ");
  if (isoTime.test(clean)) {
    const when = new Date(clean);
    if (Number.isFinite(when.getTime())) return londonTime.format(when);
  }
  return clean;
}

/**
 * @param {string} key
 * @param {unknown} value
 * @returns {string | null}
 */
function shownFor(key, value) {
  if (/[a-z]Ms$/.test(key) && typeof value === "number" && Number.isFinite(value)) return spanText(value);
  return shown(value);
}

/**
 * @param {unknown} value
 * @returns {string | null}
 */
function shown(value) {
  if (typeof value === "string") return plainText(value) || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  return null;
}

/**
 * @param {unknown} reply
 * @param {readonly WallPageChoice[]} pages
 * @returns {{ id: string, title: string, lines: string[] } | null}
 */
export function takenFrom(reply, pages) {
  if (!isRecord(reply) || typeof reply.id !== "string" || !/^[a-z]{1,20}$/.test(reply.id)) return null;
  const id = reply.id;
  const title = typeof reply.title === "string" && tidy(reply.title, mostTitleChars) !== "" ? tidy(reply.title, mostTitleChars) : pages.find((page) => page.id === id)?.title ?? id;
  /** @type {string[]} */
  const lines = [];
  const details = isRecord(reply.details) ? reply.details : {};
  for (const [key, value] of Object.entries(details)) {
    if (lines.length >= mostTakeLines || key === "kind") continue;
    const one = shownFor(key, value);
    if (one !== null) {
      lines.push(tidy(`${labelFor(key)}: ${one}`, mostTitleChars));
      continue;
    }
    if (Array.isArray(value)) {
      const words = value.map((item) => (isRecord(item) ? shown(item.title ?? item.name ?? item.label ?? item.text) : shown(item))).filter((one) => one !== null);
      if (words.length > 0) lines.push(tidy(`${labelFor(key)}: ${words.slice(0, 3).join(", ")}${words.length > 3 ? ` and ${words.length - 3} more` : ""}`, mostTitleChars));
      else if (value.length > 0) lines.push(tidy(`${labelFor(key)}: ${value.length}`, mostTitleChars));
      continue;
    }
    if (isRecord(value)) {
      const parts = Object.entries(value).map(([inner, got]) => shownFor(inner, got)).filter((got) => got !== null).slice(0, 3);
      if (parts.length > 0) lines.push(tidy(`${labelFor(key)}: ${parts.join(" \u00b7 ")}`, mostTitleChars));
    }
  }
  return { id, title, lines: lines.filter((line) => line !== "") };
}
