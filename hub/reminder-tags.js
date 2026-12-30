// @ts-check

/**
 * @typedef {"office" | "home"} WaitKind
 * @typedef {{ text: string, kind: WaitKind, tag: string, urgent?: true }} WaitingReminder
 */

/** @type {Record<WaitKind, string>} */
export const waitTags = { office: "next office day", home: "when I'm home" };

/**
 * @param {unknown} value
 * @returns {value is WaitKind}
 */
function isWaitKind(value) {
  return value === "office" || value === "home";
}

/**
 * @param {readonly unknown[]} reminders
 * @param {number} [most]
 * @returns {WaitingReminder[]}
 */
export function waitingReminders(reminders, most = 4) {
  /** @type {WaitingReminder[]} */
  const waiting = [];
  for (const reminder of reminders) {
    if (typeof reminder !== "object" || reminder === null || Array.isArray(reminder)) continue;
    const fields = /** @type {Record<string, unknown>} */ (reminder);
    if (!isWaitKind(fields.kind) || typeof fields.text !== "string" || fields.firedAt !== null || fields.snoozedTo !== null) continue;
    waiting.push({ text: fields.text, kind: fields.kind, tag: waitTags[fields.kind], ...(fields.urgent === true ? { urgent: true } : {}) });
  }
  return waiting.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "office" ? -1 : 1)).slice(0, most);
}

/**
 * @typedef {{ id: string, text: string, at: string | null, home: boolean, tag: string }} LaterReminder
 */

export const laterTag = "Jarvis does it";
export const laterMost = 10;

/**
 * @param {readonly unknown[]} reminders
 * @returns {LaterReminder[]}
 */
export function laterReminders(reminders) {
  /** @type {LaterReminder[]} */
  const later = [];
  for (const reminder of reminders) {
    if (typeof reminder !== "object" || reminder === null || Array.isArray(reminder)) continue;
    const fields = /** @type {Record<string, unknown>} */ (reminder);
    if (fields.kind !== "ask" || typeof fields.id !== "string" || !/^[0-9a-f]{8}$/.test(fields.id) || typeof fields.text !== "string" || fields.firedAt !== null) continue;
    const home = fields.home === true;
    const at = typeof fields.at === "string" && Number.isFinite(Date.parse(fields.at)) ? fields.at : null;
    if (!home && at === null) continue;
    later.push({ id: fields.id, text: fields.text, at: home ? null : at, home, tag: home ? `${laterTag} when I'm home` : laterTag });
  }
  return later.sort((a, b) => (a.at === null ? 1 : b.at === null ? -1 : Date.parse(a.at) - Date.parse(b.at))).slice(0, laterMost);
}

export const dateFromDays = 6;

/**
 * @param {Date} when
 * @param {Date} now
 * @returns {string}
 */
