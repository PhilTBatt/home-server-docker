import { musicUndoMs, type Did } from "./undo.js";
import { backWords, errorOf, hubAsk, hubOffNote, pagePrivateSay, fewStations, fewStationsSay, notRinging, notRingingSay, pagePutUp, phonePageId, plainTitle, reasonOf, requestIn, wallNamed, wallNames, wallOffNote, type CodeWord, type CodeWordReply, type WallPageWords } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export const pageShortestSeconds = 10;
export const pageLongestSeconds = 600;
export const pageUsualSeconds = 120;
export const modeShortestSeconds = 60;
export const modeLongestSeconds = 12 * 3600;
export const everyShortestSeconds = 5;
export const everyLongestSeconds = 600;
export const chainMostParts = 3;
export const volumeMost = 100;

export type MusicMove = "pause" | "play" | "next" | "previous";

export type MoreWord = { kind: "page for"; id: string | null; seconds: number } | { kind: "music"; what: MusicMove } | { kind: "volume"; percent: number } | { kind: "set"; id: string; every: number | null };

export type PageSetPlug = { wordIn(request: string): { id: string } | null; show(id: string, every: number | null, guest: boolean, signal: AbortSignal): Promise<CodeWordReply> };

export type MoreOptions = { pages: readonly WallPageWords[] | null; music: boolean; sets?: PageSetPlug };

export type VoiceMoreActions = { page(id: string, seconds: number, signal: AbortSignal, by?: "words" | "jarvis"): Promise<CodeWordReply>; music?(what: MusicMove, signal: AbortSignal): Promise<CodeWordReply>; volume?(percent: number, signal: AbortSignal): Promise<CodeWordReply>; sets?: PageSetPlug };

export const chainableKinds: readonly CodeWord["kind"][] = ["page", "back", "projector", "trains", "server", "time", "date", "phone", "dogs"];

const counts: Readonly<Record<string, number>> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, "twenty five": 25, thirty: 30, forty: 40, "forty five": 45, fifty: 50, sixty: 60, ninety: 90, "a couple of": 2, "couple of": 2, "a few": 3, few: 3 };
const unitSeconds: Readonly<Record<string, number>> = { second: 1, sec: 1, minute: 60, min: 60, hour: 3600 };
const amount = `(\\d{1,5}|half(?: an?)?|${Object.keys(counts)
  .sort((one, other) => other.length - one.length)
  .join("|")})`;
const units = "(second|sec|minute|min|hour)s?";
const half = "( and a half)?";
const spanPattern = new RegExp(`^(.+?) for (?:the next |another |about |around )?${amount}${half} ${units}${half}(?: or so)?$`);
const oneSpanPattern = new RegExp(`^(.+?) for (?:the next|another) ${units}${half}(?: or so)?$`);
const decimalPattern = /\b(\d{1,4})\.(\d{1,3}) ?(hours?|hrs?|minutes?|mins?)\b/gi;
const everyPattern = new RegExp(`^(.+?) every ${amount} (second|sec|minute|min)s?$`);
const thenBackPattern = /^(.+?)(?: and)? then (?:go |come )?back(?: to the main page)?$/;
const openWords = /^(?:show me|show|open up|open|bring up|pull up|put up)(?: the| my)? (.+)$/;
const putUp = /^put (?:the |my )?(.+?) (?:up|on)$/;
const onTheWall = / (?:on|onto|up on) (?:the )?(?:wall|projector|screen)$/;

function secondsOf(count: string, unit: string, andHalf = false): number {
  const many = /^\d+$/.test(count) ? Number(count) : count.startsWith("half") ? 0.5 : (counts[count] ?? Number.NaN);
  return Math.round((many + (andHalf ? 0.5 : 0)) * (unitSeconds[unit] ?? Number.NaN));
}

export function wholeNumbersIn(said: string): string {
  return said.replace(decimalPattern, (_whole, units: string, parts: string, unit: string) => {
    const value = Number(`${units}.${parts}`);
    return /^h/i.test(unit) ? `${Math.round(value * 60)} minutes` : `${Math.round(value * 60)} seconds`;
  });
}

export function spanIn(request: string): { rest: string; seconds: number } | null {
  const found = spanPattern.exec(request);
  if (found !== null) return { rest: found[1], seconds: secondsOf(found[2], found[4], found[3] !== undefined || found[5] !== undefined) };
  const one = oneSpanPattern.exec(request);
  return one === null ? null : { rest: one[1], seconds: secondsOf("a", one[2], one[3] !== undefined) };
}

export function everyIn(request: string): { rest: string; seconds: number } | null {
  const found = everyPattern.exec(request);
  return found === null ? null : { rest: found[1], seconds: secondsOf(found[2], found[3]) };
}

export function thenBackIn(request: string): { rest: string; back: boolean } {
  const found = thenBackPattern.exec(request);
  return found === null ? { rest: request, back: false } : { rest: found[1], back: true };
}

