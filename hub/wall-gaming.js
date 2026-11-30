// @ts-check

import { gameCardView } from "./wall-game.js";
import { playTimeShown } from "./wall-playtime.js";
import { sparkView } from "./wall-achievements.js";

export const friendStarsMost = 6;
export const friendNameMost = 40;
export const friendGameMost = 80;
export const friendsMost = 100_000;
export const playRowsMost = 5;
export const starCentre = { x: 640, y: 375 };
export const starOrbit = { rx: 260, ry: 150 };
export const starAngles = [-145, -35, 145, -90, 180, 0];
export const friendStarKeys = "game,name,platform,same,state";

/**
 * @typedef {import("./wall-game.js").WallGame} WallGame
 * @typedef {import("./wall-playtime.js").PlayTimePage} PlayTimePage
 * @typedef {import("./wall-achievements.js").WallSpark} WallSpark
 * @typedef {{ platform: "steam" | "xbox", name: string, state: "online" | "away" | "busy", game: string | null, same: boolean }} WallFriendStar
 * @typedef {{ on: number, off: number, stars: WallFriendStar[] }} WallFriends
 * @typedef {{ x: number, y: number, side: "left" | "right" | "top", tone: "steam" | "xbox", name: string, line: string, same: boolean, delay: string }} FriendStarView
 * @typedef {{ count: string, stars: FriendStarView[] }} FriendsView
 * @typedef {{ kicker: string, name: string, platform: string, tone: string, length: string, started: string, song: string }} CornerView
 * @typedef {{ corner: CornerView, friends: FriendsView | null, still: boolean }} GamingView
 * @typedef {{ name: string, platform: string, tone: string, colour: number, now: string, last: string, nowPct: number, lastPct: number }} PlayRowView
 * @typedef {{ label: string, minutes: string, pct: number, now: boolean }} PlayWeekView
 * @typedef {{ by: string, hours: string, minutes: string, versus: string, versusTone: "more" | "less" | "same", nowPct: number, lastPct: number, lastLine: string, rows: PlayRowView[], more: string, weeks: PlayWeekView[], playing: string, check: string, empty: boolean }} PlayTimeR9View
 * @typedef {{ kicker: string, name: string, tone: string }} SparkR9View
 */

const stateWords = { online: "Online", away: "Away", busy: "Busy" };

/**
 * @param {number} minutes
 * @returns {string}
 */
export function longHours(minutes) {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${whole} min`;
  const rest = whole % 60;
  return rest === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${String(rest).padStart(2, "0")} min`;
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function gamesR9On(picture) {
  if (typeof picture !== "object" || picture === null || Array.isArray(picture)) return false;
  const one = /** @type {{ gamesR9?: unknown, preact?: unknown }} */ (picture);
  return one.gamesR9 === true && one.preact === true;
}

/**
 * @param {unknown} value
 * @returns {value is WallFriendStar}
 */
function isFriendStar(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const star = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(star).sort().join(",") !== friendStarKeys) return false;
  if (star.platform !== "steam" && star.platform !== "xbox") return false;
  if (star.state !== "online" && star.state !== "away" && star.state !== "busy") return false;
  if (typeof star.name !== "string" || star.name.trim() === "" || star.name.length > friendNameMost) return false;
  if (star.game !== null && (typeof star.game !== "string" || star.game.trim() === "" || star.game.length > friendGameMost)) return false;
  return typeof star.same === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is WallFriends}
 */
export function isWallFriends(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const friends = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(friends).sort().join(",") !== "off,on,stars") return false;
  const count = (/** @type {unknown} */ n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= friendsMost;
  if (!count(friends.on) || !count(friends.off)) return false;
  return Array.isArray(friends.stars) && friends.stars.length <= friendStarsMost && friends.stars.every(isFriendStar);
}

/**
 * @param {WallGame} game
 * @param {{ title: string, by: string } | null} playing
 * @param {number} now
 * @returns {CornerView}
 */
export function cornerView(game, playing, now) {
  const card = gameCardView(game, playing, now);
  return { kicker: "Playing", name: card.name, platform: card.platform, tone: card.tone, length: card.length, started: card.started, song: card.song === null ? "Nothing playing" : `${card.song.title} · ${card.song.by}` };
}

/**
 * @param {WallFriends} friends
 * @returns {FriendsView}
 */
export function friendsView(friends) {
  const stars = friends.stars.slice(0, friendStarsMost).map((star, at) => {
    const angle = (starAngles[at] * Math.PI) / 180;
    const x = Math.round(starCentre.x + starOrbit.rx * Math.cos(angle));
    const y = Math.round(starCentre.y + starOrbit.ry * Math.sin(angle));
    /** @type {"left" | "right" | "top"} */
    const side = starAngles[at] === -90 ? "top" : x < starCentre.x ? "left" : "right";
    return { x, y, side, tone: star.platform, name: star.name, line: star.game ?? stateWords[star.state], same: star.same, delay: `${-((at * 1.3) % 4).toFixed(1)}s` };
  });
  const count = friends.on === 0 ? `Nobody on, ${friends.off} off` : `${friends.on} on, ${friends.off} off`;
  return { count, stars };
}

/**
 * @param {WallGame} game
 * @param {{ title: string, by: string } | null} playing
 * @param {unknown} friends
 * @param {{ now: number, still: boolean }} at
 * @returns {GamingView}
 */
export function gamingView(game, playing, friends, at) {
  return { corner: cornerView(game, playing, at.now), friends: isWallFriends(friends) ? friendsView(friends) : null, still: at.still };
}

/**
 * @param {PlayTimePage} page
 * @param {string} by
 * @returns {PlayTimeR9View}
 */
export function playTimeR9View(page, by) {
  const shown = playTimeShown(page);
  const minutes = Math.max(0, Math.round(page.week.minutes));
  const last = Math.max(0, Math.round(page.lastWeek.minutes));
  const gap = minutes - last;
  /** @type {"more" | "less" | "same"} */
  const versusTone = gap > 0 ? "more" : gap < 0 ? "less" : "same";
  const versus = gap === 0 ? "The same as last week" : `${longHours(Math.abs(gap))} ${gap > 0 ? "more" : "less"} than last week`;
  const top = Math.max(1, minutes, last);
  const games = page.week.games.slice(0, playRowsMost);
  const rows = shown.rows.slice(0, playRowsMost).map((row, at) => {
    const game = games[at];
    return { ...row, colour: at % 4, now: game.minutes === 0 ? "none yet" : longHours(game.minutes), last: game.lastWeek === 0 ? "new this week" : `last week ${longHours(game.lastWeek)}` };
  });
  const extra = page.week.games.length - rows.length;
  return {
    by,
    hours: minutes >= 60 ? String(Math.floor(minutes / 60)) : "",
    minutes: String(minutes % 60),
    versus,
    versusTone,
    nowPct: Math.round((minutes / top) * 100),
    lastPct: Math.round((last / top) * 100),
    lastLine: `Faint: last week, ${longHours(last)}`,
    rows,
    more: extra > 0 ? `and ${extra} more` : "",
    weeks: shown.bars,
    playing: shown.playing,
    check: shown.check,
    empty: shown.empty,
  };
}

/**
 * @param {WallSpark} spark
 * @param {{ guestNow: boolean }} opts
 * @returns {SparkR9View}
 */
export function sparkR9View(spark, opts) {
  const plain = sparkView(spark, opts);
  const kicker = plain.game === "" ? plain.kicker : `Achievement · ${plain.game}`;
  return { kicker, name: plain.name, tone: plain.tone };
}
