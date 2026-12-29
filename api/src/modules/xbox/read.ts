import { chmod, mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { isObject } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { askXbox, defaultXboxBase, listedPath, XboxAskFailed, xboxWhys } from "./ask.js";
import { createBudget } from "./budget.js";
import { xboxEveryMs, xboxHistoryEveryMs } from "./settings.js";
import { xboxCaps, type Xbox, type XboxAchievement, type XboxBudget, type XboxOnline, type XboxPlaying, type XboxRead, type XboxSettings, type XboxTitle } from "./types.js";

export type XboxFacts = Record<string, number | string>;
export type XboxOptions = { fetcher?: typeof fetch; now?: () => number; log?: (facts: XboxFacts) => void; everyMs?: number; historyEveryMs?: number; ms?: number; folder?: string | null; budget?: XboxBudget };

export const xboxFolder = "/data/xbox";
export const keptFile = "kept.json";
export const budgetFile = "budget.json";
export const keptMostBytes = 64 * 1024;
export const homeTitleId = "750323071";
export const achievementTitlesPerRound = 2;
export const achievementTitlesWatched = 3;
export const mostGamerscore = 1_000_000;
export const mostAchievements = 100_000;

function textOf(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = tidyText(value.slice(0, most * 8), most);
  return text === "" ? null : text;
}

function idOf(value: unknown): string | null {
  const text = typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? String(value) : value;
  return typeof text === "string" && /^\d{1,20}$/.test(text) ? text : null;
}

function timeOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const at = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(at) || at <= 0 ? null : new Date(at).toISOString();
}

function whole(value: unknown, most: number): number | null {
  const number = typeof value === "string" && /^\d{1,10}$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number) && number >= 0 && number <= most ? number : null;
}

export function readXuid(body: unknown): string {
  if (isObject(body)) {
    const direct = idOf(body.xuid);
    if (direct !== null) return direct;
    if (Array.isArray(body.profileUsers) && isObject(body.profileUsers[0])) {
      const id = idOf(body.profileUsers[0].id);
      if (id !== null) return id;
    }
  }
  throw new XboxAskFailed(xboxWhys.oddAccount);
}

export function readPresence(body: unknown, xuid: string): { online: XboxOnline | null; playing: Omit<XboxPlaying, "since"> | null } {
  const records = Array.isArray(body) ? body : isObject(body) && Array.isArray(body.people) ? body.people : [body];
  const record = records.find((one) => isObject(one) && idOf(one.xuid) === xuid) ?? (records.length === 1 ? records[0] : undefined);
  if (!isObject(record)) throw new XboxAskFailed(xboxWhys.oddReply);
  const state = typeof record.state === "string" ? record.state.toLowerCase() : "";
  const online: XboxOnline | null = state === "online" || state === "away" || state === "offline" ? state : null;
  let playing: Omit<XboxPlaying, "since"> | null = null;
  const devices = Array.isArray(record.devices) ? record.devices.slice(0, 10) : [];
  for (const device of devices) {
    if (playing !== null || !isObject(device) || !Array.isArray(device.titles)) continue;
    for (const title of device.titles.slice(0, 20)) {
      if (!isObject(title)) continue;
      const id = idOf(title.id);
      const name = textOf(title.name, xboxCaps.name);
      const placement = typeof title.placement === "string" ? title.placement.toLowerCase() : "";
      const active = typeof title.state !== "string" || title.state.toLowerCase() === "active";
      if (id === null || name === null || id === homeTitleId || placement !== "full" || !active) continue;
      playing = { id, name, detail: isObject(title.activity) ? textOf(title.activity.richPresence, xboxCaps.detail) : null };
      break;
    }
  }
  return { online, playing: online === "offline" ? null : playing };
}