export function pageAsked(words: string, pages: readonly WallPageWords[]): string | null | undefined {
  const rest = words.replace(onTheWall, "");
  const put = putUp.exec(words) ?? (rest === words ? null : /^put (?:the |my )?(.+)$/.exec(rest));
  const names = wallNames(pages);
  const exact = names.find((page) => page.say.includes(rest));
  if (exact !== undefined) return exact.id;
  const asked = put === null ? openWords.exec(rest) : put;
  if (asked === null) return undefined;
  const thing = asked[1].replace(onTheWall, "").replace(/ page$/, "").replace(/^(?:the|my) /, "");
  const forms = [`show me the ${thing}`, `show me my ${thing}`, `show me ${thing}`];
  const titled = names.filter((page) => plainTitle(page.title) === thing);
  const found = pages.find((page) => page.id === thing || plainTitle(page.title) === thing || forms.some((said) => page.say.includes(said))) ?? names.find((page) => page.id === thing || forms.some((said) => page.say.includes(said))) ?? (titled.length === 1 ? titled[0] : undefined);
  return found === undefined ? null : found.id;
}

export const musicWords: Readonly<Record<MusicMove, readonly string[]>> = {
  pause: ["pause the music", "pause music", "mute the music", "mute music", "stop the music", "stop music", "pause spotify", "mute spotify", "pause the song"],
  play: ["resume the music", "resume music", "unpause the music", "unmute the music", "unmute music", "carry on playing", "resume spotify", "play the music again"],
  next: ["next song", "next track", "skip this song", "skip this track", "skip the song", "skip song", "skip track"],
  previous: ["previous song", "previous track", "go back a song", "go back a track"],
};
const volumePatterns = [/^(?:set |turn |put )?(?:the )?(?:music|spotify)(?: volume)? (?:up |down )?(?:to|at) (\d{1,5})(?: percent)?$/, /^(?:set |turn |put )?(?:the )?(?:music |spotify )volume (?:up |down )?(?:to |at )?(\d{1,5})(?: percent)?$/];

export function moreWordIn(said: string, options: MoreOptions): MoreWord | null {
  const request = requestIn(wholeNumbersIn(said));
  if (options.pages !== null) {
    const { rest: said, back } = thenBackIn(request);
    const rest = said.replace(onTheWall, "");
    const span = spanIn(rest);
    if (span !== null || back) {
      const id = pageAsked(span?.rest ?? rest, options.pages);
      if (id !== undefined) return { kind: "page for", id, seconds: span?.seconds ?? pageUsualSeconds };
    }
    if (options.sets !== undefined) {
      const every = everyIn(request);
      const set = options.sets.wordIn(every?.rest ?? request);
      if (set !== null) return { kind: "set", id: set.id, every: every?.seconds ?? null };
    }
  }
  if (!options.music) return null;
  const move = (Object.keys(musicWords) as MusicMove[]).find((what) => musicWords[what].includes(request));
  if (move !== undefined) return { kind: "music", what: move };
  const volume = volumePatterns.map((pattern) => pattern.exec(request)).find((found) => found !== null);
  return volume === undefined || volume === null ? null : { kind: "volume", percent: Number(volume[1]) };
}

export function chainParts(said: string): string[] | null {
  const parts = requestIn(wholeNumbersIn(said))
    .split(/ (?:and then|and|then) /)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .reduce<string[]>((joined, part) => (part === "a half" && joined.length > 0 ? [...joined.slice(0, -1), `${joined[joined.length - 1]} and a half`] : [...joined, part]), []);
  return parts.length < 2 || parts.length > chainMostParts ? null : parts;
}

export function isBackPart(part: string): boolean {
  return backWords.includes(requestIn(part));
}

export function secondsSaid(seconds: number): string {
  if (seconds === 60) return "a minute";
  if (seconds === 90) return "a minute and a half";
  if (seconds % 60 === 0) return `${seconds / 60} minutes`;
  return `${seconds} seconds`;
}

export const noSuchPageSay = "I don't have a page called that. Say show me the pages to see what there is.";
export const pageForBoundsSay = `I can keep a page up for ${pageShortestSeconds} seconds to ${pageLongestSeconds / 60} minutes.`;
export const everyBoundsSay = `I can change pages every ${everyShortestSeconds} seconds to ${everyLongestSeconds / 60} minutes.`;
export const volumeBoundsSay = "The music's volume goes from 0 to 100.";
export const modeForBoundsSay = "I can set a mode for a minute to 12 hours.";

export function modeForSay(start: string, until: string): string {
  return `${start} Back to normal ${until}.`;
}

