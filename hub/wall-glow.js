// @ts-check
import { modeColours } from "./wall-logic.js";

/**
 * @typedef {"speaking" | "page" | "timer" | "alert" | "mode"} MomentKind
 * @typedef {"dim" | "on"} GlowLevel
 * @typedef {{ kind: MomentKind, colour: string, mode?: string }} Moment
 * @typedef {{ kind: MomentKind, when?: Record<string, string | number | boolean> }} MomentRule
 * @typedef {{ seq: number, at: string, kind: string, facts: Record<string, unknown> }} FeedEvent
 * @typedef {{ seq: number, all: boolean, events: FeedEvent[] }} FeedNews
 * @typedef {{ first: boolean, speaking: boolean, page: string | null, mode: string | null, lastMode: string | null, lastModeAt: number }} GlowSeen
 * @typedef {"listening" | "thinking" | "speaking"} GlowState
 * @typedef {{ level: GlowLevel | null, speaking: boolean, page: string | null, mode: string | null, hidden: boolean, bedtime: boolean, fitting: boolean, still: boolean, state?: GlowState | null }} GlowSigns
 * @typedef {{ pulses: number, stills: number, dropped: number, fromFeed: number, fromWall: number, states?: number }} GlowCounts
 * @typedef {{ hidden: boolean | string, classList: { add(name: string): void, remove(...names: string[]): void }, style: { setProperty(name: string, value: string): void } }} GlowLayer
 * @typedef {(run: () => void, ms: number) => () => void} GlowLater
 * @typedef {{ signal: AbortSignal, on: () => boolean, ask: (address: string, signal: AbortSignal) => Promise<Response>, refused: (response: Response) => boolean, pause: (ms: number, signal: AbortSignal) => Promise<void>, take: (moments: Moment[]) => void, now?: () => number }} GlowFeedDeps
 */

export const momentKinds = /** @type {const} */ (["speaking", "page", "timer", "alert", "mode"]);
/** @type {Record<MomentKind, string>} */
export const momentColours = { speaking: modeColours.normal, page: modeColours.bedtime, timer: modeColours.coding, alert: modeColours.gaming, mode: modeColours.guest };
/** @type {Record<string, MomentRule>} */
export const eventMoments = {
  "mode.switched": { kind: "mode" },
  "reminder.due": { kind: "timer" },
  "trains.changed": { kind: "alert" },
  "container.stopped": { kind: "alert" },
  "container.unhealthy": { kind: "alert" },
  "monitor.down": { kind: "alert" },
  "backup.ran": { kind: "alert", when: { ok: false } },
  "watcher.fired": { kind: "alert" },
  "sound.heard": { kind: "alert" },
  "phone.rang": { kind: "alert" },
};
/** @type {Record<GlowLevel, number>} */
export const glowPeaks = { dim: 0.35, on: 0.7 };
export const glowLayerId = "wg-glow";
export const pulseClass = "wg-pulse";
export const stillClass = "wg-still";
export const glowStates = /** @type {const} */ (["listening", "thinking", "speaking"]);
/** @type {Record<GlowState, string>} */
export const stateClasses = { listening: "wg-listening", thinking: "wg-thinking", speaking: "wg-speaking" };
export const steadyClass = "wg-steady";
export const stateColour = momentColours.speaking;
/** @type {Record<string, GlowState>} */
export const activityStates = { heard: "listening", listening: "listening", thinking: "thinking", looking: "thinking", speaking: "speaking" };
export const pulseMs = 1800;
export const stillMs = 1500;
export const gapMs = 150;
export const mostQueued = 3;
export const freshMs = 60_000;
export const modeEchoMs = 90_000;
export const glowLimitMs = 30_000;
export const glowOffGapMs = 5_000;
export const eventsOffGapMs = 60_000;
export const glowBackoffMs = 2_000;
export const glowBackoffMostMs = 60_000;
export const mostSeq = 999_999_999_999_999;
export const mostEvents = 500;
export const firstAddress = "/api/events/today?for=home&most=1";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} picture
 * @returns {GlowLevel | null}
 */
