import type { LookReader } from "../types.js";

export type SecurityParts = { made?: never };

export function securityLook(_parts: SecurityParts): LookReader | undefined {
  return undefined;
}
