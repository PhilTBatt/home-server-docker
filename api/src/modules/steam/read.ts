import { askJson, isObject, SourceFailed, type Ask } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { steamCaps, type Steam, type SteamAchievement, type SteamGame, type SteamGameAchievements, type SteamNewAchievement, type SteamNow, type SteamPlaying, type SteamPresence, type SteamRead, type SteamRecent, type SteamSettings } from "./types.js";

export type SteamFacts = Record<string, number | string>;
export type SteamOptions = { fetcher?: typeof fetch; now?: () => number; log?: (facts: SteamFacts) => void; everyMs?: number; recentEveryMs?: number };
export type SteamSummary = { presence: SteamPresence; public: boolean; gameId: string | null; gameName: string };

export const steamHost = "api.steampowered.com";
export const steamPaths = {
  summary: "/ISteamUser/GetPlayerSummaries/v2/",
  recent: "/IPlayerService/GetRecentlyPlayedGames/v1/",
  achievements: "/ISteamUserStats/GetPlayerAchievements/v1/",
  friends: "/ISteamUser/GetFriendList/v1/",
} as const;
export const steamEveryMs = 2 * 60_000;
export const steamRecentEveryMs = 30 * 60_000;
export const steamPlayingAchievementsMs = 10 * 60_000;
export const steamPauseMs = 10 * 60_000;
export const presenceWords: readonly SteamPresence[] = ["offline", "online", "busy", "away", "snooze", "trade", "play"];

const mostAppId = 4_294_967_295;
const mostMinutes = 100_000_000;
const apinamePattern = /^[\x21-\x7E]{1,128}$/;

export const steamWhys = {
  keyRefused: (status: number) => `Steam refused the key (${status}): check STEAM_API_KEY`,
  tooOften: "Steam refused the read (429) for asking too often",
  waiting: "Steam asked the hub to wait, so it's waiting",
  replied: (status: number) => `Steam replied ${status}`,
  noPlayer: "Steam doesn't know the player in STEAM_ID",
  oddSummary: "Steam's player summary wasn't what the hub expected",
  oddRecent: "Steam's recent games weren't what the hub expected",
  private: "Steam sent no recent games and says your profile isn't public, so your game details may be private: if you've played lately, set them to public on Steam",
  notYet: "Steam hasn't been read yet",
  detailsPrivate: (games: number) => `Steam refused the achievements of ${games} ${games === 1 ? "game" : "games"} (403), which it does when your game details are private: set Game details to Public in Steam's privacy settings`,
  gamesFailed: (games: number, why: string) => `Steam didn't answer for the achievements of ${games} ${games === 1 ? "game" : "games"} (${why})`,
  noStats: (games: number) => `${games} recent ${games === 1 ? "game has" : "games have"} no achievements on Steam`,
  unknown: "couldn't read Steam",
} as const;

export function steamRefused(status: number): string {
  if (status === 401 || status === 403) return steamWhys.keyRefused(status);
  if (status === 429) return steamWhys.tooOften;
  return steamWhys.replied(status);
}

export function steamWhyOf(error: unknown): string {
  return error instanceof SourceFailed ? error.message : steamWhys.unknown;
}

export const nothingYet: SteamRead = { source: { state: "failed", why: steamWhys.notYet }, now: null, recent: null, achievements: [], noStats: 0, privateGames: 0, failedGames: 0, achievementsWhy: null };

export function achievementsWhyOf(noStats: number, privateGames: number, failedGames: number, failedWhy: string | null): string | null {
  if (privateGames > 0) return steamWhys.detailsPrivate(privateGames);
  if (failedGames > 0) return steamWhys.gamesFailed(failedGames, failedWhy ?? steamWhys.unknown);
  if (noStats > 0) return steamWhys.noStats(noStats);
  return null;
}

function whole(value: unknown, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most ? value : null;
}

function appIdOf(value: unknown): number | null {
  const id = typeof value === "string" && /^\d{1,10}$/.test(value) ? Number(value) : value;
  return typeof id === "number" && Number.isSafeInteger(id) && id >= 1 && id <= mostAppId ? id : null;
}

