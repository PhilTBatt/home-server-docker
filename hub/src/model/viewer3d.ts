import { BufferAttribute, BufferGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Material } from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { boundsOf, clampOrbit, clipPlanes, eyeOf, fallbackColour, fov, homeOrbit, pixelRatioFor, sameOrbit, turned, weld, zoomed, type Bounds, type Orbit, type PlateMesh } from "./view.js";

export type Model3dStats = { renders: number; triangles: number; geometries: number; materials: number };
export type Model3d = {
  setMesh(mesh: PlateMesh): boolean;
  setStl(bytes: ArrayBuffer, colour?: string): boolean;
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
};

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
  world.add(new HemisphereLight("#f1f4fb", "#3e434d", 1.7));
  const sun = new DirectionalLight("#fff4e6", 1.6);
  world.add(sun);
  const camera = new PerspectiveCamera(fov, 1, 0.1, 10000);
  camera.up.set(0, 0, 1);

  let shown: { mesh: Mesh; geometry: BufferGeometry; materials: Material[] } | null = null;
  let bounds: Bounds = { min: [-1, -1, -1], max: [1, 1, 1] };
  let orbit: Orbit = homeOrbit;
  let size = { width: 0, height: 0 };
  let waiting: number | null = null;
  let lost = false;
  let gone = false;
  let renders = 0;
  const target = new Vector3();

  const draw = (): void => {
    waiting = null;
    if (lost || gone || size.width === 0 || shown === null) return;
    const aspect = size.width / size.height;
    const eye = eyeOf(orbit, bounds, aspect);
    const planes = clipPlanes(orbit, bounds, aspect);
    camera.near = planes.near;
    camera.far = planes.far;
    camera.updateProjectionMatrix();
    camera.position.set(eye[0], eye[1], eye[2]);
    target.set((bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, (bounds.min[2] + bounds.max[2]) / 2);
    camera.lookAt(target);
    sun.position.set(eye[0] - target.x + (bounds.max[2] - bounds.min[2]), eye[1] - target.y, eye[2] - target.z + (bounds.max[2] - bounds.min[2]) * 2 + 1);
    renderer.render(world, camera);
    renders += 1;
  };

  const soon = (): void => {
    if (waiting !== null || lost || gone || shown === null) return;
    waiting = frame(draw);
  };

  const clear = (): void => {
    if (shown === null) return;
    world.remove(shown.mesh);
    shown.geometry.dispose();
    for (const material of shown.materials) material.dispose();
    shown = null;
  };

  const put = (positions: Float32Array, indices: Uint32Array, parts: readonly { colour: string; first: number; count: number }[], box: Bounds): void => {
    clear();
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    const colours = [...new Set(parts.map((part) => part.colour))];
    for (const part of parts) geometry.addGroup(part.first, part.count, colours.indexOf(part.colour));
    geometry.computeVertexNormals();
    const materials = colours.map((colour) => new MeshStandardMaterial({ color: colour, roughness: 0.72, metalness: 0.04 }));
    const mesh = new Mesh(geometry, materials);
    mesh.frustumCulled = false;
    world.add(mesh);
    shown = { mesh, geometry, materials };
    bounds = box;
    soon();
  };

  const look = (next: Orbit): void => {
    const held = clampOrbit(next);
    if (sameOrbit(held, orbit)) return;
    orbit = held;
    soon();
  };

  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: number | null = null;
  let lastTap = 0;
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
    if (pointers.size === 1) {
      if (event.timeStamp - lastTap < 350) look(homeOrbit);
      lastTap = event.timeStamp;
    }
  };
  const onMove = (event: PointerEvent): void => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      if (Math.hypot(event.clientX - before.x, event.clientY - before.y) > 0) lastTap = 0;
      look(turned(orbit, event.clientX - before.x, event.clientY - before.y));
    } else if (pointers.size === 2 && pinch !== null) {
      const now = spread();
      look(zoomed(orbit, now / pinch));
      pinch = now;
    }
  };
  const onUp = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    pinch = null;
  };
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    look(zoomed(orbit, Math.exp(-Math.min(120, Math.max(-120, event.deltaY)) * 0.0016)));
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
    setMesh(mesh) {
      if (gone) return false;
      put(mesh.positions, mesh.indices, mesh.header.parts, { min: mesh.header.min, max: mesh.header.max });
      return true;
    },
    setStl(bytes, colour = fallbackColour) {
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
      put(welded.positions, welded.indices, [{ colour, first: 0, count: welded.indices.length }], box);
      return true;
    },
    look,
    orbit: () => ({ ...orbit }),
    resize,
    reset: () => look(homeOrbit),
    async snapshot(side) {
      if (gone || lost || shown === null || size.width === 0 || typeof document === "undefined") return null;
      if (waiting !== null) cancel(waiting);
      draw();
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
      renderer.dispose();
      if (still) renderer.forceContextLoss();
    },
  };
}
