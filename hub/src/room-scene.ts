import { AmbientLight, BackSide, BoxGeometry, BufferGeometry, Color, DirectionalLight, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Plane, Raycaster, Scene, SphereGeometry, Vector2, Vector3, WebGLRenderer, type Object3D } from "three";
import type { Point, SceneView } from "../room-twin.js";
import { gadgetGroup, gadgetPoints, gadgetSpots, tapped } from "./room-gadget-shapes.js";

export type Label = { key: string; label: string; left: number; top: number; picked: boolean };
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

export function buildScene(scene: SceneView): Group {
  const group = new Group();
  const { width, depth, height } = scene.room;
  const shell = new Mesh(new BoxGeometry(width, height, depth), new MeshLambertMaterial({ color: colours.wall, side: BackSide }));
  shell.position.set(width / 2, height / 2, depth / 2);
  shell.userData.shell = true;
  group.add(shell);
  const floor = new Mesh(new BoxGeometry(width, 1, depth), new MeshLambertMaterial({ color: colours.floor }));
  floor.position.set(width / 2, 0, depth / 2);
  group.add(floor);
  const outline = new LineSegments(new EdgesGeometry(new BoxGeometry(width, height, depth)), new LineBasicMaterial({ color: colours.edge }));
  outline.position.copy(shell.position);
  group.add(outline);
  for (const box of scene.boxes) {
    const geometry = new BoxGeometry(box.across, box.height, box.along);
    const mesh = keyed(new Mesh(geometry, new MeshLambertMaterial({ color: tones[box.tone] ?? tones.metal, transparent: box.tone === "opening", opacity: box.tone === "opening" ? 0.6 : 1 })), box.key);
    mesh.position.set(box.x, box.z + box.height / 2, box.y);
    group.add(mesh);
    const edges = new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color: box.picked ? colours.picked : box.outside ? colours.outside : "#0b0e12" }));
    edges.position.copy(mesh.position);
    group.add(edges);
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

function disposeAll(object: Object3D): void {
  object.traverse((one) => {
    const mesh = one as Partial<Mesh>;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) for (const each of material) each.dispose();
    else material?.dispose();
  });
}

export function createRoomScene(canvas: HTMLCanvasElement, options: { pixelRatio?: number } = {}): RoomScene {
  const renderer = new WebGLRenderer({ canvas, antialias: (options.pixelRatio ?? 1) <= 1, alpha: false, powerPreference: "low-power" });
  renderer.setPixelRatio(options.pixelRatio ?? 1);
  renderer.setClearColor(new Color("#000000"));
  const world = new Scene();
  world.add(new AmbientLight("#ffffff", 0.75));
  const sun = new DirectionalLight("#ffffff", 0.9);
  sun.position.set(0.4, 1, 0.7);
  world.add(sun);
  const camera = new PerspectiveCamera(45, 1, 5, 20000);
  const target = new Vector3();
  const orbit = { theta: 0.55, phi: 0.95, radius: 900 };
  let group: Group | null = null;
  let shown: SceneView | null = null;
  let waiting = false;
  const listeners: (() => void)[] = [];
  const raycaster = new Raycaster();

  const place = () => {
    orbit.phi = Math.min(Math.max(orbit.phi, 0.15), 1.45);
    camera.position.set(target.x + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta), target.y + orbit.radius * Math.cos(orbit.phi), target.z + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta));
    camera.lookAt(target);
  };

  const render = () => {
    waiting = false;
    place();
    renderer.render(world, camera);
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
    for (const hit of raycaster.intersectObjects(group.children, true)) {
      let one: Object3D | null = hit.object;
      while (one !== null) {
        if (typeof one.userData.key === "string") return one.userData.key;
        if (one.userData.shell === true) break;
        one = one.parent;
      }
    }
    return null;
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
      if (group !== null) {
        world.remove(group);
        disposeAll(group);
      }
      group = buildScene(scene);
      world.add(group);
      shown = scene;
      resize();
      if (fresh) {
        target.set(scene.room.width / 2, scene.room.height / 3, scene.room.depth / 2);
        orbit.radius = Math.hypot(scene.room.width, scene.room.depth, scene.room.height) * 1.1 * Math.max(1, 1.3 / camera.aspect);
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
      const add = (key: string, label: string, point: Vector3, picked: boolean) => {
        const seen = point.clone().project(camera);
        if (seen.z > 1 || Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1) return;
        out.push({ key, label, left: Math.round(((seen.x + 1) / 2) * width), top: Math.round(((1 - seen.y) / 2) * height), picked });
      };
      for (const box of shown.boxes) add(box.key, box.label, new Vector3(box.x, box.z + box.height, box.y), box.picked);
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
      if (group !== null) disposeAll(group);
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
