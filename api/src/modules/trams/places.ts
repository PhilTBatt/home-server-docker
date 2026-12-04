export type PlaceCall = { trip: string; stop: string; sequence: number; minutes: number; arrives: number };

export type PlaceWay = { to: string; found: number; trams: [string, number, number, string][] };

export const mostPlaces = 8;
export const mostTramsAPlace = 20_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function placeWaysOf(byTrip: Map<string, PlaceCall[]>, from: string, places: readonly string[], serviceOf: (trip: string) => string, destinationOf: (trip: string) => string, found: (name: string) => number, used: Set<string>): PlaceWay[] {
  const start = from.toLowerCase();
  return places.slice(0, mostPlaces).map((place) => {
    const end = place.toLowerCase();
    const trams: [string, number, number, string][] = [];
    for (const [trip, list] of byTrip) {
      const leaving = list.filter((call) => call.stop === start).sort((a, b) => a.sequence - b.sequence);
      for (const leg of leaving) {
        const reach = list.filter((call) => call.stop === end && call.sequence > leg.sequence).sort((a, b) => a.sequence - b.sequence)[0];
        if (reach === undefined) continue;
        if (trams.length >= mostTramsAPlace) throw new Error("the timetable has more trams to a place than the hub keeps");
        const service = serviceOf(trip);
        used.add(service);
        trams.push([service, leg.minutes, Math.max(reach.arrives, leg.minutes), destinationOf(trip)]);
        break;
      }
    }
    trams.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0].localeCompare(b[0]));
    return { to: place, found: found(end), trams };
  });
}

export function isPlaceWays(value: unknown): value is PlaceWay[] {
  if (!Array.isArray(value) || value.length > mostPlaces) return false;
  return value.every((way) => isObject(way) && typeof way.to === "string" && way.to.length <= 60 && typeof way.found === "number" && Array.isArray(way.trams) && way.trams.length <= mostTramsAPlace && way.trams.every((tram) => Array.isArray(tram) && tram.length === 4 && typeof tram[0] === "string" && Number.isInteger(tram[1]) && tram[1] >= 0 && tram[1] < 2880 && Number.isInteger(tram[2]) && tram[2] >= tram[1] && tram[2] < 2880 && typeof tram[3] === "string" && tram[3].length <= 60));
}

export function samePlaces(kept: PlaceWay[] | undefined, wanted: readonly string[] | undefined): boolean {
  if (wanted === undefined) return true;
  if (kept === undefined) return wanted.length === 0;
  return kept.length === wanted.length && kept.every((way, index) => way.to.toLowerCase() === wanted[index].toLowerCase());
}
