// @ts-check
import { isTrainDetails, minutesLate } from "./wall-cards.js";

export const leaveRingMinutes = 20;
export const leaveTickCount = 60;
export const gapBarMinutes = 15;
export const tightSpare = 2;
export const trainRowsMost = 6;
export const leaveSpot = { x: 300, y: 214, scale: 0.4 };

/**
 * @typedef {{ kind: "leave" | "last", usual: string, train: string, expected: string, late: number, platform: string | null, leaveAt: string, plannedLeaveAt: string, lastCall: string | null, due: string, walk: number, spare: number, usualCancelled: boolean, board: "live" | "timetable" }} WallLeave
 * @typedef {import("./wall-cards.js").TrainChange & { platformWas: string | null, arrivesWas: string | null }} ChangeMore
 * @typedef {{ leaves: string, platform: string | null }} ChangeWas
 * @typedef {Omit<import("./wall-cards.js").TrainRow, "change"> & { change: ChangeMore | null, platformWas: string | null, changeWas: ChangeWas | null, tightChange: import("./wall-cards.js").TrainChange | null, fallback: (import("./wall-cards.js").TrainChange & { reaches?: string | null }) | null }} TrainRowMore
 * @typedef {Omit<import("./wall-cards.js").TrainDetails, "rows"> & { rows: TrainRowMore[], walk: number | null }} TrainDetailsMore
 * @typedef {"ok" | "tight" | "short" | "muted"} ChangeState
 * @typedef {{ words: string, state: ChangeState, badge: string, minutes: number | null, platform: string, platformWas: string | null, leaves: string }} ChangeView
 * @typedef {{ key: string, leaves: string, leavesWas: string | null, status: string, tone: "good" | "warm" | "muted", platform: string, platformWas: string | null, arrives: string, arrivesWas: string | null, change: ChangeView | null, note: string, focus: boolean, tram: string | null }} RowView
 * @typedef {{ name: string, time: string, timeWas: string | null, note: string, noteWas: string | null, kind: "from" | "change" | "to" }} StopView
 * @typedef {{ time: string, platform: string, arrive: string }} FallbackView
 * @typedef {{ state: ChangeState, badge: string, words: string, wasWords: string | null, fill: number, mark: number | null, foot: string }} ChangeBoxView
 * @typedef {{ kicker: string, title: string, status: string, tone: "good" | "warm" | "muted", replanned: string, stops: StopView[], change: ChangeBoxView | null, fallbackTitle: string, fallbacks: FallbackView[] }} JourneyView
 * @typedef {{ state: ChangeState, label: string, text: string, fill: number }} KeyView
 * @typedef {{ title: string, sub: string, empty: string | null, journey: JourneyView | null, rows: RowView[], key: KeyView[] }} TrainPageView
 * @typedef {{ lit: number, angle: number }} RingView
 * @typedef {{ left: string, was: string, from: number, to: number, headline: string, leaveWas: string, leaveNow: string, detail: string }} LatePanel
 * @typedef {{ kicker: string, title: string, door: string, now: string, big: string, unit: string, says: string, line: string, walkLine: string, ring: RingView, card: { status: string, tone: "good" | "warm" | "muted", title: string, platform: string, change: string, changeState: ChangeState, badge: string, arrive: string }, late: LatePanel | null, later: RowView[], laterTitle: string, note: string, last: boolean }} LeavePageView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClock(value) {
  return typeof value === "string" && /^\d\d:\d\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTextOrNull(value) {
  return value === null || (typeof value === "string" && value.length <= 40);
}

/**
 * @param {unknown} value
 * @returns {value is WallLeave}
 */
