// @ts-check

export const fireflyHomes = [
  { x: 110, y: 600 },
  { x: 1170, y: 600 },
  { x: 120, y: 210 },
  { x: 1160, y: 210 },
  { x: 210, y: 668 },
  { x: 1070, y: 668 },
  { x: 230, y: 150 },
  { x: 1050, y: 150 },
  { x: 70, y: 470 },
  { x: 1210, y: 470 },
  { x: 60, y: 330 },
  { x: 1220, y: 330 },
];
export const fireflyReach = 20;
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * @typedef {{ count: number, days: (string | null)[] }} WallNotes
 * @typedef {{ x: number, y: number, dx: number, dy: number, seconds: number, delay: number, whisper: string, box: { left: number, top: number, width: number, height: number } }} FireflyView
 */

/**
 * @param {unknown} value
 * @returns {value is WallNotes}
 */
export function isWallNotes(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const notes = /** @type {Record<string, unknown>} */ (value);
  const count = notes.count;
  const days = notes.days;
  return typeof count === "number" && Number.isInteger(count) && count >= 0 && count <= 100_000 && Array.isArray(days) && days.length <= fireflyHomes.length && days.length <= count && days.every((day) => day === null || (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(`${day}T12:00:00Z`))));
}

/**
 * @param {string} iso
 * @returns {string}
 */
export function londonDayOf(iso) {
  return londonDays.format(new Date(iso));
}

/**
 * @param {string} day
 * @returns {string}
 */
function dayBefore(day) {
  return new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * @param {string | null} day
 * @param {string} today
 * @returns {string}
 */
export function noteFrom(day, today) {
  const when = day === null ? null : day === today ? "today" : day === dayBefore(today) ? "yesterday" : dayWords.format(new Date(`${day}T12:00:00Z`));
  return when === null ? "A note" : `A note from ${when}`;
}

/**
 * @param {string | null} day
 * @param {string} today
 * @param {number} count
 * @returns {string}
 */
export function whisperFor(day, today, count) {
  return `${noteFrom(day, today)}, waiting in the brain\u2019s inbox${count > 1 ? ` (${count.toLocaleString("en-GB")} waiting)` : ""}`;
}

/**
 * @param {WallNotes} notes
 * @param {string} today
 * @returns {FireflyView[]}
 */
export function fireflyView(notes, today) {
  return notes.days.map((day, i) => {
    const home = fireflyHomes[i];
    const sign = i % 2 === 0 ? 1 : -1;
    return {
      x: home.x,
      y: home.y,
      dx: sign * (9 + ((i * 7) % 9)),
      dy: (i % 3 === 0 ? -1 : 1) * (7 + ((i * 5) % 7)),
      seconds: 9 + ((i * 3) % 7),
      delay: -((i * 1.7) % 9),
      whisper: whisperFor(day, today, notes.count),
      box: { left: home.x - fireflyReach, top: home.y - fireflyReach, width: fireflyReach * 2, height: fireflyReach * 2 },
    };
  });
}
