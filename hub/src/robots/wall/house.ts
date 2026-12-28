import { CanvasTexture, Group, Mesh, MeshStandardMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Robot } from "../model.js";
import { across, along, cutDown, rooms, type Room } from "../rooms.js";
import { middleX, middleY, modelOf, perUnit, seen, type Look, type Model } from "./scene.js";

export type House = { group: Group; spots: { x: number; z: number }[]; pose: (room: number, frame: readonly number[]) => void; light: (room: number, first: readonly number[], step: number, fresh: number) => void; blobs: (on: boolean) => void; free: () => void };
export type Tile = { r: number; g: number; b: number };

export const houseScale = 0.25;
export const houseGap = 260;
export const dark: Tile = { r: 44, g: 51, b: 70 };
export const under: Tile = { r: 30, g: 35, b: 48 };
export const lit: Tile = { r: 60, g: 150, b: 122 };
export const fresh: Tile = { r: 146, g: 246, b: 196 };
const wood = ["#b98f66", "#8a7fb0", "#c9a27a", "#6f93b5"] as const;
const plaster = "#aab4c8";

export function tileOf(free: boolean, first: number, step: number, freshSteps: number): Tile {
  if (!free) return under;
  if (first === -1 || first > step) return dark;
  const share = Math.max(0, 1 - (step - first) / Math.max(1, freshSteps));
  const mix = (a: number, b: number): number => Math.round(a + (b - a) * share);
  return { r: mix(lit.r, fresh.r), g: mix(lit.g, fresh.g), b: mix(lit.b, fresh.b) };
}

export const housePitch = 1.02;
const clear = { left: 480, right: 66, top: 205, bottom: 140 };
const roomy = { wide: 14.6, tall: 8.8 };

export function houseLook(wide: number, tall: number): Look {
  const focal = tall / 2 / Math.tan((seen * Math.PI) / 360);
  const [across, down] = [Math.max(200, wide - clear.left - clear.right), Math.max(150, tall - clear.top - clear.bottom)];
  const far = Math.max((roomy.wide * focal) / across, (roomy.tall * focal) / down);
  const unit = focal / far;
  return { x: (wide * middleX - (clear.left + across / 2)) / unit, y: 0, z: (tall * middleY - (clear.top + down / 2)) / (unit * Math.sin(housePitch)) + 0.2, far, yaw: 0, pitch: housePitch };
}

export function placeOf(at: number, room: Pick<Room, "wide" | "deep">): { x: number; z: number } {
  return { x: ((at % 2) - 0.5) * (room.wide + houseGap), z: (Math.floor(at / 2) - 0.5) * (room.deep + houseGap) };
}

export function createHouse(robot: Robot): House {
  const group = new Group();
  group.scale.setScalar(houseScale);
  const free: (() => void)[] = [];
  const paints = [...wood, plaster].map((color) => new MeshStandardMaterial({ color, roughness: 0.85 }));
  free.push(() => paints.forEach((one) => one.dispose()));
  const floor = new PlaneGeometry(1, 1);
  free.push(() => floor.dispose());
  const spots: { x: number; z: number }[] = [];
  const made = rooms.map((scene, at) => {
    const room = scene.room as Room;
    const middle = placeOf(at, room);
    const inside = new Group();
    inside.position.set((middle.x - room.left - room.wide / 2) / perUnit, 0, (middle.z - room.back - room.deep / 2) / perUnit);
    group.add(inside);
    spots.push({ x: (middle.x / perUnit) * houseScale, z: ((middle.z + room.deep / 2 + 70) / perUnit) * houseScale });
    const picture = document.createElement("canvas");
    picture.width = across;
    picture.height = along;
    const pen = picture.getContext("2d") as CanvasRenderingContext2D;
    const texture = new CanvasTexture(picture);
    texture.magFilter = NearestFilter;
    texture.minFilter = NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = SRGBColorSpace;
    const paint = new MeshStandardMaterial({ roughness: 0.95 });
    paint.map = texture;
    free.push(() => texture.dispose(), () => paint.dispose());
    const ground = new Mesh(floor, paint);
    ground.rotation.x = -Math.PI / 2;
    ground.scale.set(room.wide / perUnit, room.deep / perUnit, 1);
    ground.position.set((room.left + room.wide / 2) / perUnit, -0.02, (room.back + room.deep / 2) / perUnit);
    ground.receiveShadow = true;
    inside.add(ground);
    cutDown(scene).forEach((block, place) => {
      const shape = new RoundedBoxGeometry(block.size[0] / perUnit, block.size[1] / perUnit, block.size[2] / perUnit, 1, 0.04);
      free.push(() => shape.dispose());
      const mesh = new Mesh(shape, place < 4 ? paints[wood.length] : paints[at]);
      mesh.position.set(block.at[0] / perUnit, block.at[1] / perUnit, block.at[2] / perUnit);
      mesh.castShadow = mesh.receiveShadow = true;
      inside.add(mesh);
    });
    const model: Model = modelOf(robot, false);
    free.push(() => model.free());
    inside.add(model.group);
    return { room, model, pen, texture };
  });
  return {
    group,
    spots,
    pose: (at, frame) => made[at]?.model.pose(frame, 0),
    light(at, first, step, freshSteps) {
      const one = made[at];
      if (one === undefined) return;
      const pixels = one.pen.createImageData(across, along);
      one.room.free.forEach((isFree, tile) => {
        const { r, g, b } = tileOf(isFree, first[tile] ?? -1, step, freshSteps);
        pixels.data.set([r, g, b, 255], tile * 4);
      });
      one.pen.putImageData(pixels, 0, 0);
      one.texture.needsUpdate = true;
    },
    blobs(on) {
      group.traverse((one) => (one.receiveShadow = !on));
      made.forEach((one) => one.model.blobs(on));
    },
    free: () => free.forEach((one) => one()),
  };
}
