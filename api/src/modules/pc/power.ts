import type { Build, Part } from "./model.js";

export type Enough = "fits" | "no" | "unknown";
export type Typical = { watts: number | null; source: string | null };
export type PowerPart = { id: string; watts: number | null; from: "facts" | "typical"; source: string | null };
export type Power = { parts: PowerPart[]; total: number | null; known: number; psu: number | null; headroom: number | null; enough: Enough };

export const restId = "rest";

export const typical: Readonly<Record<"rest" | "hdd" | "cpu" | "gpu", Typical>> = {
  rest: { watts: 150, source: "https://www.corsair.com/ca/en/explorer/diy-builder/power-supply-units/how-to-pick-a-power-supply/" },
  hdd: { watts: 10.1, source: "https://www.seagate.com/content/dam/seagate/en/content-fragments/products/datasheets/ironwolf-12tb/ironwolf-DS1904-22-2404US-en_US.pdf" },
  cpu: { watts: null, source: null },
  gpu: { watts: null, source: null },
};

export const spare: { fraction: number; source: string; also: readonly string[] } = {
  fraction: 0.2,
  source: "https://seasonic.com/insights/psu-wattage-for-gaming-pc-2026/",
  also: ["https://www.msi.com/blog/how-many-watts-does-a-pc-power-supply-need"],
};

const draws: readonly Part["kind"][] = ["cpu", "cooler", "board", "memory", "gpu", "storage", "fan"];

function drawOf(part: Part): PowerPart | null {
  const from = (figure: Typical): PowerPart => ({ id: part.id, watts: figure.watts, from: "typical", source: figure.source });
  if (part.kind === "cpu") return part.facts.watts === null ? from(typical.cpu) : { id: part.id, watts: part.facts.watts, from: "facts", source: null };
  if (part.kind === "gpu") return part.facts.watts === null ? from(typical.gpu) : { id: part.id, watts: part.facts.watts, from: "facts", source: null };
  if (part.kind === "storage" && (part.facts.type === "hdd" || (part.facts.type === null && part.facts.form === "3.5"))) return from(typical.hdd);
  return null;
}

export function powerOf(build: Build): Power {
  const parts: PowerPart[] = [];
  for (const part of build.parts) {
    const draw = drawOf(part);
    if (draw !== null) parts.push(draw);
  }
  if (build.parts.some((part) => draws.includes(part.kind))) parts.push({ id: restId, watts: typical.rest.watts, from: "typical", source: typical.rest.source });
  const known = parts.reduce((sum, part) => sum + (part.watts ?? 0), 0);
  const total = parts.every((part) => part.watts !== null) ? known : null;
  const supply = build.parts.find((part) => part.kind === "psu");
  const psu = supply !== undefined && supply.kind === "psu" ? supply.facts.watts : null;
  const headroom = psu === null || total === null ? null : (psu - total) / psu;
  let enough: Enough = "unknown";
  if (psu !== null && known > psu) enough = "no";
  else if (headroom !== null) enough = headroom >= spare.fraction ? "fits" : "no";
  return { parts, total, known, psu, headroom, enough };
}