export function isWallLeave(value) {
  if (!isObject(value)) return false;
  if (value.kind !== "leave" && value.kind !== "last") return false;
  if (![value.usual, value.train, value.expected, value.leaveAt, value.plannedLeaveAt].every(isClock) || !(value.lastCall === null || isClock(value.lastCall))) return false;
  if (typeof value.late !== "number" || !Number.isInteger(value.late) || value.late < 0 || value.late > 720) return false;
  if (typeof value.walk !== "number" || !Number.isInteger(value.walk) || value.walk < 0 || value.walk > 60 || typeof value.spare !== "number") return false;
  if (!isTextOrNull(value.platform) || typeof value.usualCancelled !== "boolean" || (value.board !== "live" && value.board !== "timetable")) return false;
  return typeof value.due === "string" && value.due.length <= 40 && Number.isFinite(Date.parse(value.due));
}

/**
 * @param {unknown} value
 * @returns {value is TrainDetailsMore}
 */
export function isTrainMore(value) {
  if (!isTrainDetails(value) || !isObject(value) || !("walk" in value)) return false;
  const walk = value.walk;
  if (walk !== null && (typeof walk !== "number" || !Number.isInteger(walk) || walk < 0 || walk > 60)) return false;
  return value.rows.every((row) => {
    const more = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (row));
    const was = more.changeWas;
    return isTextOrNull(more.platformWas) && (was === null || (isObject(was) && isClock(was.leaves) && isTextOrNull(was.platform))) && (more.fallback === null || isObject(more.fallback)) && (more.tightChange === null || isObject(more.tightChange)) && (row.change === null || (isTextOrNull(/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (row.change)).platformWas) && isTextOrNull(/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (row.change)).arrivesWas)));
  });
}

/**
 * @param {{ leave: WallLeave | null, now: number, opened: boolean, lookingUp: boolean, bedtime: boolean, guest: boolean }} ask
 * @returns {boolean}
 */
export function leaveWanted(ask) {
  if (ask.leave === null || ask.opened || ask.lookingUp || ask.bedtime || ask.guest) return false;
  const left = Date.parse(ask.leave.due) - ask.now;
  return left > 0 && left <= leaveRingMinutes * 60_000;
}

/**
 * @param {number | null} minutes
 * @param {number | null} walk
 * @param {boolean} gone
 * @returns {ChangeState}
 */
export function changeState(minutes, walk, gone) {
  if (gone) return "short";
  if (minutes === null || walk === null) return "muted";
  if (minutes >= walk + tightSpare) return "ok";
  return minutes >= walk ? "tight" : "short";
}

/**
 * @param {ChangeState} state
 * @param {number | null} minutes
 * @returns {string}
 */
export function badgeOf(state, minutes) {
  const count = minutes === null ? "" : ` \u00b7 ${minutes} min`;
  if (state === "ok") return `OK${count}`;
  if (state === "tight") return `Tight${count}`;
  if (state === "short") return `Short${count}`;
  return minutes === null ? "Change" : `${minutes} min`;
}

/**
 * @param {string} due
 * @param {string | null} expected
 * @returns {{ shown: string, was: string | null }}
 */
function timeShown(due, expected) {
  return expected !== null && isClock(expected) && expected !== due ? { shown: expected, was: due } : { shown: due, was: null };
}

/**
 * @param {string} via
 * @param {import("./wall-cards.js").TrainChange} change
 * @returns {string}
 */
export function changeWords(via, change) {
  const out = timeShown(change.leaves, change.expected).shown;
  return [`Change at ${via}: ${change.arrives === null ? "" : `${change.arrives} to `}${out}`, change.platform === null ? "" : `, platform ${change.platform}`, change.minutes === null ? "" : ` (${change.minutes} min)`, change.bus ? ", by bus" : ""].join("");
}

/**
 * @param {TrainRowMore} row
 * @returns {{ status: string, tone: "good" | "warm" | "muted" }}
 */
function statusOf(row) {
  const late = minutesLate(row.leaves, row.expected);
  /** @type {{ status: string, tone: "good" | "warm" | "muted" }} */
  let out = { status: "On time", tone: "good" };
  if (row.cancelled) out = { status: "Cancelled", tone: "warm" };
  else if (row.expected === "Delayed") out = { status: "Delayed", tone: "warm" };
  else if (row.expected === "No time yet") out = { status: "No time yet", tone: "muted" };
  else if (late !== null && late > 0) out = { status: `${late} min late`, tone: "warm" };
  return row.bus && !row.cancelled ? { ...out, status: `${out.status}, by bus` } : out;
}

