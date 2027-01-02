import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, SphereGeometry, Vector3, WebGLRenderer, type Material } from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { bedLines, bedReach, sizeOf, wholeZoom } from "./bed.js";
import { creased, mostCreased } from "./crease.js";
import { hitOf, marked, pointAt, type Marks } from "./measure.js";
import { createPieces3d, type Pieces3d, type Placing } from "./pieces3d.js";
import { boundsOf, clampOrbit, clipPlanes, eyeOf, fov, homeOrbit, paintOf, pixelRatioFor, rayAt, reachOf, sameOrbit, screenOf, turned, weld, zoomLimits, zoomed, type Bounds, type Orbit, type PlateMesh, type Vec } from "./view.js";

export type Model3dStats = { renders: number; triangles: number; geometries: number; materials: number };
export type Model3d = {
  setMesh(mesh: PlateMesh, colour?: string | null): boolean;
  setStl(bytes: ArrayBuffer, colour?: string | null): boolean;
  setPieces(mesh: PlateMesh, ids: readonly string[], colour?: string | null): boolean;
  place(placings: readonly Placing[], box: Bounds): void;
  now(): void;
  size(): Vec | null;
  look(orbit: Orbit): void;
  orbit(): Orbit;
  resize(): void;
  reset(): void;
  snapshot(side: number): Promise<Blob | null>;
  dispose(): void;
  stats(): Model3dStats;
};
export type RendererLike = Pick<WebGLRenderer, "setPixelRatio" | "setClearColor" | "setSize" | "render" | "dispose" | "forceContextLoss" | "info">;
export type Hooks = {
  renderer?: (canvas: HTMLCanvasElement, context: unknown) => RendererLike;
  frame?: (draw: () => void) => number;
  cancel?: (id: number) => void;
  pixelRatio?: number;
  still?: boolean;
  stl?: (bytes: ArrayBuffer) => ArrayLike<number>;
  measured?: (marks: Marks | null) => void;
  tapped?: (at: Vec) => boolean;
};

const tapFor = 350;
const tapReach = 8;
const doubleReach = 30;
const markColour = "#ffc857";
const sunAside = 27;
const sunUp = 1.15;

