// @ts-check

export const calendarCaps = { days: 4, events: 6, title: 80, label: 20, why: 200 };
export const eventKinds = ["event", "birthday", "out-of-office", "focus", "from-gmail"];
export const accountIds = ["a", "b"];
export const accountStates = ["ok", "failed", "no-access"];
export const slotMost = 4;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const kindWords = { event: "", birthday: "Birthday", "out-of-office": "Out of office", focus: "Focus time", "from-gmail": "From Gmail" };

/**
 * @typedef {{ state: "ok" | "off" | "failed", why: string | null }} SourceState
 * @typedef {{ time: string | null, until: string | null, title: string | null, kind: string, tentative: boolean, account: "a" | "b", multiDay: boolean }} PageEvent
 * @typedef {{ date: string, events: PageEvent[], more: number }} PageDay
 * @typedef {{ id: "a" | "b", label: string | null, state: string }} PageAccount
 * @typedef {{ kind: "calendar", source: SourceState, at: string | null, guest: boolean, today: string, accounts: PageAccount[], days: PageDay[] }} CalendarPage
 * @typedef {{ time: string | null, until: string | null, title: string | null, kind: string, tentative: boolean, now: boolean }} SlotEvent
 * @typedef {{ kind: "calendar-slot", state: "ok" | "failed", why: string | null, guest: boolean, events: SlotEvent[], more: number, tomorrow: number }} CalendarSlot
 * @typedef {{ when: string, title: string, kind: string, tentative: boolean, account: "a" | "b", allDay: boolean }} EventView
 * @typedef {{ date: string, name: string, sub: string, today: boolean, events: EventView[], empty: boolean, more: string }} DayView
 * @typedef {{ days: DayView[], accounts: { id: "a" | "b", name: string, state: string }[], problem: string, guest: string, note: string, two: boolean }} CalendarView
 * @typedef {{ lines: { when: string, title: string, now: boolean, tentative: boolean }[], more: string, tomorrow: string, empty: string, problem: string }} SlotView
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
 * @param {number} most
 * @returns {boolean}
 */
