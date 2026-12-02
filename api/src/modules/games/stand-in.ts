import type { SteamRead } from "../steam/types.js";
import type { XboxRead } from "../xbox/types.js";

export function steamOf(playing: { appid: number | null; name: string; since: string } | null, achievements: SteamRead["achievements"] = [], games: { appid: number; name: string; minutes2Weeks: number }[] = []): SteamRead {
  return {
    source: { state: "ok", why: null },
    now: { presence: playing === null ? "online" : "play", public: true, playing, at: "2026-11-29T20:00:00.000Z" },
    recent: { totalCount: games.length, minutes2Weeks: games.reduce((sum, game) => sum + game.minutes2Weeks, 0), games: games.map((game) => ({ ...game, minutesForever: game.minutes2Weeks * 10 })), at: "2026-11-29T20:00:00.000Z" },
    achievements,
    noStats: 0,
    privateGames: 0,
    failedGames: 0,
    achievementsWhy: null,
  };
}

export function xboxOf(playing: { id: string; name: string; since: string | null } | null, achievements: XboxRead["achievements"] = []): XboxRead {
  return { platform: "xbox", source: { state: "ok", why: null }, at: "2026-11-29T20:00:00.000Z", online: "online", playing: playing === null ? null : { ...playing, detail: "Lap 2" }, recent: [], achievements, budget: { perHour: 120, usedLastHour: 4 } };
}
