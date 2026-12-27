import { readFile } from "node:fs/promises";
import { decodeMesh } from "../modellibrary/mesh.js";
import { bedFacts, bedFit, bedSide, onTheBed } from "../modellibrary/bed.js";
import type { LibraryModel, ModelLibrary } from "../modellibrary/library.js";
import { ModelRefused } from "../modellibrary/threemf.js";
import { modelText } from "../models/text.js";
import type { Adapted } from "./from-walk.js";
import { areaOf, layersMost, lumps, readStl, slicesPaused, type Mesh } from "./slices.js";
import { counted, cut, mostStops, nameMost, valueMost, type Fact, type Outline, type OutlineLayer, type OutlinePiece } from "./types.js";

export const trianglesMost = 1_000_000;
export const lumpsMost = 400_000;
export const stlBytesMost = 60 * 1024 * 1024;
export const piecesMost = mostStops - 2;
export const modelTooBig = "It’s too big to draw here. It opens on your phone.";
export const modelNotRead = "I couldn’t read its shape.";
export const plainPiece = "#8c97a3";

export type ModelShape = { outline: Outline; plate: number | null; plates: number[]; whole: boolean } | { problem: string; plate: number | null; plates: number[] };
const breathe = (): Promise<void> => new Promise((done) => setImmediate(done));
type Group = { name: string | null; colour: string; first: number; count: number };

async function outlineOf(mesh: Mesh, groups: readonly Group[]): Promise<Outline | null> {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 1) {
    const value = mesh.positions[i] as number;
    if (value < (min[i % 3] as number)) min[i % 3] = value;
    if (value > (max[i % 3] as number)) max[i % 3] = value;
  }
  const size = [0, 1, 2].map((axis) => (max[axis] as number) - (min[axis] as number)) as [number, number, number];
  if (!size.every((one) => Number.isFinite(one) && one > 0)) return null;
  const wide = Math.max(size[0], size[1]);
  const biggest = [...groups].sort((a, b) => b.count - a.count).slice(0, groups.length > piecesMost ? piecesMost - 1 : piecesMost);
  const shown: { name: string; colour: string; from: Group[] }[] = groups.filter((one) => biggest.includes(one)).map((one, index) => ({ name: one.name ?? (groups.length === 1 ? "One piece" : `Piece ${index + 1}`), colour: one.colour, from: [one] }));
  const rest = groups.filter((one) => !biggest.includes(one));
  if (rest.length > 0) shown.push({ name: `${rest.length} small ones`, colour: rest[0]?.colour ?? plainPiece, from: rest });
  const layers = Math.max(8, Math.round(layersMost / Math.sqrt(shown.length)));
  const pieces: OutlinePiece[] = [];
  for (const [index, piece] of shown.entries()) {
    const cutLayers: OutlineLayer[] = [];
    for (const group of piece.from.slice(0, 40)) cutLayers.push(...(await slicesPaused(mesh, group.first, group.count, piece.from.length > 1 ? 4 : layers, wide, breathe)).map((layer) => ({ z: Math.round((layer.z - (min[2] as number)) * 10) / 10, loops: layer.loops.map((loop) => loop.map((value, at) => Math.round((value - (min[at % 2] as number)) * 10) / 10)) })));
    if (cutLayers.length === 0) continue;
    cutLayers.sort((a, b) => a.z - b.z);
    pieces.push({ id: `p${index + 1}`, name: piece.name, colour: piece.colour, boxes: [], layers: cutLayers, high: cutLayers[cutLayers.length - 1]?.z ?? 0 });
  }
  return pieces.length === 0 || !pieces.some((piece) => piece.layers.some((layer) => layer.loops.some((loop) => areaOf(loop) !== 0))) ? null : { size: size.map((one) => Math.round(one * 10) / 10) as [number, number, number], pieces };
}

function pieceName(name: string | null): string | null {
  const words = name === null ? null : modelText(name, nameMost);
  return words === null || words === "" ? null : words;
}

export async function modelShape(library: Pick<ModelLibrary, "mesh" | "path">, model: LibraryModel, plate: number | null): Promise<ModelShape> {
  const file = model.files[0];
  const plates = file.plates;
  try {
    if (file.kind === "3mf") {
      const read = await library.mesh(model.id, plate);
      const mesh = read === null ? null : decodeMesh(read.bytes);
      if (read === null || mesh === null) return { problem: modelNotRead, plate, plates };
      if (mesh.header.triangles > trianglesMost) return { problem: modelTooBig, plate: read.plate, plates };
      const outline = await outlineOf(mesh, mesh.header.parts.map((part) => ({ name: pieceName(part.name), colour: /^#[0-9a-f]{6}$/i.test(part.colour) ? part.colour : plainPiece, first: part.first, count: part.count })));
      return outline === null ? { problem: modelNotRead, plate: read.plate, plates } : { outline, plate: read.plate, plates: mesh.header.plates, whole: outline.pieces.length === 1 };
    }
    if (file.bytes > stlBytesMost) return { problem: modelTooBig, plate: null, plates };
    const found = await library.path(model.id);
    const mesh = found === null ? null : readStl(await readFile(found.path), trianglesMost);
    if (mesh === null) return { problem: modelNotRead, plate: null, plates };
    if (mesh === "too big") return { problem: modelTooBig, plate: null, plates };
    const apart = mesh.indices.length / 3 <= lumpsMost ? lumps(mesh, 0.001) : { ...mesh, first: [0], count: [mesh.indices.length] };
    const outline = await outlineOf(apart, apart.first.map((first, index) => ({ name: null, colour: plainPiece, first, count: apart.count[index] as number })));
    return outline === null ? { problem: modelNotRead, plate: null, plates } : { outline, plate: null, plates, whole: outline.pieces.length === 1 };
  } catch (error) {
    if (error instanceof ModelRefused) return { problem: cut(error.message, 160), plate, plates };
    return { problem: modelNotRead, plate, plates };
  }
}

function bedded(outline: Outline, colour: string | null): Outline {
  const own = new Set(outline.pieces.map((piece) => piece.colour.toLowerCase())).size > 1;
  return { ...outline, bed: bedSide, pieces: own ? outline.pieces : outline.pieces.map((piece) => ({ ...piece, colour: colour ?? plainPiece })) };
}

export function fromModel(model: LibraryModel, shape: ModelShape, colour: string | null = null): Adapted & { problem: string | null } {
  const notes: Fact[] = [];
  if ("outline" in shape) notes.push(["Size", `${shape.outline.size.map((one) => Math.round(one)).join(" × ")} mm`]);
  const fit = "outline" in shape ? bedFacts[bedFit(shape.outline.size)] : null;
  if (fit !== null) notes.push([onTheBed, fit]);
  if (shape.plates.length > 1 && shape.plate !== null) notes.push(["Plate", `${shape.plates.indexOf(shape.plate) + 1} of ${shape.plates.length}`]);
  notes.push([model.author === null ? "Licence" : "By", cut(model.author ?? model.licence, valueMost)]);
  return {
    what: "model",
    id: model.id,
    title: model.title,
    draw: "outline" in shape ? { by: "outline", outline: bedded(shape.outline, colour) } : { by: "words" },
    parts: "outline" in shape ? shape.outline.pieces.map((piece) => ({ id: piece.id, name: piece.name, facts: [] })) : [],
    joins: [],
    steps: [],
    at: 0,
    flash: null,
    notes,
    problem: "problem" in shape ? shape.problem : null,
  };
}

export function piecesLine(shape: ModelShape): string {
  return "problem" in shape ? shape.problem : shape.whole ? "One piece" : counted(shape.outline.pieces.length, "piece");
}
