import { cross, dot, length, sub, unit } from "./camera.js";
import type { V3 } from "./pose.js";

export type Skin = { positions: ArrayLike<number>; indices: ArrayLike<number> };
export type Pick = { at: V3; facing: V3 };
export type Face = { tris: number[]; area: number; normal: V3; middle: V3; min: V3; max: V3; kind: "flat" | "round" | "hole"; inward: boolean; across: number };
export type Rim = { a: number; b: number; long: number; inward: boolean };
export type Faces = { skin: Skin; faces: Face[]; faceOf: Int32Array; rims: Rim[] };

const flatWithin = Math.cos((1.5 * Math.PI) / 180);
const bendWithin = Math.cos((16 * Math.PI) / 180);
const alike = 0.4;
export const screwMost = 12;

export const cornerOf = (skin: Skin, at: number): V3 => {
  const from = (skin.indices[at] as number) * 3;
  return [skin.positions[from] as number, skin.positions[from + 1] as number, skin.positions[from + 2] as number];
};

export function nearestOn(p: V3, a: V3, b: V3, c: V3): V3 {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const mix = (from: V3, dir: V3, by: number): V3 => [from[0] + dir[0] * by, from[1] + dir[1] * by, from[2] + dir[2] * by];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return mix(a, ab, d1 / (d1 - d3));
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return mix(a, ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return mix(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const total = va + vb + vc;
  return total === 0 ? a : mix(mix(a, ab, vb / total), ac, vc / total);
}

export function facesOf(skin: Skin): Faces {
  const count = skin.indices.length / 3;
  const welded = new Map<string, number>();
  const same = new Int32Array(skin.positions.length / 3);
  for (let at = 0; at < same.length; at += 1) {
    const key = `${Math.round((skin.positions[at * 3] as number) * 2000)},${Math.round((skin.positions[at * 3 + 1] as number) * 2000)},${Math.round((skin.positions[at * 3 + 2] as number) * 2000)}`;
    const held = welded.get(key);
    if (held === undefined) welded.set(key, at);
    same[at] = held ?? at;
  }
  const normals: V3[] = [];
  const areas = new Float64Array(count);
  const edges = new Map<number, number[]>();
  for (let tri = 0; tri < count; tri += 1) {
    const [a, b, c] = [cornerOf(skin, tri * 3), cornerOf(skin, tri * 3 + 1), cornerOf(skin, tri * 3 + 2)];
    const across = cross(sub(b, a), sub(c, a));
    areas[tri] = length(across) / 2;
    normals.push(unit(across));
    for (let k = 0; k < 3; k += 1) {
      const from = same[skin.indices[tri * 3 + k] as number] as number;
      const to = same[skin.indices[tri * 3 + ((k + 1) % 3)] as number] as number;
      const key = Math.min(from, to) * same.length + Math.max(from, to);
      const list = edges.get(key);
      if (list === undefined) edges.set(key, [tri]);
      else list.push(tri);
    }
  }
  const beside: number[][] = Array.from({ length: count }, () => []);
  for (const list of edges.values()) if (list.length === 2) {
    (beside[list[0] as number] as number[]).push(list[1] as number);
    (beside[list[1] as number] as number[]).push(list[0] as number);
  }
  const flatOf = new Int32Array(count).fill(-1);
  const flats: { normal: V3; area: number; tris: number[] }[] = [];
  const order = Array.from({ length: count }, (_none, tri) => tri).sort((a, b) => (areas[b] as number) - (areas[a] as number));
  for (const seed of order) {
    if ((flatOf[seed] as number) >= 0) continue;
    const id = flats.length;
    const normal = normals[seed] as V3;
    const flat = { normal, area: 0, tris: [] as number[] };
    const stack = [seed];
    flatOf[seed] = id;
    while (stack.length > 0) {
      const tri = stack.pop() as number;
      flat.tris.push(tri);
      flat.area += areas[tri] as number;
      for (const next of beside[tri] as number[]) if ((flatOf[next] as number) < 0 && ((areas[next] as number) < 1e-6 || dot(normal, normals[next] as V3) > flatWithin)) {
        flatOf[next] = id;
        stack.push(next);
      }
    }
    flats.push(flat);
  }
  const parent = flats.map((_one, at) => at);
  const top = (at: number): number => {
    let here = at;
    while (parent[here] !== here) here = parent[here] as number;
    parent[at] = here;
    return here;
  };
  const hollow = new Set<number>();
  const pairs: { a: number; b: number; long: number; inward: boolean }[] = [];
  for (const [key, list] of edges) {
    if (list.length !== 2) continue;
    const [first, second] = list as [number, number];
    const a = flatOf[first] as number;
    const b = flatOf[second] as number;
    if (a === b) continue;
    const from = Math.floor(key / same.length) * 3;
    const to = (key % same.length) * 3;
    const long = Math.hypot((skin.positions[from] as number) - (skin.positions[to] as number), (skin.positions[from + 1] as number) - (skin.positions[to + 1] as number), (skin.positions[from + 2] as number) - (skin.positions[to + 2] as number));
    const edge: V3 = [skin.positions[from] as number, skin.positions[from + 1] as number, skin.positions[from + 2] as number];
    const others = [0, 1, 2].map((k) => cornerOf(skin, second * 3 + k));
    const inward = Math.max(...others.map((p) => dot(sub(p, edge), normals[first] as V3))) > 1e-4;
    pairs.push({ a, b, long, inward });
    const [big, small] = [Math.max((flats[a] as { area: number }).area, (flats[b] as { area: number }).area), Math.min((flats[a] as { area: number }).area, (flats[b] as { area: number }).area)];
    if (dot((flats[a] as { normal: V3 }).normal, (flats[b] as { normal: V3 }).normal) > bendWithin && small > big * alike) {
      parent[top(a)] = top(b);
      if (inward) hollow.add(a);
    }
  }
  const idOf = new Map<number, number>();
  const faces: Face[] = [];
  const faceOf = new Int32Array(count);
  const members: number[][] = [];
  flats.forEach((flat, at) => {
    const root = top(at);
    let id = idOf.get(root);
    if (id === undefined) {
      id = faces.length;
      idOf.set(root, id);
      faces.push({ tris: [], area: 0, normal: flat.normal, middle: [0, 0, 0], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], kind: "flat", inward: false, across: 0 });
      members.push([]);
    }
    (members[id] as number[]).push(at);
    const face = faces[id] as Face;
    face.area += flat.area;
    for (const tri of flat.tris) {
      face.tris.push(tri);
      faceOf[tri] = id;
      for (let k = 0; k < 3; k += 1) {
        const p = cornerOf(skin, tri * 3 + k);
        for (let axis = 0; axis < 3; axis += 1) {
          face.min[axis] = Math.min(face.min[axis] as number, p[axis] as number);
          face.max[axis] = Math.max(face.max[axis] as number, p[axis] as number);
          face.middle[axis] = (face.middle[axis] as number) + ((p[axis] as number) * (areas[tri] as number)) / 3;
        }
      }
    }
  });
  faces.forEach((face, id) => {
    for (let axis = 0; axis < 3; axis += 1) face.middle[axis] = (face.middle[axis] as number) / Math.max(1e-9, face.area);
    const mine = members[id] as number[];
    if (mine.length < 2) return;
    const sum: V3 = [0, 0, 0];
    for (const at of mine) for (let axis = 0; axis < 3; axis += 1) sum[axis] = (sum[axis] as number) + ((flats[at] as { normal: V3 }).normal[axis] as number) * (flats[at] as { area: number }).area;
    const round = length(sum) <= face.area * 0.2;
    face.normal = round ? [0, 0, 0] : unit(sum);
    face.inward = mine.some((at) => hollow.has(at));
    face.kind = round && face.inward ? "hole" : "round";
    const spans = [0, 1, 2].map((axis) => (face.max[axis] as number) - (face.min[axis] as number)).sort((a, b) => a - b);
    face.across = Math.abs((spans[0] as number) - (spans[1] as number)) < 0.12 * (spans[1] as number) ? (spans[1] as number) : (spans[2] as number);
  });
  const rims = new Map<string, Rim>();
  for (const pair of pairs) {
    const [a, b] = [idOf.get(top(pair.a)) as number, idOf.get(top(pair.b)) as number];
    if (a === b) continue;
    const key = `${Math.min(a, b)}|${Math.max(a, b)}|${pair.inward}`;
    const held = rims.get(key);
    if (held === undefined) rims.set(key, { a: Math.min(a, b), b: Math.max(a, b), long: pair.long, inward: pair.inward });
    else held.long += pair.long;
  }
  return { skin, faces, faceOf, rims: [...rims.values()] };
}

export function faceAt(all: Faces, pick: Pick): number | null {
  let best: { face: number; far: number } | null = null;
  const { skin } = all;
  for (let tri = 0; tri < all.faceOf.length; tri += 1) {
    const [a, b, c] = [cornerOf(skin, tri * 3), cornerOf(skin, tri * 3 + 1), cornerOf(skin, tri * 3 + 2)];
    const facing = unit(cross(sub(b, a), sub(c, a)));
    if (dot(facing, pick.facing) < 0.9) continue;
    const far = length(sub(pick.at, nearestOn(pick.at, a, b, c)));
    if (best === null || far < best.far - 1e-6) best = { face: all.faceOf[tri] as number, far };
  }
  return best?.face ?? null;
}

export function pickOf(all: Faces, id: number, toward: V3 | null = null): Pick {
  const face = all.faces[id] as Face;
  let best: { at: V3; facing: V3; far: number } | null = null;
  const want = toward ?? face.middle;
  for (const tri of face.tris) {
    const [a, b, c] = [cornerOf(all.skin, tri * 3), cornerOf(all.skin, tri * 3 + 1), cornerOf(all.skin, tri * 3 + 2)];
    const at = nearestOn(want, a, b, c);
    const far = length(sub(at, want));
    if (best === null || far < best.far) best = { at, facing: unit(cross(sub(b, a), sub(c, a))), far };
  }
  return best === null ? { at: face.middle, facing: face.normal } : { at: best.at, facing: best.facing };
}

export type Guess = { held: Pick[]; push: Pick; spot: boolean };

export function guessOf(all: Faces): Guess | null {
  const { faces, rims } = all;
  if (faces.length < 2) return null;
  const biggest = Math.max(...faces.map((one) => one.area));
  const every = faces.map((face, id) => ({ face, id })).filter((one) => one.face.kind === "flat" && one.face.area >= 4);
  const flat = every.filter((one) => one.face.area >= biggest * 0.04);
  if (every.length < 2) return null;
  const over = (rim: Rim, id: number) => (rim.a === id ? rim.b : rim.a);
  const cup = (id: number) => rims.filter((rim) => {
    if (!rim.inward || (rim.a !== id && rim.b !== id)) return false;
    const other = faces[over(rim, id)] as Face;
    return other.kind === "flat" || (other.kind === "round" && other.inward);
  });
  const wallsOf = (id: number) => cup(id).flatMap((rim) => {
    const other = over(rim, id);
    return (faces[other] as Face).kind === "flat" ? [other] : rims.filter((one) => one.a === other || one.b === other).map((one) => over(one, other)).filter((one) => one !== id && (faces[one] as Face).kind === "flat" && Math.abs(dot((faces[one] as Face).normal, (faces[id] as Face).normal)) < 0.5 && dot(sub((faces[one] as Face).middle, (faces[id] as Face).middle), (faces[id] as Face).normal) > 0);
  });
  const share = (one: { face: Face; id: number }) => cup(one.id).reduce((sum, rim) => sum + rim.long, 0) / (4 * Math.sqrt(one.face.area));
  const holes = faces.map((face, id) => ({ face, id })).filter((one) => one.face.kind === "hole" && one.face.across <= screwMost).slice(0, 4);
  const through = holes[0] === undefined ? null : [0, 1, 2].map((k) => Math.abs(((holes[0] as { face: Face }).face.max[k] as number) - ((holes[0] as { face: Face }).face.min[k] as number) - (holes[0] as { face: Face }).face.across));
  const along = through === null ? -1 : through.indexOf(Math.max(...through));
  const cupped = flat.filter((one) => along < 0 || Math.abs(one.face.normal[along] as number) < 0.3).map((one) => ({ ...one, share: share(one) })).filter((one) => one.share > 0.12).sort((a, b) => b.share * Math.sqrt(b.face.area) - a.share * Math.sqrt(a.face.area))[0];
  const against = (normal: V3, not: number) => every.filter((one) => one.id !== not && dot(one.face.normal, normal) > 0.98).sort((a, b) => b.face.area - a.face.area)[0];
  if (cupped !== undefined) {
    const wall = wallsOf(cupped.id).map((id) => faces[id] as Face).sort((a, b) => b.area - a.area)[0];
    const back = wall === undefined ? undefined : against([-wall.normal[0], -wall.normal[1], -wall.normal[2]], cupped.id);
    if (holes.length > 0) return { held: holes.map((one) => pickOf(all, one.id)), push: pickOf(all, cupped.id), spot: false };
    if (back !== undefined) return { held: [pickOf(all, back.id)], push: pickOf(all, cupped.id), spot: false };
  }
  const min: V3 = [0, 1, 2].map((k) => Math.min(...faces.map((one) => one.min[k] as number))) as V3;
  const max: V3 = [0, 1, 2].map((k) => Math.max(...faces.map((one) => one.max[k] as number))) as V3;
  const size = [0, 1, 2].map((k) => (max[k] as number) - (min[k] as number)) as V3;
  const long = size.indexOf(Math.max(...size));
  const low: V3 = [0, 0, 0];
  low[long] = -1;
  const ends = holes.length > 0 ? holes.map((one) => one.id) : [against(low, -1)?.id].filter((id): id is number => id !== undefined);
  if (ends.length === 0) ends.push([...every].sort((a, b) => b.face.area - a.face.area)[0]?.id ?? 0);
  const from = (faces[ends[0] as number] as Face).middle;
  const top = flat.filter((one) => !ends.includes(one.id) && Math.abs(one.face.normal[long] as number) < 0.3).sort((a, b) => b.face.area + (b.face.normal[2] > 0.9 ? 0.1 : 0) - a.face.area - (a.face.normal[2] > 0.9 ? 0.1 : 0))[0] ?? every.find((one) => !ends.includes(one.id));
  if (top === undefined) return null;
  const toward: V3 = [...top.face.middle];
  toward[long] = Math.abs((max[long] as number) - (from[long] as number)) > Math.abs((min[long] as number) - (from[long] as number)) ? (max[long] as number) - 5 : (min[long] as number) + 5;
  return { held: ends.map((id) => pickOf(all, id)), push: pickOf(all, top.id, toward), spot: true };
}

export function faceWords(all: Faces, id: number, facing: V3): string {
  const face = all.faces[id] as Face;
  const span = [0, 1, 2].map((k) => (face.max[k] as number) - (face.min[k] as number));
  const mm = (value: number) => String(Number(value.toFixed(value < 10 ? 1 : 0)));
  if (face.kind === "hole") return `the ${mm(face.across)} mm hole`;
  if (face.kind === "round") return face.inward ? "an inside curve" : "a round side";
  const axis = [0, 1, 2].find((k) => Math.abs(facing[k] as number) > 0.98);
  if (axis === undefined) return "a sloping face";
  const way = (facing[axis] as number) > 0 ? 1 : 0;
  const reach = Math.max(...all.faces.map((one) => Math.max(...[one.min, one.max].map((p) => dot(p, face.normal)))));
  const outer = dot(face.middle, face.normal) > reach - 0.05;
  const names = [["left side", "right side"], ["front", "back"], ["underside", "top"]] as const;
  const looks = [["left", "right"], ["forward", "back"], ["down", "up"]] as const;
  const sides = span.filter((one) => one > 0.05).sort((a, b) => a - b);
  const size = sides.length === 2 ? `, ${mm(sides[0] as number)} by ${mm(sides[1] as number)} mm` : "";
  return outer ? `the ${names[axis]?.[way] ?? "side"}${size}` : `an inside face looking ${looks[axis]?.[way] ?? "out"}${size}`;
}