export function readTitles(body: unknown): XboxTitle[] {
  if (!isObject(body) || !Array.isArray(body.titles)) throw new XboxAskFailed(xboxWhys.oddReply);
  const titles = body.titles.slice(0, 500).flatMap((entry): XboxTitle[] => {
    if (!isObject(entry)) return [];
    const id = idOf(entry.titleId);
    const name = textOf(entry.name, xboxCaps.name);
    if (id === null || name === null || id === homeTitleId) return [];
    if (typeof entry.type === "string" && entry.type.toLowerCase() !== "game") return [];
    const history = isObject(entry.titleHistory) ? entry.titleHistory : {};
    const got = isObject(entry.achievement) ? entry.achievement : null;
    const unlocked = got === null ? null : whole(got.currentAchievements, mostAchievements);
    const total = got === null ? null : whole(got.totalAchievements, mostAchievements);
    const earned = got === null ? null : whole(got.currentGamerscore, mostGamerscore);
    const most = got === null ? null : whole(got.totalGamerscore, mostGamerscore);
    return [{ id, name, lastPlayedAt: timeOf(history.lastTimePlayed), achievements: unlocked === null || total === null ? null : { unlocked, total: Math.max(total, unlocked) }, gamerscore: earned === null || most === null ? null : { earned, total: Math.max(most, earned) } }];
  });
  const at = (title: XboxTitle) => (title.lastPlayedAt === null ? -Infinity : Date.parse(title.lastPlayedAt));
  return titles.sort((a, b) => at(b) - at(a) || a.name.localeCompare(b.name)).slice(0, xboxCaps.recent);
}

export function readAchievements(body: unknown, game: { id: string; name: string }): XboxAchievement[] {
  if (!isObject(body) || !Array.isArray(body.achievements)) throw new XboxAskFailed(xboxWhys.oddReply);
  const got = body.achievements.slice(0, 2000).flatMap((entry): XboxAchievement[] => {
    if (!isObject(entry) || typeof entry.progressState !== "string" || entry.progressState.toLowerCase() !== "achieved") return [];
    const id = typeof entry.id === "string" && /^[\w.-]{1,40}$/.test(entry.id) ? entry.id : idOf(entry.id);
    const name = textOf(entry.name, xboxCaps.name);
    const unlockedAt = isObject(entry.progression) ? timeOf(entry.progression.timeUnlocked) : null;
    if (id === null || name === null || unlockedAt === null) return [];
    const reward = Array.isArray(entry.rewards) ? entry.rewards.find((one) => isObject(one) && one.type === "Gamerscore") : undefined;
    return [{ gameId: game.id, game: game.name, id, name, unlockedAt, gamerscore: isObject(reward) ? whole(reward.value, mostGamerscore) : null }];
  });
  return newestAchievements(got, xboxCaps.achievementsPerGame);
}

export function newestAchievements(list: XboxAchievement[], most: number): XboxAchievement[] {
  return [...list].sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt) || a.gameId.localeCompare(b.gameId) || a.id.localeCompare(b.id)).slice(0, most);
}

export type XboxKept = { xuid: string | null; pausedUntil: number | null };

export function readKept(value: unknown): XboxKept {
  if (!isObject(value)) return { xuid: null, pausedUntil: null };
  const paused = typeof value.pausedUntil === "number" && Number.isInteger(value.pausedUntil) && value.pausedUntil > 0 ? value.pausedUntil : null;
  return { xuid: idOf(value.xuid), pausedUntil: paused };
}

async function loadKept(file: string): Promise<XboxKept> {
  try {
    if ((await stat(file)).size > keptMostBytes) return readKept(null);
    return readKept(JSON.parse(await readFile(file, "utf8")));
  } catch {
    return readKept(null);
  }
}

