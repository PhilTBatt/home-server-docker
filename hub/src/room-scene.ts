import { AmbientLight, BackSide, BoxGeometry, BufferGeometry, Color, DirectionalLight, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, HemisphereLight, LineBasicMaterial, LineLoop, LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, Plane, PointLight, Raycaster, Scene, SphereGeometry, Vector2, Vector3, WebGLRenderer, type Camera, type Material, type Object3D } from "three";
import type { Point, RoomSize, SceneView } from "../room-twin.js";
import { beyond, createKit, floorMarks, glowsOf, haloOf, keptFurniture, mostGlows, untouched, type Kit, type Wall } from "./room-furniture.js";
import { mix } from "./room-solids.js";
import { gadgetGroup, gadgetPoints, gadgetSpots, tapped } from "./room-gadget-shapes.js";

export type Label = { key: string; label: string; left: number; top: number; picked: boolean; live?: boolean };

const plainTheta = 0.55;
const fieldOfView = 45;

export function openingTheta(boxes: SceneView["boxes"]): number {
  const tv = boxes.find((box) => box.live?.is === "tv");
  return { 0: plainTheta, 90: -0.85, 180: Math.PI - plainTheta, 270: 0.85 }[tv?.turn ?? 0];
}

export function fittingRadius(room: RoomSize, theta: number, phi: number, fov: number, aspect: number): number {
  const up = Math.tan((fov * Math.PI) / 360);
  const back = [Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta)];
  const right = [Math.cos(theta), 0, -Math.sin(theta)];
  const over = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
  const along = (axis: number[], at: number[]) => axis[0] * at[0] + axis[1] * at[1] + axis[2] * at[2];
  let most = 0;
  for (const x of [-0.5, 0.5]) {
    for (const y of [0, 1]) {
      for (const z of [-0.5, 0.5]) {
        const corner = [x * room.width, (y - 0.4) * room.height, z * room.depth];
        most = Math.max(most, along(back, corner) + Math.max(Math.abs(along(right, corner)) / (up * aspect), Math.abs(along(over, corner)) / up));
      }
    }
  }
  return most * 1.04;
}

export function labelHeight(box: SceneView["boxes"][number], boxes: SceneView["boxes"]): number {
  const top = box.z + box.height;
  if (box.live?.is === "tv") return top + 14;
  const holdsTv = boxes.some((other) => other.live?.is === "tv" && Math.abs(other.z - top) <= 6 && Math.abs(other.x - box.x) < (other.across + box.across) / 2 && Math.abs(other.y - box.y) < (other.along + box.along) / 2);
  return holdsTv ? box.z + box.height / 2 : top;
}

export type RoomScene = {
  draw(scene: SceneView): void;
  pick(clientX: number, clientY: number): string | null;
  floorAt(clientX: number, clientY: number, height: number): { x: number; y: number } | null;
  labels(): Label[];
  orbitBy(dx: number, dy: number): void;
  zoomBy(factor: number): void;
  resize(): void;
  onRender(listener: () => void): void;
  dispose(): void;
};

export const tones: Record<string, string> = { soft: "#7b8fd6", wood: "#b08a5a", metal: "#8a96a8", plant: "#5fae6e", rug: "#6a5a8c", screen: "#d8dde6", opening: "#3a6b8f" };
export const colours = { floor: "#1d232b", wall: "#141920", edge: "#3a4552", picked: "#ffd166", outside: "#ff6b6b", beam: "#9ad7ff", spill: "#ffb347", on: "#5fe0b7", off: "#59616d", unknown: "#c9a227", projector: "#2b313a", lens: "#9ad7ff" };
export const partColours: Record<string, string> = { main: "#9ad7ff", clock: "#5fe0b7", card: "#ffd166" };
export const plainLooks = { floor: "#8f7c68", walls: "#c3c7d1", ceiling: "#eeece7" };
const ground = "#0a0a14";

function at(point: Point): Vector3 {
  return new Vector3(point[0], point[2], point[1]);
}

