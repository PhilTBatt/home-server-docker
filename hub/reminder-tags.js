// @ts-check

/**
 * @typedef {"office" | "home"} WaitKind
 * @typedef {{ text: string, kind: WaitKind, tag: string }} WaitingReminder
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
 * @returns {WaitingReminder[]}
 */
export function waitingReminders(reminders) {
  /** @type {WaitingReminder[]} */
  const waiting = [];
  for (const reminder of reminders) {
    if (typeof reminder !== "object" || reminder === null || Array.isArray(reminder)) continue;
    const fields = /** @type {Record<string, unknown>} */ (reminder);
    if (!isWaitKind(fields.kind) || typeof fields.text !== "string" || fields.firedAt !== null || fields.snoozedTo !== null) continue;
    waiting.push({ text: fields.text, kind: fields.kind, tag: waitTags[fields.kind] });
  }
  return waiting.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "office" ? -1 : 1)).slice(0, 4);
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
