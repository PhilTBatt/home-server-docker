import { cutWhole, unseenCharacters } from "../../unseen.js";
import { openZip } from "../workshop/zip.js";
import { meshLimits, ModelRefused, readThreeMf, type MeshLimits, type PlateBit, type PlateMesh } from "../modellibrary/threemf.js";
import { boxOf, readStl, shellsOf, trueSize, type Box, type Mesh, type Pause, type Range, type Vec } from "./shells.js";

export type PieceId = `p${number}`;
export type Piece = { id: string; name: string; size: Vec; plate: number | null; min: Vec; max: Vec; yaw: number; middle: Vec };
export type Places = "real" | "rough";
export type Apart = { pieces: Piece[]; places: Places; joined: boolean; tooMany: number | null };
export type Taken = { apart: Apart; mesh: PlateMesh };

export const mostPieces = 40;
export const pieceNameMost = 40;
export const pieceIdPattern = /^p([1-9]|[1-3]\d|40)$/;
export const mostStlTriangles = 600_000;
export const apartLimits: MeshLimits = { ...meshLimits, vertices: 1_000_000, triangles: 2_000_000 };
export const floatsMm = 1;
export const touchMm = 0.3;
export const pieceColour = "#8c97a3";
export const tooDetailed = "That model has too much fine detail for the hub to take apart";
export const notReadable = "The hub couldn't read that model's shapes, so it can't be taken apart";

export function pieceWords(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const flat = value.slice(0, 4000).replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const cut = cutWhole(flat, most).trim();
  return cut === "" ? null : cut;
}

export function nameFrom(value: string | null): string | null {
  if (value === null) return null;
  const plain = value.replace(/\.(stl|3mf|step|stp|obj|amf)(?=$|[\s_)-])/gi, "").replace(/_+/g, " ");
  return pieceWords(plain, pieceNameMost);
}

export function distinct(names: readonly (string | null)[]): string[] {
  const given = names.map((name, index) => name ?? `Piece ${index + 1}`);
  const shared = new Map<string, number>();
  for (const name of given) shared.set(name.toLowerCase(), (shared.get(name.toLowerCase()) ?? 0) + 1);
  const used = new Set<string>();
  const seen = new Map<string, number>();
  return given.map((name) => {
    const key = name.toLowerCase();
    let shown = name;
    if ((shared.get(key) ?? 0) > 1 || used.has(key)) {
      let next = seen.get(key) ?? 0;
      do {
        next += 1;
        shown = `${pieceWords(name, pieceNameMost - 3) ?? "Piece"} ${next}`;
      } while (used.has(shown.toLowerCase()));
      seen.set(key, next);
    }
    used.add(shown.toLowerCase());
    return shown;
  });
}

function touches(a: Box, b: Box): boolean {
  return [0, 1, 2].every((axis) => a.min[axis] - b.max[axis] <= touchMm && b.min[axis] - a.max[axis] <= touchMm);
}

function standsOver(box: Box, under: Box): boolean {
  return box.min[2] - under.min[2] > floatsMm && [0, 1].every((axis) => box.min[axis] < under.max[axis] - touchMm && box.max[axis] > under.min[axis] + touchMm);
}

export function allJoined(boxes: readonly Box[]): boolean {
  const left = new Set(boxes.slice(1));
  const reached = boxes.slice(0, 1);
  for (const one of reached) {
    for (const other of left) {
      if (!touches(one, other)) continue;
      left.delete(other);
      reached.push(other);
    }
  }
  return left.size === 0;
}

export function placesOf(boxes: readonly Box[], plates: number, oneThing: boolean): Places {
  if (plates > 1 || boxes.length < 2 || !allJoined(boxes)) return "rough";
  return oneThing || boxes.some((box) => boxes.some((under) => standsOver(box, under))) ? "real" : "rough";
}

type Found = { name: string | null; plate: number | null; range: Range };

function joinedMesh(plates: readonly { mesh: Mesh; found: Found[] }[]): { mesh: Mesh; found: Found[] } {
  if (plates.length === 1) return plates[0];
  const points = plates.reduce((sum, one) => sum + one.mesh.positions.length, 0);
  const corners = plates.reduce((sum, one) => sum + one.mesh.indices.length, 0);
  const positions = new Float32Array(points);
  const indices = new Uint32Array(corners);
  const found: Found[] = [];
  let pointAt = 0;
  let cornerAt = 0;
  for (const one of plates) {
    positions.set(one.mesh.positions, pointAt);
    for (let i = 0; i < one.mesh.indices.length; i++) indices[cornerAt + i] = one.mesh.indices[i] + pointAt / 3;
    for (const each of one.found) found.push({ ...each, range: { first: each.range.first + cornerAt, count: each.range.count } });
    pointAt += one.mesh.positions.length;
    cornerAt += one.mesh.indices.length;
  }
  return { mesh: { positions, indices }, found };
}

