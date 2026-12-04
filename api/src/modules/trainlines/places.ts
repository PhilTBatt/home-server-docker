import type { LngLat, PlaceBook } from "../wall/map-marks.js";
import type { StationPlace, StationPlaces } from "../railstations/stations.js";
import { plainName } from "../trainexplorer/run.js";

export type LinePlaces = { positionOf(code: string): StationPlace | null; find(text: string): StationPlace | null; kept: number; credits: string[]; sources: string[] };
export type PlacesRead = () => Promise<LinePlaces>;

export function joinPlaces(all: readonly (StationPlaces | null)[]): LinePlaces {
  const held = all.filter((one): one is StationPlaces => one !== null);
  const byCode = new Map<string, StationPlace>();
  for (const one of held) for (const place of one.all()) if (!byCode.has(place.code)) byCode.set(place.code, place);
  const byName = new Map<string, StationPlace | null>();
  for (const place of byCode.values()) {
    const key = plainName(place.name);
    byName.set(key, byName.has(key) ? null : place);
  }
  return {
    positionOf: (code) => byCode.get(code.toUpperCase()) ?? null,
    find: (text) => {
      const trimmed = text.trim();
      if (/^[A-Za-z]{3}$/.test(trimmed) && byCode.has(trimmed.toUpperCase())) return byCode.get(trimmed.toUpperCase()) ?? null;
      return byName.get(plainName(trimmed)) ?? null;
    },
    kept: byCode.size,
    credits: [...new Set(held.map((one) => one.credit))],
    sources: [...new Set(held.map((one) => one.source))],
  };
}

export function placesReader(stores: readonly (() => Promise<StationPlaces | null>)[]): PlacesRead {
  return async () => joinPlaces(await Promise.all(stores.map((one) => one().catch(() => null))));
}

export function stationBook(read: PlacesRead): PlaceBook {
  return {
    kind: "station",
    find: async (name) => {
      const found = (await read()).find(name);
      return found === null ? null : ([found.lon, found.lat] satisfies LngLat);
    },
  };
}
