import type { Mode } from "../modes/modes.js";
import type { GameNow, GamePlatform } from "../games/now.js";
import type { WallSpark } from "../achievements/watch.js";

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
