import type { NetworkPattern, TramNetwork } from "../trams/network.js";
import type { TramLegs } from "./trams.js";
import type { LonLat } from "./walk.js";

export const standInSpotsCredit = "Made-up home, work and trams in a made-up area, for the stand-in";
export const standInHome: LonLat = [1.612, 55.206];
export const standInWork: LonLat = [3.108, 55.156];

const stations: { name: string; at: LonLat }[] = [
  { name: "Quay Lane", at: [1.5, 55.165] },
  { name: "Market Cross", at: [1.55, 55.185] },
  { name: "Alpha Central Square", at: [1.603, 55.201] },
  { name: "Mill Fields", at: [1.655, 55.222] },
  { name: "Northgate", at: [1.705, 55.243] },
  { name: "Hill Top", at: [1.755, 55.262] },
  { name: "Delta Wharf", at: [3.07, 55.13] },
  { name: "Delta Road Stop", at: [3.098, 55.149] },
  { name: "Ropewalk", at: [3.13, 55.17] },
];

function trips(firstMinute: number, lastMinute: number, every: number): [string, number][] {
  const made: [string, number][] = [];
  for (let minute = firstMinute; minute <= lastMinute; minute += every) made.push(["standin", minute]);
  return made;
}

function pattern(stops: number[], to: string, hop: number, first: number): NetworkPattern {
  const minutes = stops.map((_, i) => i * hop);
  return { to, stops, minutes, path: stops.map((i) => stations[i].at), at: minutes, shaped: false, trips: trips(first, 23 * 60, 10) };
}

export function standInNetwork(): TramNetwork {
  return {
    stations: stations.map((one) => ({ name: one.name, at: [...one.at] as LonLat })),
    codes: {},
    patterns: [pattern([0, 1, 2, 3, 4, 5], "Hill Top", 4, 6 * 60 + 2), pattern([5, 4, 3, 2, 1, 0], "Quay Lane", 4, 6 * 60 + 7), pattern([6, 7, 8], "Ropewalk", 3, 6 * 60 + 1), pattern([8, 7, 6], "Delta Wharf", 3, 6 * 60 + 6)],
    shapes: false,
  };
}

export function standInTrams(): TramLegs {
  return { network: standInNetwork(), runs: () => true, credit: standInSpotsCredit };
}
