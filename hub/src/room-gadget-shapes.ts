import { BoxGeometry, Color, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, Vector3, type Camera } from "three";
import type { SceneGadget } from "../room-gadgets.js";

type Triple = [number, number, number];
export type Part = { size: Triple; from: Triple; colour: string; round?: boolean; lit?: boolean };
export type Spot = { key: string; left: number; top: number };
export type GadgetColours = { on: string; off: string; unknown: string; picked: string };

export const lifeSize = 1.6;
export const tapReach = 26;
const stemTall = 14;
const beadSizes = { on: 5, off: 5, unknown: 3 };
const dimmed = 0.45;

const shell = "#8a96a8";
const pale = "#cdd5e0";
const dark = "#465162";
const board = "#4f9a74";
const key = "#eef2f7";
const screen = "#9ad7ff";
const warm = "#d9a066";

function box(size: Triple, from: Triple, colour: string): Part {
  return { size, from, colour };
}

function ball(size: Triple, from: Triple, colour: string): Part {
  return { size, from, colour, round: true };
}

function lit(size: Triple, from: Triple): Part {
  return { size, from, colour: screen, lit: true };
}

function keyDots(): Part[] {
  return Array.from({ length: 16 }, (_, index) => ball([1.2, 0.8, 1.2], [((index % 4) - 1.5) * 1.7, 2, (Math.floor(index / 4) - 1.5) * 1.8 + 1.8], key));
}

export const plainShape: Part[] = [box([9, 5, 9], [0, 0, 0], shell)];
export const gadgetShapes: Record<string, Part[]> = {
  shortcuts: [box([9, 2, 13], [0, 0, 0], dark), ...keyDots(), lit([4, 0.6, 2.8], [0, 2, -4.5])],
  roombox: [box([8, 4, 6], [0, 0, 0], pale), ball([1.6, 1.6, 1.6], [-2, 3.4, 0], screen), box([2, 0.6, 2], [2, 4, 0], dark)],
  filamentbox: [box([12, 9, 7], [0, 0, 0], shell), ball([7, 7, 1.4], [0, 1, 3.4], warm)],
  doorboard: [box([4, 10, 2], [-1.5, 0, 0], pale), box([1.5, 10, 2], [2.2, 0, 0], dark)],
  windowboard: [box([10, 3, 2], [0, 0, 0], pale), box([10, 1.2, 2], [0, 3.8, 0], dark), box([1, 0.8, 1], [0, 3, 0], shell)],
  test: [box([8.5, 1, 5.5], [0, 0, 0], key), box([5.2, 0.6, 2.1], [0, 1, 0], board)],
  robot: [box([13, 5, 18], [0, 2, 0], shell), ball([2.5, 7, 7], [-7.5, 0, 0], dark), ball([2.5, 7, 7], [7.5, 0, 0], dark), box([1.5, 5, 1.5], [0, 7, -2], dark), box([7.5, 13, 1], [0, 11, -2], dark), lit([6.5, 11.5, 0.4], [0, 11.8, -1.3])],
  nunchuk: [ball([4.5, 4.5, 11], [0, 0, 0], key), ball([2, 2, 2], [0, 3.8, -3], dark), box([2, 2, 1], [0, 1.2, -5.4], shell)],
  controller: [box([10, 4, 6], [0, 1, 0], dark), ball([4.5, 5, 9], [-5.5, 0, 2], dark), ball([4.5, 5, 9], [5.5, 0, 2], dark), ball([2, 1.6, 2], [-3, 4.6, -1], key), ball([2, 1.6, 2], [3, 4.6, 1], key)],
  pad: [box([14, 2.5, 6.5], [0, 0, 0], shell), box([3.6, 0.8, 1.2], [-4, 2.5, 0], dark), box([1.2, 0.8, 3.6], [-4, 2.5, 0], dark), ball([1.8, 1.4, 1.8], [3.2, 2, 1], warm), ball([1.8, 1.4, 1.8], [5.2, 2, -1], warm)],
  camera: [box([5, 1, 5], [0, 0, 0], dark), box([1.2, 3, 1.2], [0, 1, 0], dark), box([7, 6, 5], [0, 4, 0], pale), ball([4, 4, 3], [0, 5, 2.5], dark)],
  handheld: [box([13, 1.6, 7.5], [0, 0, 0], dark), box([13, 7.5, 1.4], [0, 1.6, -3.6], dark), lit([9, 5, 0.4], [0, 2.8, -2.8]), lit([6.5, 0.4, 4.6], [0, 1.6, 0.4])],
  face: [box([11, 9, 3], [0, 0, 0], dark), lit([9.5, 7, 0.4], [0, 1, 1.6]), ball([1.6, 2.4, 0.8], [-2, 3.6, 1.9], key), ball([1.6, 2.4, 0.8], [2, 3.6, 1.9], key)],
  littlescreen: [box([8, 1, 4], [0, 0, 0], shell), box([8, 6, 1.4], [0, 1, 0], dark), lit([6.6, 4.4, 0.4], [0, 1.8, 0.8])],
  clipon: [box([6, 4.5, 1.6], [0, 2, 0], dark), lit([4.6, 3, 0.4], [0, 2.8, 0.9]), box([2, 5, 1], [0, 0, -1.6], warm)],
  oldphone: [box([8, 1.2, 3], [0, 0, -1], shell), box([6, 11, 1], [0, 1.2, -0.5], dark), lit([5.2, 8.6, 0.4], [0, 2.4, 0.2])],
};