export function createXbox(settings: XboxSettings, options: XboxOptions = {}): Xbox {
  const now = options.now ?? (() => Date.now());
  const everyMs = options.everyMs ?? xboxEveryMs;
  const historyEveryMs = options.historyEveryMs ?? xboxHistoryEveryMs;
  const folder = options.folder === undefined ? xboxFolder : options.folder;
  const budget = options.budget ?? createBudget({ now, file: folder === null ? undefined : join(folder, budgetFile) });
  const nothingYet = (): XboxRead => ({ platform: "xbox", source: { state: "failed", why: xboxWhys.notYet }, at: null, online: null, playing: null, recent: [], achievements: [], budget: { perHour: budget.perHour, usedLastHour: budget.used() } });
  let current: XboxRead = nothingYet();
  let good: XboxRead | null = null;
  let xuid: string | null = null;
  let pausedUntil: number | null = null;
  let historyAt: number | null = null;
  let historyDue = false;
  let recent: XboxTitle[] = [];
  let lastPlayingId: string | null = null;
  let since: string | null = null;
  const unlockedKnown = new Map<string, number>();
  const byGame = new Map<string, XboxAchievement[]>();
  const failedTitles = new Set<string>();
  let inFlight: Promise<XboxRead> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let loaded: Promise<void> | null = null;

  const keep = async () => {
    if (folder === null) return;
    try {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await chmod(folder, 0o700);
      await saveAtomically(join(folder, keptFile), `${JSON.stringify({ xuid, pausedUntil })}\n`);
    } catch {
      return;
    }
  };

  const load = () => {
    loaded ??= (async () => {
      await budget.load();
      if (folder === null) return;
      const kept = await loadKept(join(folder, keptFile));
      xuid ??= kept.xuid;
      if (kept.pausedUntil !== null && kept.pausedUntil > now()) pausedUntil = Math.max(pausedUntil ?? 0, kept.pausedUntil);
    })();
    return loaded;
  };

  const get = async (path: string): Promise<unknown> => {
    if (!listedPath(path, settings.base ?? defaultXboxBase)) throw new XboxAskFailed(xboxWhys.notListed);
    await load();
    const before = pausedUntil;
    try {
      return await askXbox(path, { key: settings.key, base: settings.base ?? defaultXboxBase, budget, fetcher: options.fetcher, ms: options.ms, now, pausedUntil: () => pausedUntil, pause: (until) => (pausedUntil = until) });
    } finally {
      if (pausedUntil !== before) await keep();
    }
  };

  const readOnce = async (): Promise<XboxRead> => {
    const started = now();
    const round = { calls: 0, failedParts: 0, games: 0 };
    const ask = (path: string) => {
      round.calls++;
      return get(path);
    };
    try {
      await load();
      if (xuid === null) {
        xuid = readXuid(await ask("/account"));
        await keep();
      }
      const presence = readPresence(await ask(`/${xuid}/presence`), xuid);
      const playingId = presence.playing?.id ?? null;
      if (playingId === null) since = null;
      else if (playingId !== lastPlayingId || since === null) since = new Date(now()).toISOString();
      if (playingId !== lastPlayingId) historyDue = true;
      lastPlayingId = playingId;
      if (historyAt === null || now() - historyAt >= historyEveryMs || now() < historyAt || historyDue) {
        try {
          recent = readTitles(await ask("/player/titleHistory"));
          historyAt = now();
          historyDue = false;
        } catch (error) {
          if (good === null) throw error;
          round.failedParts++;
        }
      }
      const watched = recent.slice(0, achievementTitlesWatched).filter((title) => title.achievements !== null && title.achievements.unlocked > 0 && unlockedKnown.get(title.id) !== title.achievements.unlocked).sort((a, b) => Number(failedTitles.has(a.id)) - Number(failedTitles.has(b.id)));
      for (const title of watched.slice(0, achievementTitlesPerRound)) {
        try {
          byGame.set(title.id, readAchievements(await ask(`/achievements/player/${xuid}/${title.id}`), title));
          unlockedKnown.set(title.id, title.achievements?.unlocked ?? 0);
          failedTitles.delete(title.id);
          round.games++;
        } catch {
          failedTitles.add(title.id);
          round.failedParts++;
          break;
        }
      }
      const shownIds = new Set(recent.map((title) => title.id));
      for (const id of [...byGame.keys()]) if (!shownIds.has(id)) byGame.delete(id);
      for (const id of [...unlockedKnown.keys()]) if (!shownIds.has(id)) unlockedKnown.delete(id);
      for (const id of [...failedTitles]) if (!shownIds.has(id)) failedTitles.delete(id);
      const playing: XboxPlaying | null = presence.playing === null ? null : { ...presence.playing, since };
      good = { platform: "xbox", source: { state: "ok", why: null }, at: new Date(now()).toISOString(), online: presence.online, playing, recent, achievements: newestAchievements([...byGame.values()].flat(), xboxCaps.achievementsShown), budget: { perHour: budget.perHour, usedLastHour: budget.used() } };
      current = good;
    } catch (error) {
      const why = error instanceof XboxAskFailed ? error.message : xboxWhys.unknown;
      const view = { perHour: budget.perHour, usedLastHour: budget.used() };
      current = good === null ? { ...nothingYet(), source: { state: "failed", why }, budget: view } : { ...good, source: { state: "failed", why }, budget: view };
    }
    try {
      options.log?.({ calls: round.calls, usedLastHour: budget.used(), recent: current.recent.length, achievements: current.achievements.length, games: round.games, failedParts: round.failedParts, playing: current.playing === null ? 0 : 1, ms: Math.max(0, now() - started), state: current.source.state });
    } catch {
      return current;
    }
    return current;
  };

  const refresh = (): Promise<XboxRead> => {
    if (inFlight !== null) return inFlight;
    inFlight = readOnce().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  return {
    read: () => current,
    refresh,
    get,
    budget,
    start() {
      if (timer !== null) return;
      void refresh();
      timer = setInterval(() => void refresh(), everyMs);
      timer.unref?.();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
