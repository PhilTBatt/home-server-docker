import { AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial, SRGBColorSpace, type Object3D, type Vector3 } from "three";
import type { RoomSize, SceneBox, SceneLive, SceneSky, SceneView } from "../room-twin.js";
import { gadgetPoints } from "./room-gadget-shapes.js";
import { roomShape, stateColours, type Shape } from "./room-shapes.js";
import { addSolid, fitOf, fitted, linear, mix, noFaces, type Faces, type Triple } from "./room-solids.js";

export type Wall = { axis: "x" | "z"; at: number; inward: 1 | -1 };
export type Glow = { x: number; y: number; z: number; colour: string; strength: number; reach: number; halo: number };
export type Kit = { solid: MeshLambertMaterial; lit: MeshBasicMaterial; ghost: MeshBasicMaterial; soft: MeshBasicMaterial; shine: MeshBasicMaterial; kept: Map<string, { sign: string; item: Group }> };
type Tv = Extract<SceneLive, { is: "tv" }>;

export const mostGlows = 5;
const turns = { "z1": 0, "x-1": 90, "z-1": 180, "x1": 270 } as const;
const openings = ["door", "window"];
const flat = ["rug", "door", "window", "mirror"];
const reachOut = 30;

export function createKit(): Kit {
  return {
    solid: new MeshLambertMaterial({ vertexColors: true }),
    lit: new MeshBasicMaterial({ vertexColors: true }),
    ghost: new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.07, depthWrite: false }),
    soft: new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    shine: new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending }),
    kept: new Map(),
  };
}

export function geometryOf(faces: Faces, channels = 3): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(faces.position, 3));
  if (faces.normal.length > 0) geometry.setAttribute("normal", new Float32BufferAttribute(faces.normal, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(faces.colour, channels));
  return geometry.setIndex(faces.index);
}

export function untouched<T extends Object3D>(object: T): T {
  object.raycast = () => undefined;
  return object;
}

export function wallOf(box: SceneBox, room: RoomSize): Wall | null {
  if (!openings.includes(box.shape ?? "")) return null;
  const sides: { wall: Wall; away: number; along: boolean }[] = [
    { wall: { axis: "z", at: 0, inward: 1 }, away: box.y, along: box.across >= box.along },
    { wall: { axis: "z", at: room.depth, inward: -1 }, away: room.depth - box.y, along: box.across >= box.along },
    { wall: { axis: "x", at: 0, inward: 1 }, away: box.x, along: box.along >= box.across },
    { wall: { axis: "x", at: room.width, inward: -1 }, away: room.width - box.x, along: box.along >= box.across },
  ];
  const near = sides.filter((side) => side.along && side.away <= reachOut).sort((a, b) => a.away - b.away);
  return near.length === 0 ? null : near[0].wall;
}

export function beyond(wall: Wall, eye: Vector3): boolean {
  return (eye[wall.axis] - wall.at) * wall.inward < 0;
}

const headed = '"Chakra Petch", "Space Grotesk", "Inter", system-ui, sans-serif';
const plain = '"Sora", "Inter", system-ui, sans-serif';

function trimmed(pen: CanvasRenderingContext2D, text: string, wide: number): string {
  if (pen.measureText(text).width <= wide) return text;
  const letters = [...text];
  while (letters.length > 1 && pen.measureText(`${letters.join("")}...`).width > wide) letters.pop();
  return `${letters.join("").trimEnd()}...`;
}

function fitting(pen: CanvasRenderingContext2D, text: string, wide: number, most: number, least: number, face: (size: number) => string): number {
  for (let size = most; size > least; size *= 0.92) {
    pen.font = face(size);
    if (pen.measureText(text).width <= wide) return size;
  }
  pen.font = face(least);
  return least;
}

function halved(text: string): string[] {
  const words = text.split(" ");
  const splits = words.slice(1).map((_, index) => [words.slice(0, index + 1).join(" "), words.slice(index + 1).join(" ")]);
  return splits.sort((a, b) => Math.max(a[0].length, a[1].length) - Math.max(b[0].length, b[1].length))[0] ?? [text];
}

