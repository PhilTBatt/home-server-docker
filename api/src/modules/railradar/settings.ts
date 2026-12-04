import type { RttSettings } from "../rtt/settings.js";
import { readRailStations, type Box, type RailStationsSettings } from "../railstations/settings.js";

export type RailRadarSettings = { box: Box; stations: string[]; everyMinutes: number };

export const mostRadarStations = 6;
export const defaultEveryMinutes = 10;
export const fewestEveryMinutes = 5;
export const mostEveryMinutes = 30;
export const mostReadsAnHour = 36;

export function readsAnHour(stations: number, everyMinutes: number): number {
  return Math.ceil((stations * 60) / everyMinutes);
}

export function readRadarStations(value: string): string[] | null {
  const codes = value.split(",").map((one) => one.trim());
  if (codes.length === 0 || codes.length > mostRadarStations || codes.some((one) => !/^[A-Z]{3}$/.test(one))) return null;
  return new Set(codes).size === codes.length ? codes : null;
}

export function readRail(env: Record<string, string | undefined>, rtt: RttSettings | null): { stations: RailStationsSettings | null; radar: RailRadarSettings | null; missing: string[]; notAllowed: string[] } {
  const stationsRead = readRailStations(env);
  const missing = [...stationsRead.missing];
  const notAllowed = [...stationsRead.notAllowed];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("RAIL_RADAR");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notAllowed.push("RAIL_RADAR (off or on)");
  const done = (radar: RailRadarSettings | null) => ({ stations: stationsRead.settings, radar, missing, notAllowed });
  if (switchText !== "on") return done(null);
  if (rtt === null && value("TRAIN_EXPLORER") !== "on") notAllowed.push("RAIL_RADAR (on needs TRAIN_EXPLORER=on too, since it reads Realtime Trains through the train explorer)");
  if (rtt !== null && !rtt.standIn && stationsRead.settings === null && value("RAIL_STATIONS") !== "on") notAllowed.push("RAIL_RADAR (on needs RAIL_STATIONS=on too, for where the stations are, unless TRAIN_EXPLORER_STANDIN=on)");
  if (value("RAIL_RADAR_BOX") === "" && !missing.some((one) => one.startsWith("RAIL_RADAR_BOX"))) missing.push("RAIL_RADAR_BOX (the area the rail radar shows)");
  const codesText = value("RAIL_RADAR_STATIONS");
  const stations = codesText === "" ? null : readRadarStations(codesText);
  if (codesText === "") missing.push(`RAIL_RADAR_STATIONS (up to ${mostRadarStations} stations' three-letter codes whose trains the radar follows)`);
  else if (stations === null) notAllowed.push(`RAIL_RADAR_STATIONS (1 to ${mostRadarStations} different three-letter station codes in capitals, with commas between, like XAA,XBB)`);
  const everyText = value("RAIL_RADAR_EVERY_MINUTES");
  const everyMinutes = everyText === "" ? defaultEveryMinutes : /^\d{1,2}$/.test(everyText) && Number(everyText) >= fewestEveryMinutes && Number(everyText) <= mostEveryMinutes ? Number(everyText) : null;
  if (everyMinutes === null) notAllowed.push(`RAIL_RADAR_EVERY_MINUTES (how often the radar asks again while it's read, a whole number of minutes from ${fewestEveryMinutes} to ${mostEveryMinutes}, like ${defaultEveryMinutes})`);
  if (stations !== null && everyMinutes !== null && readsAnHour(stations.length, everyMinutes) > mostReadsAnHour) notAllowed.push(`RAIL_RADAR_STATIONS (${stations.length} stations every ${everyMinutes} minutes is ${readsAnHour(stations.length, everyMinutes)} reads an hour; keep it to ${mostReadsAnHour}, under half the hub's 80, with fewer stations or a longer RAIL_RADAR_EVERY_MINUTES)`);
  if (missing.length > 0 || notAllowed.length > 0 || rtt === null || stationsRead.box === null || stations === null || everyMinutes === null) return done(null);
  return done({ box: stationsRead.box, stations, everyMinutes });
}
