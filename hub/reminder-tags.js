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
