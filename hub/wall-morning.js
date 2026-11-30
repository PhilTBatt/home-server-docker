// @ts-check

import { calendarSlotView, isCalendarSlot } from "./wall-calendar.js";
import { trainRowView } from "./wall-cards.js";
import { skies, skyWords } from "./wall-weather.js";

export const brightenMinutes = 15;
export const soundMinutes = 5;
export const speakEveryMinutes = 2;
export const morningPhases = ["brightening", "sound", "speaking", "snoozed"];

/**
 * @typedef {{ phase: string, at: string, snoozedUntil: string | null }} WallMorning
 * @typedef {{ time: string, what: string, state: "done" | "now" | "next" }} MorningStep
 * @typedef {{ text: string, tone: "yellow" | "mint" | "plain" }} MorningChip
 * @typedef {{ wake: string, glow: number, steps: MorningStep[], chips: MorningChip[] }} MorningView
 * @typedef {{ leaves: string, expected: string, platform: string | null, to: string, cancelled: boolean, late: boolean, inMinutes: number | null }} MorningTrain
 * @typedef {{ main: string, sub: string, tone: "good" | "warm" }} MorningTrainCard
 */

/**
 * @param {string} text
 * @returns {number | null}
 */
function minutesOf(text) {
  const match = /^(\d\d):(\d\d)$/.exec(text);
  return match === null ? null : Number(match[1]) * 60 + Number(match[2]);
}

/**
 * @param {number} minutes
 * @returns {string}
 */