export function paintTv(pen: CanvasRenderingContext2D, wide: number, tall: number, live: Tv): void {
  pen.fillStyle = "#0c1020";
  pen.fillRect(0, 0, wide, tall);
  for (const [x, y, size, colour] of [[0.1, 0.05, 0.75, "rgba(88, 118, 255, 0.62)"], [0.95, 0.2, 0.6, "rgba(165, 90, 230, 0.5)"], [0.72, 1.1, 0.7, "rgba(40, 190, 190, 0.45)"], [0.05, 1.05, 0.5, "rgba(170, 50, 80, 0.4)"]] as const) {
    const glow = pen.createRadialGradient(x * wide, y * tall, 0, x * wide, y * tall, size * wide);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    pen.fillStyle = glow;
    pen.fillRect(0, 0, wide, tall);
  }
  const edge = wide * 0.075;
  const big = Math.min(tall * 0.2, wide * 0.115);
  pen.textBaseline = "alphabetic";
  const room = wide - edge * 2;
  const title = (size: number) => `700 ${Math.round(size)}px ${headed}`;
  const under = (size: number) => `500 ${Math.round(size)}px ${plain}`;
  if (live.title !== "") {
    const rows = fitting(pen, live.title, room, big, big * 0.7, title) > big * 0.7 ? [live.title] : halved(live.title);
    const longest = [...rows].sort((a, b) => b.length - a.length)[0];
    const size = fitting(pen, longest, room, big, big * 0.6, title);
    pen.fillStyle = "#5fd4f4";
    pen.fillRect(edge, tall * 0.52 - size * (rows.length * 1.1 + 0.3), wide * 0.09, Math.max(3, tall * 0.014));
    pen.fillStyle = "#ffffff";
    rows.forEach((row, index) => pen.fillText(trimmed(pen, row, room), edge, tall * 0.52 - size * 1.1 * (rows.length - 1 - index)));
  }
  if (live.under !== "") {
    const size = fitting(pen, live.under, room, big * 0.56, big * 0.4, under);
    pen.fillStyle = "#c9d4e0";
    pen.fillText(trimmed(pen, live.under, room), edge, tall * 0.52 + big * 0.35 + size);
  }
}

function tvFace(shape: Shape, move: (at: Triple) => Triple, live: Tv): Mesh | null {
  if (shape.screen === undefined) return null;
  const { at, wide, tall } = shape.screen;
  const [x, y, z] = at;
  const corners = [[x - wide / 2, y - tall / 2, z], [x + wide / 2, y - tall / 2, z], [x + wide / 2, y + tall / 2, z], [x - wide / 2, y + tall / 2, z]].map((one) => move(one as Triple));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const material = new MeshBasicMaterial({ color: "#5566a8" });
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
  if (canvas !== null) {
    canvas.width = 640;
    canvas.height = Math.min(1024, Math.max(64, Math.round((640 * tall) / wide)));
    const pen = canvas.getContext("2d");
    if (pen !== null) {
      paintTv(pen, canvas.width, canvas.height, live);
      const picture = new CanvasTexture(canvas);
      picture.colorSpace = SRGBColorSpace;
      picture.anisotropy = 4;
      material.map = picture;
      material.color.set("#ffffff");
    }
  }
  const mesh = new Mesh(geometry, material);
  mesh.userData.part = "screen";
  return mesh;
}

function outlineOf(box: SceneBox, colour: string): LineSegments {
  const block = new BoxGeometry(box.width ?? box.across, box.height, box.depth ?? box.along);
  const outline = new LineSegments(new EdgesGeometry(block), new LineBasicMaterial({ color: colour }));
  block.dispose();
  outline.position.set(0, box.height / 2, 0);
  outline.userData.part = "outline";
  return outline;
}

