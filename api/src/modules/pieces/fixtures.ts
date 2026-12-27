import { makeZip, modelXml, rootName, type ZipPart } from "../modellibrary/fixtures.js";
import type { Vec } from "./shells.js";

export type Solid = { points: Vec[]; faces: [number, number, number][] };

export function prism(outline: readonly (readonly [number, number])[], tall: number, at: Vec = [0, 0, 0]): Solid {
  const n = outline.length;
  const points: Vec[] = [...outline.map(([x, y]): Vec => [x + at[0], y + at[1], at[2]]), ...outline.map(([x, y]): Vec => [x + at[0], y + at[1], at[2] + tall])];
  const faces: [number, number, number][] = [];
  for (let i = 1; i + 1 < n; i++) faces.push([0, i + 1, i], [n, n + i, n + i + 1]);
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    faces.push([i, next, n + next], [i, n + next, n + i]);
  }
  return { points, faces };
}

export function block(size: Vec, at: Vec = [0, 0, 0]): Solid {
  return prism([[0, 0], [size[0], 0], [size[0], size[1]], [0, size[1]]], size[2], at);
}

export function rod(radius: number, tall: number, at: Vec = [0, 0, 0], sides = 24): Solid {
  return prism(Array.from({ length: sides }, (_, i) => [radius * Math.cos((2 * Math.PI * i) / sides), radius * Math.sin((2 * Math.PI * i) / sides)] as const), tall, at);
}

export function tray(size: Vec, wall: number, at: Vec = [0, 0, 0]): Solid {
  const [w, d, h] = size;
  const ring = (inset: number, z: number): Vec[] => [[inset, inset, z], [w - inset, inset, z], [w - inset, d - inset, z], [inset, d - inset, z]];
  const points = [...ring(0, 0), ...ring(0, h), ...ring(wall, h), ...ring(wall, wall)].map(([x, y, z]): Vec => [x + at[0], y + at[1], z + at[2]]);
  const faces: [number, number, number][] = [[0, 2, 1], [0, 3, 2], [12, 13, 14], [12, 14, 15]];
  const band = (low: number, high: number) => {
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      faces.push([low + i, low + next, high + next], [low + i, high + next, high + i]);
    }
  };
  band(0, 4);
  band(4, 8);
  band(8, 12);
  return { points, faces };
}

export function shifted(solid: Solid, by: Vec): Solid {
  return { points: solid.points.map(([x, y, z]): Vec => [x + by[0], y + by[1], z + by[2]]), faces: solid.faces };
}

export function turnedFlat(solid: Solid, degrees: number): Solid {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return { points: solid.points.map(([x, y, z]): Vec => [x * c - y * s, x * s + y * c, z]), faces: solid.faces };
}

export function insideOut(solid: Solid): Solid {
  return { points: solid.points, faces: solid.faces.map(([a, b, c]) => [a, c, b]) };
}

export function stlOf(solids: readonly Solid[]): Buffer {
  const triangles = solids.flatMap((solid) => solid.faces.map((face) => face.map((point) => solid.points[point])));
  const out = Buffer.alloc(84 + triangles.length * 50);
  out.write("made by a test", 0, "latin1");
  out.writeUInt32LE(triangles.length, 80);
  triangles.forEach((triangle, t) => triangle.forEach((corner, c) => corner.forEach((value, axis) => out.writeFloatLE(value, 84 + t * 50 + 12 + c * 12 + axis * 4))));
  return out;
}

export function wordStlOf(solids: readonly Solid[]): Buffer {
  const lines = solids.flatMap((solid) => solid.faces.map((face) => `facet normal 0 0 0\n outer loop\n${face.map((point) => `  vertex ${solid.points[point].join(" ")}`).join("\n")}\n endloop\nendfacet`));
  return Buffer.from(`solid made\n${lines.join("\n")}\nendsolid made\n`, "latin1");
}

export type Named = { name: string; solid: Solid };

const meshXml = (solid: Solid): string => `<mesh><vertices>${solid.points.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join("")}</vertices><triangles>${solid.faces.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join("")}</triangles></mesh>`;

export function platesOf3mf(pieces: readonly Named[]): Buffer {
  const objects = pieces.map((piece, index) => `<object id="${index + 1}" type="model" name="${piece.name}">${meshXml(piece.solid)}</object>`).join("");
  return makeZip([{ name: rootName, data: modelXml(`<resources>${objects}</resources><build>${pieces.map((_, index) => `<item objectid="${index + 1}"/>`).join("")}</build>`) }]);
}

export function assembled3mf(pieces: readonly Named[], name = "Assembly", more: readonly ZipPart[] = []): Buffer {
  const objects = pieces.map((piece, index) => `<object id="${index + 1}" type="model" name="${piece.name}">${meshXml(piece.solid)}</object>`).join("");
  const whole = `<object id="99" type="model" name="${name}"><components>${pieces.map((_, index) => `<component objectid="${index + 1}"/>`).join("")}</components></object>`;
  return makeZip([{ name: rootName, data: modelXml(`<resources>${objects}${whole}</resources><build><item objectid="99"/></build>`) }, ...more]);
}

export const boxLaidOut: readonly Named[] = [
  { name: "Box_v2.stl", solid: tray([60, 40, 25], 2) },
  { name: "Lid_v2.stl", solid: shifted(block([60, 40, 3]), [70, 0, 0]) },
  { name: "hinge pin.stl", solid: shifted(turnedFlat(block([56, 3, 3]), 30), [0, 50, 0]) },
];

export const boxTogether: readonly Named[] = [
  { name: "Box", solid: tray([60, 40, 25], 2) },
  { name: "Lid", solid: block([60, 40, 3], [0, 0, 25]) },
  { name: "Hinge pin", solid: block([56, 3, 3], [2, 40, 22]) },
];

export const standPieces: readonly Solid[] = [
  block([90, 70, 5]),
  block([8, 60, 40], [100, 0, 0]),
  block([8, 60, 40], [120, 0, 0]),
  block([80, 6, 70], [0, 80, 0]),
  rod(4, 60, [140, 20, 0]),
];
