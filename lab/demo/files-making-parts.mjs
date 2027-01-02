import { Buffer } from "node:buffer";
import { penPot, pots } from "./files-making-models.mjs";
import baked from "./files-making-parts.json" with { type: "json" };
import { stl } from "./files-making-shapes.mjs";

const plain = (words) => words.replace(/\s+/g, " ").trim();
const same = (given, usual) => Object.entries(given).every(([name, value]) => Math.abs((usual[name] ?? Number.NaN) - value) < 1e-6);

function facesOf({ points, corners }) {
  const bytes = (text) => {
    const held = Buffer.from(text, "base64");
    return new DataView(held.buffer, held.byteOffset, held.byteLength);
  };
  const [places, picks] = [bytes(points), bytes(corners)];
  const point = (at) => [0, 1, 2].map((axis) => places.getInt16(at * 6 + axis * 2, true) / 100);
  return Array.from({ length: picks.byteLength / 6 }, (_, face) => [0, 1, 2].map((corner) => point(picks.getUint16(face * 6 + corner * 2, true))));
}

export function partMade(body) {
  const { scad = "", params = {} } = typeof body === "string" ? JSON.parse(body) : (body ?? {});
  if (plain(scad) === plain(pots)) return { status: 200, bytes: stl(penPot(params.width, params.height, params.wall)) };
  const part = baked.find((one) => one.scad === plain(scad));
  if (part === undefined) return { status: 422, body: { error: "render failed", log: "This copy has no OpenSCAD, so it can only show the ready parts." } };
  if (!same(params, part.sizes)) return { status: 422, body: { error: "render failed", log: "This copy has no OpenSCAD, so the ready parts only come in the sizes they start with." } };
  return { status: 200, bytes: stl(facesOf(part)) };
}