function nameOf(value: unknown, most: number): string {
  return typeof value === "string" ? tidyText(value.slice(0, most * 4), most) : "";
}

export function steamUrl(settings: SteamSettings, path: string, query: Record<string, string>): string {
  return `https://${steamHost}${path}?${new URLSearchParams({ key: settings.key, ...query, format: "json" }).toString()}`;
}

export function summaryOf(body: unknown): SteamSummary {
  if (!isObject(body) || !isObject(body.response) || !Array.isArray(body.response.players)) throw new SourceFailed(steamWhys.oddSummary);
  const player = body.response.players[0];
  if (player === undefined) throw new SourceFailed(steamWhys.noPlayer);
  if (!isObject(player)) throw new SourceFailed(steamWhys.oddSummary);
  const state = whole(player.personastate, 100);
  const gameId = typeof player.gameid === "string" && /^\d{1,20}$/.test(player.gameid) ? player.gameid : null;
  return {
    presence: state === null ? "other" : presenceWords[state] ?? "other",
    public: player.communityvisibilitystate === 3,
    gameId,
    gameName: nameOf(player.gameextrainfo, steamCaps.name),
  };
}

export function recentOf(body: unknown, at: number): SteamRecent {
  if (!isObject(body) || !isObject(body.response)) throw new SourceFailed(steamWhys.oddRecent);
  const list = body.response.games === undefined ? [] : body.response.games;
  if (!Array.isArray(list)) throw new SourceFailed(steamWhys.oddRecent);
  const games = list.slice(0, 1000).flatMap((one): SteamGame[] => {
    if (!isObject(one)) return [];
    const appid = appIdOf(one.appid);
    const twoWeeks = one.playtime_2weeks === undefined ? 0 : whole(one.playtime_2weeks, mostMinutes);
    const forever = one.playtime_forever === undefined ? 0 : whole(one.playtime_forever, mostMinutes);
    if (appid === null || twoWeeks === null || forever === null) return [];
    return [{ appid, name: nameOf(one.name, steamCaps.name), minutes2Weeks: twoWeeks, minutesForever: Math.max(forever, twoWeeks) }];
  });
  games.sort((a, b) => b.minutes2Weeks - a.minutes2Weeks || a.appid - b.appid);
  const kept = games.slice(0, steamCaps.games);
  const total = whole(body.response.total_count, 100_000);
  return { totalCount: Math.max(total ?? 0, games.length), minutes2Weeks: Math.min(games.reduce((sum, game) => sum + game.minutes2Weeks, 0), mostMinutes), games: kept, at: new Date(at).toISOString() };
}

export function achievementsOf(body: unknown, appid: number, fallback: string, at: number): SteamGameAchievements | null {
  if (!isObject(body) || !isObject(body.playerstats) || body.playerstats.success === false || !Array.isArray(body.playerstats.achievements)) return null;
  const all = body.playerstats.achievements.slice(0, steamCaps.achievements).flatMap((one): { achieved: boolean; achievement: SteamAchievement }[] => {
    if (!isObject(one) || typeof one.apiname !== "string" || !apinamePattern.test(one.apiname) || (one.achieved !== 0 && one.achieved !== 1)) return [];
    const seconds = whole(one.unlocktime, 99_999_999_999);
    const name = nameOf(one.name, steamCaps.achievementName);
    return [{ achieved: one.achieved === 1, achievement: { apiname: one.apiname, name: name === "" ? tidyText(one.apiname, steamCaps.achievementName) : name, unlockedAt: one.achieved === 1 && seconds !== null && seconds > 0 ? new Date(seconds * 1000).toISOString() : null } }];
  });
  if (all.length === 0) return null;
  const unlocked = all.filter((one) => one.achieved).map((one) => one.achievement);
  const latest = [...unlocked].sort((a, b) => (b.unlockedAt ?? "").localeCompare(a.unlockedAt ?? "") || (a.apiname < b.apiname ? -1 : a.apiname > b.apiname ? 1 : 0)).slice(0, steamCaps.latest);
  const name = nameOf(body.playerstats.gameName, steamCaps.name);
  return { appid, name: name === "" ? fallback : name, unlocked: unlocked.length, total: all.length, latest, at: new Date(at).toISOString() };
}

