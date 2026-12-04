export type StationName = { name: string; crs: string };

export type StationBoardSettings = { key: string; boardUrl: string; names: StationName[]; home: string };

export const mostStationNames = 30;
export const mostStationNameChars = 40;
export const crsPattern = /^[A-Z]{3}$/;
const namePattern = /^[A-Za-z][A-Za-z0-9 '&().-]*$/;

export function plainStationName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function readStationName(value: string): string | null {
  const plain = value.trim().replace(/\s+/g, " ");
  if (plain === "" || plain.length > mostStationNameChars || !namePattern.test(plain)) return null;
  return plain;
}

export function readStationNames(value: string): StationName[] | null {
  if (value.trim() === "") return [];
  const entries = value.split(",");
  if (entries.length > mostStationNames) return null;
  const names: StationName[] = [];
  for (const entry of entries) {
    const parts = entry.split(":");
    if (parts.length !== 2) return null;
    const name = readStationName(parts[0]);
    const crs = parts[1].trim();
    if (name === null || !crsPattern.test(crs)) return null;
    if (names.some((one) => plainStationName(one.name) === plainStationName(name))) return null;
    names.push({ name, crs });
  }
  return names;
}

export function readStationBoards(env: Record<string, string | undefined>, rail: { key: string; boardUrl: string; home: string }): { settings: StationBoardSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("STATION_BOARDS");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notAllowed.push("STATION_BOARDS (off or on)");
  const namesText = value("STATION_BOARD_NAMES");
  const names = readStationNames(namesText);
  if (names === null) notAllowed.push(`STATION_BOARD_NAMES (empty, or up to ${mostStationNames} stations as name:CODE with commas between, each name up to ${mostStationNameChars} letters, digits, spaces and ' & ( ) . - and each code three capital letters, like Alpha:AAA,Beta Town:BBB)`);
  if (switchText !== "on") return { settings: null, missing, notAllowed };
  if (value("RAIL_DATA_KEY") === "") missing.push("RAIL_DATA_KEY");
  if (value("TRAINS_BOARD_URL") === "") missing.push("TRAINS_BOARD_URL");
  if (missing.length > 0 || notAllowed.length > 0 || names === null || rail.key === "" || rail.boardUrl === "") return { settings: null, missing, notAllowed };
  return { settings: { key: rail.key, boardUrl: rail.boardUrl, names, home: crsPattern.test(rail.home) ? rail.home : "" }, missing, notAllowed };
}