export function createModel3d(canvas: HTMLCanvasElement, hooks: Hooks = {}): Model3d | null {
  let renderer: RendererLike;
  try {
    const context: unknown = canvas.getContext("webgl2", { alpha: true, antialias: true, depth: true, stencil: false, powerPreference: "low-power" });
    if (context === null || context === undefined) return null;
    renderer = hooks.renderer ? hooks.renderer(canvas, context) : new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  } catch {
    return null;
  }
  const still = hooks.still === true;
  renderer.setPixelRatio(pixelRatioFor(hooks.pixelRatio ?? (globalThis as { devicePixelRatio?: number }).devicePixelRatio, still));
  renderer.setClearColor(new Color("#000000"), 0);
  if (canvas.style && !still) canvas.style.touchAction = "none";
  const frame = hooks.frame ?? ((draw: () => void) => requestAnimationFrame(draw));
  const cancel = hooks.cancel ?? ((id: number) => (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame(id) : undefined));

  const world = new Scene();
  world.add(new HemisphereLight("#f4f6fb", "#3a3f49", 1.6));
  const sun = new DirectionalLight("#fffaf3", 2.7);
  world.add(sun);
  const camera = new PerspectiveCamera(fov, 1, 0.1, 10000);
  camera.up.set(0, 0, 1);

  const bed = new Group();
  const bedThings = [new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: "#2a3a55", transparent: true, opacity: 0.75 })), new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: "#7f9cc9" }))];
  bed.add(...bedThings);
  world.add(bed);
  const pins = new Group();
  world.add(pins);

  let shown: { mesh: Mesh | Group; geometry: BufferGeometry | null; materials: Material[]; pieces?: Pieces3d } | null = null;
  let marks: Marks | null = null;
  let least: number = zoomLimits[0];
  let bounds: Bounds = { min: [-1, -1, -1], max: [1, 1, 1] };
  let orbit: Orbit = homeOrbit;
  let size = { width: 0, height: 0 };
  let waiting: number | null = null;
  let lost = false;
  let gone = false;
  let renders = 0;
  const target = new Vector3();

  const letPinsGo = (): void => {
    for (const one of [...pins.children] as Mesh[]) {
      pins.remove(one);
      one.geometry.dispose();
      (one.material as Material).dispose();
    }
  };

  const pin = (shape: BufferGeometry, at: Vec, order: number): Mesh => {
    const paint = new MeshBasicMaterial({ color: markColour, transparent: true });
    paint.depthTest = false;
    const made = new Mesh(shape, paint);
    made.position.set(at[0], at[1], at[2]);
    made.renderOrder = order;
    pins.add(made);
    return made;
  };

  const mark = (next: Marks | null): void => {
    if (next === marks) return;
    marks = next;
    letPinsGo();
    if (marks !== null) {
      const { from, to } = marks;
      pin(new SphereGeometry(1, 16, 12), from, 3);
      if (to !== null) {
        pin(new SphereGeometry(1, 16, 12), to, 3);
        const long = Math.max(1e-6, Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]));
        const rod = pin(new CylinderGeometry(1, 1, 1, 8, 1, true), [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], 2);
        rod.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3((to[0] - from[0]) / long, (to[1] - from[1]) / long, (to[2] - from[2]) / long));
        rod.userData.long = long;
      }
    }
    hooks.measured?.(marks);
    soon();
  };

  const sizePins = (distance: number): void => {
    for (const one of pins.children) {
      const wide = distance * (typeof one.userData.long === "number" ? 0.0016 : 0.0085);
      one.scale.set(wide, typeof one.userData.long === "number" ? one.userData.long : wide, wide);
    }
  };

  const draw = (): void => {
    waiting = null;
    if (lost || gone || size.width === 0 || shown === null) return;
    const aspect = size.width / size.height;
    const eye = eyeOf(orbit, bounds, aspect);
    const planes = clipPlanes(orbit, bounds, aspect, bedReach);
    camera.near = planes.near;
    camera.far = planes.far;
    camera.updateProjectionMatrix();
    camera.position.set(eye[0], eye[1], eye[2]);
    target.set((bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, (bounds.min[2] + bounds.max[2]) / 2);
    camera.lookAt(target);
    const from = ((orbit.yaw - sunAside) * Math.PI) / 180;
    sun.position.set(Math.sin(from), -Math.cos(from), sunUp);
    sizePins(Math.hypot(eye[0] - target.x, eye[1] - target.y, eye[2] - target.z));
    renderer.render(world, camera);
    renders += 1;
  };

  const soon = (): void => {
    if (waiting !== null || lost || gone || shown === null) return;
    waiting = frame(draw);
  };

  const clear = (): void => {
    mark(null);
    if (shown === null) return;
    world.remove(shown.mesh);
    shown.geometry?.dispose();
    shown.pieces?.dispose();
    for (const material of shown.materials) material.dispose();
    shown = null;
  };

  const put = (positions: Float32Array, indices: Uint32Array, parts: readonly { colour: string; first: number; count: number }[], box: Bounds): void => {
    clear();
    const geometry = new BufferGeometry();
    const flat = indices.length / 3 > mostCreased;
    const faced = flat ? null : creased(positions, indices);
    geometry.setAttribute("position", new BufferAttribute(faced?.positions ?? positions, 3));
    if (faced !== null) geometry.setAttribute("normal", new BufferAttribute(faced.normals, 3));
    geometry.setIndex(new BufferAttribute(faced?.indices ?? indices, 1));
    const colours = [...new Set(parts.map((part) => part.colour))];
    for (const part of parts) geometry.addGroup(part.first, part.count, colours.indexOf(part.colour));
    const materials = colours.map((colour) => new MeshStandardMaterial({ color: colour, roughness: 0.72, metalness: 0.04, flatShading: flat }));
    const mesh = new Mesh(geometry, materials);
    mesh.frustumCulled = false;
    world.add(mesh);
    shown = { mesh, geometry, materials };
    bed.visible = true;
    bounds = box;
    least = Math.min(zoomLimits[0], wholeZoom(box) * 0.85);
    const lines = bedLines(box);
    [lines.squares, lines.edge].forEach((from, index) => {
      bedThings[index].geometry.dispose();
      bedThings[index].geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(from, 3));
      bedThings[index].frustumCulled = false;
    });
    soon();
  };

  const look = (next: Orbit): void => {
    const held = clampOrbit(next, least);
    if (sameOrbit(held, orbit)) return;
    orbit = held;
    soon();
  };

  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: number | null = null;
  let tap: { x: number; y: number; at: number; double: boolean; still: boolean } | null = null;
  let last: { x: number; y: number; at: number; before: Marks | null } | null = null;
  const spread = (): number => {
    const [a, b] = [...pointers.values()];
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  };
  const onDown = (event: PointerEvent): void => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      pointers.delete(event.pointerId);
      return;
    }
    pinch = pointers.size === 2 ? spread() : null;
    if (pointers.size > 1) {
      tap = null;
      return;
    }
    const double = last !== null && event.timeStamp - last.at < tapFor && Math.hypot(event.clientX - last.x, event.clientY - last.y) < doubleReach;
    if (double && last !== null) {
      mark(last.before);
      const home = clampOrbit(homeOrbit, least);
      look(sameOrbit(orbit, home) && shown?.pieces === undefined ? { ...homeOrbit, zoom: wholeZoom(bounds) } : home);
    }
    last = null;
    tap = { x: event.clientX, y: event.clientY, at: event.timeStamp, double, still: true };
  };

  const measureAt = (x: number, y: number): void => {
    if (shown === null || shown.geometry === null || size.width === 0) return;
    const box = typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
    const aspect = size.width / size.height;
    const spot = { x: ((x - box.left) / size.width) * 2 - 1, y: 1 - ((y - box.top) / size.height) * 2 };
    const shape = { positions: shown.geometry.getAttribute("position").array, indices: (shown.geometry.index as BufferAttribute).array };
    const ray = rayAt(orbit, bounds, aspect, spot.x, spot.y);
    const hit = hooks.tapped === undefined ? null : hitOf(shape.positions, shape.indices, ray.eye, ray.way);
    if (hit !== null && hooks.tapped?.(hit.at) === true) return mark({ from: hit.at, to: null });
    mark(marked(marks, pointAt(shape, ray, screenOf(orbit, bounds, aspect), spot, { wide: size.width / 2, tall: size.height / 2 }, reachOf(bounds))));
  };
  const onMove = (event: PointerEvent): void => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      if (tap !== null && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > tapReach) tap.still = false;
      look(turned(orbit, event.clientX - before.x, event.clientY - before.y, least));
    } else if (pointers.size === 2 && pinch !== null) {
      const now = spread();
      look(zoomed(orbit, now / pinch, least));
      pinch = now;
    }
  };
  const onUp = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    pinch = null;
    const done = tap;
    tap = null;
    if (done === null || !done.still || done.double || event.type !== "pointerup" || event.timeStamp - done.at > tapFor) return;
    last = { x: done.x, y: done.y, at: done.at, before: marks };
    measureAt(done.x, done.y);
  };
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    look(zoomed(orbit, Math.exp(-Math.min(120, Math.max(-120, event.deltaY)) * 0.0016), least));
  };
  const onLost = (event: Event): void => {
    event.preventDefault();
    lost = true;
    if (waiting !== null) cancel(waiting);
    waiting = null;
  };
  const onRestored = (): void => {
    lost = false;
    soon();
  };
  const touch: [string, (event: never) => void, boolean][] = [
    ["pointerdown", onDown, false],
    ["pointermove", onMove, false],
    ["pointerup", onUp, false],
    ["pointercancel", onUp, false],
    ["wheel", onWheel, true],
  ];
  const listeners: [string, (event: never) => void, boolean][] = [...(still ? [] : touch), ["webglcontextlost", onLost, true], ["webglcontextrestored", onRestored, false]];
  for (const [name, listener, active] of listeners) canvas.addEventListener(name, listener as EventListener, active ? { passive: false } : undefined);

  const resize = (): void => {
    if (gone) return;
    const width = Math.max(1, Math.floor(canvas.clientWidth || canvas.width || 1));
    const height = Math.max(1, Math.floor(canvas.clientHeight || canvas.height || 1));
    if (width === size.width && height === size.height) return;
    size = { width, height };
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    soon();
  };

  return {
    setMesh(mesh, colour) {
      if (gone) return false;
      put(mesh.positions, mesh.indices, paintOf(mesh.header.parts, colour), { min: mesh.header.min, max: mesh.header.max });
      return true;
    },
    setStl(bytes, colour) {
      if (gone) return false;
      let loose: ArrayLike<number>;
      try {
        loose = hooks.stl ? hooks.stl(bytes) : (new STLLoader().parse(bytes).getAttribute("position").array as ArrayLike<number>);
      } catch {
        return false;
      }
      const box = boundsOf(loose);
      if (box === null) return false;
      const welded = weld(loose);
      put(welded.positions, welded.indices, paintOf([{ colour: "", first: 0, count: welded.indices.length }], colour), box);
      return true;
    },
    setPieces(mesh, ids, colour) {
      if (gone || mesh.header.parts.length !== ids.length) return false;
      clear();
      const pieces = createPieces3d(mesh, ids, colour);
      world.add(pieces.group);
      shown = { mesh: pieces.group, geometry: null, materials: pieces.materials, pieces };
      bed.visible = false;
      bounds = { min: mesh.header.min, max: mesh.header.max };
      least = zoomLimits[0];
      soon();
      return true;
    },
    place(placings, box) {
      if (gone || shown?.pieces === undefined) return;
      shown.pieces.place(placings);
      bounds = box;
      soon();
    },
    now() {
      if (waiting !== null) cancel(waiting);
      draw();
    },
    size: () => (shown === null ? null : sizeOf(bounds)),
    look,
    orbit: () => ({ ...orbit }),
    resize,
    reset: () => look(homeOrbit),
    async snapshot(side) {
      if (gone || lost || shown === null || size.width === 0 || typeof document === "undefined") return null;
      if (waiting !== null) cancel(waiting);
      const under = bed.visible;
      bed.visible = pins.visible = false;
      draw();
      bed.visible = under;
      pins.visible = true;
      soon();
      const copy = document.createElement("canvas");
      copy.width = side;
      copy.height = side;
      const pen = copy.getContext("2d");
      if (pen === null) return null;
      const least = Math.min(canvas.width, canvas.height);
      pen.drawImage(canvas, (canvas.width - least) / 2, (canvas.height - least) / 2, least, least, 0, 0, side, side);
      return new Promise((done) => copy.toBlob((blob) => done(blob), "image/png"));
    },
    stats() {
      return { renders, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, materials: shown?.materials.length ?? 0 };
    },
    dispose() {
      if (gone) return;
      gone = true;
      if (waiting !== null) cancel(waiting);
      waiting = null;
      for (const [name, listener] of listeners) canvas.removeEventListener(name, listener as EventListener);
      pointers.clear();
      clear();
      for (const lines of bedThings) {
        lines.geometry.dispose();
        lines.material.dispose();
      }
      renderer.dispose();
      if (still) renderer.forceContextLoss();
    },
  };
}
