import { envOf, evalNum, type Design, type Shape } from "./model.js";
import { apply, direction, multiply, placed, rotation, translation, type Mat, type V3 } from "./pose.js";

export type Screw = { name: string; d: number; close: number; normal: number; loose: number; tap: number };
export type Source = { name: string; url: string };
export type Hole = { part: string; d: number; at: V3; axis: V3; long: number };
export type Pocket = { part: string; size: V3; at: V3 };

export const sources: Readonly<Record<"clearance" | "tap" | "pico" | "a1" | "pla" | "iso" | "bond" | "infill" | "creep" | "corner", Source>> = {
  clearance: { name: "Machinery's Handbook, 31st edition, table 7: clearance holes for metric machine screws", url: "https://online.flippingbook.com/view/954046886/360" },
  iso: { name: "ISO 273:1979, clearance holes for bolts and screws", url: "https://www.iso.org/standard/4183.html" },
  tap: { name: "Accu: ISO metric thread dimensions, tapping drill sizes", url: "https://accu-components.com/au/p/117-iso-metric-thread-dimensions" },
  pico: { name: "Raspberry Pi Pico product brief: physical specifications", url: "https://datasheets.raspberrypi.com/pico/pico-product-brief.pdf" },
  a1: { name: "Bambu Lab A1 technical specification", url: "https://cdn.shopify.com/s/files/1/0635/8247/0318/files/A1_Spec_EN_1.pdf" },
  pla: { name: "Bambu PLA Basic technical data sheet", url: "https://cdn.shopify.com/s/files/1/0380/5149/files/Bambu_PLA_Basic_Technical_Data_Sheet.pdf" },
  bond: { name: "Prusament PLA technical data sheet: the bond between layers", url: "https://www.matterhackers.com/r/xFvGl8" },
  infill: { name: "Portera and others, 2018: how infill changes the stiffness of printed PLA beams", url: "https://par.nsf.gov/servlets/purl/10087301" },
  corner: { name: "Ahmed and Susmel, 2018: how printed PLA breaks at a notch", url: "https://eprints.whiterose.ac.uk/138308/1/KT_3D-printed%20PLA_Accepted.pdf" },
  creep: { name: "Printed tough PLA held under a steady pull for an hour, 2023", url: "https://link.springer.com/article/10.1007/s11665-023-08278-6" },
};

export const caseSources: Readonly<Record<"picoW" | "xboxPad" | "smallScreen", Source>> = {
  picoW: { name: "The Pico W's board, 51 by 21 by 1 mm (Raspberry Pi's datasheet)", url: "https://pip-assets.raspberrypi.com/categories/686-raspberry-pi-pico-w/documents/RP-008312-DS-2-pico-w-datasheet.pdf" },
  xboxPad: { name: "Where the USB-C socket, pairing button and bumpers are (Xbox Support's pictures, no sizes)", url: "https://support.xbox.com/en-GB/help/hardware-network/controller/get-to-know-your-xbox-series-x-s-controller" },
  smallScreen: { name: "One 0.96 inch screen: board 27.3 by 27.3 mm, lit part 21.74 by 10.86 (yours may differ)", url: "https://electronics-lab.com/wp-content/uploads/2025/01/0.96_OLED_diplay.pdf" },
};

export const screws: readonly Screw[] = [
  { name: "M2", d: 2, close: 2.2, normal: 2.4, loose: 2.6, tap: 1.6 },
  { name: "M2.5", d: 2.5, close: 2.7, normal: 2.9, loose: 3.1, tap: 2.05 },
  { name: "M3", d: 3, close: 3.2, normal: 3.4, loose: 3.6, tap: 2.5 },
  { name: "M4", d: 4, close: 4.3, normal: 4.5, loose: 4.8, tap: 3.3 },
  { name: "M5", d: 5, close: 5.3, normal: 5.5, loose: 5.8, tap: 4.2 },
];

export const pico = { long: 51, wide: 21, thick: 1, holeD: 2.1, holesWide: 11.4, holesLong: 47, clearance: 0.25 } as const;
export const nozzle = 0.4;
export const filament = { d: 1.75, density: 1.24 } as const;
export const plastic = { along: { pull: 39, most: 59, bend: 76 }, across: { pull: 17, most: 35, bend: 68 }, bendOver: 1.5, home: 0.8, barEase: 0.76, sharp: 1.3, young: 2680, poisson: 0.35, line: 0.42, skin: 0.8, infill: 0.15, creeps: 7.5 } as const;
export const snapLimits = { brick: 0.8, cells: 10000, quick: 4000, sliver: 0.12, half: 0.5, strap: 10, steps: 90, spread: 1.6, thin: 1.9, sloping: 3, hot: 0.6, looks: 20, kept: 0.88, drawn: 24000, ease: 0.6, far: 8, soon: 3, detail: 40000, grid: 4e6 } as const;

export function foldsSoon(at: number, breaks: number): boolean {
  return at * plastic.home < breaks * snapLimits.soon;
}

export type HoleFit = { answer: "fine" | "unknown"; say: string; screw: string | null };

const mm = (value: number): string => String(Number(value.toFixed(2)));

