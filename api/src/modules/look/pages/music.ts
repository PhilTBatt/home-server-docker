import type { LookReader } from "../types.js";

export type MusicParts = { made?: never };

export function musicLook(_parts: MusicParts): LookReader | undefined {
  return undefined;
}
