import type { LeaveSettings } from "../trains/leave-settings.js";
import { readStop, type TimetableSettings } from "../trams/settings.js";
import { mostPlaces } from "../trams/places.js";

export type LeavePlace = { name: string; stop: string; walk: number };

export type LeavePlanSettings = { places: LeavePlace[] };

export const mostPlaceNameChars = 30;
export const mostEndWalkMinutes = 30;

const placeHelp = `LEAVE_PLACES (up to ${mostPlaces} places, each a name you'll say, = and its tram stop as TfGM writes it, optionally + the minutes' walk from the stop, with commas between, like Work=Example Quay+4,Gym=Far End; names of up to ${mostPlaceNameChars} letters, digits, spaces, ' and -, each once)`;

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

export function readLeavePlan(env: Record<string, string | undefined>, base: { leave: LeaveSettings | undefined | null; journeys: boolean; timetable: TimetableSettings | null }): { settings: LeavePlanSettings | null; missing: string[]; notOnOrOff: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notOnOrOff: string[] = [];
  const notAllowed: string[] = [];
  const switchText = env.LEAVE_PLANNER ?? "";
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notOnOrOff.push("LEAVE_PLANNER");
  if (switchText !== "on") return { settings: null, missing, notOnOrOff, notAllowed };
  if (base.leave?.nudge !== true) notAllowed.push("LEAVE_PLANNER (on needs TRAIN_ALERTS=on, with LEAVE_TRAIN and LEAVE_WALK_MINUTES set, since it sets the leave-now nudge)");
  if (!base.journeys) notAllowed.push("LEAVE_PLANNER (on needs TRAIN_JOURNEYS=on too, with TRAIN_EXPLORER=on)");
  if (base.timetable === null || base.timetable.out === null) notAllowed.push("LEAVE_PLANNER (on needs TRAM_TIMETABLE=on with TRAMS_FROM and TRAMS_TO set too, since the tram leg starts at TRAMS_FROM)");
  const placesText = env.LEAVE_PLACES ?? "";
  if (placesText === "") missing.push("LEAVE_PLACES");
  const places = placesText === "" ? null : readPlaces(placesText);
  if (placesText !== "" && places === null) notAllowed.push(placeHelp);
  const from = base.timetable?.out?.from.toLowerCase();
  if (places !== null && from !== undefined && places.some((place) => place.stop.toLowerCase() === from)) notAllowed.push("LEAVE_PLACES (each place's tram stop must be a different stop from TRAMS_FROM)");
  if (places === null || missing.length > 0 || notAllowed.length > 0) return { settings: null, missing, notOnOrOff, notAllowed };
  return { settings: { places }, missing, notOnOrOff, notAllowed };
}
