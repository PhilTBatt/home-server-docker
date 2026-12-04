import type { MarksDetails } from "./map-marks.js";

export type MapPage = { kind: "map"; marks?: MarksDetails | null };

export function mapPage(marks?: MarksDetails | null): MapPage {
  return marks === undefined ? { kind: "map" } : { kind: "map", marks };
}
