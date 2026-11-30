// @ts-check

export const wrappedPlatforms = ["steam", "xbox", "console"];
export const wrappedWaiting = ["trains", "songs", "chats"];
export const wrappedCaps = { games: 5, places: 6, gamesShown: 5, placesShown: 5, name: 120, placeName: 40, minutes: 366 * 24 * 60, metres: 1_000_000_000, count: 1_000_000 };
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const longDay = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" });
const waitingWords = /** @type {Record<string, string>} */ ({ trains: "trains taken", songs: "songs played", chats: "chats with Jarvis" });

/**
 * @typedef {{ platform: string, name: string, minutes: number }} WrappedGame
 * @typedef {{ name: string, visits: number, minutes: number, days: number }} WrappedPlace
 * @typedef {{ state: "ok", minutes: number, sessions: number, days: number, games: WrappedGame[], longest: { platform: string, name: string, minutes: number, day: string } | null, bestWeek: { start: string, minutes: number } | null, months: number[] } | { state: "off" | "failed" }} WrappedPlay
 * @typedef {{ state: "ok", days: number, metres: number, distinct: number, top: WrappedPlace[], months: number[] } | { state: "off" | "failed" | "not shared" }} WrappedPlaces
 * @typedef {{ state: "ok", total: number, days: number, longestRun: number, bestDay: { day: string, commits: number } | null, from: string | null, months: number[] } | { state: "off" | "not ready" }} WrappedCommits
 * @typedef {{ kind: "wrapped", guest: false, at: string, year: number, over: boolean, months: string[], play: WrappedPlay, places: WrappedPlaces, commits: WrappedCommits, waiting: string[] }} WrappedOpen
 * @typedef {WrappedOpen | { kind: "wrapped", guest: true, year: number }} WrappedPage
 * @typedef {{ id: string, value: string, unit: string, words: string, off: boolean }} WrappedTile
 * @typedef {{ letter: string, play: number, km: number, commits: number }} WrappedMonth
 * @typedef {{ name: string, value: string, tone: string }} WrappedRow
 * @typedef {{ title: string, guest: string, tiles: WrappedTile[], months: WrappedMonth[], series: { play: boolean, km: boolean, commits: boolean }, games: WrappedRow[], places: WrappedRow[], gamesNote: string, placesNote: string, highlights: string[], waiting: string, note: string }} WrappedShown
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
 * @returns {value is number}
 */
