import type { RttSettings } from "../rtt/settings.js";
import { boxLimits, narrowestBox, type Box, type RailStationsSettings } from "../railstations/settings.js";

export type TrainLinesSettings = { diagram: boolean; map: boolean; routeBox: Box | null };

export const widestRouteBox = { lon: 6, lat: 4.5 } as const;
export const mostRouteStations = 1200;

const degreesPattern = /^-?\d{1,3}(\.\d{1,6})?$/;

export function readRouteBox(value: string): Box | null {
  const parts = value.split(",").map((one) => one.trim());
  if (parts.length !== 4 || parts.some((one) => !degreesPattern.test(one))) return null;
  const [west, south, east, north] = parts.map(Number);
  if (west < boxLimits.west || east > boxLimits.east || south < boxLimits.south || north > boxLimits.north) return null;
  if (east - west < narrowestBox || north - south < narrowestBox) return null;
  if (east - west > widestRouteBox.lon || north - south > widestRouteBox.lat) return null;
  return { west, south, east, north };
}

export function readTrainLines(env: Record<string, string | undefined>, rtt: RttSettings | null, stations: RailStationsSettings | null): { settings: TrainLinesSettings | null; unread: string[] } {
  const boxText = env.RAIL_ROUTE_BOX ?? "";
  const routeBox = boxText === "" ? null : readRouteBox(boxText);
  const unread = boxText !== "" && routeBox === null ? ["RAIL_ROUTE_BOX"] : [];
  if (rtt === null) return { settings: null, unread };
  return { settings: { diagram: true, map: rtt.standIn || stations !== null, routeBox: stations === null ? null : routeBox }, unread };
}
