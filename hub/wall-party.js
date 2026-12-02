// @ts-check

export const tonightShown = 4;
export const mostShown = 3;
export const nextShown = 3;
export const nameMost = 200;

/**
 * @typedef {{ song: string, by: string }} PartySong
 * @typedef {{ playing: (PartySong & { playing: boolean, progressMs: number | null, durationMs: number | null }) | null, next: PartySong[], problem: string | null }} PartyMusic
 * @typedef {{ round: number, match: number, a: string | null, b: string | null, winner: string | null, next: boolean, final: boolean }} PartyMatch
 * @typedef {{ game: string | null, name: string, players: number, rounds: number, matches: PartyMatch[], champion: string | null }} PartyBracket
 * @typedef {{ kind: "party", at: string, on: boolean, since: string | null, guests: number, food: { at: string, minutes: number } | null, playing: { name: string, since: string } | null, tonight: { name: string, plays: number, minutes: number }[], bracket: PartyBracket | null, mostPlayed: { name: string, plays: number }[], games: number, votes: { count: number, needed: number }, songs: number, skipped: number, music: PartyMusic | null }} PartyPage
 * @typedef {{ key: string, round: string, a: string, b: string, won: "a" | "b" | null, next: boolean, final: boolean }} PartyMatchView
 * @typedef {{ state: "off" | "problem" | "idle" | "playing" | "paused", label: string, song: string, by: string, time: string, share: number, votes: string, note: string, next: PartySong[] }} PartyMusicView
 * @typedef {{ name: string, detail: string }} PartyRow
 * @typedef {{ pill: string, on: boolean, start: string, music: PartyMusicView, game: { title: string, detail: string }, tonight: PartyRow[], most: PartyRow[], food: { title: string, minutes: string, unit: string } | null, bracket: { title: string, matches: PartyMatchView[], champion: string } | null, bracketEmpty: string, moving: number }} PartyView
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
 * @param {number} [most]
 * @returns {boolean}
 */
