import type { Check } from "./checks.js";
import type { Built, Flat, Made, Solid3 } from "./engine.js";
import { bed, type Design } from "./model.js";
import { rotation, type V3 } from "./pose.js";
import { cutsOf, filament, holeFit, nozzle, pico, picoHoles, picoPocket } from "./screws.js";
import type { Box3 } from "./snap.js";

export const limitsOf = { flatLeast: 12, flatShare: 0.03, overhangFine: 8, overhangBad: 150, overhangAbove: 0.8, teethPlay: 0.08, thinArea: 1.5, wall: nozzle * 2, overlap: 0.5, standNear: 1.5 } as const;
export const assumed = { walls: 2, line: 0.42, infill: 0.15, layer: 0.2, flow: 7, perLayer: 6 } as const;

const mm = (value: number): string => String(Number(value.toFixed(1)));
const whole = (value: number): string => String(Math.round(value));
const names = (design: Design, id: string): string => design.parts.find((one) => one.id === id)?.name ?? id;
const boxOf = (made: Made): Box3 => ({ min: made.min, max: made.max });

function union(boxes: readonly Box3[]): Box3 {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const box of boxes) {
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k] as number, box.min[k] as number);
      max[k] = Math.max(max[k] as number, box.max[k] as number);
    }
  }
  return { min, max };
}

function apart(a: Box3, b: Box3, by: number): boolean {
  for (let k = 0; k < 3; k += 1) if ((a.min[k] as number) > (b.max[k] as number) + by || (a.max[k] as number) < (b.min[k] as number) - by) return true;
  return false;
}

export function centroid(mesh: { numProp: number; vertProperties: Float32Array; triVerts: Uint32Array }): { at: V3; volume: number } {
  let volume = 0;
  const sum: V3 = [0, 0, 0];
  const p = (index: number): V3 => [mesh.vertProperties[index * mesh.numProp] as number, mesh.vertProperties[index * mesh.numProp + 1] as number, mesh.vertProperties[index * mesh.numProp + 2] as number];
  for (let tri = 0; tri < mesh.triVerts.length; tri += 3) {
    const a = p(mesh.triVerts[tri] as number);
    const b = p(mesh.triVerts[tri + 1] as number);
    const c = p(mesh.triVerts[tri + 2] as number);
    const six = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    volume += six;
    for (let k = 0; k < 3; k += 1) sum[k] = (sum[k] as number) + six * ((a[k] as number) + (b[k] as number) + (c[k] as number));
  }
  return volume === 0 ? { at: [0, 0, 0], volume: 0 } : { at: [sum[0] / (4 * volume), sum[1] / (4 * volume), sum[2] / (4 * volume)], volume: volume / 6 };
}

export type Hang = { at: V3; area: number; box: Box3 };

export function overhangsOf(mesh: { numProp: number; vertProperties: Float32Array; triVerts: Uint32Array }, above = limitsOf.overhangAbove): Hang[] {
  const out: Hang[] = [];
  const p = (index: number): V3 => [mesh.vertProperties[index * mesh.numProp] as number, mesh.vertProperties[index * mesh.numProp + 1] as number, mesh.vertProperties[index * mesh.numProp + 2] as number];
  for (let tri = 0; tri < mesh.triVerts.length; tri += 3) {
    const a = p(mesh.triVerts[tri] as number);
    const b = p(mesh.triVerts[tri + 1] as number);
    const c = p(mesh.triVerts[tri + 2] as number);
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(normal[0], normal[1], normal[2]);
    if (size < 1e-12) continue;
    if (normal[2] / size < -0.7072 && Math.min(a[2], b[2], c[2]) > above) out.push({ at: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], area: size / 2, box: { min: [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.min(a[2], b[2], c[2])], max: [Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), Math.max(a[2], b[2], c[2])] } });
  }
  return out;
}

