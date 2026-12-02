import type { SourceState } from "../beszel/types.js";

export type { SourceState };
export type SteamSettings = { on: boolean; key: string; id: string };

export type SteamPresence = "offline" | "online" | "busy" | "away" | "snooze" | "trade" | "play" | "other";
export type SteamPlaying = { appid: number | null; name: string; since: string };
export type SteamNow = { presence: SteamPresence; public: boolean; playing: SteamPlaying | null; at: string };
export type SteamGame = { appid: number; name: string; minutes2Weeks: number; minutesForever: number };
export type SteamRecent = { totalCount: number; minutes2Weeks: number; games: SteamGame[]; at: string };
export type SteamAchievement = { apiname: string; name: string; unlockedAt: string | null };
export type SteamGameAchievements = { appid: number; name: string; unlocked: number; total: number; latest: SteamAchievement[]; at: string };
export type SteamRead = { source: SourceState; now: SteamNow | null; recent: SteamRecent | null; achievements: SteamGameAchievements[]; noStats: number; privateGames: number; failedGames: number; achievementsWhy: string | null };
export type SteamNewAchievement = { appid: number; game: string; achievement: SteamAchievement };
export type Steam = { read(): SteamRead; refresh(): Promise<SteamRead>; start(): void; stop(): void };

export const steamCaps = { games: 20, achievementGames: 10, latest: 10, name: 80, achievementName: 80, apiname: 128, achievements: 10_000 } as const;
