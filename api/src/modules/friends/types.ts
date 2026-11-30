import type { SteamSettings } from "../steam/types.js";
import type { Xbox } from "../xbox/types.js";
import type { GameNow } from "../games/now.js";

export type FriendsPlatform = "steam" | "xbox";
export type FriendState = "online" | "away" | "busy";
export type FriendOnline = { platform: FriendsPlatform; name: string; state: FriendState; game: string | null; sameGame: boolean };
export type FriendsAccount = { platform: FriendsPlatform; state: "ok" | "failed"; why: string | null; online: number; friends: number; checked: number };
export type FriendsRead = { at: string | null; accounts: FriendsAccount[]; online: FriendOnline[]; more: number };
export type FriendsFacts = Record<string, number | string>;
export type FriendsOptions = { steam?: SteamSettings; xbox?: Pick<Xbox, "get" | "budget">; mine?: () => GameNow | null; fetcher?: typeof fetch; now?: () => number; keepMs?: number; log?: (facts: FriendsFacts) => void };
export type Friends = { read(): FriendsRead; fresh(): Promise<FriendsRead> };

export const friendsCaps = { online: 30, name: 40, game: 80, steamChecked: 100, xboxPeople: 1000 } as const;
