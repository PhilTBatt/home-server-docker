import type { LookReader } from "../types.js";

export type GamesParts = { made?: never };

export function gamesLook(_parts: GamesParts): LookReader | undefined {
  return undefined;
}
