import type { LookReader } from "../types.js";

export type ServerParts = { made?: never };

export function serverLook(_parts: ServerParts): LookReader | undefined {
  return undefined;
}