export function furniture(box: SceneBox, room: RoomSize, sky: SceneSky | null, kit: Kit, marks: { picked: string; outside: string }): Group {
  const wall = wallOf(box, room);
  const turn = wall === null ? (box.turn ?? 0) : turns[`${wall.axis}${wall.inward}`];
  const sideways = turn === 90 || turn === 270;
  const width = sideways ? box.along : box.across;
  const depth = sideways ? box.across : box.along;
  const live = box.live ?? null;
  const shape = roomShape({ shape: box.shape ?? "box", width, height: box.height, depth, colour: box.colour ?? null, live, sky, hangs: box.z > 60 && box.z + box.height > room.height - 15 });
  const solid = noFaces();
  const lit = noFaces();
  for (const one of shape.solids) addSolid(one.glow === true ? lit : solid, one);
  const fit = fitOf([solid, lit], width, box.height, depth);
  const group = new Group();
  group.userData.key = box.key;
  group.position.set(box.x, box.z, box.y);
  group.rotation.y = (-turn * Math.PI) / 180;
  const real = new Group();
  const body = new Mesh(geometryOf(fitted(solid, fit, box.height, true)), kit.solid);
  body.castShadow = box.shape !== "rug";
  body.receiveShadow = true;
  real.add(body);
  if (lit.index.length > 0) real.add(new Mesh(geometryOf(fitted(lit, fit, box.height, false)), kit.lit));
  if (live !== null && live.is === "tv" && live.state === "on") {
    const face = tvFace(shape, (at) => at.map((one, axis) => one * fit.scale[axis] + fit.move[axis]) as Triple, live);
    if (face !== null) real.add(face);
  }
  group.add(real);
  if (wall !== null) {
    const ghost = new Mesh(body.geometry, kit.ghost);
    ghost.visible = false;
    ghost.userData.part = "ghost";
    const edge = outlineOf({ ...box, width, depth }, "#62718f");
    edge.visible = false;
    edge.userData.part = "ghost";
    group.add(ghost, edge);
    group.userData.wall = wall;
  }
  if (box.picked || box.outside) group.add(outlineOf({ ...box, width, depth }, box.picked ? marks.picked : marks.outside));
  return group;
}

export function keptFurniture(box: SceneBox, scene: SceneView, kit: Kit, marks: { picked: string; outside: string }): Group {
  const sky = scene.sky ?? null;
  const sign = JSON.stringify([box, scene.room, box.shape === "window" ? sky : null]);
  const known = kit.kept.get(box.key);
  if (known !== undefined && known.sign === sign) return known.item;
  const item = furniture(box, scene.room, sky, kit, marks);
  item.userData.kept = true;
  kit.kept.set(box.key, { sign, item });
  return item;
}

function patch(faces: Faces, corners: Triple[], feather: number, colour: Triple, strong: number): void {
  const first = faces.position.length / 3;
  const long = Math.hypot(corners[1][0] - corners[0][0], corners[1][2] - corners[0][2]) || 1;
  const deep = Math.hypot(corners[3][0] - corners[0][0], corners[3][2] - corners[0][2]) || 1;
  const stops = (size: number) => [0, Math.min(0.5, feather / size), 1 - Math.min(0.5, feather / size), 1];
  for (const b of stops(deep)) {
    for (const a of stops(long)) {
      const inside = a > 0 && a < 1 && b > 0 && b < 1;
      for (const axis of [0, 1, 2]) faces.position.push((corners[0][axis] * (1 - a) + corners[1][axis] * a) * (1 - b) + (corners[3][axis] * (1 - a) + corners[2][axis] * a) * b);
      faces.colour.push(...colour, inside ? strong : 0);
    }
  }
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const a = first + row * 4 + column;
      if ((row === 0) === (column === 0) || (row === 2 && column === 2)) faces.index.push(a, a + 4, a + 5, a, a + 5, a + 1);
      else faces.index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
    }
  }
}

function floorPatch(faces: Faces, room: RoomSize, [left, right, back, front]: number[], y: number, feather: number, colour: Triple, strong: number): void {
  const within = (value: number, most: number) => Math.min(Math.max(value, 0), most);
  const [a, b, c, d] = [within(left, room.width), within(right, room.width), within(back, room.depth), within(front, room.depth)];
  if (b - a > 1 && d - c > 1) patch(faces, [[a, y, c], [b, y, c], [b, y, d], [a, y, d]], feather, colour, strong);
}

