import { readCoordinate } from "../forecast/settings.js";

export type PlanesSettings = { latitude: number; longitude: number; radiusKm: number; key: string };

export const defaultRadiusKm = 20;
export const fewestRadiusKm = 5;
export const mostRadiusKm = 40;

export function validPlanesKey(value: string): boolean {
  return /^[\x21-\x7E]{8,200}$/.test(value);
}

export function readRadius(value: string): number | null {
  if (!/^\d{1,2}$/.test(value)) return null;
  const km = Number(value);
  return km >= fewestRadiusKm && km <= mostRadiusKm ? km : null;
}

export function readPlanes(env: Record<string, string | undefined>, home: { latitude: number; longitude: number } | null): { settings: PlanesSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("PLANES");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notAllowed.push("PLANES (off or on)");
  if (switchText !== "on") return { settings: null, missing, notAllowed };
  const coordinate = (name: string, most: number, example: string): number | null => {
    const text = value(name);
    if (text === "") {
      missing.push(name);
      return null;
    }
    const read = readCoordinate(text, most);
    if (read === null) notAllowed.push(`${name} (${example})`);
    return read;
  };
  const latitude = home === null ? coordinate("FORECAST_LATITUDE", 90, "a latitude in decimal degrees from -90 to 90, like 10.00") : home.latitude;
  const longitude = home === null ? coordinate("FORECAST_LONGITUDE", 180, "a longitude in decimal degrees from -180 to 180, like 20.00") : home.longitude;
  const radiusText = value("PLANES_RADIUS_KM");
  const radiusKm = radiusText === "" ? defaultRadiusKm : readRadius(radiusText);
  if (radiusKm === null) notAllowed.push(`PLANES_RADIUS_KM (how far from home to show planes, a whole number of kilometres from ${fewestRadiusKm} to ${mostRadiusKm}, like ${defaultRadiusKm})`);
  const key = value("PLANES_KEY");
  if (key !== "" && !validPlanesKey(key)) notAllowed.push("PLANES_KEY (the key from adsb.lol: 8 to 200 printable characters with no spaces)");
  if (missing.length > 0 || notAllowed.length > 0 || latitude === null || longitude === null || radiusKm === null) return { settings: null, missing, notAllowed };
  return { settings: { latitude, longitude, radiusKm, key }, missing, notAllowed };
}
