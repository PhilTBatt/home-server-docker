// @ts-check

/**
 * @typedef {{ day: string, weekday: string, office: boolean, oneOff: boolean }} OfficeDay
 * @typedef {{ days: string[], today: OfficeDay, tomorrow: OfficeDay }} OfficeDays
 */

/**
 * @param {unknown} value
 * @returns {value is OfficeDay}
 */
function isOfficeDay(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = /** @type {Record<string, unknown>} */ (value);
  return typeof fields.day === "string" && /^\d{4}-\d\d-\d\d$/.test(fields.day) && typeof fields.weekday === "string" && typeof fields.office === "boolean" && typeof fields.oneOff === "boolean";
}

/**
 * @param {unknown} reply
 * @returns {reply is OfficeDays}
 */
export function isOfficeDays(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return false;
  const fields = /** @type {Record<string, unknown>} */ (reply);
  return Array.isArray(fields.days) && fields.days.every((day) => typeof day === "string") && isOfficeDay(fields.today) && isOfficeDay(fields.tomorrow);
}

/**
 * @param {number} status
 * @param {unknown} reply
 * @returns {boolean}
 */
export function trainCardShown(status, reply) {
  if (status !== 200 || !isOfficeDays(reply)) return true;
  return reply.today.office;
}
