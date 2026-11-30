import { clockMinutes, dayNames } from "../trains/alerts.js";
import type { MotdSlot } from "./types.js";

export type { FootballSettings } from "./types.js";

export const defaultMotd = "sat 22:30,sun 22:30";
export const defaultUnlockMinutes = 90;
export const mostUnlockMinutes = 720;
export const mostMotdSlots = 7;

export function validFootballKey(text: string): boolean {
  return /^[A-Za-z0-9]{20,64}$/.test(text);
}

export function readFootballTeam(text: string): number | null {
  if (!/^[1-9]\d{0,6}$/.test(text)) return null;
  return Number(text);
}

export function readMotd(text: string): MotdSlot[] | null {
  const parts = text.split(",");
  if (parts.length === 0 || parts.length > mostMotdSlots) return null;
  const slots: MotdSlot[] = [];
  for (const part of parts) {
    const match = /^(mon|tue|wed|thu|fri|sat|sun) (\d\d:\d\d)$/.exec(part.trim());
    if (match === null) return null;
    const day = dayNames.find((one) => one === match[1]);
    const minutes = clockMinutes(match[2]);
    if (day === undefined || minutes === null) return null;
    if (slots.some((one) => one.day === day && one.minutes === minutes)) return null;
    slots.push({ day, minutes });
  }
  return slots;
}

export function readUnlockMinutes(text: string): number | null {
  if (!/^\d{1,3}$/.test(text)) return null;
  const minutes = Number(text);
  return minutes <= mostUnlockMinutes ? minutes : null;
}
