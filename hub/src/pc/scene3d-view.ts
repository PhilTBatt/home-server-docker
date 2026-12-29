import { BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, Object3D, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, Vector3, WebGLRenderer, type Material } from "three";
import type { Build } from "./model.js";
import { clampOrbit, cornersOf, eyeOf, homeView, orbitLimits, panned, sameOrbit, sceneBounds, sceneOf, tubeMesh, turned, zoomed, type Bounds, type Finish, type Lens, type Orbit, type Solid, type Vec } from "./scene3d.js";

export type Pc3dStats = { renders: number; calls: number; triangles: number; geometries: number; textures: number; meshes: number };
export type Pc3d = {
  set(build: Build): void;
  resize(): void;
  reset(): void;
  dispose(): void;
  stats(): Pc3dStats;
};
export type RendererLike = Pick<WebGLRenderer, "setPixelRatio" | "setClearColor" | "setSize" | "render" | "dispose" | "forceContextLoss" | "info">;
export type Hooks = {
  renderer?: (canvas: HTMLCanvasElement, context: unknown) => RendererLike;
  frame?: (draw: () => void) => number;
  cancel?: (id: number) => void;
  pixelRatio?: number;
  still?: boolean;
};

const fov = 32;
const sideways = new Vector3(0, 0, 1);
const forwards = new Vector3(1, 0, 0);

function floorCanvas(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const pen = canvas.getContext("2d");
  if (pen === null) return null;
  const fade = pen.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, "rgba(0,0,0,0.55)");
  fade.addColorStop(0.45, "rgba(0,0,0,0.32)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 256, 256);
  return canvas;
}

