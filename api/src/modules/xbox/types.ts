import type { SourceState } from "../beszel/types.js";

export type { SourceState };
export type XboxSettings = { on: boolean; key: string; base?: "https://xbl.io/api/v2" | "https://api.xbl.io/v2" };

export type XboxOnline = "online" | "away" | "offline";
export type XboxPlaying = { id: string; name: string; since: string | null; detail: string | null };
export type XboxTitle = { id: string; name: string; lastPlayedAt: string | null; achievements: { unlocked: number; total: number } | null; gamerscore: { earned: number; total: number } | null };
export type XboxAchievement = { gameId: string; game: string; id: string; name: string; unlockedAt: string; gamerscore: number | null };
export type XboxBudgetView = { perHour: number; usedLastHour: number };
export type XboxRead = { platform: "xbox"; source: SourceState; at: string | null; online: XboxOnline | null; playing: XboxPlaying | null; recent: XboxTitle[]; achievements: XboxAchievement[]; budget: XboxBudgetView };

export type XboxBudget = { perHour: number; take(): boolean; used(): number; left(): number; load(): Promise<void> };
export type Xbox = { read(): XboxRead; refresh(): Promise<XboxRead>; get(path: string): Promise<unknown>; budget: XboxBudget; start(): void; stop(): void };

export const xboxCaps = { recent: 10, achievementsShown: 20, achievementsPerGame: 10, name: 80, detail: 80, id: 40 } as const;
