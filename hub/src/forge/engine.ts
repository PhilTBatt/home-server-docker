import { envOf, evalNum, type Design, type Env, type Num, type Part, type Shape, type Vec } from "./model.js";
import { camOutline, gearOutline, pitchRadius, rackOutline, ratchetOutline, textSquares, type P2 } from "./outlines.js";
import { boxOf, placed, type Mat, type V3 } from "./pose.js";

export type Solid3 = {
  add(other: Solid3): Solid3;
  subtract(other: Solid3): Solid3;
  intersect(other: Solid3): Solid3;
  transform(m: number[]): Solid3;
  translate(v: number[]): Solid3;
  hull(): Solid3;
  decompose(): Solid3[];
  isEmpty(): boolean;
  numTri(): number;
  volume(): number;
  genus(): number;
  surfaceArea(): number;
  boundingBox(): { min: V3; max: V3 };
  calculateNormals(minSharpAngle?: number): Solid3;
  getMesh(): { numProp: number; vertProperties: Float32Array; triVerts: Uint32Array; runIndex: Uint32Array; runOriginalID: Uint32Array };
  minGap(other: Solid3, searchLength: number): number;
  windingNumber(points: number[][]): number[];
  rayCast(origin: number[], endpoint: number[]): { distance: number; crossing: number }[];
  asOriginal(): Solid3;
  originalID(): number;
  slice(height?: number): Flat;
  project(): Flat;
  trimByPlane(normal: number[], offset?: number): Solid3;
  status(): unknown;
  delete(): void;
};
export type Flat = {
  extrude(height: number, divisions?: number, twist?: number, scaleTop?: number | number[], center?: boolean): Solid3;
  revolve(quality?: number, degrees?: number): Solid3;
  offset(delta: number, join?: string, miter?: number, quality?: number): Flat;
  translate(v: number[]): Flat;
  subtract(other: Flat): Flat;
  add(other: Flat): Flat;
  area(): number;
  isEmpty(): boolean;
  bounds(): { min: [number, number]; max: [number, number] };
  toPolygons(): [number, number][][];
  hull(): Flat;
  delete(): void;
};
export type Wasm = {
  Manifold: {
    cube(size: number[], center?: boolean): Solid3;
    cylinder(height: number, low: number, high?: number, quality?: number, center?: boolean): Solid3;
    sphere(radius: number, quality?: number): Solid3;
    union(all: Solid3[]): Solid3;
    hull(all: Solid3[]): Solid3;
  };
  CrossSection: { new (contours: P2[] | P2[][], rule?: string): Flat; square(size: number[], center?: boolean): Flat; circle(radius: number, quality?: number): Flat; union(all: Flat[]): Flat };
};

export type Drawn = { id: string; positions: Float32Array; normals: Float32Array; indices: Uint32Array; min: V3; max: V3 };
export type Made = { id: string; key: string; local: Solid3; world: Solid3; rest: Mat; min: V3; max: V3; volume: number; area: number; triangles: number };
export type Built = { parts: Made[]; problems: { id: string; problem: string }[]; free(): void; take(key: string): Solid3 | null };

export function keyOf(design: Design, part: Part): string {
  return JSON.stringify([part.shape, design.sizes, design.gap]);
}

export const mostTriangles = 240000;
export const sharpAngle = 38;

export function segmentsFor(radius: number): number {
  return Math.max(24, Math.min(96, Math.ceil(radius * 1.2) * 4));
}

