import type { Mode } from "../modes/modes.js";
import type { GameNow, GamePlatform } from "../games/now.js";
import type { WallSpark } from "../achievements/watch.js";
import type { FriendsPlatform, FriendsRead, FriendState } from "../friends/types.js";

export type WallGame = { platform: GamePlatform; name: string; since: string | null };

export function gameCardOf(mode: Mode | null, game: (() => GameNow | null) | undefined): WallGame | null {
  if (mode !== "gaming" || game === undefined) return null;
  let now: GameNow | null;
  try {
    now = game();
  } catch {
    return null;
  }
  return now === null ? null : { platform: now.platform, name: now.name, since: now.since };
}

export const guestSparkName = "Achievement unlocked";

export function sparksOf(mode: Mode | null, sparks: (() => WallSpark[]) | undefined): WallSpark[] {
  if (sparks === undefined) return [];
  let all: WallSpark[];
  try {
    all = sparks();
  } catch {
    return [];
  }
  return mode === "guest" ? all.map((one) => ({ seq: one.seq, platform: one.platform, game: "", name: guestSparkName })) : all;
}

export const friendStarsMost = 6;

export type WallFriendStar = { platform: FriendsPlatform; name: string; state: FriendState; game: string | null; same: boolean };
export type WallFriends = { on: number; off: number; stars: WallFriendStar[] };

export function friendsCardOf(mode: Mode | null, read: FriendsRead | null): WallFriends | null {
  if (mode !== "gaming" || read === null) return null;
  const ok = read.accounts.filter((account) => account.state === "ok");
  if (read.at === null || ok.length === 0) return null;
  const on = read.online.length + read.more;
  const checked = ok.reduce((sum, account) => sum + account.checked, 0);
  return { on, off: Math.max(0, checked - on), stars: read.online.slice(0, friendStarsMost).map((one) => ({ platform: one.platform, name: one.name, state: one.state, game: one.game, same: one.sameGame })) };
}
