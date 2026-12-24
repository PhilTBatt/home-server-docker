import type { LookReader } from "../types.js";

export type LibraryParts = { made?: never };

export function libraryLook(_parts: LibraryParts): LookReader | undefined {
  return undefined;
}