export function createEngine(wasm: Wasm) {
  const { Manifold, CrossSection } = wasm;

  function make(design: Design, part: Part, bin: { delete(): void }[]): Solid3 {
    const env: Env = envOf(design);
    const n = (value: Num): number => evalNum(value, env) ?? 0;
    const vec = (value: Vec | undefined): V3 => (value === undefined ? [0, 0, 0] : [n(value[0]), n(value[1]), n(value[2])]);
    const keep = <T extends { delete(): void }>(thing: T): T => {
      bin.push(thing);
      return thing;
    };
    const flat = (points: P2[]): Flat => keep(new CrossSection(points, "Positive"));
    const bored = (outline: Flat, bore: number, height: number): Solid3 => {
      const solid = keep(outline.extrude(height));
      if (bore <= 0) return solid;
      const hole = keep(Manifold.cylinder(height + 2, bore, bore, segmentsFor(bore)));
      return keep(solid.subtract(keep(hole.translate([0, 0, -1]))));
    };
    const all = (parts: Solid3[]): Solid3 => (parts.length === 1 ? (parts[0] as Solid3) : keep(Manifold.union(parts)));
    const solid = (shape: Shape): Solid3 => {
      let made: Solid3;
      switch (shape.kind) {
        case "box": {
          const size = vec(shape.size);
          const round = Math.min(shape.round === undefined ? 0 : n(shape.round), Math.min(...size) / 2 - 0.01);
          if (round > 0.01) {
            const corners: Solid3[] = [];
            const ball = keep(Manifold.sphere(round, 16));
            for (let corner = 0; corner < 8; corner += 1) corners.push(keep(ball.translate([(corner & 1 ? 1 : -1) * (size[0] / 2 - round), (corner & 2 ? 1 : -1) * (size[1] / 2 - round), corner & 4 ? size[2] - round : round])));
            made = keep(Manifold.hull(corners));
          } else made = keep(keep(Manifold.cube(size, true)).translate([0, 0, size[2] / 2]));
          break;
        }
        case "cylinder": {
          const r = n(shape.r);
          const h = n(shape.h);
          const round = Math.min(shape.round === undefined ? 0 : n(shape.round), r - 0.01, h / 2 - 0.01);
          if (round > 0.01) {
            const profile: P2[] = [[0, 0]];
            const steps = 6;
            for (let k = 0; k <= steps; k += 1) profile.push([r - round + round * Math.sin((Math.PI / 2) * (k / steps)), round - round * Math.cos((Math.PI / 2) * (k / steps))]);
            for (let k = 0; k <= steps; k += 1) profile.push([r - round + round * Math.cos((Math.PI / 2) * (k / steps)), h - round + round * Math.sin((Math.PI / 2) * (k / steps))]);
            profile.push([0, h]);
            made = keep(flat(profile).revolve(segmentsFor(r)));
          } else made = keep(Manifold.cylinder(h, r, r, segmentsFor(r)));
          break;
        }
        case "sphere": {
          const r = n(shape.r);
          made = keep(keep(Manifold.sphere(r, segmentsFor(r))).translate([0, 0, r]));
          break;
        }
        case "cone": {
          const r = n(shape.r);
          made = keep(Manifold.cylinder(n(shape.h), r, Math.max(0, n(shape.top)), segmentsFor(Math.max(r, n(shape.top)))));
          break;
        }
        case "wedge": {
          const size = vec(shape.size);
          const side = flat([
            [-size[0] / 2, 0],
            [size[0] / 2, 0],
            [-size[0] / 2, size[2]],
          ]);
          const prism = keep(side.extrude(size[1], 0, 0, 1, true));
          made = keep(prism.transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]));
          break;
        }
        case "extrude": {
          let outline = flat(shape.outline.map((point) => [n(point[0]), n(point[1])] as P2));
          if (outline.isEmpty()) outline = flat([...shape.outline].reverse().map((point) => [n(point[0]), n(point[1])] as P2));
          const round = shape.round === undefined ? 0 : n(shape.round);
          if (round > 0.01) {
            const inner = keep(outline.offset(-round, "Round", 2, 24));
            if (!inner.isEmpty()) {
              const eased = keep(inner.offset(round, "Round", 2, 24));
              const outer = keep(eased.offset(round, "Round", 2, 24));
              outline = keep(outer.offset(-round, "Round", 2, 24));
            }
          }
          made = keep(outline.extrude(n(shape.h)));
          break;
        }
        case "text": {
          const squares = textSquares(shape.text, n(shape.size));
          const flats = squares.map((one) => keep(keep(CrossSection.square([one.side * 1.04, one.side * 1.04])).translate([one.x - one.side * 0.02, one.y - one.side * 0.02])));
          made = flats.length === 0 ? keep(Manifold.cube([0.1, 0.1, 0.1])) : keep(keep(CrossSection.union(flats)).extrude(n(shape.h)));
          break;
        }
        case "gear": {
          const m = n(shape.module);
          const h = n(shape.h);
          if (shape.inside === true) {
            const rim = shape.rim === undefined ? 2.5 * m + 2 : Math.max(0.6, n(shape.rim));
            const outer = pitchRadius(shape.teeth, m) + 1.25 * m + rim;
            const space = flat(gearOutline({ teeth: shape.teeth, module: m, addendum: 1.25 * m, dedendum: m, backlash: -0.05 - 0.05 * m }));
            const ring = keep(keep(CrossSection.circle(outer, segmentsFor(outer))).subtract(space));
            made = keep(ring.extrude(h));
          } else made = bored(flat(gearOutline({ teeth: shape.teeth, module: m })), n(shape.bore), h);
          break;
        }
        case "rack":
          made = keep(flat(rackOutline(shape.teeth, n(shape.module), n(shape.back))).extrude(n(shape.h)));
          break;
        case "ratchet":
          made = bored(flat(ratchetOutline(shape.teeth, n(shape.r), n(shape.depth))), n(shape.bore), n(shape.h));
          break;
        case "cam":
          made = bored(flat(camOutline(n(shape.r), n(shape.lift))), n(shape.bore), n(shape.h));
          break;
        case "join":
          made = all(shape.of.map(solid));
          break;
        case "cut": {
          const [first, ...rest] = shape.of.map(solid) as [Solid3, ...Solid3[]];
          made = rest.length === 0 ? first : keep(first.subtract(all(rest)));
          break;
        }
        case "meet": {
          const each = shape.of.map(solid);
          made = each[0] as Solid3;
          for (const other of each.slice(1)) made = keep(made.intersect(other));
          break;
        }
        case "repeat": {
          const one = solid(shape.of);
          const step = vec(shape.step);
          const copies: Solid3[] = [];
          for (let k = 0; k < shape.count; k += 1) copies.push(k === 0 ? one : keep(one.translate([step[0] * k, step[1] * k, step[2] * k])));
          made = all(copies);
          break;
        }
        default: {
          const one = solid(shape.of);
          const sweep = shape.sweep === undefined ? 360 : n(shape.sweep);
          const copies: Solid3[] = [];
          const full = Math.abs(Math.abs(sweep) - 360) < 1e-9;
          for (let k = 0; k < shape.count; k += 1) {
            const angle = full ? (sweep * k) / shape.count : shape.count === 1 ? 0 : (sweep * k) / (shape.count - 1);
            const turn: V3 = shape.around === "x" ? [angle, 0, 0] : shape.around === "y" ? [0, angle, 0] : [0, 0, angle];
            copies.push(k === 0 ? one : keep(one.transform(placed([0, 0, 0], turn))));
          }
          made = all(copies);
        }
      }
      if (shape.at === undefined && shape.turn === undefined) return made;
      return keep(made.transform(placed(vec(shape.at), vec(shape.turn))));
    };
    return solid(part.shape);
  }

  function build(design: Design, before: Built | null = null): Built {
    const env = envOf(design);
    const parts: Made[] = [];
    const problems: { id: string; problem: string }[] = [];
    const kept: { delete(): void }[] = [];
    let triangles = 0;
    for (const part of design.parts) {
      const bin: { delete(): void }[] = [];
      const key = keyOf(design, part);
      try {
        const reused = before?.take(key) ?? null;
        if (reused !== null) bin.push(reused);
        const local = reused ?? make(design, part, bin);
        const at = part.at.map((one) => evalNum(one, env) ?? 0) as V3;
        const turn = part.turn.map((one) => evalNum(one, env) ?? 0) as V3;
        const rest = placed(at, turn);
        if (local.isEmpty()) {
          problems.push({ id: part.id, problem: `${part.name} came out as nothing: what's cut away is all of it.` });
          for (const one of bin) one.delete();
          continue;
        }
        const count = local.numTri();
        if (triangles + count > mostTriangles) {
          problems.push({ id: part.id, problem: `${part.name} would take the design past ${mostTriangles} triangles: fewer copies or rounder edges left off would bring it back.` });
          for (const one of bin) one.delete();
          continue;
        }
        triangles += count;
        const world = local.transform(rest);
        const box = world.boundingBox();
        parts.push({ id: part.id, key, local, world, rest, min: box.min, max: box.max, volume: local.volume(), area: local.surfaceArea(), triangles: count });
        kept.push(world);
        for (const one of bin) if (one !== local) one.delete();
        kept.push(local);
      } catch (error) {
        if (error instanceof Error && error.name === "RuntimeError") throw error;
        for (const one of bin) {
          try {
            one.delete();
          } catch {
            continue;
          }
        }
        problems.push({ id: part.id, problem: `${part.name} couldn't be made: its shape doesn't close up.` });
      }
    }
    before?.free();
    return {
      parts,
      problems,
      free() {
        for (const one of kept) one.delete();
        kept.length = 0;
      },
      take(key) {
        const found = parts.find((one) => one.key === key && kept.includes(one.local));
        if (found === undefined) return null;
        kept.splice(kept.indexOf(found.local), 1);
        return found.local;
      },
    };
  }

  function draw(made: Made): Drawn {
    const smooth = made.local.calculateNormals(sharpAngle);
    const mesh = smooth.getMesh();
    const count = mesh.vertProperties.length / mesh.numProp;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    for (let at = 0; at < count; at += 1) {
      for (let k = 0; k < 3; k += 1) {
        positions[at * 3 + k] = mesh.vertProperties[at * mesh.numProp + k] as number;
        normals[at * 3 + k] = mesh.numProp >= 6 ? (mesh.vertProperties[at * mesh.numProp + 3 + k] as number) : 0;
      }
    }
    smooth.delete();
    const box = made.local.boundingBox();
    return { id: made.id, positions, normals, indices: new Uint32Array(mesh.triVerts), min: box.min, max: box.max };
  }

  function lump(made: Made, name: string): { name: string; positions: Float32Array; indices: Uint32Array } {
    const mesh = made.world.getMesh();
    const count = mesh.vertProperties.length / mesh.numProp;
    const positions = new Float32Array(count * 3);
    for (let at = 0; at < count; at += 1) for (let k = 0; k < 3; k += 1) positions[at * 3 + k] = mesh.vertProperties[at * mesh.numProp + k] as number;
    return { name, positions, indices: new Uint32Array(mesh.triVerts) };
  }

  return { build, draw, lump, wasm };
}

export type Engine = ReturnType<typeof createEngine>;

export function worldBox(made: Made, pose: Mat | null): { min: V3; max: V3 } {
  if (pose === null) return { min: made.min, max: made.max };
  return boxOf(pose, made.min, made.max);
}
