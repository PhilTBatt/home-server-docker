import { Constellation } from "astronomy-engine";
import starList from "./stars.json" with { type: "json" };
import lineList from "./lines.json" with { type: "json" };

export type SkyPlace = readonly [ra: number, dec: number];
export type Easy = { id: string; name: string; what: string; him: "him" | "her" | "them" | "it"; weight: number };
export type Figure = { id: string; name: string; lines: readonly (readonly SkyPlace[])[]; middle: SkyPlace };

export const easyOnes: readonly Easy[] = [
  { id: "Orion", name: "Orion", what: "the hunter, with three stars for a belt", him: "him", weight: 1 },
  { id: "Leo", name: "Leo", what: "the lion", him: "him", weight: 0.97 },
  { id: "Cygnus", name: "Cygnus", what: "the swan, wings out", him: "it", weight: 0.97 },
  { id: "Pegasus", name: "Pegasus", what: "the winged horse, a big square of stars", him: "it", weight: 0.95 },
  { id: "Gemini", name: "Gemini", what: "the twins, two bright stars side by side", him: "them", weight: 0.93 },
  { id: "Taurus", name: "Taurus", what: "the bull, with an orange eye", him: "it", weight: 0.92 },
  { id: "Bootes", name: "Boötes", what: "the herdsman, shaped like a kite", him: "him", weight: 0.92 },
  { id: "Lyra", name: "Lyra", what: "the harp, small and round one very bright star", him: "it", weight: 0.9 },
  { id: "Ursa Major", name: "The Great Bear", what: "the Plough is its back and tail", him: "it", weight: 0.9 },
  { id: "Aquila", name: "Aquila", what: "the eagle", him: "it", weight: 0.88 },
  { id: "Cassiopeia", name: "Cassiopeia", what: "a big W", him: "her", weight: 0.88 },
  { id: "Perseus", name: "Perseus", what: "the hero", him: "him", weight: 0.86 },
];

export const brightNames: readonly { name: string; at: SkyPlace }[] = [
  { name: "Sirius", at: [101.287, -16.716] },
  { name: "Arcturus", at: [213.915, 19.182] },
  { name: "Vega", at: [279.235, 38.784] },
  { name: "Capella", at: [79.172, 45.998] },
  { name: "Rigel", at: [78.634, -8.202] },
  { name: "Procyon", at: [114.825, 5.225] },
  { name: "Betelgeuse", at: [88.793, 7.407] },
  { name: "Altair", at: [297.696, 8.868] },
  { name: "Aldebaran", at: [68.98, 16.509] },
  { name: "Antares", at: [247.352, -26.432] },
  { name: "Spica", at: [201.298, -11.161] },
  { name: "Pollux", at: [116.329, 28.026] },
  { name: "Fomalhaut", at: [344.413, -29.622] },
  { name: "Deneb", at: [310.358, 45.28] },
  { name: "Regulus", at: [152.093, 11.967] },
  { name: "Castor", at: [113.65, 31.888] },
  { name: "Bellatrix", at: [81.283, 6.35] },
  { name: "Polaris", at: [37.955, 89.264] },
  { name: "Mizar", at: [200.981, 54.925] },
  { name: "Dubhe", at: [165.932, 61.751] },
  { name: "Algol", at: [47.042, 40.956] },
];

export const nameWithin = 0.3;
const radians = Math.PI / 180;

function unit([ra, dec]: SkyPlace): [number, number, number] {
  return [Math.cos(dec * radians) * Math.cos(ra * radians), Math.cos(dec * radians) * Math.sin(ra * radians), Math.sin(dec * radians)];
}

export function apart(a: SkyPlace, b: SkyPlace): number {
  const [u, v] = [unit(a), unit(b)];
  return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) / radians;
}

export function middleOf(points: readonly SkyPlace[]): SkyPlace {
  const sum = points.map(unit).reduce((all, one) => [all[0] + one[0], all[1] + one[1], all[2] + one[2]], [0, 0, 0]);
  const long = Math.hypot(sum[0], sum[1], sum[2]);
  return [((Math.atan2(sum[1], sum[0]) / radians) + 360) % 360, Math.asin(sum[2] / long) / radians];
}

export function constellationOf(line: readonly SkyPlace[]): string {
  const counts = new Map<string, number>();
  for (const [ra, dec] of line) {
    const name = Constellation(ra / 15, dec).name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

let figuresKept: readonly Figure[] | null = null;

export function figures(): readonly Figure[] {
  if (figuresKept !== null) return figuresKept;
  const all = new Map<string, SkyPlace[][]>();
  for (const line of lineList as unknown as SkyPlace[][]) {
    const id = constellationOf(line);
    all.set(id, [...(all.get(id) ?? []), line]);
  }
  figuresKept = [...all].map(([id, lines]) => ({ id, name: easyOnes.find((one) => one.id === id)?.name ?? id, lines, middle: middleOf(lines.flat()) }));
  return figuresKept;
}

let namedKept: readonly { name: string; at: SkyPlace }[] | null = null;

export function namedStars(): readonly { name: string; at: SkyPlace }[] {
  if (namedKept !== null) return namedKept;
  const bright = (starList as unknown as [number, number, number, number][]).filter(([, , mag]) => mag < 2.6);
  namedKept = brightNames.flatMap(({ name, at }) => {
    const found = bright.map(([ra, dec]): SkyPlace => [ra, dec]).filter((one) => apart(one, at) <= nameWithin).sort((a, b) => apart(a, at) - apart(b, at))[0];
    return found === undefined ? [] : [{ name, at: found }];
  });
  return namedKept;
}