export function reminderTime(when, now) {
  const day = (/** @type {Date} */ one) => Date.UTC(one.getFullYear(), one.getMonth(), one.getDate()) / 86_400_000;
  const ahead = day(when) - day(now);
  if (ahead === 0) return when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (Math.abs(ahead) < dateFromDays) return when.toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  return when.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * @typedef {{ text: string, at: string | null, snoozedTo: string | null, kind?: string, id?: string, email?: boolean, repeat?: string | null, urgent?: boolean }} TimedReminder
 * @typedef {{ text: string, time: string, sub: string, soon: boolean, tag: string, tone: string, cancel: string | null, email?: string, more?: string }} ReminderRow
 * @typedef {{ title: string, rows: ReminderRow[] }} ReminderGroup
 */

/** @type {Record<string, string>} */
const repeatWords = { daily: "every day", weekdays: "weekdays", weekly: "every week" };

/**
 * @param {{ repeat?: string | null, urgent?: boolean }} one
 * @returns {{ more?: string }}
 */
function moreOf(one) {
  const more = [repeatWords[one.repeat ?? ""] ?? "", one.urgent === true ? "urgent" : ""].filter((word) => word !== "").join(" \u00b7 ");
  return more === "" ? {} : { more };
}

const waitingMost = 50;
const soonMs = 60 * 60_000;

/**
 * @param {readonly TimedReminder[]} reminders
 * @param {Date} now
 * @returns {ReminderGroup[]}
 */
export function reminderGroups(reminders, now) {
  const day = (/** @type {Date} */ one) => Date.UTC(one.getFullYear(), one.getMonth(), one.getDate()) / 86_400_000;
  const clock = (/** @type {Date} */ one) => one.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const weekday = (/** @type {Date} */ one) => one.toLocaleDateString(undefined, { weekday: "short" });
  const date = (/** @type {Date} */ one) => one.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  /** @type {Record<"Earlier" | "Today" | "This week" | "Later" | "Set for later", ReminderRow[]>} */
  const groups = { Earlier: [], Today: [], "This week": [], Later: [], "Set for later": [] };
  const timed = reminders
    .flatMap((one) => {
      const at = one.snoozedTo ?? one.at;
      return one.kind === "ask" || at === null ? [] : [{ text: one.text, when: new Date(at), ...moreOf(one), ...(one.email === true && typeof one.id === "string" ? { email: one.id } : {}) }];
    })
    .sort((a, b) => a.when.getTime() - b.when.getTime());
  for (const { text, when, ...extra } of timed) {
    const ahead = day(when) - day(now);
    const soon = when.getTime() - now.getTime() < soonMs;
    const row = { text, sub: "", soon, tag: "", tone: "", cancel: null, ...extra };
    if (ahead === 0) groups.Today.push({ ...row, time: clock(when) });
    else if (ahead > 0 && ahead < dateFromDays) groups["This week"].push({ ...row, time: weekday(when), sub: clock(when) });
    else groups[ahead < 0 ? "Earlier" : "Later"].push({ ...row, time: date(when), sub: `${weekday(when)} ${clock(when)}` });
  }
  for (const one of waitingReminders(reminders, waitingMost)) groups["Set for later"].push({ text: one.text, time: "", sub: "", soon: false, tag: one.tag, tone: one.kind, cancel: null, ...moreOf(one) });
  for (const one of laterReminders(reminders)) groups["Set for later"].push({ text: one.text, time: "", sub: "", soon: false, tag: one.at === null ? one.tag : `${one.tag} ${day(new Date(one.at)) === day(now) ? "at " : ""}${reminderTime(new Date(one.at), now)}`, tone: "later", cancel: one.id });
  return Object.entries(groups).filter(([, rows]) => rows.length > 0).map(([title, rows]) => ({ title, rows }));
}

export const asideOnTileMs = 7 * 86_400_000;

/**
 * @param {readonly TimedReminder[]} reminders
 * @param {Date} now
 * @param {unknown} [aside]
 * @returns {import("./home-tiles.js").Part[]}
 */
export function remindersTile(reminders, now, aside = null) {
  const at = typeof aside === "string" ? Date.parse(aside) : Number.NaN;
  const face = remindersFace(reminders, now, Number.isFinite(at));
  return at > now.getTime() - asideOnTileMs && face.length > 1 ? [...face, { is: "line", text: "Older ones were lost" }] : face;
}

/**
 * @param {readonly TimedReminder[]} reminders
 * @param {Date} now
 * @param {boolean} lost
 * @returns {import("./home-tiles.js").Part[]}
 */
function remindersFace(reminders, now, lost) {
  const groups = reminderGroups(reminders, now);
  const rows = (/** @type {string} */ title) => groups.find((group) => group.title === title)?.rows ?? [];
  const today = rows("Today");
  const timed = today.length > 0 ? today : rows("Earlier");
  if (timed.length > 0) return [{ is: "big", text: String(timed.length), unit: today.length === 0 ? "from earlier" : "today" }, { is: "line", text: `${timed[0].text}, ${timed[0].time}` }];
  const next = [...rows("This week"), ...rows("Later")][0];
  if (next !== undefined) return [{ is: "title", text: next.text }, { is: "line", text: `${next.time}${next.sub === "" ? "" : `, ${next.sub}`}` }];
  const waiting = rows("Set for later");
  if (waiting.length > 0) return [{ is: "title", text: waiting[0].text }, { is: "line", text: waiting[0].tag }];
  return [lost ? { is: "line", text: "Your reminders' file was damaged, so any you'd set are gone" } : { is: "quiet", text: "Nothing coming up.", chip: "No reminders" }];
}