function clockOf(minutes) {
  const inDay = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`;
}

/**
 * @param {unknown} value
 * @returns {value is WallMorning}
 */
export function isWallMorning(value) {
  if (typeof value !== "object" || value === null) return false;
  const fields = /** @type {Record<string, unknown>} */ (value);
  return typeof fields.phase === "string" && typeof fields.at === "string" && minutesOf(fields.at) !== null && (fields.snoozedUntil === null || typeof fields.snoozedUntil === "string");
}

/**
 * @param {unknown} morning
 * @param {number} now
 * @param {string} snoozedClock
 * @param {MorningTrain | null} train
 * @param {MorningChip | null} [leave]
 * @returns {MorningView | null}
 */
export function morningView(morning, now, snoozedClock, train, leave = null) {
  if (!isWallMorning(morning) || !morningPhases.includes(morning.phase)) return null;
  const at = /** @type {number} */ (minutesOf(morning.at));
  const start = at - brightenMinutes;
  const glow = morning.phase === "brightening" ? Math.min(1, Math.max(0.05, (now - start) / brightenMinutes)) : 1;
  const speaking = morning.phase === "speaking" || morning.phase === "snoozed";
  const current = morning.phase === "brightening" ? 0 : morning.phase === "sound" ? 1 : now < at + speakEveryMinutes ? 2 : 3;
  const steps = [
    { time: clockOf(start), what: "The wall starts to brighten" },
    { time: clockOf(at - soundMinutes), what: "A soft sound" },
    { time: clockOf(at), what: "Jarvis says morning" },
    { time: clockOf(at + speakEveryMinutes), what: "Again, louder, every 2 min" },
  ].map((step, index) => ({ ...step, state: /** @type {"done" | "now" | "next"} */ (index < current ? "done" : index === current ? "now" : "next") }));
  /** @type {MorningChip[]} */
  const chips = [];
  if (train !== null && !train.cancelled && train.inMinutes !== null && train.inMinutes >= 0) chips.push({ text: `Train in ${train.inMinutes} min`, tone: "yellow" });
  if (leave !== null) chips.push(leave);
  if (morning.phase === "snoozed" && snoozedClock !== "") chips.push({ text: `Five more minutes, till ${snoozedClock}`, tone: "yellow" });
  if (speaking) {
    chips.push({ text: "Say “I'm up”", tone: "mint" });
    if (morning.phase === "speaking") chips.push({ text: "or “five more minutes”", tone: "plain" });
  } else chips.push({ text: "Tap “I'm up” on your phone", tone: "mint" });
  return { wake: `Wake-up at ${morning.at}`, glow, steps, chips };
}

/**
 * @param {MorningTrain | null} train
 * @param {string} change
 * @returns {MorningTrainCard | null}
 */
export function morningTrainCard(train, change) {
  if (train === null) return null;
  const status = train.cancelled ? "cancelled" : /^\d\d:\d\d$/.test(train.expected) && train.expected !== train.leaves ? `expected ${train.expected}` : train.expected.toLowerCase() === "on time" ? "on time" : train.expected.toLowerCase();
  const platform = train.platform === null ? "" : `Platform ${train.platform}`;
  return { main: `${train.leaves} · ${status}`, sub: change !== "" ? change : platform, tone: train.cancelled || train.late ? "warm" : "good" };
}

/**
 * @param {{ text: string, due: string }[]} timers
 * @param {number} now
 * @returns {MorningChip | null}
 */
export function leaveChip(timers, now) {
  for (const timer of timers) {
    const match = /^(Leave for|Last call,) the \d\d:\d\d$/.exec(timer.text);
    const left = Date.parse(timer.due) - now;
    if (match === null || !(left > 0)) continue;
    const minutes = Math.ceil(left / 60_000);
    return { text: `${match[1] === "Leave for" ? "Leave" : "Last call"} in ${minutes} min`, tone: "yellow" };
  }
  return null;
}

export const morningSlots = { office: { left: ["weather", "reminders"], right: ["train", "calendar"] }, home: { left: ["weather", "calendar"], right: ["teams", "messages", "reminders"] } };
export const morningCaps = { rain: 6, reminders: 4, reminder: 28, summary: 120, credit: 80, others: 2 };
export const leaveWarmMinutes = 5;
const clockText = /^([01]\d|2[0-3]):[0-5]\d$/;
const londonClockFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @typedef {import("./wall-calendar.js").CalendarSlot} CalendarSlot
 * @typedef {import("./wall-cards.js").TrainDetails} TrainDetails
 * @typedef {{ state: "ok" | "waiting" | "failed", temp: number | null, sky: string, summary: string | null, rain: { time: string, chance: number | null }[], credit: string }} MorningWeather
 * @typedef {{ office: boolean, weather: MorningWeather | null, reminders: { text: string, at: string }[] | null, calendar: CalendarSlot | null }} MorningDay
 * @typedef {{ kind: "weather", temp: string, sky: string, summary: string, rain: { hour: string, level: number, chance: string }[], credit: string }} MorningWeatherModule
 * @typedef {{ kind: "reminders", title: string, rows: { at: string, text: string }[], quiet: string }} MorningRemindersModule
 * @typedef {{ kind: "calendar", title: string, head: { when: string, title: string, sub: string, tentative: boolean } | null, rest: { when: string, title: string, now: boolean, tentative: boolean }[], note: string }} MorningCalendarModule
 * @typedef {{ name: string, time: string, change: boolean }} MorningStop
 * @typedef {{ leaves: string, arrives: string, status: string, tone: "good" | "warm" | "muted", change: string }} MorningOtherTrain
 * @typedef {{ kind: "train", title: string, status: string, tone: "good" | "warm" | "muted", arrive: string, stops: MorningStop[], change: string, others: MorningOtherTrain[] }} MorningTrainModule
 * @typedef {MorningWeatherModule | MorningRemindersModule | MorningCalendarModule | MorningTrainModule} MorningModule
 * @typedef {{ text: string, tone: "yellow" | "warm" | "home", pulse: boolean }} MorningLead
 * @typedef {{ office: boolean, kicker: string, wake: string, badge: string, hours: string, minutes: string, lead: MorningLead | null, leadNote: string, hints: MorningChip[], left: MorningModule[], right: MorningModule[], gap: boolean, wide: boolean }} MorningPageView
 * @typedef {{ morning: unknown, day: unknown, picturedDay: string, mode: string | null, timers: { text: string, due: string }[], train: MorningTrain | null, details: TrainDetails | null, hours: string, minutes: string, snoozedClock: string, now: number }} MorningPageInput
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isShortText(value, most) {
  return typeof value === "string" && [...value].length <= most && !/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is MorningWeather}
 */
function isMorningWeather(value) {
  if (!isRecord(value) || !["ok", "waiting", "failed"].includes(/** @type {string} */ (value.state))) return false;
  const tempOk = value.temp === null || (typeof value.temp === "number" && Number.isFinite(value.temp) && value.temp >= -90 && value.temp <= 60);
  const rainOk = Array.isArray(value.rain) && value.rain.length <= morningCaps.rain && value.rain.every((one) => isRecord(one) && typeof one.time === "string" && clockText.test(one.time) && (one.chance === null || (typeof one.chance === "number" && one.chance >= 0 && one.chance <= 100)));
  return tempOk && typeof value.sky === "string" && skies.includes(value.sky) && (value.summary === null || isShortText(value.summary, morningCaps.summary)) && rainOk && isShortText(value.credit, morningCaps.credit);
}

/**
 * @param {unknown} value
 * @returns {value is MorningDay}
 */
export function isMorningDay(value) {
  if (!isRecord(value) || typeof value.office !== "boolean") return false;
  const reminders = value.reminders;
  const remindersOk = reminders === null || (Array.isArray(reminders) && reminders.length <= morningCaps.reminders && reminders.every((one) => isRecord(one) && isShortText(one.text, morningCaps.reminder) && typeof one.at === "string" && clockText.test(one.at)));
  return (value.weather === null || isMorningWeather(value.weather)) && remindersOk && (value.calendar === null || isCalendarSlot(value.calendar));
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function spanWords(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const left = minutes % 60;
  return left === 0 ? `${hours} h` : `${hours} h ${left} min`;
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {number | null}
 */
function minutesBetween(from, to) {
  const start = minutesOf(from);
  const end = minutesOf(to);
  return start === null || end === null ? null : end - start;
}

/**
 * @param {{ text: string, due: string }[]} timers
 * @param {number} now
 * @param {MorningTrain | null} train
 * @returns {{ lead: MorningLead | null, note: string }}
 */
export function officeLead(timers, now, train) {
  for (const timer of timers) {
    const match = /^(Leave for|Last call,) the \d\d:\d\d$/.exec(timer.text);
    const left = Date.parse(timer.due) - now;
    if (match === null || !(left > 0)) continue;
    const minutes = Math.ceil(left / 60_000);
    const warm = minutes <= leaveWarmMinutes || match[1] !== "Leave for";
    return { lead: { text: `${match[1] === "Leave for" ? "Leave" : "Last call"} in ${minutes} min`, tone: warm ? "warm" : "yellow", pulse: true }, note: `leave by ${londonClockFormat.format(new Date(Date.parse(timer.due)))}` };
  }
  if (train !== null && !train.cancelled && train.inMinutes !== null && train.inMinutes >= 0) return { lead: { text: `Train in ${train.inMinutes} min`, tone: "yellow", pulse: false }, note: "" };
  return { lead: null, note: "" };
}

/**
 * @param {CalendarSlot | null} slot
 * @param {string} clockNow
 * @returns {MorningLead | null}
 */
export function homeLead(slot, clockNow) {
  if (slot === null || slot.state !== "ok") return null;
  const now = slot.events.find((one) => one.now && one.time !== null);
  if (now !== undefined) return { text: `Now: ${now.title ?? "Busy"}`, tone: "home", pulse: false };
  for (const one of slot.events) {
    if (one.time === null) continue;
    const gap = minutesBetween(clockNow, one.time);
    if (gap === null || gap < 0) continue;
    return { text: `${one.title ?? "Busy"} in ${spanWords(gap)}`, tone: "home", pulse: false };
  }
  return null;
}

/**
 * @param {MorningWeather} weather
 * @returns {MorningWeatherModule}
 */
function weatherModule(weather) {
  const words = /** @type {Record<string, string>} */ (skyWords);
  const sky = weather.sky === "unknown" ? "" : words[weather.sky] ?? "";
  const summary = weather.state === "waiting" ? "Waiting for the first forecast" : weather.summary ?? (weather.state === "failed" ? "The forecast couldn't be read" : "No forecast just now");
  return {
    kind: "weather",
    temp: weather.temp === null ? "" : `${Math.round(weather.temp) === 0 ? 0 : Math.round(weather.temp)}\u00b0`,
    sky,
    summary,
    rain: weather.rain.map((one) => ({ hour: one.time.slice(0, 2), level: one.chance === null ? 0 : one.chance / 100, chance: one.chance === null ? "?" : `${one.chance}%` })),
    credit: weather.credit,
  };
}

/**
 * @param {{ text: string, at: string }[]} reminders
 * @returns {MorningRemindersModule}
 */
function remindersModule(reminders) {
  return { kind: "reminders", title: reminders.length === 0 ? "For today" : `For today \u00b7 ${reminders.length}`, rows: reminders.map((one) => ({ at: one.at, text: one.text })), quiet: reminders.length === 0 ? "Nothing to remember today" : "" };
}

/**
 * @param {CalendarSlot} slot
 * @param {string} clockNow
 * @returns {MorningCalendarModule}
 */
function calendarModule(slot, clockNow) {
  const view = calendarSlotView(slot);
  const note = [view.problem, view.more, view.tomorrow].filter((part) => part !== "").join(" \u00b7 ");
  const index = slot.events.findIndex((one) => one.time !== null || one.now);
  if (index === -1) return { kind: "calendar", title: "Calendar", head: null, rest: view.lines, note: view.lines.length === 0 ? [view.problem === "" ? view.empty : "", note].filter((part) => part !== "").join(" \u00b7 ") : note };
  const first = slot.events[index];
  const line = view.lines[index];
  const gap = first.time === null ? null : minutesBetween(clockNow, first.time);
  const title = first.now ? "On now" : gap !== null && gap >= 0 ? `First up \u00b7 in ${spanWords(gap)}` : "Next up";
  const length = first.time !== null && first.until !== null ? minutesBetween(first.time, first.until) : null;
  const sub = first.until === null ? "" : `until ${first.until}${length !== null && length > 0 ? ` \u00b7 ${spanWords(length)}` : ""}`;
  return { kind: "calendar", title, head: { when: first.time ?? "Now", title: line.title, sub, tentative: line.tentative }, rest: view.lines.filter((_, i) => i !== index), note };
}

/**
 * @param {import("./wall-cards.js").TrainRow} row
 * @param {string | null} via
 * @returns {string}
 */
export function shortChange(row, via) {
  if (via === null || row.cancelled) return "";
  const change = row.change;
  if (change === null) return `no connection at ${via} yet`;
  const out = /^\d\d:\d\d$/.test(change.expected) ? change.expected : change.leaves;
  return `change at ${via} ${change.arrives === null ? "" : `${change.arrives} to `}${out}${change.bus ? ", by bus" : ""}`;
}

/**
 * @param {TrainDetails | null} details
 * @param {MorningTrain | null} train
 * @returns {MorningTrainModule | null}
 */
export function trainModule(details, train) {
  if (details !== null && details.rows.length > 0) {
    const at = Math.max(0, train === null ? 0 : details.rows.findIndex((row) => row.leaves === train.leaves));
    const views = details.rows.map((row) => trainRowView(row, details.via));
    const view = views[at];
    const stops = [{ name: details.from, time: view.leaves, change: false }, ...(details.via === null ? [] : [{ name: details.via, time: "change", change: true }]), { name: details.to, time: view.arrives, change: false }];
    const others = details.rows.slice(at + 1, at + 1 + morningCaps.others).map((row, i) => {
      const one = views[at + 1 + i];
      return { leaves: one.leaves, arrives: one.arrives, status: one.status, tone: one.tone, change: shortChange(row, details.via) };
    });
    return { kind: "train", title: `${view.leaves} from ${details.from}`, status: view.status, tone: view.tone, arrive: view.arrives === "" ? "" : `in at ${view.arrives}`, stops, change: view.second, others };
  }
  const card = morningTrainCard(train, "");
  if (card === null || train === null) return null;
  const status = card.main.slice(card.main.indexOf(" \u00b7 ") + 3);
  return { kind: "train", title: `The ${train.leaves}${train.to === "" ? "" : ` to ${train.to}`}`, status: status.charAt(0).toUpperCase() + status.slice(1), tone: card.tone === "warm" ? "warm" : "good", arrive: "", stops: [], change: card.sub, others: [] };
}

/**
 * @param {MorningPageInput} input
 * @returns {MorningPageView | null}
 */
export function morningPage(input) {
  if (!isMorningDay(input.day)) return null;
  const clockNow = `${input.hours}:${input.minutes}`;
  const minutes = minutesOf(clockNow);
  const view = morningView(input.morning, minutes === null ? 0 : minutes, input.snoozedClock, null, null);
  if (view === null) return null;
  const day = input.day;
  const guest = input.mode === "guest";
  const weekday = input.picturedDay.split(" ")[0] ?? "";
  /** @type {Record<string, MorningModule | null>} */
  const modules = {
    weather: day.weather === null ? null : weatherModule(day.weather),
    reminders: day.reminders === null || guest ? null : remindersModule(day.reminders),
    calendar: day.calendar === null ? null : calendarModule(day.calendar, clockNow),
    train: day.office ? trainModule(input.details, input.train) : null,
    teams: null,
    messages: null,
  };
  const slots = day.office ? morningSlots.office : morningSlots.home;
  const pick = (/** @type {string[]} */ names) => names.map((name) => modules[name] ?? null).filter((one) => one !== null);
  const left = pick(slots.left);
  const right = pick(slots.right);
  const lead = day.office ? officeLead(input.timers, input.now, input.train) : { lead: homeLead(day.calendar, clockNow), note: "No train today" };
  return {
    office: day.office,
    kicker: "Good morning",
    wake: weekday === "" ? view.wake : `${view.wake} \u00b7 ${weekday}`,
    badge: day.office ? "Office day" : "Home day",
    hours: input.hours,
    minutes: input.minutes,
    lead: lead.lead,
    leadNote: lead.note,
    hints: view.chips,
    left,
    right,
    gap: right.length > 0 && (modules[slots.right[0]] ?? null) === null,
    wide: right.length === 0,
  };
}