/**
 * @param {TrainRowMore} row
 * @returns {string}
 */
export function missedWords(row) {
  const was = row.changeWas;
  if (was === null || row.cancelled) return "";
  const tight = row.tightChange !== null && row.tightChange.leaves === was.leaves && row.tightChange.minutes !== null ? ` is down to ${row.tightChange.minutes} min` : " can't be made now";
  if (row.change === null) return `Your ${was.leaves}${tight}, and there's no other connection on the board yet.`;
  return `Your ${was.leaves}${tight}, so you're now on the ${row.change.leaves}.`;
}

/**
 * @param {TrainRowMore} row
 * @param {string | null} via
 * @param {number | null} walk
 * @param {string | null} focus
 * @returns {RowView}
 */
export function rowView(row, via, walk, focus) {
  const leaves = timeShown(row.leaves, row.expected);
  const arrives = row.arrives === null ? { shown: "", was: null } : timeShown(row.arrives, row.arrivesExpected);
  const { status, tone } = statusOf(row);
  /** @type {ChangeView | null} */
  let change = null;
  if (row.change !== null && via !== null && !row.cancelled) {
    const state = changeState(row.change.minutes, walk, false);
    change = { words: changeWords(via, row.change), state, badge: badgeOf(state, row.change.minutes), minutes: row.change.minutes, platform: row.change.platform ?? "", platformWas: row.change.platformWas, leaves: timeShown(row.change.leaves, row.change.expected).shown };
  }
  let note = missedWords(row);
  if (note === "" && via !== null && change === null && !row.cancelled) note = "No connection on the board yet";
  if (note === "" && via === null && row.destination !== null) note = `To ${row.destination}`;
  return { key: row.leaves, leaves: leaves.shown, leavesWas: leaves.was, status, tone, platform: row.platform ?? "", platformWas: row.platformWas, arrives: arrives.shown, arrivesWas: arrives.was, change, note, focus: focus !== null && row.leaves === focus, tram: null };
}

/**
 * @param {TrainRowMore[]} rows
 * @param {string | null} focus
 * @returns {TrainRowMore | null}
 */
export function focusRow(rows, focus) {
  return rows.find((row) => row.leaves === focus && !row.cancelled) ?? rows.find((row) => !row.cancelled) ?? null;
}

/**
 * @param {number | null} minutes
 * @param {number | null} walk
 * @returns {{ fill: number, mark: number | null }}
 */
export function gapBar(minutes, walk) {
  const fill = minutes === null ? 0 : Math.max(0, Math.min(1, minutes / gapBarMinutes));
  return { fill, mark: walk === null ? null : Math.max(0, Math.min(1, walk / gapBarMinutes)) };
}

/**
 * @param {TrainRowMore} row
 * @param {TrainDetailsMore} details
 * @param {boolean} guest
 * @returns {JourneyView}
 */