function thinIn(solid: Solid3, low: number, high: number, bin: { delete(): void }[]): { area: number; z: number; rect: { min: [number, number]; max: [number, number] } } | null {
  let worst: { area: number; z: number; rect: { min: [number, number]; max: [number, number] } } | null = null;
  const half = limitsOf.wall / 2 - 0.01;
  for (const share of [0.12, 0.3, 0.5, 0.7, 0.88]) {
    const z = low + (high - low) * share;
    const slice: Flat = solid.slice(z);
    bin.push(slice);
    if (slice.isEmpty()) continue;
    const shrunk = slice.offset(-half, "Miter", 4);
    bin.push(shrunk);
    const opened = shrunk.offset(half, "Miter", 4);
    bin.push(opened);
    const grown = opened.offset(0.02, "Miter", 4);
    bin.push(grown);
    const thin = slice.subtract(grown);
    bin.push(thin);
    const area = thin.area();
    if (area > limitsOf.thinArea && (worst === null || area > worst.area)) worst = { area, z, rect: thin.bounds() };
  }
  return worst;
}

function insideHull(point: [number, number], hull: readonly [number, number][]): number {
  let least = Infinity;
  let sign = 0;
  for (let at = 0; at < hull.length; at += 1) {
    const a = hull[at] as [number, number];
    const b = hull[(at + 1) % hull.length] as [number, number];
    const cross = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 1e-9) continue;
    const far = cross / long;
    if (sign === 0 && Math.abs(far) > 1e-9) sign = Math.sign(far);
    least = Math.min(least, far * (sign === 0 ? 1 : sign));
  }
  return least;
}

export type Wasm2 = { CrossSection: { union(all: Flat[]): Flat } };

