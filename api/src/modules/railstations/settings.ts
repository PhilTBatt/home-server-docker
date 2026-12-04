export type Box = { west: number; south: number; east: number; north: number };
export type RailStationsSettings = { box: Box };

export const boxLimits = { west: -11, east: 3, south: 49, north: 61 } as const;
export const widestBox = { lon: 2, lat: 1.5 } as const;
export const narrowestBox = 0.02;

const degreesPattern = /^-?\d{1,3}(\.\d{1,6})?$/;

export function readBox(value: string): Box | null {
  const parts = value.split(",").map((one) => one.trim());
  if (parts.length !== 4 || parts.some((one) => !degreesPattern.test(one))) return null;
  const [west, south, east, north] = parts.map(Number);
  if (west < boxLimits.west || east > boxLimits.east || south < boxLimits.south || north > boxLimits.north) return null;
  if (east - west < narrowestBox || north - south < narrowestBox) return null;
  if (east - west > widestBox.lon || north - south > widestBox.lat) return null;
  return { west, south, east, north };
}

export function inBox(box: Box, lon: number, lat: number): boolean {
  return lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north;
}

export function sameBox(a: Box, b: Box): boolean {
  return a.west === b.west && a.south === b.south && a.east === b.east && a.north === b.north;
}

export const boxWords = `the area as west,south,east,north in decimal degrees of longitude and latitude, inside Great Britain, at most ${widestBox.lon} degrees wide and ${widestBox.lat} tall, like -3.00,52.00,-2.50,52.30`;

export function readRailStations(env: Record<string, string | undefined>): { settings: RailStationsSettings | null; box: Box | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("RAIL_STATIONS");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notAllowed.push("RAIL_STATIONS (off or on)");
  const boxText = value("RAIL_RADAR_BOX");
  const box = boxText === "" ? null : readBox(boxText);
  if (boxText !== "" && box === null) notAllowed.push(`RAIL_RADAR_BOX (${boxWords})`);
  if (switchText !== "on") return { settings: null, box, missing, notAllowed };
  if (boxText === "") missing.push("RAIL_RADAR_BOX (the area whose stations the hub keeps)");
  if (box === null || notAllowed.length > 0) return { settings: null, box, missing, notAllowed };
  return { settings: { box }, box, missing, notAllowed };
}