function isCount(value, most = 1_000_000) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isName(value) {
  return typeof value === "string" && value.length >= 1 && value.length <= nameMost;
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isAt(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSong(value) {
  return isObject(value) && typeof value.song === "string" && value.song.length <= nameMost && typeof value.by === "string" && value.by.length <= nameMost;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMusic(value) {
  if (value === null) return true;
  if (!isObject(value) || !Array.isArray(value.next) || value.next.length > nextShown || !value.next.every(isSong)) return false;
  if (value.problem !== null && !isName(value.problem)) return false;
  const playing = value.playing;
  if (playing === null) return true;
  return isObject(playing) && isSong(playing) && typeof playing.playing === "boolean" && (playing.progressMs === null || isCount(playing.progressMs, 86_400_000)) && (playing.durationMs === null || isCount(playing.durationMs, 86_400_000));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMatch(value) {
  return isObject(value) && isCount(value.round, 3) && isCount(value.match, 4) && (value.a === null || isName(value.a)) && (value.b === null || isName(value.b)) && (value.winner === null || isName(value.winner)) && typeof value.next === "boolean" && typeof value.final === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBracket(value) {
  if (value === null) return true;
  return isObject(value) && isName(value.name) && isCount(value.players, 8) && isCount(value.rounds, 3) && Array.isArray(value.matches) && value.matches.length <= 7 && value.matches.every(isMatch) && (value.champion === null || isName(value.champion));
}

/**
 * @param {unknown} value
 * @returns {value is PartyPage}
 */
export function isPartyPage(value) {
  if (!isObject(value) || value.kind !== "party" || !isAt(value.at) || typeof value.on !== "boolean" || (value.since !== null && !isAt(value.since)) || !isCount(value.guests, 30)) return false;
  const food = value.food;
  if (food !== null && !(isObject(food) && isAt(food.at) && isCount(food.minutes, 240))) return false;
  const playing = value.playing;
  if (playing !== null && !(isObject(playing) && isName(playing.name) && isAt(playing.since))) return false;
  if (!Array.isArray(value.tonight) || value.tonight.length > 6 || !value.tonight.every((one) => isObject(one) && isName(one.name) && isCount(one.plays) && isCount(one.minutes))) return false;
  if (!Array.isArray(value.mostPlayed) || value.mostPlayed.length > 5 || !value.mostPlayed.every((one) => isObject(one) && isName(one.name) && isCount(one.plays))) return false;
  const votes = value.votes;
  if (!isObject(votes) || !isCount(votes.count, 1000) || !isCount(votes.needed, 1000)) return false;
  return isCount(value.games, 50) && isCount(value.songs, 100) && isCount(value.skipped) && isBracket(value.bracket) && isMusic(value.music);
}

/**
 * @param {number} at
 * @returns {{ weekday: string, time: string }}
 */
function london(at) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  /** @param {string} type */
  const part = (type) => parts.find((one) => one.type === type)?.value ?? "";
  return { weekday: part("weekday"), time: `${part("hour")}:${part("minute")}` };
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function clock(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {PartyMusic | null} music
 * @param {PartyPage["votes"]} votes
 * @param {boolean} on
 * @param {number} sinceRead
 * @returns {PartyMusicView}
 */
export function musicView(music, votes, on, sinceRead) {
  const empty = { song: "", by: "", time: "", share: 0, votes: "", next: [] };
  if (music === null) return { ...empty, state: "off", label: "Music", note: "Spotify is switched off on the hub" };
  if (music.problem !== null) return { ...empty, state: "problem", label: "Music", note: music.problem };
  const playing = music.playing;
  if (playing === null) return { ...empty, state: "idle", label: "Music", note: "Nothing's playing on Spotify", next: music.next };
  const step = 5_000;
  const ahead = playing.playing ? Math.floor(Math.max(0, sinceRead) / step) * step : 0;
  const duration = playing.durationMs;
  const progress = playing.progressMs === null ? null : duration === null ? playing.progressMs + ahead : Math.min(duration, playing.progressMs + ahead);
  const time = progress === null ? "" : duration === null ? clock(progress) : `${clock(progress)} / ${clock(duration)}`;
  const share = progress === null || duration === null || duration === 0 ? 0 : Math.round((progress / duration) * 100) / 100;
  const voted = on ? (votes.count === 0 ? `${votes.needed} votes skip it` : `${votes.count} of ${votes.needed} to skip`) : "";
  return { state: playing.playing ? "playing" : "paused", label: playing.playing ? "Music · now playing" : "Music · paused", song: playing.song, by: playing.by, time, share, votes: voted, note: "", next: music.next };
}

/**
 * @param {PartyBracket} bracket
 * @returns {PartyMatchView[]}
 */
function matchViews(bracket) {
  return bracket.matches.map((match) => ({
    key: `${match.round}.${match.match}`,
    round: match.final ? "Final" : bracket.rounds - match.round === 1 ? "Semi" : `Round ${match.round}`,
    a: match.a ?? "To come",
    b: match.b ?? "To come",
    won: match.winner === null ? null : match.winner === match.a ? "a" : "b",
    next: match.next,
    final: match.final,
  }));
}

/**
 * @param {PartyPage} page
 * @param {number} now
 * @returns {PartyView}
 */
export function partyView(page, now) {
  const here = london(now);
  const pill = page.on ? `${here.weekday} · ${here.time} · ${counted(page.guests, "in", "in")}` : `${here.weekday} · ${here.time}`;
  const music = musicView(page.music, page.votes, page.on, now - Date.parse(page.at));
  const game = page.playing === null ? { title: page.on ? "No game on" : "Games", detail: page.on ? "Pick one on the phone, or tell Jarvis what you're playing" : page.games === 0 ? "None on the list yet: add them on the phone" : `${counted(page.games, "game", "games")} on the list` } : { title: page.playing.name, detail: `since ${london(Date.parse(page.playing.since)).time} · ${counted(Math.max(0, Math.floor((now - Date.parse(page.playing.since)) / 60_000)), "min", "min")}` };
  const tonight = page.tonight.slice(0, tonightShown).map((one) => ({ name: one.name, detail: `${counted(one.plays, "time", "times")} · ${one.minutes} min` }));
  const most = page.mostPlayed.slice(0, mostShown).map((one) => ({ name: one.name, detail: counted(one.plays, "time", "times") }));
  const foodLeft = page.food === null ? 0 : Math.max(0, Math.ceil((Date.parse(page.food.at) - now) / 60_000));
  const food = page.food === null ? null : { title: `Food arrives ${london(Date.parse(page.food.at)).time}`, minutes: foodLeft === 0 ? "Now" : String(foodLeft), unit: foodLeft === 0 ? "it should be here" : "min to go" };
  const bracket = page.bracket === null ? null : { title: page.bracket.name, matches: matchViews(page.bracket), champion: page.bracket.champion === null ? "" : `Champion: ${page.bracket.champion}` };
  const start = page.on ? "" : "No party on yet: start one on the phone's Party card.";
  const bracketEmpty = page.on ? "No bracket yet: draw one on the phone's Party card." : "";
  const moving = (music.state === "playing" ? 1 : 0) + (bracket !== null && bracket.matches.some((match) => match.next) ? 1 : 0);
  return { pill, on: page.on, start, music, game, tonight, most, food, bracket, bracketEmpty, moving };
}
