import { unseenCharacters } from "../../unseen.js";
import type { SteamRead } from "../steam/types.js";
import type { XboxRead } from "../xbox/types.js";

export const gamePlatforms = ["steam", "xbox", "console"] as const;
export type GamePlatform = (typeof gamePlatforms)[number];
export type GameNow = { platform: GamePlatform; id: string; name: string; since: string | null };
export type GameAchievement = { platform: "steam" | "xbox"; key: string; gameId: string; game: string; name: string; unlockedAt: string };
export type ConsoleOn = { name: string; since: string | null };
export type GameReaders = { steam?: () => SteamRead; xbox?: () => XboxRead; console?: () => ConsoleOn | null; now?: () => number };

export const gameNameChars = 80;
export const playingFreshMs = 15 * 60_000;

function tidy(text: string): string {
  const flat = text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const points = [...flat];
  return points.length > gameNameChars ? `${points.slice(0, gameNameChars - 1).join("").trimEnd()}\u2026` : flat;
}

function instant(text: string | null | undefined): string | null {
  if (typeof text !== "string") return null;
  const at = Date.parse(text);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

function heardLately(readers: GameReaders, at: string | null | undefined): boolean {
  return readers.now === undefined || typeof at !== "string" || readers.now() - Date.parse(at) <= playingFreshMs;
}

function safely<Value>(read: (() => Value) | undefined): Value | null {
  if (read === undefined) return null;
  try {
    return read();
  } catch {
    return null;
  }
}

export function steamPlaying(read: SteamRead | null): GameNow | null {
  const playing = read?.now?.playing ?? null;
  if (playing === null) return null;
  const name = tidy(playing.name);
  if (name === "" && playing.appid === null) return null;
  return { platform: "steam", id: playing.appid === null ? `name:${name.toLowerCase()}` : String(playing.appid), name: name === "" ? "A Steam game" : name, since: instant(playing.since) };
}

export function xboxPlaying(read: XboxRead | null): GameNow | null {
  const playing = read?.playing ?? null;
  if (playing === null || playing.id === "") return null;
  const name = tidy(playing.name);
  return { platform: "xbox", id: playing.id, name: name === "" ? "An Xbox game" : name, since: instant(playing.since) };
}

export function consolePlaying(on: ConsoleOn | null): GameNow | null {
  if (on === null) return null;
  const name = tidy(on.name);
  return { platform: "console", id: "console", name: name === "" ? "Xbox on" : name, since: instant(on.since) };
}

export function playingNow(readers: GameReaders): GameNow[] {
  const steam = safely(readers.steam);
  const xbox = safely(readers.xbox);
  const games = [heardLately(readers, steam?.now?.at) ? steamPlaying(steam) : null, heardLately(readers, xbox?.at) ? xboxPlaying(xbox) : null].filter((game): game is GameNow => game !== null);
  if (games.some((game) => game.platform === "xbox")) return games;
  const console = consolePlaying(safely(readers.console));
  return console === null ? games : [...games, console];
}

export function gameNow(readers: GameReaders): GameNow | null {
  const games = playingNow(readers);
  const real = games.filter((game) => game.platform !== "console");
  const pick = real.length > 0 ? real : games;
  return [...pick].sort((a, b) => (b.since ?? "").localeCompare(a.since ?? ""))[0] ?? null;
}

export function achievementsNow(readers: GameReaders): GameAchievement[] {
  const steam = safely(readers.steam);
  const xbox = safely(readers.xbox);
  const fromSteam = (steam?.achievements ?? []).flatMap((game) =>
    game.latest.flatMap((one): GameAchievement[] => {
      const unlockedAt = instant(one.unlockedAt);
      return unlockedAt === null ? [] : [{ platform: "steam", key: `steam:${game.appid}:${one.apiname}`, gameId: String(game.appid), game: tidy(game.name), name: tidy(one.name), unlockedAt }];
    }),
  );
  const fromXbox = (xbox?.achievements ?? []).flatMap((one): GameAchievement[] => {
    const unlockedAt = instant(one.unlockedAt);
    return unlockedAt === null ? [] : [{ platform: "xbox", key: `xbox:${one.gameId}:${one.id}`, gameId: one.gameId, game: tidy(one.game), name: tidy(one.name), unlockedAt }];
  });
  return [...fromSteam, ...fromXbox].sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function freshAchievements(seen: ReadonlySet<string>, now: readonly GameAchievement[], from: string): GameAchievement[] {
  return now.filter((one) => !seen.has(one.key) && one.unlockedAt >= from);
}

export function steamTwoWeeks(read: SteamRead | null): { id: string; name: string; minutes: number }[] {
  return (read?.recent?.games ?? []).map((game) => ({ id: String(game.appid), name: tidy(game.name), minutes: game.minutes2Weeks }));
}

export function readersOf(parts: { steam?: { read(): SteamRead }; xbox?: { read(): XboxRead }; console?: () => ConsoleOn | null; now?: () => number }): GameReaders {
  return {
    ...(parts.now === undefined ? {} : { now: parts.now }),
    ...(parts.steam === undefined ? {} : { steam: () => (parts.steam as { read(): SteamRead }).read() }),
    ...(parts.xbox === undefined ? {} : { xbox: () => (parts.xbox as { read(): XboxRead }).read() }),
    ...(parts.console === undefined ? {} : { console: parts.console }),
  };
}
