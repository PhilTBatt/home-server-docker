// @ts-check

/** @typedef {{ id: string, doing: "press" | "pages" | "send", n: number }} SpeedAsk */
/** @typedef {{ page: string, openMs: number | null, fps: number, longestMs: number, drawMs: number }} PageSpeed */
/** @typedef {{ page: string | null, ready: boolean }} UpNow */
/** @typedef {{ page: string, from: number, readyAt: number | null, frames: number[], drawMs: number }} Watched */
/**
 * @typedef {{
 *   now: () => number, frame: (run: () => void) => unknown, after: (run: () => void) => void,
 *   arrived: () => number | null, fresh: () => void, up: () => UpNow, cost: () => number, step: () => number, pads: () => number | null, secure: () => boolean,
 *   size: () => { wide: number, tall: number }, send: (body: object) => void, note: (words: string) => void, screen: number,
 * }} WallSpeedParts
 */

export const wallSpeedPath = "/api/wall/speed";
export const stallMs = 250;
export const mostWatched = 24;
export const speedLimitMs = 5 * 60_000;
const mostMs = 60_000;

/** @param {unknown} view @returns {SpeedAsk | null} */
export function speedAsked(view) {
  const one = /** @type {{ speed?: unknown } | null} */ (view)?.speed;
  if (typeof one !== "object" || one === null) return null;
  const { id, doing, n } = /** @type {Record<string, unknown>} */ (one);
  if (typeof id !== "string" || !/^[0-9a-f]{8}$/.test(id) || typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) return null;
  return doing === "press" || doing === "pages" || doing === "send" ? { id, doing, n } : null;
}

/** @param {number} ms @returns {number} */
function whole(ms) {
  return Math.min(mostMs, Math.max(0, Math.round(ms)));
}

/**
 * @param {() => void} run
 */
export function straightAfter(run) {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    run();
  };
  channel.port2.postMessage(0);
}

/** @param {number[]} times @returns {{ fps: number, longestMs: number }} */
export function framesIn(times) {
  if (times.length < 2) return { fps: 0, longestMs: 0 };
  let longest = 0;
  for (let i = 1; i < times.length; i++) longest = Math.max(longest, times[i] - times[i - 1]);
  const all = times[times.length - 1] - times[0];
  return { fps: all <= 0 ? 0 : Math.min(1_000, Math.round((1_000 * (times.length - 1)) / all)), longestMs: whole(longest) };
}

/** @param {{ name: string, responseEnd: number }[]} entries @param {string} path @param {number} now @returns {number | null} */
export function arrivedAt(entries, path, now) {
  const last = entries.filter((one) => one.name.includes(path) && one.responseEnd > 0 && one.responseEnd <= now).at(-1);
  return last === undefined ? null : last.responseEnd;
}

/** @param {{ getGamepads?: () => ArrayLike<unknown> | null }} from @returns {number | null} */
export function padsSeen(from) {
  if (typeof from.getGamepads !== "function") return null;
  try {
    return Math.min(4, Array.from(from.getGamepads() ?? []).filter((pad) => pad !== null && pad !== undefined).length);
  } catch {
    return null;
  }
}

/** @param {{ now: () => number, up: () => string | null, observe: (seen: (ms: number) => void) => void }} parts */
export function watchStalls(parts) {
  const from = parts.now();
  const seen = { stalls: 0, worstMs: 0, page: /** @type {string | null} */ (null) };
  parts.observe((ms) => {
    if (ms < stallMs) return;
    seen.stalls = Math.min(1_000_000, seen.stalls + 1);
    if (ms <= seen.worstMs) return;
    seen.worstMs = Math.min(3_600_000, Math.round(ms));
    seen.page = parts.up();
  });
  return () => ({ minutes: Math.min(1_000_000, Math.floor((parts.now() - from) / 60_000)), ...seen });
}

/** @param {WallSpeedParts} parts @param {() => object} since */
export function createWallSpeed(parts, since) {
  /** @type {{ id: string, doing: string, n: number, at: number, pads: number | null, watched: Watched[], sent: boolean } | null} */
  let going = null;
  /** @type {{ n: number, at: number, waited: number } | null} */
  let press = null;
  let looping = false;

  const look = () => {
    const seen = parts.pads();
    if (going !== null && seen !== null) going.pads = Math.max(going.pads ?? 0, seen);
  };

  const loop = () => {
    if (going === null || parts.now() - going.at > speedLimitMs) {
      looping = false;
      return stop();
    }
    const at = parts.now();
    look();
    const one = going.doing === "pages" ? going.watched.at(-1) : undefined;
    if (one !== undefined) {
      one.frames.push(at);
      const up = parts.up();
      if (up.page === one.page) {
        if (one.readyAt === null && up.ready) one.readyAt = at;
        one.drawMs = Math.max(one.drawMs, parts.cost());
      }
    }
    parts.frame(loop);
  };

  const stop = () => {
    if (going !== null) parts.note("");
    going = null;
    press = null;
  };

  const report = () => {
    if (going === null || going.sent) return;
    going.sent = true;
    const watched = going.watched.filter((one) => one.frames.length > 1);
    /** @type {PageSpeed[]} */
    const pages = watched.map((one) => ({ page: one.page, openMs: one.readyAt === null ? null : whole(one.readyAt - one.from), ...framesIn(one.frames), drawMs: whole(one.drawMs) }));
    const gaps = watched.flatMap((one) => one.frames.slice(1).map((at, i) => at - one.frames[i]));
    const all = gaps.reduce((sum, gap) => sum + gap, 0);
    parts.send({ id: going.id, screen: parts.screen, wall: { ...parts.size(), fps: all <= 0 ? 0 : Math.min(1_000, Math.round((1_000 * gaps.length) / all)), longestMs: whole(gaps.reduce((most, gap) => Math.max(most, gap), 0)), step: parts.step(), secure: parts.secure(), pads: going.pads, pages, since: since() } });
  };

  return {
    /** @param {unknown} view */
    heard(view) {
      const ask = speedAsked(view);
      if (ask === null) return stop();
      const at = parts.now();
      if (going === null || going.id !== ask.id) {
        going = { id: ask.id, doing: ask.doing, n: ask.n, at, pads: parts.pads(), watched: [], sent: false };
        parts.fresh();
        parts.send({ id: ask.id, screen: parts.screen, here: true });
        if (!looping) {
          looping = true;
          parts.frame(loop);
        }
      } else if (ask.n > going.n && ask.doing === "press") press = { n: ask.n, at, waited: at - (parts.arrived() ?? at) };
      Object.assign(going, { doing: ask.doing, n: Math.max(going.n, ask.n) });
      parts.note(ask.doing === "press" ? (ask.n === 0 ? "Speed check" : `Speed check: press ${ask.n}`) : ask.doing === "pages" ? "Speed check: going through the pages" : "Speed check: done");
      const page = /** @type {{ page?: { id?: unknown } | null }} */ (view).page?.id;
      if (ask.doing === "pages" && typeof page === "string" && going.watched.at(-1)?.page !== page && going.watched.length < mostWatched && !going.watched.some((one) => one.page === page)) going.watched.push({ page, from: at, readyAt: null, frames: [], drawMs: 0 });
      if (ask.doing === "send") report();
    },
    rendered() {
      if (press === null || going === null) return;
      const { n, at, waited } = press;
      const { id } = going;
      press = null;
      const done = parts.now();
      parts.frame(() => parts.after(() => parts.send({ id, screen: parts.screen, n, waitMs: whole(waited), wallMs: whole(done - at), drawMs: whole(parts.now() - done) })));
    },
    going: () => going !== null,
  };
}
