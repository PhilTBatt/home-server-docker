import { layersMost, slicesPaused } from "../bench/slices.js";
import type { Outline, OutlinePiece } from "../bench/types.js";
import { bedSide } from "../modellibrary/bed.js";
import type { ModelLibrary } from "../modellibrary/library.js";
import { decodeMesh } from "../modellibrary/mesh.js";
import type { ApartCache } from "./cache.js";
import { pieceColour, type Apart } from "./pieces.js";
import type { Mesh, Pause, Range } from "./shells.js";

export const outlineTriangles = 1_000_000;
export const outlineBytes = outlineTriangles * 48 + 64 * 1024;
export const outlinesKept = 2;
export const leastLayers = 8;
export const plateGapMm = 10;

export type Outlines = { of(id: string): Promise<Outline | null>; gone(id: string | null): void };

const breathe: Pause = () => new Promise((done) => setImmediate(done));
const near = (value: number): number => Math.round(value * 10) / 10;

export async function outlineOf(mesh: Mesh, ranges: readonly Range[], pieces: Apart["pieces"], pause: Pause = breathe): Promise<Outline | null> {
  const layers = Math.max(leastLayers, Math.round(layersMost / Math.sqrt(Math.max(1, pieces.length))));
  const plates = [...new Set(pieces.map((piece) => piece.plate))];
  const size: [number, number, number] = [0, 0, 0];
  const corners = new Map<number | null, [number, number, number]>();
  for (const plate of plates) {
    const on = pieces.filter((piece) => piece.plate === plate);
    const low = [0, 1, 2].map((axis) => Math.min(...on.map((piece) => piece.min[axis])));
    const high = [0, 1, 2].map((axis) => Math.max(...on.map((piece) => piece.max[axis])));
    const along = size[0] === 0 ? 0 : size[0] + plateGapMm;
    corners.set(plate, [low[0] - along, low[1], low[2]]);
    size[0] = along + high[0] - low[0];
    size[1] = Math.max(size[1], high[1] - low[1]);
    size[2] = Math.max(size[2], high[2] - low[2]);
  }
  const drawn: OutlinePiece[] = [];
  for (const [index, piece] of pieces.entries()) {
    const range = ranges[index];
    const corner = corners.get(piece.plate);
    if (range === undefined || corner === undefined) return null;
    const wide = Math.max(piece.max[0] - piece.min[0], piece.max[1] - piece.min[1]);
    const cut = (await slicesPaused(mesh, range.first, range.count, layers, wide, pause)).map((layer) => ({ z: near(layer.z - corner[2]), loops: layer.loops.map((loop) => loop.map((value, at) => near(value - corner[at % 2]))) }));
    if (cut.length > 0) drawn.push({ id: piece.id, name: piece.name, colour: pieceColour, boxes: [], layers: cut, high: cut[cut.length - 1].z });
  }
  return drawn.length === 0 ? null : { size: size.map(near) as [number, number, number], ...(plates.length === 1 ? { bed: bedSide } : {}), pieces: drawn };
}

export function createOutlines(options: { library: Pick<ModelLibrary, "get">; cache: Pick<ApartCache, "facts" | "mesh"> }): Outlines {
  const held = new Map<string, Promise<Outline | null>>();

  async function made(id: string): Promise<Outline | null> {
    const model = await options.library.get(id);
    const facts = model === null ? null : await options.cache.facts(model);
    if (model === null || facts === null || "says" in facts) return null;
    const file = await options.cache.mesh(model);
    if ("says" in file) return null;
    if (file.bytes > outlineBytes) {
      file.stream.destroy();
      return null;
    }
    const mesh = decodeMesh(Buffer.concat(await file.stream.toArray()));
    if (mesh === null || mesh.header.triangles > outlineTriangles) return null;
    return outlineOf(mesh, mesh.header.parts, facts.apart.pieces);
  }

  return {
    of(id) {
      const kept = held.get(id);
      if (kept !== undefined) return kept;
      const next = made(id);
      held.set(id, next);
      while (held.size > outlinesKept) held.delete(held.keys().next().value as string);
      next.catch(() => held.delete(id));
      return next;
    },
    gone(id) {
      if (id === null) held.clear();
      else held.delete(id);
    },
  };
}
