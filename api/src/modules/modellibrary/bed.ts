export const bedSide = 256;
export const onTheBed = "On the bed";
const slack = 0.05;

function lies(wide: number, deep: number, tall: number): "fits" | "corner to corner" | "no" {
  if (tall > bedSide + slack) return "no";
  if (Math.max(wide, deep) <= bedSide + slack) return "fits";
  return wide + deep <= bedSide * Math.SQRT2 + slack ? "corner to corner" : "no";
}

export type BedFit = "fits" | "corner to corner" | "on its side" | "no";

export function bedFit([x, y, z]: readonly [number, number, number]): BedFit {
  const now = lies(x, y, z);
  if (now !== "no") return now;
  return lies(x, z, y) !== "no" || lies(y, z, x) !== "no" ? "on its side" : "no";
}

export const bedFacts: Readonly<Record<BedFit, string | null>> = { fits: null, "corner to corner": "Fits corner to corner only", "on its side": "Won’t fit unless on its side", no: "Won’t fit the printer" };