function isTextOrNull(value, most) {
  return value === null || (typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClockOrNull(value) {
  return value === null || (typeof value === "string" && clock.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 10_000;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSource(value) {
  return isObject(value) && ["ok", "off", "failed"].includes(/** @type {string} */ (value.state)) && isTextOrNull(value.why, calendarCaps.why);
}

/**
 * @param {unknown} value
 * @returns {value is PageEvent}
 */
function isPageEvent(value) {
  if (!isObject(value)) return false;
  return isClockOrNull(value.time) && isClockOrNull(value.until) && isTextOrNull(value.title, calendarCaps.title) && typeof value.kind === "string" && eventKinds.includes(value.kind) && typeof value.tentative === "boolean" && typeof value.account === "string" && accountIds.includes(value.account) && typeof value.multiDay === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is CalendarPage}
 */
export function isCalendarPage(value) {
  if (!isObject(value) || value.kind !== "calendar" || !isSource(value.source) || typeof value.guest !== "boolean") return false;
  if (value.at !== null && (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at)))) return false;
  if (typeof value.today !== "string" || !dayPattern.test(value.today)) return false;
  if (!Array.isArray(value.accounts) || value.accounts.length > accountIds.length || !value.accounts.every((one) => isObject(one) && typeof one.id === "string" && accountIds.includes(one.id) && isTextOrNull(one.label, calendarCaps.label) && typeof one.state === "string" && accountStates.includes(one.state))) return false;
  if (!Array.isArray(value.days) || value.days.length > calendarCaps.days) return false;
  return value.days.every((day) => isObject(day) && typeof day.date === "string" && dayPattern.test(day.date) && isCount(day.more) && Array.isArray(day.events) && day.events.length <= calendarCaps.events && day.events.every(isPageEvent));
}

/**
 * @param {unknown} value
 * @returns {CalendarPage | null}
 */
export function readCalendarPage(value) {
  return isCalendarPage(value) ? value : null;
}

/**
 * @param {string} date
 * @returns {Date}
 */
function noonOf(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

/**
 * @param {string} date
 * @param {string} today
 * @returns {{ name: string, sub: string }}
 */
export function dayName(date, today) {
  const at = noonOf(date);
  const sub = `${weekdays[at.getUTCDay()].slice(0, 3)} ${at.getUTCDate()} ${months[at.getUTCMonth()]}`;
  const gap = Math.round((at.getTime() - noonOf(today).getTime()) / 86_400_000);
  if (gap === 0) return { name: "Today", sub };
  if (gap === 1) return { name: "Tomorrow", sub };
  return { name: weekdays[at.getUTCDay()], sub: `${at.getUTCDate()} ${months[at.getUTCMonth()]}` };
}

/**
 * @param {{ time: string | null, until: string | null }} event
 * @param {boolean} allDay
 * @returns {string}
 */
export function whenText(event, allDay) {
  if (allDay) return "All day";
  if (event.time === null && event.until === null) return "All day";
  if (event.time === null) return `Until ${event.until}`;
  if (event.until === null) return `From ${event.time}`;
  return event.time === event.until ? event.time : `${event.time} \u2013 ${event.until}`;
}

/**
 * @param {string | null} title
 * @param {string} kind
 * @param {boolean} guest
 * @returns {string}
 */
function titleText(title, kind, guest) {
  if (title !== null) return title;
  const word = /** @type {Record<string, string>} */ (kindWords)[kind] ?? "";
  if (word !== "") return word;
  return guest ? "Busy" : "(No title)";
}

/**
 * @param {CalendarPage} page
 * @returns {CalendarView}
 */
export function calendarView(page) {
  const days = page.days.map((day) => {
    const named = dayName(day.date, page.today);
    const events = day.events.map((event) => {
      const allDay = event.time === null && event.until === null;
      return { when: whenText(event, allDay), title: titleText(event.title, event.kind, page.guest), kind: event.kind, tentative: event.tentative, account: event.account, allDay };
    });
    return { date: day.date, name: named.name, sub: named.sub, today: day.date === page.today, events, empty: events.length === 0, more: day.more > 0 ? `+ ${day.more} more` : "" };
  });
  const accounts = page.accounts.map((one) => ({ id: one.id, name: one.label ?? (one.id === "a" ? "First account" : "Second account"), state: one.state }));
  const failing = page.accounts.filter((one) => one.state !== "ok").length;
  const problem = page.source.state === "failed" ? (page.source.why ?? "The calendar couldn't be read") : failing > 0 ? `${failing === 1 ? "One account" : "Both accounts"} couldn't be read just now` : "";
  const at = page.at === null ? "" : new Date(page.at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return { days, accounts, problem, guest: page.guest ? "Guest mode: times only" : "", note: at === "" ? "Read-only, from Google Calendar." : `Read-only, from Google Calendar at ${at}.`, two: page.accounts.length > 1 };
}

/**
 * @param {unknown} value
 * @returns {value is CalendarSlot}
 */
export function isCalendarSlot(value) {
  if (!isObject(value) || value.kind !== "calendar-slot" || !["ok", "failed"].includes(/** @type {string} */ (value.state)) || !isTextOrNull(value.why, calendarCaps.why) || typeof value.guest !== "boolean" || !isCount(value.more) || !isCount(value.tomorrow)) return false;
  return Array.isArray(value.events) && value.events.length <= slotMost && value.events.every((one) => isObject(one) && isClockOrNull(one.time) && isClockOrNull(one.until) && isTextOrNull(one.title, calendarCaps.title) && typeof one.kind === "string" && eventKinds.includes(one.kind) && typeof one.tentative === "boolean" && typeof one.now === "boolean");
}

/**
 * @param {CalendarSlot} slot
 * @returns {SlotView}
 */
export function calendarSlotView(slot) {
  if (slot.state === "failed") return { lines: [], more: "", tomorrow: "", empty: "", problem: "The calendar couldn't be read" };
  const lines = slot.events.map((one) => ({ when: one.now ? "Now" : one.time ?? "All day", title: titleText(one.title, one.kind, slot.guest), now: one.now, tentative: one.tentative }));
  return { lines, more: slot.more > 0 ? `+ ${slot.more} more today` : "", tomorrow: slot.tomorrow === 0 ? "Nothing tomorrow" : `${slot.tomorrow} ${slot.tomorrow === 1 ? "thing" : "things"} tomorrow`, empty: lines.length === 0 ? "Nothing else today" : "", problem: "" };
}
