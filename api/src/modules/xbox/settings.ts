export type { XboxSettings } from "./types.js";

export const xboxEveryMs = 5 * 60_000;
export const xboxHistoryEveryMs = 30 * 60_000;
export const xboxPerHour = 120;
export const openXblLimitPerHour = 150;

export function validXboxKey(text: string): boolean {
  return text.length >= 16 && text.length <= 200 && /^[\x21-\x7e]+$/.test(text);
}
