import type { RttSettings } from "../rtt/settings.js";
import { boxLimits, narrowestBox, type Box } from "../railstations/settings.js";

export type TrainLinesSettings = { diagram: boolean; map: boolean; routeBox: Box | null };

export const widestRouteBox = { lon: 6, lat: 4.5 } as const;
export const mostRouteStations = 1200;

const degreesPattern = /^-?\d{1,3}(\.\d{1,6})?$/;

export const routeBoxWords = `the wider area whose stations the train map keeps, as west,south,east,north in decimal degrees, inside Great Britain, at most ${widestRouteBox.lon} degrees wide and ${widestRouteBox.lat} tall and holding at most ${mostRouteStations} stations, like -3.50,52.50,0.50,55.00`;

export function readRouteBox(value: string): Box | null {
  const parts = value.split(",").map((one) => one.trim());
  if (parts.length !== 4 || parts.some((one) => !degreesPattern.test(one))) return null;
  const [west, south, east, north] = parts.map(Number);
  if (west < boxLimits.west || east > boxLimits.east || south < boxLimits.south || north > boxLimits.north) return null;
  if (east - west < narrowestBox || north - south < narrowestBox) return null;
  if (east - west > widestRouteBox.lon || north - south > widestRouteBox.lat) return null;
  return { west, south, east, north };
}

export function readTrainLines(env: Record<string, string | undefined>, rtt: RttSettings | null): { settings: TrainLinesSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchOf = (name: string): boolean => {
    const text = value(name);
    if (text !== "" && text !== "on" && text !== "off") notAllowed.push(`${name} (off or on)`);
    return text === "on";
  };
  const diagram = switchOf("TRAIN_DIAGRAM");
  const map = switchOf("TRAIN_MAP_LINE");
  const boxText = value("RAIL_ROUTE_BOX");
  const routeBox = boxText === "" ? null : readRouteBox(boxText);
  if (boxText !== "" && routeBox === null) notAllowed.push(`RAIL_ROUTE_BOX (${routeBoxWords})`);
  const explorerOn = rtt !== null || value("TRAIN_EXPLORER") === "on";
  if (diagram && !explorerOn) notAllowed.push("TRAIN_DIAGRAM (on needs TRAIN_EXPLORER=on too, since it draws the train explorer's trains)");
  if (map && !explorerOn) notAllowed.push("TRAIN_MAP_LINE (on needs TRAIN_EXPLORER=on too, since it draws the train explorer's trains)");
  const standIn = rtt?.standIn === true || value("TRAIN_EXPLORER_STANDIN") === "on";
  if (map && !standIn && value("RAIL_STATIONS") !== "on") notAllowed.push("TRAIN_MAP_LINE (on needs RAIL_STATIONS=on too, for where the stations are, unless TRAIN_EXPLORER_STANDIN=on)");
  if (routeBox !== null && !map) notAllowed.push("RAIL_ROUTE_BOX (only with TRAIN_MAP_LINE=on, which is what uses it)");
  if (routeBox !== null && value("RAIL_STATIONS") !== "on") notAllowed.push("RAIL_ROUTE_BOX (only with RAIL_STATIONS=on, which downloads the stations)");
  if (!diagram && !map) return { settings: null, missing, notAllowed };
  if (notAllowed.length > 0 || rtt === null) return { settings: null, missing, notAllowed };
  return { settings: { diagram, map, routeBox }, missing, notAllowed };
}