export function shapeOf(kind: string): Part[] {
  return Object.hasOwn(gadgetShapes, kind) ? gadgetShapes[kind] : plainShape;
}

function bodySize(parts: Part[]): Triple {
  const reach = (axis: 0 | 2) => Math.max(...parts.map((part) => Math.abs(part.from[axis]) + part.size[axis] / 2)) * 2 * lifeSize;
  return [reach(0), Math.max(...parts.map((part) => part.from[1] + part.size[1])) * lifeSize, reach(2)];
}

function partMesh(part: Part, state: SceneGadget["state"]): Mesh {
  const [wide, tall, deep] = part.size.map((one) => one * lifeSize);
  const colour = new Color(part.colour);
  if (state === "off") colour.multiplyScalar(dimmed);
  const material = part.lit === true && state === "on" ? new MeshBasicMaterial({ color: colour }) : new MeshLambertMaterial({ color: colour });
  const mesh = new Mesh(part.round === true ? new SphereGeometry(tall / 2, 14, 10) : new BoxGeometry(wide, tall, deep), material);
  if (part.round === true) mesh.scale.set(wide / tall, 1, deep / tall);
  mesh.position.set(part.from[0] * lifeSize, part.from[1] * lifeSize + tall / 2, part.from[2] * lifeSize);
  return mesh;
}

export function gadgetGroup(gadget: SceneGadget, colours: GadgetColours): Group {
  const parts = shapeOf(gadget.kind);
  const [wide, tall, deep] = bodySize(parts);
  const group = new Group();
  group.userData.key = gadget.key;
  group.position.set(gadget.x, gadget.z, gadget.y);
  for (const part of parts) group.add(partMesh(part, gadget.state));
  const colour = colours[gadget.state];
  const stem = new Mesh(new BoxGeometry(0.8, stemTall, 0.8), new MeshLambertMaterial({ color: colour }));
  stem.position.set(0, tall + stemTall / 2, 0);
  stem.userData.part = "stem";
  group.add(stem);
  const bead = new Mesh(new SphereGeometry(beadSizes[gadget.state], 16, 12), gadget.state === "off" ? new MeshLambertMaterial({ color: colour }) : new MeshBasicMaterial({ color: colour }));
  bead.position.set(0, tall + stemTall, 0);
  bead.userData.part = "bead";
  group.add(bead);
  if (gadget.picked) {
    const outline = new LineSegments(new EdgesGeometry(new BoxGeometry(wide + 2, tall + 2, deep + 2)), new LineBasicMaterial({ color: colours.picked }));
    outline.position.set(0, tall / 2, 0);
    outline.userData.part = "outline";
    group.add(outline);
  }
  return group;
}

export function gadgetPoints(gadget: SceneGadget): { middle: Vector3; bead: Vector3; label: Vector3 } {
  const tall = bodySize(shapeOf(gadget.kind))[1];
  const above = (height: number) => new Vector3(gadget.x, gadget.z + height, gadget.y);
  return { middle: above(tall / 2), bead: above(tall + stemTall), label: above(tall + stemTall + beadSizes[gadget.state]) };
}

export function gadgetSpots(gadgets: SceneGadget[], camera: Camera, width: number, height: number): Spot[] {
  return gadgets.flatMap((gadget) => {
    const { middle, bead } = gadgetPoints(gadget);
    return [middle, bead].flatMap((point) => {
      const seen = point.project(camera);
      return Math.abs(seen.z) > 1 ? [] : [{ key: gadget.key, left: ((seen.x + 1) / 2) * width, top: ((1 - seen.y) / 2) * height }];
    });
  });
}

export function nearestWithin(spots: Spot[], left: number, top: number, reach = tapReach): string | null {
  let best: string | null = null;
  let least = reach;
  for (const spot of spots) {
    const away = Math.hypot(spot.left - left, spot.top - top);
    if (away > least || (away === least && best !== null)) continue;
    best = spot.key;
    least = away;
  }
  return best;
}

export function tapped(hit: string | null, spots: Spot[], left: number, top: number): string | null {
  if (hit !== null && spots.some((spot) => spot.key === hit)) return hit;
  return nearestWithin(spots, left, top) ?? hit;
}