export async function moreReply(word: MoreWord, guest: boolean, pages: readonly WallPageWords[] | null, actions: VoiceMoreActions, signal: AbortSignal, by: "words" | "jarvis" = "words"): Promise<CodeWordReply> {
  if (word.kind === "page for") {
    if (word.id === null) return { say: noSuchPageSay };
    if (word.seconds < pageShortestSeconds || word.seconds > pageLongestSeconds) return { say: pageForBoundsSay };
    if (guest && wallNamed(pages, word.id)?.private !== false) return { say: pagePrivateSay };
    return actions.page(word.id, word.seconds, signal, by);
  }
  if (word.kind === "set") {
    if (word.every !== null && (word.every < everyShortestSeconds || word.every > everyLongestSeconds)) return { say: everyBoundsSay };
    return actions.sets === undefined ? { say: noSuchPageSay } : actions.sets.show(word.id, word.every, guest, signal);
  }
  if (word.kind === "volume") {
    if (!Number.isInteger(word.percent) || word.percent < 0 || word.percent > volumeMost) return { say: volumeBoundsSay };
    return (await actions.volume?.(word.percent, signal)) ?? { say: failed(musicFailed, hubToolsOffWhy), note: hubOffNote };
  }
  return (await actions.music?.(word.what, signal)) ?? { say: failed(musicFailed, hubToolsOffWhy), note: hubOffNote };
}

export const volumeLookMs = 1_000;
const musicFailed = "I couldn't change the music.";
const pageFailed = "I couldn't put that on the wall.";
const musicSaid: Readonly<Record<MusicMove, string>> = { pause: "Paused.", play: "Playing.", next: "Next one.", previous: "Back one." };
const spotifyOffNote = "Spotify is off in the hub, so set SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI in api/.env and restart the hub";

async function hubPost(path: string, body: unknown, token: string, signal: AbortSignal, url: string): Promise<{ status: number; fields: Record<string, unknown> }> {
  return hubAsk(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
}

export async function openPageFor(token: string | null, id: string, seconds: number, signal: AbortSignal, url = hubApiUrl, by: "words" | "jarvis" = "words"): Promise<CodeWordReply> {
  if (token === null) return { say: failed(pageFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/wall/page", { page: id, by, seconds }, token, signal, url);
    if (status === 200) return { say: `It's on the wall for ${secondsSaid(typeof fields.seconds === "number" && Number.isSafeInteger(fields.seconds) ? fields.seconds : seconds)}.`, ...(id === phonePageId ? {} : { did: pagePutUp(id, seconds * 1000) }) };
    if (notRinging(status, fields)) return { say: notRingingSay };
    if (fewStations(status, fields)) return { say: fewStationsSay };
    if (status === 403) return { say: pagePrivateSay };
    if (status === 404 && fields.error === "The wall is switched off") return { say: failed(pageFailed, offInHubWhy), note: wallOffNote };
    return { say: failed(pageFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(pageFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

async function spotifyPost(token: string | null, path: string, body: unknown, done: string, signal: AbortSignal, url: string, did: Did): Promise<CodeWordReply> {
  if (token === null) return { say: failed(musicFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost(path, body, token, signal, url);
    if (status >= 200 && status < 300) return { say: done, did };
    if (status === 404 && fields.error === "Spotify is switched off") return { say: failed(musicFailed, offInHubWhy), note: spotifyOffNote };
    return { say: failed(musicFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(musicFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function musicMove(token: string | null, what: MusicMove, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  return spotifyPost(token, `/spotify/${what}`, {}, musicSaid[what], signal, url, musicDid[what]);
}

const musicUndo = (path: string, body: unknown, say: string): Did["undo"] => ({ kind: "hub", steps: [{ method: "POST", path: `/spotify/${path}`, body }], say, lastsMs: musicUndoMs });
const musicDid: Readonly<Record<MusicMove, Did>> = {
  pause: { what: "paused the music", undo: musicUndo("play", {}, "Playing again.") },
  play: { what: "started the music", undo: musicUndo("pause", {}, "Paused again.") },
  next: { what: "skipped a song", undo: musicUndo("previous", {}, "Back to the one before.") },
  previous: { what: "went back a song", undo: musicUndo("next", {}, "On to the next one again.") },
};

async function volumeNow(token: string, signal: AbortSignal, url: string): Promise<number | null> {
  try {
    const { status, fields } = await hubAsk("/spotify/playing", { headers: { Authorization: `Bearer ${token}` } }, AbortSignal.any([signal, AbortSignal.timeout(volumeLookMs)]), url);
    const device = fields.device;
    const level = typeof device === "object" && device !== null ? (device as Record<string, unknown>).volumePercent : null;
    return status === 200 && typeof level === "number" && Number.isInteger(level) && level >= 0 && level <= 100 ? level : null;
  } catch {
    return null;
  }
}

export async function musicVolume(token: string | null, percent: number, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  const before = token === null ? null : await volumeNow(token, signal, url);
  const undo: Did["undo"] = before === null ? { kind: "none", why: "I couldn't see how loud it was before" } : musicUndo("volume", { percent: before }, `The music's back at ${before}%.`);
  return spotifyPost(token, "/spotify/volume", { percent }, `The music's at ${percent}%.`, signal, url, { what: `set the music to ${percent}%`, undo });
}

export function voiceMoreActions(token: string | null, music: boolean, sets?: PageSetPlug, url = hubApiUrl): VoiceMoreActions {
  return { page: (id, seconds, signal, by) => openPageFor(token, id, seconds, signal, url, by), ...(music ? { music: (what, signal) => musicMove(token, what, signal, url), volume: (percent, signal) => musicVolume(token, percent, signal, url) } : {}), ...(sets === undefined ? {} : { sets }) };
}
