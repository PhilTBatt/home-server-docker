import type { LookReader } from "../types.js";

export type SettingsParts = { made?: never };

export function settingsLook(_parts: SettingsParts): LookReader | undefined {
  return undefined;
}
