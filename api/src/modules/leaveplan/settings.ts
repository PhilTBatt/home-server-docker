import type { LeaveSettings } from "../trains/leave-settings.js";
import { readStop, type TimetableSettings } from "../trams/settings.js";
import { mostPlaces } from "../trams/places.js";

export type LeavePlace = { name: string; stop: string; walk: number };

export type LeavePlanSettings = { places: LeavePlace[] };

export const mostPlaceNameChars = 30;
export const mostEndWalkMinutes = 30;

export function readPlaceName(value: string): string | null {
  const plain = value.trim().replace(/\s+/g, " ");
  return plain.length >= 2 && plain.length <= mostPlaceNameChars && /^[A-Za-z0-9][A-Za-z0-9 '-]*$/.test(plain) ? plain : null;
}

export function readPlaces(value: string): LeavePlace[] | null {
  const parts = value.split(",");
  if (parts.length === 0 || parts.length > mostPlaces) return null;
  const places: LeavePlace[] = [];
  for (const part of parts) {
    const match = /^([^=+]*)(?:=([^=+]*))?(?:\+(\d{1,2}))?$/.exec(part.trim());
    if (match === null) return null;
    const name = readPlaceName(match[1]);
    const stop = readStop(match[2] ?? match[1]);
    const walk = match[3] === undefined ? 0 : Number(match[3]);
    if (name === null || stop === null || walk > mostEndWalkMinutes) return null;
    places.push({ name, stop, walk });
  }
  return new Set(places.map((place) => place.name.toLowerCase())).size === places.length ? places : null;
}

export function readLeavePlan(env: Record<string, string | undefined>, base: { leave: LeaveSettings | undefined | null; journeys: boolean; timetable: TimetableSettings | null }): { settings: LeavePlanSettings | null; unread: string[] } {
  const placesText = env.LEAVE_PLACES ?? "";
  if (placesText === "") return { settings: null, unread: [] };
  const places = readPlaces(placesText);
  const from = base.timetable?.out?.from.toLowerCase();
  if (places === null || places.some((place) => place.stop.toLowerCase() === from)) return { settings: null, unread: ["LEAVE_PLACES"] };
  return { settings: base.leave?.nudge === true && base.journeys && from !== undefined ? { places } : null, unread: [] };
}
