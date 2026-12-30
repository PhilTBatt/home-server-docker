// @ts-check

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @param {number} at
 * @returns {string}
 */
export function londonClock(at) {
  return clock.format(new Date(at));
}

/**
 * @param {string} time
 * @returns {number}
 */
export function clockMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/**
 * @param {number} at
 * @returns {number}
 */
export function londonMinutes(at) {
  return clockMinutes(londonClock(at));
}

const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * @param {number} at
 * @returns {string}
 */
export function londonDay(at) {
  return date.format(new Date(at));
}

const dayAndTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayYearAndTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @param {number} at
 * @param {number} now
 * @returns {string}
 */
export function londonWhen(at, now) {
  if (londonDay(at) === londonDay(now)) return `today, ${londonClock(at)}`;
  return (londonDay(at).slice(0, 4) === londonDay(now).slice(0, 4) ? dayAndTime : dayYearAndTime).format(new Date(at));
}