function byItem(plate: PlateMesh): Found[] {
  const found: (Found & { item: number })[] = [];
  for (const bit of plate.bits ?? []) {
    const last = found[found.length - 1];
    if (last !== undefined && last.item === bit.item) last.range.count += bit.count;
    else found.push({ item: bit.item, name: bit.whole ?? bit.name, plate: plate.plate, range: { first: bit.first, count: bit.count } });
  }
  return found.map(({ name, plate: on, range }) => ({ name, plate: on, range }));
}

function byPart(plate: PlateMesh): Found[] {
  return (plate.bits ?? []).map((bit) => ({ name: bit.name, plate: plate.plate, range: { first: bit.first, count: bit.count } }));
}

const colours = (bits: readonly PlateBit[]) => new Set(bits.map((bit) => bit.colour)).size;

async function taken(mesh: Mesh, found: readonly Found[], about: { plates: number; oneThing: boolean; joined: boolean; count?: number }, pause: Pause): Promise<Taken> {
  const count = about.count ?? found.length;
  const tooMany = count > mostPieces ? count : null;
  const kept: Found[] = tooMany === null ? [...found] : [{ name: null, plate: found[0].plate, range: { first: 0, count: mesh.indices.length } }];
  const names = distinct(kept.map((one) => nameFrom(one.name)));
  const boxes: Box[] = [];
  const pieces: Piece[] = [];
  for (const [index, one] of kept.entries()) {
    const box = boxOf(mesh, one.range);
    boxes.push(box);
    pieces.push({ id: `p${index + 1}`, name: names[index], plate: one.plate, min: box.min, max: box.max, ...(await trueSize(mesh, one.range, pause)) });
    await pause();
  }
  const whole = boxes.reduce((sum, box) => ({ min: sum.min.map((value, axis) => Math.min(value, box.min[axis])) as Vec, max: sum.max.map((value, axis) => Math.max(value, box.max[axis])) as Vec }));
  return {
    apart: { pieces, places: placesOf(boxes, about.plates, about.oneThing), joined: about.joined && pieces.length > 1, tooMany },
    mesh: { plate: 1, name: null, positions: mesh.positions, indices: mesh.indices, parts: kept.map((one, index) => ({ name: names[index], colour: pieceColour, first: one.range.first, count: one.range.count })), min: whole.min, max: whole.max },
  };
}

async function splitAlone(mesh: Mesh, name: string | null, plate: number | null, pause: Pause): Promise<Taken> {
  const split = await shellsOf(mesh, mostPieces, pause);
  return taken(split.mesh, split.shells.map((range) => ({ name: split.shells.length === 1 ? name : null, plate, range })), { plates: 1, oneThing: false, joined: false, count: split.count }, pause);
}

export async function stlApart(bytes: Buffer, name: string | null, pause: Pause): Promise<Taken> {
  const mesh = await readStl(bytes, mostStlTriangles, pause);
  if (mesh === "too big") throw new ModelRefused("too big", tooDetailed);
  if (mesh === "broken") throw new ModelRefused("broken", notReadable);
  return splitAlone(mesh, name, null, pause);
}

export async function threeMfApart(path: string, name: string | null, pause: Pause, limits: MeshLimits = apartLimits): Promise<Taken> {
  let zip;
  try {
    zip = await openZip(path);
  } catch {
    throw new ModelRefused("broken", notReadable);
  }
  try {
    const read = await readThreeMf(zip, { limits, pause, bits: true });
    const plates = read.plates.map((plate) => ({ plate, items: byItem(plate) }));
    const things = plates.reduce((sum, one) => sum + one.items.length, 0);
    const first = plates[0];
    const bits = first.plate.bits ?? [];
    if (things === 1 && bits.length === 1) return await splitAlone(first.plate, first.items[0].name ?? name, first.plate.plate, pause);
    if (things === 1 && read.project && colours(bits) > 1) return await taken(first.plate, first.items, { plates: 1, oneThing: true, joined: false }, pause);
    if (things === 1) return await taken(first.plate, byPart(first.plate), { plates: 1, oneThing: true, joined: read.project }, pause);
    const joined = joinedMesh(plates.map((one) => ({ mesh: one.plate, found: one.items })));
    return await taken(joined.mesh, joined.found, { plates: plates.length, oneThing: false, joined: false }, pause);
  } catch (error) {
    if (error instanceof ModelRefused && error.why === "too big") throw new ModelRefused("too big", tooDetailed);
    throw error;
  } finally {
    await zip.close();
  }
}
