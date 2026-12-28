import type { Drawn } from "../forge/engine.js";
import { emptyDesign, readName, type Colour, type Design } from "../forge/model.js";
import { creased } from "../model/crease.js";
import type { PlateMesh } from "../model/view.js";
import type { Scene } from "../pieces/place.js";
import type { Explanation, Problem, V3 } from "./format.js";
import type { Maker } from "./prepare.js";
import type { Fetched, NotShown } from "../pieces/show.js";

export const mostDetail = 260_000;
const colours: readonly Colour[] = ["blue", "orange", "green", "purple", "yellow", "red", "steel", "brass"];
const round = (value: number) => Math.round(value * 100) / 100;

export type Pieces = { design: Design; drawn: Drawn[]; real: boolean };

export function piecesOf({ scene, mesh }: { scene: Scene; mesh: PlateMesh }): Pieces | Problem {
  if (mesh.header.triangles > mostDetail) return { problem: "This model has too much detail to film on this device." };
  const parts: Design["parts"] = [];
  const drawn: Drawn[] = [];
  for (const [at, piece] of scene.pieces.entries()) {
    const own = mesh.header.parts[at];
    if (own === undefined) return { problem: "The hub's drawing of this model doesn't match its pieces." };
    const spot: V3 = [round((piece.min[0] + piece.max[0]) / 2), round((piece.min[1] + piece.max[1]) / 2), round(piece.min[2])];
    const known = new Map<number, number>();
    const positions: number[] = [];
    const indices = new Uint32Array(own.count);
    for (let k = 0; k < own.count; k += 1) {
      const from = mesh.indices[own.first + k] as number;
      let to = known.get(from);
      if (to === undefined) {
        to = known.size;
        known.set(from, to);
        for (const axis of [0, 1, 2] as const) positions.push((mesh.positions[from * 3 + axis] as number) - spot[axis]);
      }
      indices[k] = to;
    }
    const shaped = creased(new Float32Array(positions), indices);
    const min: V3 = [Infinity, Infinity, Infinity];
    const max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < shaped.positions.length; k += 3) for (const axis of [0, 1, 2] as const) {
      min[axis] = Math.min(min[axis], shaped.positions[k + axis] as number);
      max[axis] = Math.max(max[axis], shaped.positions[k + axis] as number);
    }
    drawn.push({ id: piece.id, positions: shaped.positions, normals: shaped.normals, indices: shaped.indices, min, max });
    const size = [0, 1, 2].map((axis) => Math.min(1000, Math.max(0.05, round((max[axis] as number) - (min[axis] as number))))) as V3;
    parts.push({ id: piece.id, name: readName(piece.name.replace(/[^A-Za-z0-9 .,:+&()'/_-]/g, " ").trim().slice(0, 40)) ?? `Piece ${at + 1}`, colour: colours[at % colours.length] as Colour, at: spot, turn: [0, 0, 0], shape: { kind: "box", size }, does: "" });
  }
  return { design: { ...emptyDesign(), parts }, drawn, real: scene.places === "real" };
}

export async function shapesFor(explanation: Explanation, maker: Maker, fetch: (id: string) => Promise<Fetched | NotShown>): Promise<{ maker: Maker } | Problem> {
  const model = "design" in explanation.from ? explanation.from.model : undefined;
  if (model === undefined) return { maker };
  const fetched = await fetch(model);
  if ("failed" in fetched) return { problem: fetched.says };
  const pieces = piecesOf(fetched);
  if ("problem" in pieces) return pieces;
  const known = new Map(pieces.drawn.map((one) => [one.id, one]));
  return { maker: { run: maker.run, draw: async (design) => ({ kind: "drawn", parts: design.parts.flatMap((part) => known.get(part.id) ?? []), stats: [], problems: design.parts.filter((part) => !known.has(part.id)).map((part) => ({ id: part.id, problem: `${part.name} isn't in the model any more.` })) }) } };
}