function lines(points: Vector3[], colour: string, loop = false): LineSegments | LineLoop {
  const geometry = new BufferGeometry().setFromPoints(points);
  const material = new LineBasicMaterial({ color: colour, transparent: true, opacity: 0.9 });
  return loop ? new LineLoop(geometry, material) : new LineSegments(geometry, material);
}

function quad(corners: Vector3[], colour: string, opacity: number): Mesh {
  const geometry = new BufferGeometry();
  const [a, b, c, d] = corners;
  geometry.setAttribute("position", new Float32BufferAttribute([a, b, c, a, c, d].flatMap((one) => [one.x, one.y, one.z]), 3));
  return new Mesh(geometry, new MeshBasicMaterial({ color: colour, transparent: true, opacity, side: DoubleSide, depthWrite: false }));
}

function keyed<T extends Object3D>(object: T, key: string): T {
  object.userData.key = key;
  return object;
}

export function furnished(scene: SceneView): boolean {
  return scene.looks !== undefined || scene.sky !== undefined || scene.boxes.some((box) => box.shape !== undefined);
}

function slabOf(size: Point, place: Point, skins: Material | Material[]): Mesh {
  const mesh = untouched(new Mesh(new BoxGeometry(size[0], size[2], size[1]), skins));
  mesh.position.copy(at(place));
  mesh.receiveShadow = true;
  return mesh;
}

function wallSides(room: RoomSize, looks: { walls: string }): Group[] {
  const thick = 7;
  const face = new MeshLambertMaterial({ color: looks.walls });
  const rim = new MeshLambertMaterial({ color: mix(looks.walls, "#1a2030", 0.3) });
  const skirt = new MeshLambertMaterial({ color: mix(looks.walls, "#ffffff", 0.55) });
  const walls: Wall[] = [{ axis: "z", at: 0, inward: 1 }, { axis: "z", at: room.depth, inward: -1 }, { axis: "x", at: 0, inward: 1 }, { axis: "x", at: room.width, inward: -1 }];
  return walls.map((wall) => {
    const side = new Group();
    side.userData.wall = wall;
    const long = wall.axis === "z" ? room.width : room.depth;
    const inner = (wall.axis === "z" ? 4 : 0) + (wall.inward === 1 ? 0 : 1);
    const put = (away: number, size: number, z: number, wide: number, tall: number, skins: Material | Material[]) => side.add(wall.axis === "z" ? slabOf([wide, size, tall], [room.width / 2, away, z], skins) : slabOf([size, wide, tall], [away, room.depth / 2, z], skins));
    put(wall.at - (wall.inward * thick) / 2, thick, room.height / 2, long + thick * 2, room.height, Array.from({ length: 6 }, (_, index) => (index === inner ? face : rim)));
    put(wall.at + wall.inward * 0.8, 1.6, 4.5, long, 9, skirt);
    return side;
  });
}

function roomShell(scene: SceneView): Object3D[] {
  const { width, depth, height } = scene.room;
  if (!furnished(scene)) {
    const shell = new Mesh(new BoxGeometry(width, height, depth), new MeshLambertMaterial({ color: colours.wall, side: BackSide }));
    shell.position.set(width / 2, height / 2, depth / 2);
    shell.userData.shell = true;
    const floor = new Mesh(new BoxGeometry(width, 1, depth), new MeshLambertMaterial({ color: colours.floor }));
    floor.position.set(width / 2, 0, depth / 2);
    const outline = new LineSegments(new EdgesGeometry(new BoxGeometry(width, height, depth)), new LineBasicMaterial({ color: colours.edge }));
    outline.position.copy(shell.position);
    return [shell, floor, outline];
  }
  const looks = scene.looks ?? plainLooks;
  const bare = new MeshLambertMaterial({ visible: false });
  const shell = new Mesh(new BoxGeometry(width, height, depth), [bare, bare, new MeshLambertMaterial({ color: looks.ceiling, side: BackSide }), bare, bare, bare]);
  shell.position.set(width / 2, height / 2, depth / 2);
  shell.userData.shell = true;
  const floor = slabOf([width, depth, 9], [width / 2, depth / 2, -4.4], new MeshLambertMaterial({ color: looks.floor }));
  return [shell, floor, ...wallSides(scene.room, looks)];
}