export function holeFit(d: number): HoleFit {
  const within = 0.06;
  for (const screw of screws) {
    for (const [fit, size] of [["close", screw.close], ["normal", screw.normal], ["loose", screw.loose]] as const) if (Math.abs(d - size) <= within) return { answer: "fine", say: `: an ${screw.name} screw passes through (the ${fit} fit)`, screw: screw.name };
    if (d > screw.close && d < screw.loose) return { answer: "fine", say: `: an ${screw.name} screw passes through (between the close and loose fits)`, screw: screw.name };
  }
  for (const screw of screws) if (Math.abs(d - screw.tap) <= within) return { answer: "unknown", say: `, the size drilled for an ${screw.name} thread in metal: in a printed hole a screw may bite or may split it`, screw: screw.name };
  const rattles = [...screws].reverse().find((screw) => screw.loose < d);
  const stuck = screws.find((screw) => screw.close > d);
  const wants = (screw: Screw) => `${mm(screw.close)} to ${mm(screw.loose)} mm`;
  if (rattles === undefined && stuck !== undefined) return { answer: "unknown", say: `, which is too small for any screw on the list to pass: an ${stuck.name} wants ${wants(stuck)}`, screw: null };
  if (stuck === undefined && rattles !== undefined) return { answer: "unknown", say: `, which is bigger than any screw on the list needs: an ${rattles.name} wants ${wants(rattles)}`, screw: null };
  if (rattles === undefined || stuck === undefined) return { answer: "unknown", say: ", which isn't a screw's size", screw: null };
  return { answer: "unknown", say: `, which isn't a screw's size: an ${rattles.name} rattles in it (it wants ${wants(rattles)}) and an ${stuck.name} won't pass (it wants ${wants(stuck)})`, screw: null };
}

export function cutsOf(design: Design): { holes: Hole[]; pockets: Pocket[] } {
  const env = envOf(design);
  const n = (value: number | string | undefined): number => (value === undefined ? 0 : (evalNum(value, env) ?? 0));
  const holes: Hole[] = [];
  const pockets: Pocket[] = [];
  const most = 200;
  const walk = (shape: Shape, base: Mat, taken: boolean, part: string): void => {
    const here = shape.at === undefined && shape.turn === undefined ? base : multiply(base, placed([n(shape.at?.[0]), n(shape.at?.[1]), n(shape.at?.[2])], [n(shape.turn?.[0]), n(shape.turn?.[1]), n(shape.turn?.[2])]));
    if (shape.kind === "cut") shape.of.forEach((one, at) => walk(one, here, at === 0 ? taken : !taken, part));
    else if (shape.kind === "join" || shape.kind === "meet") for (const one of shape.of) walk(one, here, taken, part);
    else if (shape.kind === "repeat") for (let k = 0; k < shape.count && holes.length < most; k += 1) walk(shape.of, multiply(here, translation([n(shape.step[0]) * k, n(shape.step[1]) * k, n(shape.step[2]) * k])), taken, part);
    else if (shape.kind === "ring") {
      const sweep = shape.sweep === undefined ? 360 : n(shape.sweep);
      const full = Math.abs(Math.abs(sweep) - 360) < 1e-9;
      for (let k = 0; k < shape.count && holes.length < most; k += 1) walk(shape.of, multiply(here, rotation(shape.around, full ? (sweep * k) / shape.count : shape.count === 1 ? 0 : (sweep * k) / (shape.count - 1))), taken, part);
    } else if (taken && shape.kind === "cylinder" && holes.length < most) holes.push({ part, d: n(shape.r) * 2, at: apply(here, [0, 0, n(shape.h) / 2]), axis: direction(here, [0, 0, 1]), long: n(shape.h) });
    else if (taken && shape.kind === "box" && pockets.length < most) pockets.push({ part, size: [n(shape.size[0]), n(shape.size[1]), n(shape.size[2])], at: apply(here, [0, 0, n(shape.size[2]) / 2]) });
  };
  for (const part of design.parts) walk(part.shape, placed([n(part.at[0]), n(part.at[1]), n(part.at[2])], [n(part.turn[0]), n(part.turn[1]), n(part.turn[2])]), false, part.id);
  return { holes, pockets };
}

export function picoHoles(holes: readonly Hole[]): Hole[] {
  const small = holes.filter((hole) => hole.d >= 2 && hole.d <= 2.7);
  const far = (a: Hole, b: Hole) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);
  const matched = new Set<Hole>();
  for (const a of small) {
    for (const b of small) {
      if (a === b || a.part !== b.part) continue;
      if (Math.abs(far(a, b) - pico.holesLong) > 0.2) continue;
      const across = small.filter((c) => c.part === a.part && c !== a && c !== b && (Math.abs(far(a, c) - pico.holesWide) <= 0.15 || Math.abs(far(b, c) - pico.holesWide) <= 0.15));
      if (across.length > 0) for (const one of [a, b, ...across]) matched.add(one);
    }
  }
  return [...matched];
}

export function picoPocket(pocket: Pocket): { fits: boolean; spare: number } | null {
  const [long, wide] = pocket.size[0] >= pocket.size[1] ? [pocket.size[0], pocket.size[1]] : [pocket.size[1], pocket.size[0]];
  if (Math.abs(long - pico.long) > 4 || Math.abs(wide - pico.wide) > 4) return null;
  const spare = Math.min(long - pico.long, wide - pico.wide) / 2;
  return { fits: spare >= pico.clearance - 0.001, spare };
}