function isWhole(value, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isDay(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`));
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isName(value, most) {
  return typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isMonths(value, most) {
  return Array.isArray(value) && value.length === 12 && value.every((one) => isWhole(one, most));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlay(value) {
  if (!isObject(value)) return false;
  if (value.state === "off" || value.state === "failed") return Object.keys(value).length === 1;
  if (value.state !== "ok" || !isWhole(value.minutes, wrappedCaps.minutes) || !isWhole(value.sessions, wrappedCaps.count) || !isWhole(value.days, 366) || !isMonths(value.months, wrappedCaps.minutes)) return false;
  if (!Array.isArray(value.games) || value.games.length > wrappedCaps.games || !value.games.every((one) => isObject(one) && wrappedPlatforms.includes(/** @type {string} */ (one.platform)) && isName(one.name, wrappedCaps.name) && isWhole(one.minutes, wrappedCaps.minutes))) return false;
  const longest = value.longest;
  if (longest !== null && !(isObject(longest) && wrappedPlatforms.includes(/** @type {string} */ (longest.platform)) && isName(longest.name, wrappedCaps.name) && isWhole(longest.minutes, wrappedCaps.minutes) && isDay(longest.day))) return false;
  const week = value.bestWeek;
  return week === null || (isObject(week) && isDay(week.start) && isWhole(week.minutes, 7 * 24 * 60));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlaces(value) {
  if (!isObject(value)) return false;
  if (value.state === "off" || value.state === "failed" || value.state === "not shared") return Object.keys(value).length === 1;
  if (value.state !== "ok" || !isWhole(value.days, 366) || !isWhole(value.metres, wrappedCaps.metres) || !isWhole(value.distinct, wrappedCaps.count) || !isMonths(value.months, wrappedCaps.metres)) return false;
  return Array.isArray(value.top) && value.top.length <= wrappedCaps.places && value.top.every((one) => isObject(one) && isName(one.name, wrappedCaps.placeName) && isWhole(one.visits, wrappedCaps.count) && isWhole(one.minutes, wrappedCaps.minutes) && isWhole(one.days, 366));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCommits(value) {
  if (!isObject(value)) return false;
  if (value.state === "off" || value.state === "not ready") return Object.keys(value).length === 1;
  if (value.state !== "ok" || !isWhole(value.total, wrappedCaps.count) || !isWhole(value.days, 366) || !isWhole(value.longestRun, 366) || !isMonths(value.months, wrappedCaps.count)) return false;
  if (value.from !== null && !isDay(value.from)) return false;
  const best = value.bestDay;
  return best === null || (isObject(best) && isDay(best.day) && isWhole(best.commits, wrappedCaps.count));
}

/**
 * @param {unknown} value
 * @returns {value is WrappedPage}
 */
export function isWrappedPage(value) {
  if (!isObject(value) || value.kind !== "wrapped" || typeof value.guest !== "boolean" || !isWhole(value.year, 9999) || value.year < 2000) return false;
  if (value.guest) return Object.keys(value).length === 3;
  if (typeof value.at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.at) || typeof value.over !== "boolean") return false;
  if (!Array.isArray(value.months) || value.months.length !== 12 || !value.months.every((one, at) => one === `${value.year}-${String(at + 1).padStart(2, "0")}`)) return false;
  if (!Array.isArray(value.waiting) || !value.waiting.every((one) => wrappedWaiting.includes(/** @type {string} */ (one)))) return false;
  return isPlay(value.play) && isPlaces(value.places) && isCommits(value.commits);
}

/**
 * @param {unknown} value
 * @returns {WrappedPage | null}
 */
export function readWrappedPage(value) {
  return isWrappedPage(value) ? value : null;
}

/**
 * @param {number} count
 * @returns {string}
 */
export function grouped(count) {
  return count.toLocaleString("en-GB");
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function playWords(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * @param {number} metres
 * @returns {string}
 */
export function kmWords(metres) {
  const km = metres / 1000;
  if (km === 0) return "0";
  if (km < 10) return km.toFixed(1);
  return grouped(Math.round(km));
}

/**
 * @param {string} day
 * @returns {string}
 */
export function dayWords(day) {
  return longDay.format(new Date(`${day}T12:00:00Z`));
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${grouped(count)} ${count === 1 ? one : many}`;
}

/**
 * @param {number[]} values
 * @returns {number[]}
 */
export function shares(values) {
  const most = Math.max(0, ...values);
  return values.map((one) => (most === 0 ? 0 : Math.round((one / most) * 100)));
}

/**
 * @param {WrappedPage} page
 * @returns {WrappedShown}
 */
export function wrappedShown(page) {
  const empty = { tiles: [], months: [], series: { play: false, km: false, commits: false }, games: [], places: [], gamesNote: "", placesNote: "", highlights: [], waiting: "", note: "" };
  if (page.guest) return { title: `Your ${page.year}`, guest: "Private while guests are here", ...empty };
  const { play, places, commits } = page;
  const offWords = /** @type {Record<string, string>} */ ({ off: "Switched off", failed: "Couldn't be read just now", "not shared": "Not shared here", "not ready": "GitHub is still counting" });
  /** @type {WrappedTile[]} */
  const tiles = [];
  if (play.state === "ok") {
    const hours = Math.round(play.minutes / 60);
    tiles.push(play.minutes < 60 ? { id: "play", value: grouped(play.minutes), unit: play.minutes === 1 ? "minute played" : "minutes played", words: `on ${counted(play.days, "day", "days")}`, off: false } : { id: "play", value: grouped(hours), unit: hours === 1 ? "hour played" : "hours played", words: `${counted(play.sessions, "session", "sessions")} on ${counted(play.days, "day", "days")}`, off: false });
  } else tiles.push({ id: "play", value: "", unit: "hours played", words: offWords[play.state], off: true });
  if (places.state === "ok") tiles.push({ id: "km", value: kmWords(places.metres), unit: "km travelled", words: `on ${counted(places.days, "day", "days")} with the phone`, off: false });
  else tiles.push({ id: "km", value: "", unit: "km travelled", words: offWords[places.state], off: true });
  if (commits.state === "ok") tiles.push({ id: "commits", value: grouped(commits.total), unit: commits.total === 1 ? "commit" : "commits", words: commits.longestRun > 1 ? `${commits.longestRun} days in a row at most` : `on ${counted(commits.days, "day", "days")}`, off: false });
  else tiles.push({ id: "commits", value: "", unit: "commits", words: offWords[commits.state], off: true });
  if (places.state === "ok") tiles.push({ id: "places", value: grouped(places.distinct), unit: places.distinct === 1 ? "place visited" : "places visited", words: "of yours, home left out", off: false });
  else tiles.push({ id: "places", value: "", unit: "places visited", words: offWords[places.state], off: true });
  const playMonths = shares(play.state === "ok" ? play.months : []);
  const kmMonths = shares(places.state === "ok" ? places.months : []);
  const commitMonths = shares(commits.state === "ok" ? commits.months : []);
  const months = monthLetters.map((letter, at) => ({ letter, play: playMonths[at] ?? 0, km: kmMonths[at] ?? 0, commits: commitMonths[at] ?? 0 }));
  const games = play.state === "ok" ? play.games.slice(0, wrappedCaps.gamesShown).map((one) => ({ name: one.name, value: playWords(one.minutes), tone: one.platform === "steam" ? "steam" : "xbox" })) : [];
  const shownPlaces = places.state === "ok" ? places.top.slice(0, wrappedCaps.placesShown).map((one) => ({ name: one.name, value: counted(one.visits, "visit", "visits"), tone: "place" })) : [];
  /** @type {string[]} */
  const highlights = [];
  if (play.state === "ok" && play.longest !== null) highlights.push(`Longest session: ${play.longest.name}, ${playWords(play.longest.minutes)} on ${dayWords(play.longest.day)}`);
  if (play.state === "ok" && play.bestWeek !== null && play.bestWeek.minutes > 0) highlights.push(`Best week for games: from ${dayWords(play.bestWeek.start)}, ${playWords(play.bestWeek.minutes)}`);
  if (commits.state === "ok" && commits.bestDay !== null) highlights.push(`Best day for commits: ${dayWords(commits.bestDay.day)}, ${grouped(commits.bestDay.commits)}`);
  const waiting = page.waiting.map((one) => waitingWords[one]).filter((one) => one !== undefined);
  const notes = [commits.state === "ok" && commits.from !== null && commits.from !== `${page.year}-01-01` ? `Commits from ${dayWords(commits.from)}, as far back as GitHub's weekly counts go.` : "", play.state === "ok" || places.state === "ok" ? "Play time and places are kept on the server, a year of each." : ""].filter((one) => one !== "");
  return {
    title: page.over ? `Your ${page.year}, wrapped` : `Your ${page.year} so far`,
    guest: "",
    tiles,
    months,
    series: { play: play.state === "ok", km: places.state === "ok", commits: commits.state === "ok" },
    games,
    places: shownPlaces,
    gamesNote: play.state === "ok" ? (games.length === 0 ? "Nothing played yet this year." : "") : offWords[play.state],
    placesNote: places.state === "ok" ? (shownPlaces.length === 0 ? "None of your places visited yet this year." : "") : offWords[places.state],
    highlights,
    waiting: waiting.length === 0 ? "" : `Not kept yet: ${waiting.join(", ")}.`,
    note: notes.join(" "),
  };
}
