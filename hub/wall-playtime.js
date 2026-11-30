// @ts-check

export const playtimePlatforms = ["steam", "xbox", "console"];
export const mostGamesShown = 8;
export const weeksShown = 8;
export const mostMinutes = 7 * 24 * 60;

/**
 * @typedef {{ platform: string, id: string, name: string, minutes: number, lastWeek: number }} PlayGame
 * @typedef {{ start: string, minutes: number }} PlayWeek
 * @typedef {{ kind: "playtime", at: string, week: { start: string, minutes: number, games: PlayGame[] }, lastWeek: PlayWeek, weeks: PlayWeek[], playing: { platform: string, name: string, since: string } | null, check: { id: string, name: string, ours: number, steam: number }[], kept: { sessions: number, from: string | null } }} PlayTimePage
 * @typedef {{ name: string, platform: string, tone: string, now: string, last: string, nowPct: number, lastPct: number }} PlayRow
 * @typedef {{ label: string, minutes: string, pct: number, now: boolean }} PlayBar
 * @typedef {{ total: string, lastTotal: string, rows: PlayRow[], more: string, bars: PlayBar[], playing: string, check: string, empty: boolean }} PlayTimeShown
 */

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const shortDay = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const platformWords = /** @type {Record<string, string>} */ ({ steam: "Steam", xbox: "Xbox", console: "Xbox" });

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
function isMinutes(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostMinutes;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDay(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isInstant(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isName(value) {
  return typeof value === "string" && value.length <= 120;
}

/**
 * @param {unknown} value
 * @returns {value is PlayTimePage}
 */
export function isPlayTimePage(value) {
  if (!isObject(value) || value.kind !== "playtime" || !isInstant(value.at)) return false;
  const { week, lastWeek, weeks, playing, check, kept } = value;
  if (!isObject(week) || !isDay(week.start) || !isMinutes(week.minutes) || !Array.isArray(week.games) || week.games.length > 12) return false;
  if (!week.games.every((game) => isObject(game) && typeof game.platform === "string" && playtimePlatforms.includes(game.platform) && typeof game.id === "string" && game.id.length <= 120 && isName(game.name) && isMinutes(game.minutes) && isMinutes(game.lastWeek))) return false;
  if (!isObject(lastWeek) || !isDay(lastWeek.start) || !isMinutes(lastWeek.minutes)) return false;
  if (!Array.isArray(weeks) || weeks.length !== weeksShown || !weeks.every((one) => isObject(one) && isDay(one.start) && isMinutes(one.minutes))) return false;
  if (playing !== null && !(isObject(playing) && typeof playing.platform === "string" && playtimePlatforms.includes(playing.platform) && isName(playing.name) && isInstant(playing.since))) return false;
  if (!Array.isArray(check) || check.length > 12 || !check.every((one) => isObject(one) && typeof one.id === "string" && isName(one.name) && typeof one.ours === "number" && one.ours >= 0 && typeof one.steam === "number" && one.steam >= 0)) return false;
  return isObject(kept) && typeof kept.sessions === "number" && Number.isInteger(kept.sessions) && kept.sessions >= 0 && (kept.from === null || isInstant(kept.from));
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function hoursText(minutes) {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${whole} min`;
  const rest = whole % 60;
  return rest === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${String(rest).padStart(2, "0")}`;
}

/**
 * @param {PlayTimePage} page
 * @returns {PlayTimeShown}
 */
export function playTimeShown(page) {
  const games = page.week.games.slice(0, mostGamesShown);
  const top = Math.max(1, ...games.flatMap((game) => [game.minutes, game.lastWeek]));
  const rows = games.map((game) => ({ name: game.name, platform: platformWords[game.platform] ?? "", tone: game.platform, now: game.minutes === 0 ? "none yet" : hoursText(game.minutes), last: game.lastWeek === 0 ? "" : `last week ${hoursText(game.lastWeek)}`, nowPct: Math.round((game.minutes / top) * 100), lastPct: Math.round((game.lastWeek / top) * 100) }));
  const most = Math.max(1, ...page.weeks.map((one) => one.minutes));
  const bars = page.weeks.map((one, at) => ({ label: shortDay.format(new Date(`${one.start}T12:00:00Z`)), minutes: one.minutes === 0 ? "" : hoursText(one.minutes), pct: Math.round((one.minutes / most) * 100), now: at === page.weeks.length - 1 }));
  const odd = page.check.find((one) => Math.abs(one.ours - one.steam) >= 30) ?? null;
  const check = page.check.length === 0 ? "" : odd === null ? "Steam's own two-week minutes agree." : `Steam counts ${hoursText(odd.steam)} of ${odd.name} in two weeks; the hub saw ${hoursText(odd.ours)}.`;
  return {
    total: hoursText(page.week.minutes),
    lastTotal: `last week ${hoursText(page.lastWeek.minutes)}`,
    rows,
    more: page.week.games.length > mostGamesShown ? `and ${page.week.games.length - mostGamesShown} more` : "",
    bars,
    playing: page.playing === null ? "" : `Playing ${page.playing.name} now, since ${clock.format(new Date(page.playing.since))}`,
    check,
    empty: games.length === 0,
  };
}
