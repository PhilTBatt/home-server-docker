import type { Mode } from "../modes/modes.js";
import type { GameNow, GamePlatform } from "../games/now.js";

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