export function floorMarks(scene: SceneView, kit: Kit): Mesh[] {
  const dim = noFaces();
  const bright = noFaces();
  const sky = scene.sky ?? null;
  for (const box of scene.boxes) {
    if (box.shape === undefined) continue;
    if (box.z < 6 && !flat.includes(box.shape)) floorPatch(dim, scene.room, [box.x - box.across / 2 - 7, box.x + box.across / 2 + 7, box.y - box.along / 2 - 7, box.y + box.along / 2 + 7], 1.3, 14, [0, 0, 0], 0.42);
    const wall = box.shape === "window" && sky !== null ? wallOf(box, scene.room) : null;
    if (wall === null || sky === null) continue;
    const near = 12 + box.z * 0.55;
    const far = 12 + (box.z + box.height) * 0.75;
    const [from, to] = wall.inward === 1 ? [near, far] : [wall.at - far, wall.at - near];
    const beam = wall.axis === "z" ? [box.x - box.across * 0.42, box.x + box.across * 0.42, from, to] : [from, to, box.y - box.along * 0.42, box.y + box.along * 0.42];
    floorPatch(bright, scene.room, beam, 1.6, 30, linear(mix(mix("#6f8cff", sky.bottom, sky.light * 2), "#fff2d6", sky.light)), 0.05 + 0.17 * sky.light);
  }
  return [[dim, kit.soft], [bright, kit.shine]].flatMap(([faces, material]) => {
    if ((faces as Faces).index.length === 0) return [];
    const mesh = untouched(new Mesh(geometryOf(faces as Faces, 4), material as MeshBasicMaterial));
    mesh.userData.part = "floor mark";
    return [mesh];
  });
}

const gadgetGlow = { on: "#5fe0b7", off: null, unknown: null };

export function glowsOf(scene: SceneView): Glow[] {
  const day = scene.sky?.light ?? 1;
  const dark = 1 - day * 0.93;
  const out: Glow[] = [];
  for (const box of scene.boxes) {
    const live = box.live ?? null;
    if (live === null || box.shape === undefined) continue;
    const turn = ((box.turn ?? 0) * Math.PI) / 180;
    const ahead = (away: number, y: number) => {
      const reach = (box.turn === 90 || box.turn === 270 ? box.across : box.along) / 2 + away;
      return { x: box.x - Math.sin(turn) * reach, y: box.z + box.height * y, z: box.y + Math.cos(turn) * reach };
    };
    const thin = (box.depth ?? box.along) >= 10 ? -(box.depth ?? box.along) / 2 : 0;
    if (live.is === "tv" && live.state === "on") out.push({ ...ahead(thin + 42, 0.5), colour: "#8f9dff", strength: dark, reach: 420, halo: 0 });
    if (live.is === "server" && live.state !== "unknown") out.push({ ...ahead(18, 0.5), y: box.z + Math.max(box.height * 0.75, 30), colour: stateColours[live.state], strength: dark * 0.34, reach: 200, halo: 0 });
    if (live.is === "printer" && live.state === "printing") out.push({ ...ahead(8, 0.9), colour: "#ffe0b0", strength: dark * 0.3, reach: 170, halo: 0 });
  }
  for (const gadget of scene.gadgets ?? []) {
    const colour = gadgetGlow[gadget.state];
    const { bead } = gadgetPoints(gadget);
    if (colour !== null) out.push({ x: bead.x, y: bead.y, z: bead.z, colour, strength: dark * 0.14, reach: 120, halo: 20 });
  }
  return out.sort((a, b) => b.strength - a.strength);
}

export function haloOf(glow: Glow, kit: Kit): Mesh {
  const sides = 20;
  const faces = noFaces();
  const colour = linear(glow.colour);
  faces.position.push(0, 0, 0);
  faces.colour.push(...colour, Math.min(0.55, 0.1 + glow.strength * 1.6));
  for (const [reach, strong] of [[0.35, 0.3], [1, 0]]) {
    for (let step = 0; step < sides; step++) {
      const turn = (step / sides) * Math.PI * 2;
      faces.position.push(Math.cos(turn) * reach * glow.halo, Math.sin(turn) * reach * glow.halo, 0);
      faces.colour.push(...colour, Math.min(0.55, 0.1 + glow.strength * 1.6) * strong);
    }
  }
  for (let step = 0; step < sides; step++) {
    const next = (step + 1) % sides;
    faces.index.push(0, 1 + step, 1 + next, 1 + step, 1 + sides + step, 1 + sides + next, 1 + step, 1 + sides + next, 1 + next);
  }
  const mesh = untouched(new Mesh(geometryOf(faces, 4), kit.shine));
  mesh.position.set(glow.x, glow.y, glow.z);
  mesh.userData.part = "halo";
  return mesh;
}