export function journeyView(row, details, guest) {
  const { status, tone } = statusOf(row);
  const leaves = timeShown(row.leaves, row.expected);
  const arrives = row.arrives === null ? { shown: "", was: null } : timeShown(row.arrives, row.arrivesExpected);
  const replanned = missedWords(row);
  /** @type {StopView[]} */
  const stops = [{ name: details.from, time: leaves.shown, timeWas: leaves.was, note: row.platform === null ? status.toLowerCase() : `${status.toLowerCase()} \u00b7 platform ${row.platform}${row.platformWas === null ? "" : `, was ${row.platformWas}`}`, noteWas: null, kind: "from" }];
  const via = details.via;
  const change = row.change;
  if (via !== null) {
    const out = change === null ? "" : `then ${timeShown(change.leaves, change.expected).shown}${change.platform === null ? "" : `, platform ${change.platform}`}`;
    const was = row.changeWas === null ? (change?.platformWas ?? null) === null ? null : `platform ${change?.platformWas}` : `${row.changeWas.leaves}${row.changeWas.platform === null ? "" : `, platform ${row.changeWas.platform}`}`;
    stops.push({ name: `${via} \u00b7 change trains`, time: change?.arrives ?? "", timeWas: change?.arrivesWas ?? null, note: change === null ? "no connection on the board yet" : out, noteWas: was, kind: "change" });
  }
  stops.push({ name: details.to, time: arrives.shown, timeWas: arrives.was, note: "", noteWas: null, kind: "to" });
  /** @type {ChangeBoxView | null} */
  let box = null;
  if (via !== null && change !== null) {
    const state = changeState(change.minutes, details.walk, false);
    const bar = gapBar(change.minutes, details.walk);
    const need = details.walk === null ? "" : ` \u00b7 you need about ${details.walk} to cross`;
    const wasWords = row.changeWas === null ? null : `${row.changeWas.leaves}${row.changeWas.platform === null ? "" : `, platform ${row.changeWas.platform}`}`;
    box = { state, badge: badgeOf(state, change.minutes), words: changeWords(via, change), wasWords, fill: bar.fill, mark: bar.mark, foot: change.minutes === null ? "No change time on the board yet" : `${change.minutes} min to change${need}` };
  } else if (via !== null && row.changeWas !== null) {
    box = { state: "short", badge: "Missed", words: replanned, wasWords: null, fill: 0, mark: gapBar(null, details.walk).mark, foot: "Ask Jarvis for the next train" };
  }
  const fallback = row.fallback;
  const fallbacks = fallback === null || via === null ? [] : [{ time: timeShown(fallback.leaves, fallback.expected).shown, platform: fallback.platform === null ? "" : `platform ${fallback.platform}`, arrive: typeof fallback.reaches === "string" ? `arrive ${fallback.reaches}` : fallback.minutes === null ? "" : `${fallback.minutes} min to change` }];
  return {
    kicker: guest ? "Next train" : "Your train",
    title: `On the ${row.leaves}${arrives.shown === "" ? "" : ` \u00b7 arrive ${arrives.shown}`}`,
    status,
    tone,
    replanned,
    stops,
    change: box,
    fallbackTitle: fallbacks.length === 0 || change === null ? "" : `If you miss the ${timeShown(change.leaves, change.expected).shown}`,
    fallbacks,
  };
}

/**
 * @param {number | null} walk
 * @returns {KeyView[]}
 */
export function keyFor(walk) {
  if (walk === null) return [];
  return [
    { state: "ok", label: "OK", text: `${walk + tightSpare}+ min`, fill: 0.7 },
    { state: "tight", label: "Tight", text: `${walk} to ${walk + tightSpare - 1} min`, fill: 0.3 },
    { state: "short", label: "Short", text: walk === 0 ? "or gone" : `under ${walk}, or gone`, fill: 0.12 },
  ];
}

/**
 * @param {TrainDetailsMore} details
 * @param {{ checkedAt: string, focus: string | null, guest: boolean }} ask
 * @returns {TrainPageView}
 */
export function trainPageView(details, ask) {
  const sub = [details.via === null ? "" : `Change at ${details.via}`, details.updates === 0 ? "" : details.updates === 1 ? "1 update on the board" : `${details.updates} updates on the board`, ask.checkedAt === "" ? "" : `checked ${ask.checkedAt}`].filter((part) => part !== "").join(" \u00b7 ");
  const shown = details.rows.slice(0, trainRowsMost);
  const focus = focusRow(shown, ask.guest ? null : ask.focus);
  const rows = shown.map((row) => rowView(row, details.via, details.walk, focus?.leaves ?? null));
  return { title: `${details.from} \u2192 ${details.to}`, sub, empty: rows.length === 0 ? "Nothing on the board right now. It only looks about two hours ahead." : null, journey: focus === null ? null : journeyView(focus, details, ask.guest), rows, key: details.via === null ? [] : keyFor(details.walk) };
}

/**
 * @param {number} leftMs
 * @returns {RingView}
 */