export function checkDesign(wasm: Wasm2, built: Built, design: Design): Check[] {
  const checks: Check[] = [];
  const parts = built.parts;
  if (parts.length === 0) return checks;
  const bin: { delete(): void }[] = [];
  const name = (id: string) => names(design, id);
  try {
    const all = union(parts.map(boxOf));
    const size: V3 = [all.max[0] - all.min[0], all.max[1] - all.min[1], all.max[2] - all.min[2]];
    const out = parts.filter((one) => one.min[0] < -bed.x / 2 - 0.01 || one.max[0] > bed.x / 2 + 0.01 || one.min[1] < -bed.y / 2 - 0.01 || one.max[1] > bed.y / 2 + 0.01 || one.max[2] > bed.z + 0.01);
    const under = parts.filter((one) => one.min[2] < -0.05);
    if (size[0] > bed.x + 0.01 || size[1] > bed.y + 0.01 || size[2] > bed.z + 0.01) checks.push({ id: "bed", group: "print", answer: "problem", say: `It's ${mm(size[0])} by ${mm(size[1])} by ${mm(size[2])} mm, and the bed takes ${bed.x} by ${bed.y} by ${bed.z}: it won't fit in one print however it's placed.`, parts: out.map((one) => one.id), at: all });
    else if (out.length > 0) checks.push({ id: "bed", group: "print", answer: "problem", say: `${out.length === 1 ? `${name((out[0] as Made).id)} sticks` : `${out.length} parts stick`} out past the edge of the bed. It all fits if it's moved back on: it's ${mm(size[0])} by ${mm(size[1])} by ${mm(size[2])} mm.`, parts: out.map((one) => one.id), at: union(out.map(boxOf)) });
    else checks.push({ id: "bed", group: "print", answer: "fine", say: `It fits the bed: ${mm(size[0])} by ${mm(size[1])} by ${mm(size[2])} mm of ${bed.x} by ${bed.y} by ${bed.z}.`, parts: [], at: null });
    for (const one of under) checks.push({ id: `under-${one.id}`, group: "print", answer: "problem", say: `${name(one.id)} goes ${mm(-one.min[2])} mm below the bed: lift it so its underside is at 0.`, parts: [one.id], at: boxOf(one) });

    const grounded = new Set(parts.filter((one) => one.min[2] <= 0.05 && one.min[2] >= -0.05).map((one) => one.id));
    const touching = new Map<string, Set<string>>();
    const resting = new Map<string, Set<string>>();
    for (const one of parts) {
      touching.set(one.id, new Set());
      resting.set(one.id, new Set());
    }
    const overlaps: { a: Made; b: Made; volume: number; box: Box3 }[] = [];
    for (let i = 0; i < parts.length; i += 1) {
      for (let j = i + 1; j < parts.length; j += 1) {
        const a = parts[i] as Made;
        const b = parts[j] as Made;
        if (apart(boxOf(a), boxOf(b), design.gap + 0.1)) continue;
        const both = a.world.intersect(b.world);
        bin.push(both);
        const volume = both.isEmpty() ? 0 : both.volume();
        const between = volume > 0.001 ? 0 : a.world.minGap(b.world, design.gap + 0.3);
        if (between < 0.06) {
          touching.get(a.id)?.add(b.id);
          touching.get(b.id)?.add(a.id);
        }
        if (between < design.gap + 0.06) {
          resting.get(a.id)?.add(b.id);
          resting.get(b.id)?.add(a.id);
        }
        if (volume > limitsOf.overlap) overlaps.push({ a, b, volume, box: both.boundingBox() });
      }
    }
    const held = new Set(grounded);
    const queue = [...grounded];
    while (queue.length > 0) {
      const at = queue.pop() as string;
      for (const next of resting.get(at) ?? []) {
        if (!held.has(next)) {
          held.add(next);
          queue.push(next);
        }
      }
    }
    const floating = parts.filter((one) => !held.has(one.id) && one.min[2] > 0.05);
    for (const one of floating) checks.push({ id: `loose-${one.id}`, group: "print", answer: "problem", say: `${name(one.id)} floats ${mm(one.min[2])} mm above the bed with nothing under it: it'd be printed on thin air.`, parts: [one.id], at: boxOf(one) });

    const flatBad: string[] = [];
    const hangs: { id: string; area: number; box: Box3 }[] = [];
    const thins: { id: string; box: Box3 }[] = [];
    const pieces: { id: string; count: number }[] = [];
    for (const one of parts) {
      if (grounded.has(one.id)) {
        const contact = one.world.slice(one.min[2] + 0.01);
        bin.push(contact);
        const shadow = one.world.project();
        bin.push(shadow);
        const area = contact.area();
        if (area < limitsOf.flatLeast || area < shadow.area() * limitsOf.flatShare) {
          flatBad.push(one.id);
          checks.push({ id: `flat-${one.id}`, group: "print", answer: "problem", say: `${name(one.id)} touches the bed on only ${mm(area)} mm²: it needs a flat face to sit on. Turn it, or cut its underside flat.`, parts: [one.id], at: { min: one.min, max: [one.max[0], one.max[1], one.min[2] + 1] } });
        }
      }
      const hanging = overhangsOf(one.world.getMesh());
      if (hanging.length > 0) {
        const below = hanging.map((tri): V3 => [tri.at[0], tri.at[1], tri.at[2] - design.gap - 0.12]);
        const propped = new Array<boolean>(hanging.length).fill(false);
        for (const other of parts) {
          if (other === one || apart(boxOf(one), boxOf(other), design.gap + 0.2)) continue;
          other.world.windingNumber(below).forEach((wound, at) => {
            if (wound !== 0) propped[at] = true;
          });
        }
        const bare = hanging.filter((_tri, at) => propped[at] !== true);
        const area = bare.reduce((sum, tri) => sum + tri.area, 0);
        if (area > limitsOf.overhangFine) hangs.push({ id: one.id, area, box: union(bare.map((tri) => tri.box)) });
      }
      const stood = thinIn(one.world, one.min[2], one.max[2], bin);
      let thin: Box3 | null = stood === null ? null : { min: [stood.rect.min[0], stood.rect.min[1], stood.z - 0.5], max: [stood.rect.max[0], stood.rect.max[1], stood.z + 0.5] };
      if (thin === null) {
        const onSide = one.world.transform(rotation("y", -90));
        bin.push(onSide);
        const side = thinIn(onSide, one.min[0], one.max[0], bin);
        if (side !== null) thin = { min: [side.z - 0.5, side.rect.min[1], -side.rect.max[0]], max: [side.z + 0.5, side.rect.max[1], -side.rect.min[0]] };
      }
      if (thin !== null) thins.push({ id: one.id, box: thin });
      const split = one.local.decompose();
      for (const piece of split) bin.push(piece);
      if (split.length > 1 && split.length <= 60) {
        const lowest = Math.min(...split.map((piece) => piece.boundingBox().min[2]));
        const off = split.filter((piece) => piece.boundingBox().min[2] > lowest + 0.05).length;
        if (off > 0) pieces.push({ id: one.id, count: off });
      }
    }
    for (const hang of hangs) checks.push({ id: `overhang-${hang.id}`, group: "print", answer: hang.area >= limitsOf.overhangBad ? "problem" : "unknown", say: hang.area >= limitsOf.overhangBad ? `${name(hang.id)} has ${mm(hang.area / 100)} cm² hanging out past 45 degrees with nothing under it: it'll need supports, or turning so that face is on the bed.` : `${name(hang.id)} has a small overhang past 45 degrees (${whole(hang.area)} mm²), like the top of a hole on its side: it may bridge, or may droop.`, parts: [hang.id], at: hang.box });
    for (const thin of thins) checks.push({ id: `walls-${thin.id}`, group: "print", answer: "problem", say: `${name(thin.id)} has a wall thinner than ${limitsOf.wall} mm, two widths of the ${nozzle} mm nozzle: it may print as one weak line, or not at all.`, parts: [thin.id], at: thin.box });
    for (const piece of pieces) checks.push({ id: `pieces-${piece.id}`, group: "print", answer: "problem", say: `${name(piece.id)} is in separate pieces, and ${piece.count === 1 ? "one of them isn't" : `${piece.count} of them aren't`} on the bed or joined to the rest.`, parts: [piece.id], at: null });
    if (flatBad.length === 0 && floating.length === 0 && under.length === 0) checks.push({ id: "sits", group: "print", answer: "fine", say: parts.length === 1 ? "It sits flat on the bed." : "Every part sits flat on the bed, or on another part that does.", parts: [], at: null });
    if (hangs.length === 0) checks.push({ id: "overhang", group: "print", answer: "fine", say: "Nothing hangs out past 45 degrees, so it needs no supports.", parts: [], at: null });
    if (thins.length === 0) checks.push({ id: "walls", group: "print", answer: "fine", say: `No wall is thinner than ${limitsOf.wall} mm, two widths of the nozzle.`, parts: [], at: null });

    const moving = new Set<string>();
    const geared = new Set<string>();
    const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    for (const joint of design.joints) if (joint.on !== null && joint.kind !== "fixed") moving.add(pairKey(joint.part, joint.on));
    const jointPart = new Map(design.joints.map((joint) => [joint.id, joint.part]));
    for (const link of design.links) {
      if (link.kind !== "ratio") continue;
      const a = jointPart.get(link.from);
      const b = jointPart.get(link.to);
      if (a !== undefined && b !== undefined && !moving.has(pairKey(a, b))) geared.add(pairKey(a, b));
    }
    for (const key of geared) {
      const [first, second] = key.split("|") as [string, string];
      const a = parts.find((one) => one.id === first);
      const b = parts.find((one) => one.id === second);
      if (a === undefined || b === undefined || overlaps.some((hit) => pairKey(hit.a.id, hit.b.id) === key) || apart(boxOf(a), boxOf(b), 2)) continue;
      const play = a.world.minGap(b.world, 2);
      if (play < limitsOf.teethPlay) checks.push({ id: `teeth-${first}-${second}`, group: "fit", answer: "problem", say: `${name(first)} and ${name(second)} have only ${Number(play.toFixed(2))} mm between their teeth: they'd bind. Move them a little apart.`, parts: [first, second], at: union([boxOf(a), boxOf(b)]) });
      else if (play < design.gap - 0.03) checks.push({ id: `teeth-${first}-${second}`, group: "fit", answer: "fine", say: `${name(first)} and ${name(second)} have ${Number(play.toFixed(2))} mm of play between their teeth: right for gears printed apart and put together, too close to print in place.`, parts: [first, second], at: null });
      else checks.push({ id: `teeth-${first}-${second}`, group: "fit", answer: "fine", say: `${name(first)} and ${name(second)} have ${Number(play.toFixed(2))} mm between their teeth, at least the gap.`, parts: [first, second], at: null });
    }
    for (const hit of overlaps) checks.push({ id: `overlap-${hit.a.id}-${hit.b.id}`, group: "fit", answer: "problem", say: `${name(hit.a.id)} and ${name(hit.b.id)} overlap by ${hit.volume < 10 ? mm(hit.volume) : whole(hit.volume)} mm³: printed like this they'd be one piece. Move one, or cut one out of the other.`, parts: [hit.a.id, hit.b.id], at: hit.box });
    let roomy = 0;
    for (const key of moving) {
      const [first, second] = key.split("|") as [string, string];
      const a = parts.find((one) => one.id === first);
      const b = parts.find((one) => one.id === second);
      if (a === undefined || b === undefined || overlaps.some((hit) => pairKey(hit.a.id, hit.b.id) === key)) continue;
      const gap = a.world.minGap(b.world, design.gap + 2);
      if (gap < design.gap - 0.03) checks.push({ id: `gap-${first}-${second}`, group: "fit", answer: "problem", say: `${name(first)} and ${name(second)} are meant to move, and there's only ${Number(gap.toFixed(2))} mm between them: under the gap of ${design.gap} mm, so they may print stuck together.`, parts: [first, second], at: union([boxOf(a), boxOf(b)]) });
      else roomy += 1;
    }
    if (roomy > 0) checks.push({ id: "gaps", group: "fit", answer: "fine", say: `${roomy === 1 ? "The parts that move against each other have" : `All ${roomy} pairs of parts that move against each other have`} at least the gap of ${design.gap} mm.`, parts: [], at: null });
    if (overlaps.length === 0 && parts.length > 1) checks.push({ id: "overlap", group: "fit", answer: "fine", say: "No two parts overlap.", parts: [], at: null });

    const cuts = cutsOf(design);
    const onPico = new Set(picoHoles(cuts.holes));
    if (onPico.size > 0) {
      const first = [...onPico][0] as (typeof cuts.holes)[number];
      checks.push({ id: `pico-${first.part}`, group: "fit", answer: "fine", say: `${name(first.part)} has holes ${pico.holesWide} by ${pico.holesLong} mm apart: the Pico's mounting holes, which are ${pico.holeD} mm, for M2 screws.`, parts: [first.part], at: null });
    }
    const seen = new Set<string>();
    for (const hole of cuts.holes) {
      if (onPico.has(hole) || hole.d > 12) continue;
      if (parts.some((other) => other.id !== hole.part && !apart({ min: hole.at, max: hole.at }, boxOf(other), 0.01) && other.world.windingNumber([hole.at])[0] !== 0)) continue;
      const key = `${hole.part}:${hole.d.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const fit = holeFit(hole.d);
      const count = cuts.holes.filter((other) => other.part === hole.part && other.d.toFixed(2) === hole.d.toFixed(2)).length;
      const r = hole.d / 2 + 1;
      checks.push({ id: `hole-${key}`, group: "fit", answer: fit.answer, say: `${name(hole.part)} has ${count === 1 ? "a" : `${count} holes of`} ${Number(hole.d.toFixed(2))} mm${count === 1 ? " hole" : ""}${fit.say}.`, parts: [hole.part], at: { min: [hole.at[0] - r, hole.at[1] - r, hole.at[2] - r], max: [hole.at[0] + r, hole.at[1] + r, hole.at[2] + r] }, ...(fit.answer === "unknown" ? { lookUp: "Screw holes: M2 2.4, M2.5 2.9, M3 3.4, M4 4.5, M5 5.5 mm for the normal fit." } : {}) });
    }
    for (const pocket of cuts.pockets) {
      const fit = picoPocket(pocket);
      if (fit === null) continue;
      checks.push({ id: `pocket-${pocket.part}`, group: "fit", answer: fit.fits ? "fine" : "problem", say: fit.fits ? `A Pico (${pico.long} by ${pico.wide} mm) drops into ${name(pocket.part)} with ${Number(fit.spare.toFixed(2))} mm to spare each side.` : `${name(pocket.part)}'s pocket is ${mm(pocket.size[0])} by ${mm(pocket.size[1])} mm: a Pico is ${pico.long} by ${pico.wide}, and wants ${pico.clearance} mm of room each side.`, parts: [pocket.part], at: null });
    }

    const group = new Map<string, string>();
    for (const one of parts) {
      if (group.has(one.id)) continue;
      const stack = [one.id];
      group.set(one.id, one.id);
      while (stack.length > 0) for (const next of touching.get(stack.pop() as string) ?? []) if (!group.has(next)) {
        group.set(next, one.id);
        stack.push(next);
      }
    }
    let stands = 0;
    let judged = 0;
    for (const root of new Set(group.values())) {
      const mine = parts.filter((one) => group.get(one.id) === root);
      const feet = mine.filter((one) => grounded.has(one.id));
      if (feet.length === 0) continue;
      const slices = feet.map((one) => {
        const slice = one.world.slice(one.min[2] + 0.01);
        bin.push(slice);
        return slice;
      });
      const base = slices.length === 1 ? (slices[0] as Flat) : wasm.CrossSection.union(slices);
      if (slices.length > 1) bin.push(base);
      if (base.area() < limitsOf.flatLeast) continue;
      const hull = base.hull();
      bin.push(hull);
      const outline = hull.toPolygons()[0];
      if (outline === undefined || outline.length < 3) continue;
      let weight = 0;
      const mass: V3 = [0, 0, 0];
      for (const one of mine) {
        const centre = centroid(one.world.getMesh());
        weight += centre.volume;
        for (let k = 0; k < 3; k += 1) mass[k] = (mass[k] as number) + centre.at[k] * centre.volume;
      }
      if (weight <= 0) continue;
      const over: [number, number] = [mass[0] / weight, mass[1] / weight];
      const margin = insideHull(over, outline);
      judged += 1;
      const who = mine.length === 1 ? name((mine[0] as Made).id) : `${name((feet[0] as Made).id)} and what's on it`;
      const at: Box3 = { min: [over[0] - 2, over[1] - 2, 0], max: [over[0] + 2, over[1] + 2, mass[2] / weight] };
      if (margin < 0) checks.push({ id: `stand-${root}`, group: "stand", answer: "problem", say: `${who} would tip over: its weight sits ${mm(-margin)} mm outside its base.`, parts: mine.map((one) => one.id), at });
      else if (margin < limitsOf.standNear) checks.push({ id: `stand-${root}`, group: "stand", answer: "unknown", say: `${who} only just stands: its weight is ${mm(margin)} mm inside the edge of its base, so a knock would tip it.`, parts: mine.map((one) => one.id), at });
      else stands += 1;
    }
    if (judged > 0 && stands === judged) checks.push({ id: "stand", group: "stand", answer: "fine", say: judged === 1 ? "It stands: its weight sits over its base." : "Every part stands: each one's weight sits over its own base.", parts: [], at: null });

    const volume = parts.reduce((sum, one) => sum + one.volume, 0);
    const area = parts.reduce((sum, one) => sum + one.area, 0);
    const shell = Math.min(volume, area * assumed.walls * assumed.line);
    const used = shell + (volume - shell) * assumed.infill;
    const grams = (used / 1000) * filament.density;
    const metres = used / (Math.PI * (filament.d / 2) ** 2) / 1000;
    const tall = Math.max(...parts.map((one) => one.max[2]));
    const minutes = (used / assumed.flow + (tall / assumed.layer) * assumed.perLayer) / 60;
    const time = minutes < 50 ? `${Math.max(5, Math.round(minutes / 5) * 5)} minutes` : `${Number((Math.round(minutes / 15) / 4).toFixed(2))} hours`;
    checks.push({ id: "estimate", group: "cost", answer: "unknown", say: `Roughly ${grams < 10 ? mm(grams) : whole(grams)} g of filament (about ${metres < 10 ? mm(metres) : whole(metres)} m) and around ${time}. A rough sum from its volume and surface, not a slice: it could be out by half.`, parts: [], at: null, lookUp: `Worked out for ${assumed.walls} walls, ${assumed.infill * 100}% infill and ${assumed.layer} mm layers in PLA.` });
  } finally {
    for (const one of bin) {
      try {
        one.delete();
      } catch {
        continue;
      }
    }
  }
  return checks;
}
