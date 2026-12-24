import type { ColourName } from "./palette.js";

export type LightState = { on: boolean; brightness: number; warmth: number | null; colour: string | null };
export type LightChange = { on?: boolean; brightness?: number; warmth?: number; colour?: ColourName };
export type LightKind = "bulb" | "strip" | "lamp";
export type LightRole = "ceiling" | "lamp" | "strip";
export type LightAdapter = {
  kind: LightKind;
  read(): Promise<LightState | null>;
  set(change: LightChange): Promise<boolean>;
};
export type RoomLight = { id: string; name: string; role: LightRole; adapter: LightAdapter; there?: () => boolean };

export const leastBrightness = 1;
export const mostBrightness = 100;

export function emptyChange(change: LightChange): boolean {
  return change.on === undefined && change.brightness === undefined && change.warmth === undefined && change.colour === undefined;
}

export function turnsOn(change: LightChange): boolean | undefined {
  if (change.on !== undefined) return change.on;
  return change.brightness !== undefined || change.warmth !== undefined || change.colour !== undefined ? true : undefined;
}
