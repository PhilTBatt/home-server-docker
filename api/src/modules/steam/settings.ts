export type { SteamSettings } from "./types.js";

export function validSteamKey(text: string): boolean {
  return /^[0-9A-Fa-f]{32}$/.test(text);
}

export function validSteamId(text: string): boolean {
  return /^7656119\d{10}$/.test(text);
}