export function createPc3d(canvas: HTMLCanvasElement, hooks: Hooks = {}): Pc3d | null {
  let renderer: RendererLike;
  try {
    const context: unknown = canvas.getContext("webgl2", { alpha: true, antialias: true, depth: true, stencil: false, powerPreference: "low-power" });
    if (context === null || context === undefined) return null;
    const options = { canvas, context, antialias: true, alpha: true };
    renderer = hooks.renderer ? hooks.renderer(canvas, context) : new WebGLRenderer(options);
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(2, Math.max(1, hooks.pixelRatio ?? (globalThis as { devicePixelRatio?: number }).devicePixelRatio ?? 1)));
  renderer.setClearColor(new Color("#000000"), 0);
  if (canvas.style && hooks.still !== true) canvas.style.touchAction = "none";
  const frame = hooks.frame ?? ((draw: () => void) => requestAnimationFrame(draw));
  const cancel = hooks.cancel ?? ((id: number) => (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame(id) : undefined));

  const world = new Scene();
  world.add(new HemisphereLight("#f1f4fb", "#3e434d", 1.6));
  const key = new DirectionalLight("#fff4e6", 1.5);
  key.position.set(0.4, 1, 0.8);
  world.add(key);
  const fill = new DirectionalLight("#d4e2ff", 0.9);
  fill.position.set(-0.7, 0.3, 0.6);
  world.add(fill);
  const camera = new PerspectiveCamera(fov, 1, 5, 20000);

  const shapes = {
    box: new BoxGeometry(1, 1, 1) as BufferGeometry,
    cylinder: new CylinderGeometry(0.5, 0.5, 1, 28) as BufferGeometry,
    plane: (new PlaneGeometry(1, 1) as BufferGeometry).rotateX(-Math.PI / 2),
  };
  const finishes: Record<Finish, Material> = {
    matte: new MeshLambertMaterial({ color: "#ffffff" }),
    gloss: new MeshPhongMaterial({ color: "#ffffff", specular: "#3a3a3a", shininess: 50 }),
    metal: new MeshPhongMaterial({ color: "#ffffff", specular: "#a8a8a8", shininess: 120 }),
  };
  const tubeMaterial = new MeshPhongMaterial({ color: "#ffffff", specular: "#2e2e2e", shininess: 40, vertexColors: true });
  const floorTexture = (() => {
    const painted = floorCanvas();
    if (painted === null) return null;
    const texture = new CanvasTexture(painted);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  })();
  const floorMaterial = new MeshBasicMaterial({ color: floorTexture === null ? "#05070b" : "#ffffff", transparent: true, opacity: floorTexture === null ? 0.4 : 1, depthWrite: false });
  floorMaterial.map = floorTexture;
  const floor = new Mesh(shapes.plane, floorMaterial);
  floor.renderOrder = -1;
  world.add(floor);

  let group: Group | null = null;
  let made: { geometries: BufferGeometry[]; meshes: InstancedMesh[] } = { geometries: [], meshes: [] };
  let shownKey = "";
  let bounds: Bounds = sceneBounds([]);
  let corners: Vec[] = cornersOf([]);
  let lens: Lens = { fov, aspect: 1 };
  let home: Orbit = homeView(corners, bounds, lens);
  let orbit: Orbit = home;
  let size = { width: 0, height: 0 };
  let touched = false;
  let waiting: number | null = null;
  let lost = false;
  let gone = false;
  let renders = 0;
  let meshes = 0;
  const dummy = new Object3D();
  const target = new Vector3();
  const tint = new Color();

  const draw = (): void => {
    waiting = null;
    if (lost || gone || size.width === 0) return;
    const eye = eyeOf(orbit);
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.lookAt(target.set(orbit.target[0], orbit.target[1], orbit.target[2]));
    renderer.render(world, camera);
    renders += 1;
  };

  const soon = (): void => {
    if (waiting !== null || lost || gone) return;
    waiting = frame(draw);
  };

  const widest = (): number => home.radius * orbitLimits.mostZoomOut;

  const look = (next: Orbit): void => {
    const held = clampOrbit(next, bounds, widest());
    if (sameOrbit(held, orbit)) return;
    orbit = held;
    soon();
  };

  const settle = (): void => {
    home = homeView(corners, bounds, lens);
    orbit = touched ? clampOrbit(orbit, bounds, widest()) : home;
  };

  const clear = (): void => {
    if (group !== null) world.remove(group);
    for (const mesh of made.meshes) mesh.dispose();
    for (const geometry of made.geometries) geometry.dispose();
    made = { geometries: [], meshes: [] };
    group = null;
    meshes = 0;
  };

  const seat = (solid: Solid): void => {
    dummy.position.set(solid.at[0], solid.at[1], solid.at[2]);
    if (solid.kind === "cylinder" && solid.axis === "x") dummy.quaternion.setFromAxisAngle(sideways, Math.PI / 2);
    else if (solid.kind === "cylinder" && solid.axis === "z") dummy.quaternion.setFromAxisAngle(forwards, Math.PI / 2);
    else dummy.quaternion.identity();
    dummy.scale.set(solid.size[0], solid.size[1], solid.size[2]);
    dummy.updateMatrix();
  };

  const build = (next: Build): void => {
    clear();
    const scene = sceneOf(next);
    const solids = scene.solids;
    bounds = sceneBounds(solids);
    corners = cornersOf(solids.filter((solid) => solid.kind !== "tube"));
    const into = new Group();
    const batches = new Map<string, Solid[]>();
    const tubes: Solid[] = [];
    for (const solid of solids) {
      if (solid.kind === "tube") {
        tubes.push(solid);
        continue;
      }
      const name = `${solid.kind}|${solid.finish}`;
      batches.set(name, [...(batches.get(name) ?? []), solid]);
    }
    for (const [name, list] of batches) {
      const [kind, finish] = name.split("|") as ["box" | "cylinder", Finish];
      const mesh = new InstancedMesh(kind === "box" ? shapes.box : shapes.cylinder, finishes[finish], list.length);
      list.forEach((solid, index) => {
        seat(solid);
        mesh.setMatrixAt(index, dummy.matrix);
        mesh.setColorAt(index, tint.set(solid.colour));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
      made.meshes.push(mesh);
      into.add(mesh);
      meshes += 1;
    }
    if (tubes.length > 0) {
      const shaped = tubeMesh(tubes, (colour) => {
        const one = new Color(colour);
        return [one.r, one.g, one.b];
      });
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(shaped.positions, 3));
      geometry.setAttribute("normal", new Float32BufferAttribute(shaped.normals, 3));
      geometry.setAttribute("color", new Float32BufferAttribute(shaped.colours, 3));
      geometry.setIndex(shaped.indices);
      made.geometries.push(geometry);
      into.add(new Mesh(geometry, tubeMaterial));
      meshes += 1;
    }
    world.add(into);
    group = into;
    const wide = bounds.max[0] - bounds.min[0];
    const deep = bounds.max[2] - bounds.min[2];
    const reach = Math.max(wide, deep) * 1.9;
    floor.scale.set(reach, 1, reach);
    floor.position.set((bounds.min[0] + bounds.max[0]) / 2, bounds.min[1] - 0.5, (bounds.min[2] + bounds.max[2]) / 2);
  };

  const pointers = new Map<number, { x: number; y: number }>();
  let press: { x: number; y: number; at: number; moved: boolean } | null = null;
  let lastTap: { x: number; y: number; at: number } | null = null;
  let pinch: { spread: number; x: number; y: number } | null = null;

  const pinchOf = (): { spread: number; x: number; y: number } => {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  const reset = (): void => {
    touched = false;
    look(home);
  };

  const onDown = (event: PointerEvent): void => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      pointers.delete(event.pointerId);
      return;
    }
    if (pointers.size === 1) press = { x: event.clientX, y: event.clientY, at: event.timeStamp, moved: false };
    else if (press) press.moved = true;
    pinch = pointers.size === 2 ? pinchOf() : null;
  };

  const onMove = (event: PointerEvent): void => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press.moved = true;
      if (!press?.moved) return;
      touched = true;
      const dx = event.clientX - before.x;
      const dy = event.clientY - before.y;
      look(event.pointerType === "mouse" && (event.shiftKey || (event.buttons & 2) !== 0) ? panned(orbit, dx, dy, size.height, lens) : turned(orbit, dx, dy));
    } else if (pointers.size === 2 && pinch) {
      const now = pinchOf();
      touched = true;
      look(panned(zoomed(orbit, pinch.spread / now.spread), now.x - pinch.x, now.y - pinch.y, size.height, lens));
      pinch = now;
    }
  };

  const onUp = (event: PointerEvent): void => {
    if (!pointers.delete(event.pointerId)) return;
    pinch = pointers.size === 2 ? pinchOf() : null;
    if (pointers.size > 0 || !press) return;
    const tap = !press.moved && event.type === "pointerup" && event.timeStamp - press.at < 320;
    if (tap && lastTap && event.timeStamp - lastTap.at < 380 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 32) {
      lastTap = null;
      reset();
    } else lastTap = tap ? { x: event.clientX, y: event.clientY, at: event.timeStamp } : null;
    press = null;
  };

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    touched = true;
    look(zoomed(orbit, Math.exp(Math.min(120, Math.max(-120, event.deltaY)) * 0.0016)));
  };

  const onMenu = (event: Event): void => event.preventDefault();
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

  const touchListeners: [string, (event: never) => void, boolean][] = [
    ["pointerdown", onDown, false],
    ["pointermove", onMove, false],
    ["pointerup", onUp, false],
    ["pointercancel", onUp, false],
    ["wheel", onWheel, true],
    ["contextmenu", onMenu, true],
  ];
  const listeners: [string, (event: never) => void, boolean][] = [...(hooks.still === true ? [] : touchListeners), ["webglcontextlost", onLost, true], ["webglcontextrestored", onRestored, false]];
  for (const [name, listener, active] of listeners) canvas.addEventListener(name, listener as EventListener, active ? { passive: false } : undefined);

  const resize = (): void => {
    if (gone) return;
    const width = Math.max(1, Math.floor(canvas.clientWidth || canvas.width || 1));
    const height = Math.max(1, Math.floor(canvas.clientHeight || canvas.height || 1));
    if (width === size.width && height === size.height) return;
    size = { width, height };
    renderer.setSize(width, height, false);
    lens = { fov, aspect: width / height };
    camera.aspect = lens.aspect;
    camera.updateProjectionMatrix();
    settle();
    soon();
  };

  return {
    set(next) {
      if (gone) return;
      const nextKey = JSON.stringify(next);
      if (nextKey === shownKey) return;
      shownKey = nextKey;
      build(next);
      settle();
      soon();
    },
    resize,
    reset,
    stats() {
      return { renders, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, meshes: meshes + 1 };
    },
    dispose() {
      if (gone) return;
      gone = true;
      if (waiting !== null) cancel(waiting);
      waiting = null;
      for (const [name, listener] of listeners) canvas.removeEventListener(name, listener as EventListener);
      pointers.clear();
      clear();
      for (const geometry of Object.values(shapes)) geometry.dispose();
      for (const material of [...Object.values(finishes), tubeMaterial, floorMaterial]) material.dispose();
      floorTexture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