export function buildScene(scene: SceneView, kit: Kit = createKit()): Group {
  const group = new Group();
  group.add(...roomShell(scene));
  for (const box of scene.boxes) {
    if (box.shape !== undefined) {
      group.add(keptFurniture(box, scene, kit, colours));
      continue;
    }
    const geometry = new BoxGeometry(box.across, box.height, box.along);
    const mesh = keyed(new Mesh(geometry, new MeshLambertMaterial({ color: tones[box.tone] ?? tones.metal, transparent: box.tone === "opening", opacity: box.tone === "opening" ? 0.6 : 1 })), box.key);
    mesh.position.set(box.x, box.z + box.height / 2, box.y);
    group.add(mesh);
    const edges = new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color: box.picked ? colours.picked : box.outside ? colours.outside : "#0b0e12" }));
    edges.position.copy(mesh.position);
    group.add(edges);
  }
  if (furnished(scene)) {
    for (const mark of floorMarks(scene, kit)) group.add(mark);
    for (const glow of glowsOf(scene)) if (glow.halo > 0) group.add(haloOf(glow, kit));
  }
  for (const dot of scene.dots) {
    const colour = colours[dot.state];
    const material = dot.state === "off" ? new MeshLambertMaterial({ color: colour }) : new MeshBasicMaterial({ color: colour });
    const mesh = keyed(new Mesh(new SphereGeometry(dot.picked ? 9 : 6, 16, 12), material), dot.key);
    mesh.position.set(dot.x, dot.z, dot.y);
    group.add(mesh);
  }
  for (const gadget of scene.gadgets ?? []) group.add(gadgetGroup(gadget, colours));
  if (scene.projector !== null) {
    const body = new Group();
    body.position.set(scene.projector.x, scene.projector.z, scene.projector.y);
    body.rotation.order = "YXZ";
    body.rotation.y = (-scene.projector.aim * Math.PI) / 180;
    body.rotation.x = (scene.projector.tilt * Math.PI) / 180;
    const box = keyed(new Mesh(new BoxGeometry(30, 12, 25), new MeshLambertMaterial({ color: scene.projector.picked ? colours.picked : colours.projector })), scene.projector.key);
    box.position.set(0, 0, 10);
    body.add(box);
    const lens = new Mesh(new SphereGeometry(4, 12, 8), new MeshBasicMaterial({ color: colours.lens }));
    lens.position.set(0, 0, -3);
    body.add(lens);
    group.add(body);
  }
  if (scene.beam !== null) {
    const lens = at(scene.beam.lens);
    const corners = scene.beam.corners.map(at);
    const colour = scene.beam.fits ? colours.beam : colours.spill;
    group.add(lines(corners.flatMap((corner) => [lens, corner]), colour));
    group.add(quad(corners, colour, 0.22));
    group.add(lines(corners, colour, true));
    for (const part of scene.beam.parts) group.add(lines(part.corners.map(at), partColours[part.kind] ?? colours.beam, true));
  }
  return group;
}

export function faceEye(group: Group, camera: Camera): void {
  for (const one of group.children) {
    if (one.userData.part === "halo") one.quaternion.copy(camera.quaternion);
    const wall = one.userData.wall as Wall | undefined;
    if (wall === undefined) continue;
    const near = beyond(wall, camera.position);
    if (one.userData.key === undefined) one.visible = !near;
    else for (const part of one.children) if (part.userData.part !== "outline") part.visible = (part.userData.part === "ghost") === near;
  }
}

export function disposeAll(object: Object3D, spare: Material[] = []): void {
  object.traverse((one) => {
    const mesh = one as Partial<Mesh>;
    mesh.geometry?.dispose();
    for (const material of [mesh.material ?? []].flat()) {
      if (spare.includes(material)) continue;
      (material as Partial<MeshBasicMaterial>).map?.dispose();
      material.dispose();
    }
  });
}

export function sharedOf(kit: Kit): Material[] {
  return [kit.solid, kit.lit, kit.ghost, kit.soft, kit.shine];
}

