import type { HomeReader } from "../look.js";

export type HomeParts = { made?: never };

export function homeLook(_parts: HomeParts): HomeReader | undefined {
  return undefined;
}
