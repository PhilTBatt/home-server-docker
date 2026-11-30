// @ts-check

export const gamePlatforms = ["steam", "xbox", "console"];
export const gameNameMost = 120;

/**
 * @typedef {{ platform: "steam" | "xbox" | "console", name: string, since: string | null }} WallGame
 * @typedef {{ platform: string, tone: string, name: string, length: string, started: string, song: { title: string, by: string } | null, says: string[] }} GameCardView
 */

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const platformWords = { steam: "Steam", xbox: "Xbox", console: "Xbox" };

/**
 * @param {unknown} value
 * @returns {value is WallGame}
 */
export function isWallGame(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const game = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(game).sort().join(",");
  if (keys !== "name,platform,since") return false;
  if (typeof game.platform !== "string" || !gamePlatforms.includes(game.platform)) return false;
  if (typeof game.name !== "string" || game.name.trim() === "" || game.name.length > gameNameMost) return false;
  return game.since === null || (typeof game.since === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(game.since) && Number.isFinite(Date.parse(game.since)));
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function sessionLength(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 1) return "Just started";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/**
 * @param {WallGame} game
 * @param {{ title: string, by: string } | null} playing
 * @param {number} now
 * @returns {GameCardView}
 */
export function gameCardView(game, playing, now) {
  const since = game.since === null ? null : Date.parse(game.since);
  const started = since === null ? "" : `since ${clock.format(new Date(since))}`;
  const length = since === null ? (game.platform === "console" ? "On now" : "Playing now") : sessionLength(now - since);
  const says = playing === null ? ["\u201cPlay some music\u201d"] : ["\u201cNext song\u201d", "\u201cPause the music\u201d", "\u201cTurn it down\u201d"];
  return { platform: platformWords[game.platform], tone: game.platform, name: game.name, length, started, song: playing, says };
}

/**
 * @param {{ game: WallGame | null, mode: string | null, opened: boolean, resting: boolean, bedtime: boolean, morningOn: boolean, lookingUp: boolean, bigTimer: boolean }} state
 * @returns {boolean}
 */
export function gameCardShown(state) {
  return state.game !== null && state.mode === "gaming" && !state.opened && !state.resting && !state.bedtime && !state.morningOn && !state.lookingUp && !state.bigTimer;
}