export function glowLevelOf(picture) {
  if (!isObject(picture)) return null;
  return picture.glow === "dim" || picture.glow === "on" ? picture.glow : null;
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function glowStatesOf(picture) {
  return glowLevelOf(picture) !== null && isObject(picture) && picture.glowStates === true;
}

/**
 * @param {boolean} on
 * @param {unknown} jarvis
 * @returns {GlowState | null}
 */
export function glowStateOf(on, jarvis) {
  if (!on || !isObject(jarvis) || jarvis.running === false || typeof jarvis.activity !== "string") return null;
  return Object.hasOwn(activityStates, jarvis.activity) ? activityStates[jarvis.activity] : null;
}

/**
 * @param {MomentKind} kind
 * @param {unknown} [mode]
 * @returns {Moment}
 */
export function momentFor(kind, mode) {
  return kind === "mode" && typeof mode === "string" ? { kind, colour: momentColours.mode, mode } : { kind, colour: momentColours[kind] };
}

/**
 * @param {unknown} event
 * @returns {Moment | null}
 */
export function momentOf(event) {
  if (!isObject(event) || typeof event.kind !== "string" || !isObject(event.facts)) return null;
  const rule = Object.hasOwn(eventMoments, event.kind) ? eventMoments[event.kind] : undefined;
  if (rule === undefined) return null;
  const facts = event.facts;
  if (rule.when !== undefined && !Object.entries(rule.when).every(([name, value]) => facts[name] === value)) return null;
  return momentFor(rule.kind, facts.to);
}

/**
 * @returns {{ colours: Record<MomentKind, string>, modes: typeof modeColours, events: Record<string, MomentRule> }}
 */
export function glowTable() {
  return { colours: { ...momentColours }, modes: { ...modeColours }, events: structuredClone(eventMoments) };
}

/**
 * @returns {{ states: GlowState[], colour: string, activities: Record<string, GlowState> }}
 */
export function stateTable() {
  return { states: [...glowStates], colour: stateColour, activities: { ...activityStates } };
}

/**
 * @param {number} after
 * @returns {string}
 */
export function feedAddress(after) {
  return `/api/events/feed?after=${after}&for=home`;
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isSeq(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= mostSeq;
}

/**
 * @param {unknown} value
 * @returns {FeedNews | null}
 */
export function readFeedNews(value) {
  if (!isObject(value) || !isSeq(value.seq) || !Array.isArray(value.events) || value.events.length > mostEvents) return null;
  if (value.all !== undefined && typeof value.all !== "boolean") return null;
  /** @type {FeedEvent[]} */
  const events = [];
  for (const one of value.events) {
    if (!isObject(one) || !isSeq(one.seq) || typeof one.at !== "string" || !Number.isFinite(Date.parse(one.at)) || typeof one.kind !== "string" || !isObject(one.facts)) return null;
    events.push({ seq: one.seq, at: one.at, kind: one.kind, facts: one.facts });
  }
  return { seq: value.seq, all: value.all === true, events };
}

/**
 * @param {FeedNews} news
 * @param {number | null} known
 * @param {number} now
 * @returns {{ seq: number, moments: Moment[] }}
 */
export function newsMoments(news, known, now) {
  if (known === null) return { seq: news.seq, moments: [] };
  const fresh = news.events.filter((event) => (news.all ? Date.parse(event.at) >= now - freshMs : event.seq > known));
  const moments = fresh.map(momentOf).filter((moment) => moment !== null);
  return { seq: news.seq, moments };
}

/**
 * @returns {GlowSeen}
 */
export function freshSeen() {
  return { first: true, speaking: false, page: null, mode: null, lastMode: null, lastModeAt: -Infinity };
}

/**
 * @param {GlowSeen} seen
 * @param {{ speaking: boolean, page: string | null, mode: string | null }} signs
 * @param {number} now
 * @returns {{ seen: GlowSeen, moments: Moment[] }}
 */
export function seenMoments(seen, signs, now) {
  const next = { ...seen, first: false, speaking: signs.speaking, page: signs.page, mode: signs.mode };
  if (seen.first) return { seen: next, moments: [] };
  /** @type {Moment[]} */
  const moments = [];
  if (signs.speaking && !seen.speaking) moments.push(momentFor("speaking"));
  if (signs.page !== seen.page) moments.push(momentFor("page"));
  if (signs.mode !== null && seen.mode !== null && signs.mode !== seen.mode && !(seen.lastMode === signs.mode && now - seen.lastModeAt < modeEchoMs)) {
    moments.push(momentFor("mode", signs.mode));
    next.lastMode = signs.mode;
    next.lastModeAt = now;
  }
  return { seen: next, moments };
}

/**
 * @param {GlowSeen} seen
 * @param {Moment[]} moments
 * @param {number} now
 * @returns {{ seen: GlowSeen, moments: Moment[] }}
 */
export function fedMoments(seen, moments, now) {
  /** @type {Moment[]} */
  const kept = [];
  let next = seen;
  for (const moment of moments) {
    if (moment.kind === "mode" && moment.mode !== undefined) {
      if (next.lastMode === moment.mode && now - next.lastModeAt < modeEchoMs) continue;
      next = { ...next, lastMode: moment.mode, lastModeAt: now };
    }
    kept.push(moment);
  }
  return { seen: next, moments: kept };
}

/**
 * @param {Moment[]} queue
 * @param {Moment} moment
 * @param {number} [most]
 * @returns {{ queue: Moment[], dropped: number }}
 */
export function queued(queue, moment, most = mostQueued) {
  const at = queue.findIndex((one) => one.kind === moment.kind);
  if (at !== -1) return { queue: queue.map((one, i) => (i === at ? moment : one)), dropped: 1 };
  const longer = [...queue, moment];
  const dropped = Math.max(0, longer.length - most);
  return { queue: longer.slice(dropped), dropped };
}

/**
 * @param {{ level: GlowLevel | null, hidden: boolean, bedtime: boolean, fitting: boolean }} signs
 * @returns {boolean}
 */
export function glowShown(signs) {
  return signs.level !== null && !signs.hidden && !signs.bedtime && !signs.fitting;
}

/**
 * @param {number} failures
 * @returns {number}
 */
export function glowBackoff(failures) {
  return Math.min(glowBackoffMostMs, glowBackoffMs * 2 ** Math.max(0, Math.min(failures - 1, 10)));
}

/**
 * @type {GlowLater}
 */
function later(run, ms) {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
}

/**
 * @param {GlowLayer} layer
 * @param {{ later?: GlowLater, now?: () => number }} [deps]
 */
export function createGlow(layer, deps = {}) {
  const wait = deps.later ?? later;
  const clock = deps.now ?? (() => Date.now());
  /** @type {GlowCounts} */
  const counts = { pulses: 0, stills: 0, dropped: 0, fromFeed: 0, fromWall: 0 };
  let seen = freshSeen();
  /** @type {Moment[]} */
  let queue = [];
  /** @type {(() => void) | null} */
  let stop = null;
  let shown = false;
  /** @type {GlowLevel} */
  let level = "on";
  let still = false;
  /** @type {GlowState | null} */
  let held = null;
  let showing = "";

  const clear = () => {
    layer.classList.remove(pulseClass, stillClass, steadyClass, ...Object.values(stateClasses));
    layer.hidden = true;
    showing = "";
  };
  const showState = () => {
    if (stop !== null || !shown) return;
    const key = held === null ? "" : `${held} ${level} ${still}`;
    if (key === showing) return;
    clear();
    if (held === null) return;
    layer.style.setProperty("--wg-c", stateColour);
    layer.style.setProperty("--wg-peak", String(glowPeaks[level]));
    layer.hidden = false;
    layer.classList.add(stateClasses[held]);
    if (still) layer.classList.add(steadyClass);
    showing = key;
    counts.states = (counts.states ?? 0) + 1;
  };
  const hush = () => {
    stop?.();
    stop = null;
    counts.dropped += queue.length;
    queue = [];
    clear();
  };
  const playNext = () => {
    if (stop !== null || !shown) return;
    const moment = queue.shift();
    if (moment === undefined) return showState();
    clear();
    layer.style.setProperty("--wg-c", moment.colour);
    layer.style.setProperty("--wg-peak", String(glowPeaks[level]));
    layer.hidden = false;
    layer.classList.add(still ? stillClass : pulseClass);
    if (still) counts.stills++;
    else counts.pulses++;
    stop = wait(() => {
      clear();
      stop = wait(() => {
        stop = null;
        playNext();
      }, gapMs);
    }, still ? stillMs : pulseMs);
  };
  /**
   * @param {Moment[]} moments
   */
  const add = (moments) => {
    if (!shown) {
      counts.dropped += moments.length;
      return;
    }
    for (const moment of moments) {
      const next = queued(queue, moment);
      queue = next.queue;
      counts.dropped += next.dropped;
      playNext();
    }
  };
  return {
    counts,
    /**
     * @param {GlowSigns} signs
     */
    see(signs) {
      const now = clock();
      const wasShown = shown;
      shown = glowShown(signs);
      if (signs.level !== null) level = signs.level;
      still = signs.still;
      held = signs.state ?? null;
      const looked = seenMoments(seen, signs, now);
      seen = looked.seen;
      if (!shown) {
        counts.dropped += looked.moments.length;
        if (wasShown || stop !== null) hush();
        return;
      }
      counts.fromWall += looked.moments.length;
      add(looked.moments);
      showState();
    },
    /**
     * @param {Moment[]} moments
     */
    take(moments) {
      const fed = fedMoments(seen, moments, clock());
      seen = fed.seen;
      counts.fromFeed += fed.moments.length;
      add(fed.moments);
    },
    hush,
  };
}

/**
 * @param {GlowFeedDeps} deps
 * @returns {Promise<{ reads: number, failures: number }>}
 */
export async function followGlow(deps) {
  const clock = deps.now ?? (() => Date.now());
  /** @type {number | null} */
  let seq = null;
  let failures = 0;
  let reads = 0;
  while (!deps.signal.aborted) {
    if (!deps.on()) {
      seq = null;
      await deps.pause(glowOffGapMs, deps.signal);
      continue;
    }
    let gap = 0;
    try {
      const response = await deps.ask(seq === null ? firstAddress : feedAddress(seq), deps.signal);
      if (deps.refused(response)) return { reads, failures };
      reads++;
      if (response.status === 404) {
        seq = null;
        gap = eventsOffGapMs;
      } else {
        const news = response.ok ? readFeedNews(await response.json()) : null;
        if (news === null) {
          failures++;
          gap = glowBackoff(failures);
        } else {
          const got = newsMoments(news, seq, clock());
          seq = got.seq;
          failures = 0;
          if (got.moments.length > 0) deps.take(got.moments);
        }
      }
    } catch {
      if (deps.signal.aborted) break;
      failures++;
      gap = glowBackoff(failures);
    }
    if (gap > 0) await deps.pause(gap, deps.signal);
  }
  return { reads, failures };
}
