import type { StationPlace } from "./naptan.js";
import type { Box } from "./settings.js";
import type { StationPlaces } from "./stations.js";

export const standInPlacesCredit = "Made-up station places in a made-up area, for the stand-in";
export const standInBox: Box = { west: 1.3, south: 54.7, east: 4.9, north: 56.1 };
export const standInRadarCodes: readonly string[] = ["XBJ", "XEB", "XCP", "XDR", "XGL", "XFX"];

export const standInPlaceList: readonly StationPlace[] = [
  { code: "XAC", name: "Alpha Central", lon: 1.6, lat: 55.2 },
  { code: "XBJ", name: "Bravo Junction", lon: 2.2, lat: 55.6 },
  { code: "XCP", name: "Charlie Parkway", lon: 2.65, lat: 55.38 },
  { code: "XDR", name: "Delta Road", lon: 3.1, lat: 55.15 },
  { code: "XEB", name: "Echo Bridge", lon: 4.2, lat: 55.5 },
  { code: "XFX", name: "Foxtrot", lon: 2.8, lat: 55.85 },
  { code: "XGL", name: "Golf Lane", lon: 3.6, lat: 55.85 },
  { code: "XHH", name: "Hotel Halt", lon: 4.6, lat: 55.35 },
];

export function standInPlaces(): StationPlaces {
  const byCode = new Map(standInPlaceList.map((one) => [one.code, one]));
  return { source: "stand-in", box: standInBox, built: null, credit: standInPlacesCredit, positionOf: (code) => byCode.get(code) ?? null, all: () => [...standInPlaceList] };
}