export function leavings(old: Group, now: Group | null, kit: Kit): Object3D[] {
  const gone = old.children.filter((one) => one.userData.kept !== true || now === null || !now.children.includes(one));
  const here = new Set((now?.children ?? []).map((one) => one.userData.key));
  for (const key of [...kit.kept.keys()]) if (!here.has(key)) kit.kept.delete(key);
  return gone;
}

export function lightOf(scene: SceneView): { even: number; sky: number; above: string; below: string; sun: number; sunny: string; from: Point } {
  const from: Point = [0.42, 0.95, 0.5];
  if (!furnished(scene)) return { even: 0.75, sky: 0, above: "#ffffff", below: "#ffffff", sun: 0.9, sunny: "#ffffff", from };
  const day = scene.sky?.light ?? 0.85;
  const low = Math.max(0, 1 - Math.abs(day - 0.4) / 0.3);
  return { even: 0.68 + day * 0.17, sky: 0.9 + day * 1.05, above: mix("#4f66c4", "#f4f7ff", day * 1.3), below: mix("#2a3160", "#b7a48c", day), sun: 0.35 + day * 1.75, sunny: mix(mix("#7f95ff", "#fff1da", day * 1.25), "#ffb07a", low * 0.5), from };
}

export function createRoomScene(canvas: HTMLCanvasElement, options: { pixelRatio?: number } = {}): RoomScene {
  const renderer = new WebGLRenderer({ canvas, antialias: (options.pixelRatio ?? 1) <= 1, alpha: false, powerPreference: "low-power" });
  renderer.setPixelRatio(options.pixelRatio ?? 1);
  renderer.setClearColor(new Color("#000000"));
  const world = new Scene();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const even = new AmbientLight("#ffffff", 0.75);
  const sky = new HemisphereLight("#ffffff", "#ffffff", 0);
  const sun = new DirectionalLight("#ffffff", 0.9);
  sun.position.set(0.4, 1, 0.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 1.2;
  const lamps = Array.from({ length: mostGlows }, () => new PointLight("#ffffff", 0, 100, 2));
  world.add(even, sky, sun, sun.target, ...lamps);
  const camera = new PerspectiveCamera(fieldOfView, 1, 5, 20000);
  const target = new Vector3();
  const orbit = { theta: plainTheta, phi: 0.95, radius: 900 };
  let group: Group | null = null;
  let shown: SceneView | null = null;
  let waiting = false;
  let drawn = "";
  const kit = createKit();
  const shared = sharedOf(kit);
  const leaving: Object3D[] = [];
  const listeners: (() => void)[] = [];
  const raycaster = new Raycaster();

  const place = () => {
    orbit.phi = Math.min(Math.max(orbit.phi, 0.15), 1.45);
    camera.position.set(target.x + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta), target.y + orbit.radius * Math.cos(orbit.phi), target.z + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta));
    camera.lookAt(target);
  };

  const light = (scene: SceneView) => {
    const styled = furnished(scene);
    const now = lightOf(scene);
    renderer.setClearColor(new Color(styled ? ground : "#000000"));
    even.intensity = now.even;
    sky.intensity = now.sky;
    sky.color.set(now.above);
    sky.groundColor.set(now.below);
    sun.intensity = now.sun;
    sun.color.set(now.sunny);
    const { width, depth, height } = scene.room;
    const reach = Math.hypot(width, depth, height) / 2;
    sun.target.position.set(styled ? width / 2 : 0, 0, styled ? depth / 2 : 0);
    if (styled) sun.position.set(sun.target.position.x + now.from[0] * reach * 2, now.from[1] * reach * 2, sun.target.position.z + now.from[2] * reach * 2);
    else sun.position.set(0.4, 1, 0.7);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 5 });
    sun.shadow.camera.updateProjectionMatrix();
    const glows = styled ? glowsOf(scene) : [];
    lamps.forEach((lamp, index) => {
      const glow = glows[index];
      lamp.intensity = glow === undefined ? 0 : glow.strength * 32000;
      if (glow === undefined) return;
      lamp.color.set(glow.colour);
      lamp.distance = glow.reach;
      lamp.position.set(glow.x, glow.y, glow.z);
    });
    renderer.shadowMap.needsUpdate = true;
  };

  const render = () => {
    waiting = false;
    place();
    if (group !== null) faceEye(group, camera);
    renderer.render(world, camera);
    for (const one of leaving.splice(0)) disposeAll(one, shared);
    for (const listener of listeners) listener();
  };

  const soon = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(render);
  };

  const pointer = (clientX: number, clientY: number): Vector2 => {
    const box = canvas.getBoundingClientRect();
    return new Vector2(((clientX - box.left) / Math.max(1, box.width)) * 2 - 1, -((clientY - box.top) / Math.max(1, box.height)) * 2 + 1);
  };

  const struck = (clientX: number, clientY: number): string | null => {
    if (group === null) return null;
    raycaster.setFromCamera(pointer(clientX, clientY), camera);
    let through: string | null = null;
    for (const hit of raycaster.intersectObjects(group.children, true)) {
      let one: Object3D | null = hit.object;
      if (!one.visible || one.parent?.visible === false) continue;
      if (one.userData.part === "ghost") {
        through ??= String(one.parent?.userData.key);
        continue;
      }
      while (one !== null) {
        if (typeof one.userData.key === "string") return one.userData.key;
        if (one.userData.shell === true) break;
        one = one.parent;
      }
    }
    return through;
  };

  const resize = () => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    soon();
  };

  return {
    draw(scene) {
      const fresh = shown === null || shown.room.width !== scene.room.width || shown.room.depth !== scene.room.depth || shown.room.height !== scene.room.height;
      const sign = JSON.stringify(scene);
      if (sign !== drawn || group === null) {
        const next = buildScene(scene, kit);
        if (group !== null) {
          world.remove(group);
          leaving.push(...leavings(group, next, kit));
        }
        group = next;
        world.add(group);
        drawn = sign;
        light(scene);
      }
      shown = scene;
      resize();
      if (fresh) {
        orbit.theta = openingTheta(scene.boxes);
        target.set(scene.room.width / 2, scene.room.height * 0.4, scene.room.depth / 2);
        orbit.radius = fittingRadius(scene.room, orbit.theta, orbit.phi, fieldOfView, camera.aspect);
      }
    },
    pick(clientX, clientY) {
      const box = canvas.getBoundingClientRect();
      const spots = gadgetSpots(shown?.gadgets ?? [], camera, box.width, box.height);
      return tapped(struck(clientX, clientY), spots, clientX - box.left, clientY - box.top);
    },
    floorAt(clientX, clientY, height) {
      raycaster.setFromCamera(pointer(clientX, clientY), camera);
      const point = new Vector3();
      const found = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), point);
      return found === null ? null : { x: point.x, y: point.z };
    },
    labels() {
      if (shown === null) return [];
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const out: Label[] = [];
      const add = (key: string, label: string, point: Vector3, picked: boolean, live = false) => {
        const seen = point.clone().project(camera);
        if (seen.z > 1 || Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1) return;
        out.push({ key, label, left: Math.round(((seen.x + 1) / 2) * width), top: Math.round(((1 - seen.y) / 2) * height), picked, live });
      };
      for (const box of shown.boxes) add(box.key, box.label, new Vector3(box.x, labelHeight(box, shown.boxes), box.y), box.picked, box.live !== undefined && box.live !== null);
      for (const gadget of shown.gadgets ?? []) add(gadget.key, gadget.label, gadgetPoints(gadget).label, gadget.picked);
      for (const dot of shown.dots) add(dot.key, dot.label, new Vector3(dot.x, dot.z + 8, dot.y), dot.picked);
      return out;
    },
    orbitBy(dx, dy) {
      orbit.theta -= dx * 0.008;
      orbit.phi -= dy * 0.008;
      soon();
    },
    zoomBy(factor) {
      orbit.radius = Math.min(Math.max(orbit.radius * factor, 150), 12000);
      soon();
    },
    resize,
    onRender(listener) {
      listeners.push(listener);
    },
    dispose() {
      for (const one of [...leaving.splice(0), ...(group === null ? [] : [group])]) disposeAll(one);
      for (const material of shared) material.dispose();
      sun.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