export function ringOf(leftMs) {
  const fraction = Math.max(0, Math.min(1, leftMs / (leaveRingMinutes * 60_000)));
  return { lit: Math.round(fraction * leaveTickCount), angle: Math.round((1 - fraction) * 3600) / 10 };
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function clockGap(a, b) {
  const [ah, am] = a.split(":").map(Number);
  const [bh, bm] = b.split(":").map(Number);
  const gap = ((ah * 60 + am - (bh * 60 + bm)) % 1440 + 1440) % 1440;
  return gap > 720 ? gap - 1440 : gap;
}

/**
 * @param {WallLeave} leave
 * @param {TrainDetailsMore | null} details
 * @param {{ now: number, clock: string }} ask
 * @returns {LeavePageView}
 */
export function leavePageView(leave, details, ask) {
  const leftMs = Math.max(0, Date.parse(leave.due) - ask.now);
  const left = Math.max(1, Math.ceil(leftMs / 60_000));
  const last = leave.kind === "last";
  const goBy = last && leave.lastCall !== null ? leave.lastCall : leave.leaveAt;
  const from = details?.from ?? "the station";
  const rows = details?.rows ?? [];
  const mine = rows.find((row) => row.leaves === leave.train) ?? null;
  const via = details?.via ?? null;
  const walk = details?.walk ?? null;
  const late = leave.late > 0;
  const mineView = mine === null ? null : rowView(mine, via, walk, leave.train);
  const status = mineView?.status ?? (late ? `${leave.late} min late` : "On time");
  const tone = mineView?.tone ?? (late ? "warm" : "good");
  const platform = leave.platform ?? mine?.platform ?? null;
  const platformWas = mine?.platformWas ?? null;
  const card = {
    status,
    tone,
    title: `${leave.train} from ${from}`,
    platform: platform === null ? "" : `Platform ${platform}${platformWas === null || platformWas === platform ? "" : `, was ${platformWas}`}`,
    change: mineView === null ? "" : mineView.change?.words ?? mineView.note,
    changeState: mineView?.change?.state ?? "muted",
    badge: mineView?.change?.badge ?? "",
    arrive: mineView === null || mineView.arrives === "" || details === null ? "" : `Arrive ${details.to} ${mineView.arrives}`,
  };
  const moved = clockGap(leave.leaveAt, leave.plannedLeaveAt);
  /** @type {LatePanel | null} */
  let panel = null;
  if (!last && (moved !== 0 || leave.usualCancelled)) {
    const was = Math.max(0, left - moved);
    const headline = leave.usualCancelled && leave.train !== leave.usual ? `The ${leave.usual} is cancelled, so it's the ${leave.train}` : moved > 0 ? `The train's ${leave.late} min late, so the ring steps back` : `The train's running early, so the ring steps forward`;
    const detail = [late ? `The ${leave.train} now leaves ${leave.expected}.` : "", mineView?.change?.words ?? ""].filter((part) => part !== "").join(" ");
    panel = { left: String(left), was: `min, was ${was}`, from: ringOf(was * 60_000).angle, to: ringOf(leftMs).angle, headline, leaveWas: leave.plannedLeaveAt, leaveNow: leave.leaveAt, detail };
  }
  const later = rows.filter((row) => row !== mine && clockGap(row.leaves, leave.train) > 0).slice(0, panel === null ? 3 : 1).map((row) => rowView(row, via, walk, null));
  return {
    kicker: "Comes up by itself",
    title: last ? `Last call \u00b7 go by ${goBy}` : `Office day \u00b7 leave by ${goBy}`,
    door: last ? `Last call \u00b7 ${goBy}` : `Out the door \u00b7 ${goBy}`,
    now: ask.clock,
    big: String(left),
    unit: "min",
    says: last ? "until the last call" : "until you leave",
    line: `${last ? "Go" : "Leave"} by ${goBy}`,
    walkLine: `${leave.walk} min walk to ${from}`,
    ring: ringOf(leftMs),
    card,
    late: panel,
    later,
    laterTitle: later.length === 0 ? "" : "Later trains",
    note: leave.board === "timetable" ? "The board couldn't be read just now, so these are timetabled times." : "",
    last,
  };
}