export function playingOf(summary: SteamSummary, prior: SteamPlaying | null, recent: SteamRecent | null, at: number): SteamPlaying | null {
  if (summary.gameId === null && summary.gameName === "") return null;
  const appid = appIdOf(summary.gameId);
  const name = summary.gameName !== "" ? summary.gameName : recent?.games.find((game) => game.appid === appid)?.name ?? "";
  const same = prior !== null && (appid !== null ? prior.appid === appid : prior.appid === null && prior.name === name);
  return { appid, name, since: same ? prior.since : new Date(at).toISOString() };
}

export function newAchievements(before: SteamRead, after: SteamRead): SteamNewAchievement[] {
  const since = before.recent?.at ?? null;
  if (since === null) return [];
  return after.achievements.flatMap((game) => {
    const prior = before.achievements.find((one) => one.appid === game.appid);
    const seen = new Set(prior?.latest.map((one) => one.apiname) ?? []);
    const from = prior === undefined ? since : prior.latest[0]?.unlockedAt ?? prior.at;
    return game.latest
      .filter((one) => one.unlockedAt !== null && !seen.has(one.apiname) && one.unlockedAt >= from)
      .map((achievement) => ({ appid: game.appid, game: game.name, achievement }));
  });
}

export function createSteam(settings: SteamSettings, options: SteamOptions = {}): Steam {
  const now = options.now ?? (() => Date.now());
  const everyMs = options.everyMs ?? steamEveryMs;
  const recentEveryMs = options.recentEveryMs ?? steamRecentEveryMs;
  const ask: Ask = { fetcher: options.fetcher };
  let current: SteamRead = nothingYet;
  let recentAt: number | null = null;
  let pausedUntil: number | null = null;
  let inFlight: Promise<SteamRead> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const checkedAt = new Map<number, number>();
  const noStats = new Set<number>();
  const privateGames = new Set<number>();
  const failed = new Set<number>();
  let failedWhy: string | null = null;
  let stopped: SteamPlaying | null = null;

  const get = async (path: string, query: Record<string, string>, round: { calls: number }): Promise<unknown> => {
    if (pausedUntil !== null && now() < pausedUntil) throw new SourceFailed(steamWhys.waiting);
    round.calls++;
    try {
      return await askJson(steamUrl(settings, path, query), { method: "GET", headers: { accept: "application/json" } }, "Steam", steamRefused, ask);
    } catch (error) {
      if (error instanceof SourceFailed && error.status === 429) pausedUntil = now() + steamPauseMs;
      if (error instanceof SourceFailed) throw error;
      throw new SourceFailed(steamWhys.unknown);
    }
  };

  const readOnce = async (all: boolean): Promise<SteamRead> => {
    const started = now();
    const round = { calls: 0 };
    let why: string | null = null;
    let steamNow = current.now;
    let recent = current.recent;
    const games = new Map(current.achievements.map((game) => [game.appid, game]));
    try {
      const summary = summaryOf(await get(steamPaths.summary, { steamids: settings.id }, round));
      const before = current.now?.playing ?? null;
      const playing = playingOf(summary, before, recent, now());
      if (before !== null && playing?.appid !== before.appid) stopped = before;
      steamNow = { presence: summary.presence, public: summary.public, playing, at: new Date(now()).toISOString() };
      if (all || recentAt === null || now() - recentAt >= recentEveryMs || now() < recentAt) {
        recent = recentOf(await get(steamPaths.recent, { steamid: settings.id, count: "0" }, round), now());
        recentAt = now();
        all = true;
      }
      if (!summary.public && (recent === null || recent.games.length === 0)) why = steamWhys.private;
      const wanted: { appid: number; name: string }[] = [];
      if (all) for (const game of (recent?.games ?? []).filter((one) => one.minutes2Weeks > 0).slice(0, steamCaps.achievementGames)) wanted.push(game);
      for (const game of [playing, stopped]) {
        if (game === null || game.appid === null || wanted.some((one) => one.appid === game.appid)) continue;
        const last = checkedAt.get(game.appid);
        if (game === stopped || last === undefined || now() - last >= steamPlayingAchievementsMs || now() < last) wanted.push({ appid: game.appid, name: game.name });
      }
      for (const game of wanted) {
        try {
          const read = achievementsOf(await get(steamPaths.achievements, { steamid: settings.id, appid: String(game.appid), l: "english" }, round), game.appid, game.name, now());
          checkedAt.set(game.appid, now());
          privateGames.delete(game.appid);
          failed.delete(game.appid);
          if (read === null) {
            noStats.add(game.appid);
            games.delete(game.appid);
          } else {
            noStats.delete(game.appid);
            games.set(game.appid, read);
          }
        } catch (error) {
          if (error instanceof SourceFailed && error.status === 400) {
            checkedAt.set(game.appid, now());
            privateGames.delete(game.appid);
            failed.delete(game.appid);
            noStats.add(game.appid);
            games.delete(game.appid);
          } else if (error instanceof SourceFailed && error.status === 403) {
            checkedAt.set(game.appid, now());
            failed.delete(game.appid);
            privateGames.add(game.appid);
          } else {
            privateGames.delete(game.appid);
            failed.add(game.appid);
            failedWhy = steamWhyOf(error);
            if (error instanceof SourceFailed && error.message === steamWhys.waiting) break;
          }
        }
      }
      if (all || stopped === null || stopped.appid === null || (checkedAt.get(stopped.appid) ?? 0) >= started) stopped = null;
    } catch (error) {
      why = steamWhyOf(error);
    }
    const lately = [...checkedAt].filter(([, at]) => recentAt !== null && at >= recentAt).map(([appid]) => appid);
    const keep = new Set([...lately, ...(recent?.games ?? []).map((game) => game.appid), ...(typeof steamNow?.playing?.appid === "number" ? [steamNow.playing.appid] : [])]);
    for (const appid of [...games.keys()]) if (!keep.has(appid)) games.delete(appid);
    for (const appid of [...checkedAt.keys()]) if (!keep.has(appid)) checkedAt.delete(appid);
    for (const set of [noStats, privateGames, failed]) for (const appid of [...set]) if (!keep.has(appid)) set.delete(appid);
    const order = new Map((recent?.games ?? []).map((game, at) => [game.appid, at]));
    const achievements = [...games.values()].sort((a, b) => (order.get(a.appid) ?? -1) - (order.get(b.appid) ?? -1) || a.appid - b.appid).slice(0, steamCaps.achievementGames + Math.max(1, lately.filter((appid) => !order.has(appid)).length));
    current = { source: why === null ? { state: "ok", why: null } : { state: "failed", why }, now: steamNow, recent, achievements, noStats: noStats.size, privateGames: privateGames.size, failedGames: failed.size, achievementsWhy: achievementsWhyOf(noStats.size, privateGames.size, failed.size, failedWhy) };
    try {
      options.log?.({ calls: round.calls, games: recent?.games.length ?? 0, achievementGames: achievements.length, noStats: noStats.size, privateGames: privateGames.size, failedGames: failed.size, playing: steamNow === null || steamNow.playing === null ? 0 : 1, ms: Math.max(0, now() - started), state: current.source.state });
    } catch {
      return current;
    }
    return current;
  };

  const begin = (all: boolean): Promise<SteamRead> => {
    if (inFlight !== null) return inFlight;
    inFlight = readOnce(all).finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  return {
    read: () => current,
    refresh: () => begin(true),
    start() {
      if (timer !== null) return;
      void begin(true);
      timer = setInterval(() => void begin(false), everyMs);
      timer.unref?.();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
