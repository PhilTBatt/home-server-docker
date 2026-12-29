import type { RttSettings } from "../rtt/settings.js";
import type { RailStationsSettings } from "../railstations/settings.js";
import { placeId } from "../location/places.js";

export const reachFroms = ["home", "work"] as const;
export type ReachFrom = (typeof reachFroms)[number];
export type ReachSettings = { time: string; from: ReachFrom; work: string | null; standIn: boolean };

export const defaultReachTime = "08:00";
export const homePlace = "home";

export function readReach(env: Record<string, string | undefined>, rtt: RttSettings | null, stations: RailStationsSettings | null): { settings: ReachSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("REACH_MAP");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notAllowed.push("REACH_MAP (off or on)");
  const timeText = value("REACH_TIME");
  const time = timeText === "" ? defaultReachTime : /^([01]\d|2[0-3]):[0-5]\d$/.test(timeText) ? timeText : null;
  if (time === null) notAllowed.push(`REACH_TIME (the time the map leaves at, HH:MM in 24 hours, like ${defaultReachTime})`);
  const fromText = value("REACH_FROM");
  const from = fromText === "" ? "home" : (reachFroms as readonly string[]).includes(fromText) ? (fromText as ReachFrom) : null;
  if (from === null) notAllowed.push("REACH_FROM (home or work: where the map starts unless asked otherwise)");
  const workText = value("REACH_WORK_PLACE");
  const work = workText === "" ? null : placeId.test(workText) && workText !== homePlace ? workText : undefined;
  if (work === undefined) notAllowed.push("REACH_WORK_PLACE (the id of your work place in api/data/location/places.json: small letters, digits and dashes, not home)");
  const done = (settings: ReachSettings | null) => ({ settings, missing, notAllowed });
  if (switchText !== "on") return done(null);
  if (value("TRAIN_EXPLORER") !== "on") notAllowed.push("REACH_MAP (on needs TRAIN_EXPLORER=on too, since it uses the journey search)");
  const standIn = rtt?.standIn === true;
  if (!standIn && value("LOCATION") !== "on") notAllowed.push("REACH_MAP (on needs LOCATION=on too, for where home and work are, unless TRAIN_EXPLORER_STANDIN=on)");
  if (rtt !== null && !standIn && stations === null) notAllowed.push("REACH_MAP (on needs RAIL_RADAR_BOX set too, for where the stations are, unless TRAIN_EXPLORER_STANDIN=on)");
  if (from === "work" && work === null) missing.push("REACH_WORK_PLACE (REACH_FROM=work needs the id of your work place in api/data/location/places.json)");
  if (missing.length > 0 || notAllowed.length > 0 || rtt === null || rtt.journeys !== true || time === null || from === null || work === undefined) return done(null);
  return done({ time, from, work, standIn });
}
