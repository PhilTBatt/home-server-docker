import { Vector3, AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, DirectionalLight, EdgesGeometry, Float32BufferAttribute, Group, HemisphereLight, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshPhongMaterial, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, WebGLRenderer } from "three";
import { eye, farthest, fov, pixelSize, type Cam, type Screen } from "./camera.js";
import { arrowOf, heatOf } from "./breakwords.js";
import type { Look } from "./breaking.js";
import type { Drawn } from "./engine.js";
import type { Handle } from "./handles.js";
import { bed } from "./model.js";
import type { Mat, V3 } from "./pose.js";
import type { Box3, Guide } from "./snap.js";

export type PartLook = { id: string; colour: string; drawn: Drawn; pose: Mat };
export type Lit = { box: Box3; tone: "problem" | "unknown" | "show" };
export type Strain = { id: string; pose: Mat; look: Look | null; kg: number; drawn: number; held: readonly Float32Array[]; push: Float32Array | null; at: V3 | null; way: V3 | null; long: number; inwards: boolean; yaw: number | null };
export type RendererLike = Pick<WebGLRenderer, "setPixelRatio" | "setClearColor" | "setSize" | "render" | "dispose" | "forceContextLoss">;
export type View3d = {
  setParts(parts: readonly PartLook[]): void;
  setPoses(poses: Readonly<Record<string, Mat>>): void;
  setFaded(ids: readonly string[]): void;
  setSelected(id: string | null): void;
  setHandles(handles: readonly Handle[], active: string | null): void;
  setGuides(guides: readonly Guide[], through: V3 | null): void;
  setLit(lit: readonly Lit[]): void;
  setStrain(strain: Strain | null): void;
  setCam(cam: Cam): void;
  resize(width: number, height: number, ratio: number): void;
  render(): void;
  dispose(): void;
};

export const handlePx = 8;
export const liftPx = 58;
export const outPx = 26;

export function handleSpot(handle: Handle, cam: Cam, screen: Screen): V3 {
  const out = (handle.id === "lift" ? liftPx : outPx) * pixelSize(cam, handle.at, screen) * handle.sign;
  const at: V3 = [handle.at[0], handle.at[1], handle.at[2]];
  at[handle.axis] = (at[handle.axis] as number) + out;
  return at;
}
const gridStep = 10;

function gridLines(): number[] {
  const out: number[] = [];
  const half = bed.x / 2;
  for (let at = -half; at <= half + 0.001; at += gridStep) {
    const edge = Math.abs(Math.abs(at) - half) < 0.001;
    const z = edge ? 0.06 : 0.05;
    out.push(at, -half, z, at, half, z, -half, at, z, half, at, z);
  }
  return out;
}

export function createView3d(canvas: HTMLCanvasElement, make: (canvas: HTMLCanvasElement) => RendererLike | null = (target) => new WebGLRenderer({ canvas: target, antialias: true, alpha: true, powerPreference: "low-power" })): View3d | null {
  let renderer: RendererLike | null;
  try {
    renderer = make(canvas);
  } catch {
    renderer = null;
  }
  if (renderer === null) return null;
  const live = renderer;
  live.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(fov, 1, 2, farthest * 2);
  camera.up.set(0, 0, 1);
  scene.add(new HemisphereLight(0xffffff, 0x38404c, 1.5));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(-120, -180, 320);
  scene.add(sun, new AmbientLight(0xffffff, 0.25));

  const plateShape = new PlaneGeometry(bed.x, bed.y);
  const plateLook = new MeshBasicMaterial({ color: 0x141b26, transparent: true, opacity: 0.92 });
  const plate = new Mesh(plateShape, plateLook);
  plate.position.set(0, 0, -0.05);
  const gridShape = new BufferGeometry();
  gridShape.setAttribute("position", new Float32BufferAttribute(gridLines(), 3));
  const gridLook = new LineBasicMaterial({ color: 0x3b4a60, transparent: true, opacity: 0.8 });
  const gridMesh = new LineSegments(gridShape, gridLook);
  const roomShape = new BoxGeometry(bed.x, bed.y, bed.z);
  const roomEdges = new EdgesGeometry(roomShape);
  const roomLook = new LineBasicMaterial({ color: 0x3b4a60, transparent: true, opacity: 0.35 });
  const room = new LineSegments(roomEdges, roomLook);
  room.position.set(0, 0, bed.z / 2);
  scene.add(plate, gridMesh, room);

  const partsGroup = new Group();
  const overGroup = new Group();
  scene.add(partsGroup, overGroup);
  type Shown = { mesh: Mesh; geometry: BufferGeometry; material: MeshPhongMaterial; drawn: Drawn; colour: string };
  const shown = new Map<string, Shown>();
  let selected: string | null = null;
  let faded = new Set<string>();
  let cam: Cam | null = null;
  let screen: Screen = { width: 1, height: 1 };

  const ball = new SphereGeometry(1, 16, 12);
  const handleLook = new MeshBasicMaterial({ color: 0xffffff });
  const handleHot = new MeshBasicMaterial({ color: 0x5fc8ff });
  const liftLook = new MeshBasicMaterial({ color: 0xffc94d });
  handleLook.depthTest = false;
  handleHot.depthTest = false;
  liftLook.depthTest = false;
  let handleMeshes: { mesh: Mesh; handle: Handle }[] = [];
  const guideLook = new LineBasicMaterial({ color: 0x5fc8ff });
  guideLook.depthTest = false;
  let guideMesh: LineSegments | null = null;
  let guideShape: BufferGeometry | null = null;
  const litLooks = { problem: new MeshBasicMaterial({ color: 0xff5a52, transparent: true, opacity: 0.38, depthWrite: false }), unknown: new MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.34, depthWrite: false }), show: new MeshBasicMaterial({ color: 0x5fc8ff, transparent: true, opacity: 0.3, depthWrite: false }) };
  const unitBox = new BoxGeometry(1, 1, 1);
  let litMeshes: Mesh[] = [];
  const bentLook = new MeshPhongMaterial({ color: 0xffffff, vertexColors: true, shininess: 18, specular: 0x1c1c1c });
  const heldLook = new MeshBasicMaterial({ color: 0x5fd4f4, transparent: true, opacity: 0.55, depthWrite: false });
  const pushLook = new MeshBasicMaterial({ color: 0xf5d547, transparent: true, opacity: 0.5, depthWrite: false });
  const arrowLook = new MeshBasicMaterial({ color: 0xf5d547, transparent: true, opacity: 1 });
  arrowLook.depthTest = false;
  for (const look of [heldLook, pushLook]) {
    look.polygonOffset = true;
    look.polygonOffsetFactor = -2;
    look.polygonOffsetUnits = -2;
  }
  let strain: Strain | null = null;
  let bentMesh: { mesh: Mesh; geometry: BufferGeometry; look: Look; places: Float32Array; colours: Float32Array } | null = null;
  let gripMeshes: { mesh: Mesh; geometry: BufferGeometry }[] = [];
  let arrow: { mesh: Mesh; geometry: BufferGeometry } | null = null;

  const clearBent = () => {
    if (bentMesh === null) return;
    partsGroup.remove(bentMesh.mesh);
    bentMesh.geometry.dispose();
    bentMesh = null;
  };
  const clearGrip = () => {
    for (const one of gripMeshes) {
      overGroup.remove(one.mesh);
      one.geometry.dispose();
    }
    gripMeshes = [];
  };
  const patchOf = (tris: Float32Array, look: MeshBasicMaterial, pose: Mat, order: number): { mesh: Mesh; geometry: BufferGeometry } => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(tris, 3));
    const mesh = new Mesh(geometry, look);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.fromArray(pose);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    overGroup.add(mesh);
    return { mesh, geometry };
  };
  const patch = (tris: Float32Array, look: MeshBasicMaterial, pose: Mat, order: number) => void gripMeshes.push(patchOf(tris, look, pose, order));
  const carried = (next: Strain): V3 => {
    const at = next.at as V3;
    if (next.look === null) return at;
    const { positions, moves } = next.look;
    let best = 0;
    let far = Infinity;
    for (let one = 0; one < positions.length; one += 3) {
      const off = ((positions[one] as number) - at[0]) ** 2 + ((positions[one + 1] as number) - at[1]) ** 2 + ((positions[one + 2] as number) - at[2]) ** 2;
      if (off < far) {
        far = off;
        best = one;
      }
    }
    return [0, 1, 2].map((k) => (at[k] as number) + (moves[best + k] as number) * next.kg * next.drawn) as V3;
  };

  const tint = (one: Shown, id: string) => {
    one.material.color.set(one.colour);
    one.material.emissive.set(id === selected ? 0x2a4a66 : 0x000000);
    one.material.transparent = faded.has(id);
    one.material.opacity = faded.has(id) ? 0.28 : 1;
    one.material.depthWrite = !faded.has(id);
    one.material.needsUpdate = true;
  };

  const sizeHandles = () => {
    if (cam === null) return;
    for (const { mesh, handle } of handleMeshes) {
      const px = pixelSize(cam, handle.at, screen);
      const spot = handleSpot(handle, cam, screen);
      mesh.position.set(spot[0], spot[1], spot[2]);
      const size = handlePx * px * (handle.id === "lift" ? 1.15 : 1);
      mesh.scale.set(size, size, size);
    }
  };

  const hidden = () => {
    for (const [id, one] of shown) one.mesh.visible = strain === null || strain.look === null || strain.id !== id;
  };

  return {
    setParts(parts) {
      const keep = new Set(parts.map((part) => part.id));
      for (const [id, one] of shown) {
        if (keep.has(id)) continue;
        partsGroup.remove(one.mesh);
        one.geometry.dispose();
        one.material.dispose();
        shown.delete(id);
      }
      for (const part of parts) {
        let one = shown.get(part.id);
        if (one === undefined || one.drawn !== part.drawn) {
          const geometry = new BufferGeometry();
          geometry.setAttribute("position", new BufferAttribute(part.drawn.positions, 3));
          geometry.setAttribute("normal", new BufferAttribute(part.drawn.normals, 3));
          geometry.setIndex(new BufferAttribute(part.drawn.indices, 1));
          if (one === undefined) {
            const material = new MeshPhongMaterial({ color: part.colour, shininess: 24, specular: 0x222222 });
            const mesh = new Mesh(geometry, material);
            mesh.matrixAutoUpdate = false;
            mesh.frustumCulled = false;
            partsGroup.add(mesh);
            one = { mesh, geometry, material, drawn: part.drawn, colour: part.colour };
            shown.set(part.id, one);
          } else {
            one.geometry.dispose();
            one.mesh.geometry = geometry;
            one.geometry = geometry;
            one.drawn = part.drawn;
          }
        }
        one.colour = part.colour;
        one.mesh.matrix.fromArray(part.pose);
        tint(one, part.id);
      }
      hidden();
    },
    setPoses(poses) {
      for (const [id, pose] of Object.entries(poses)) shown.get(id)?.mesh.matrix.fromArray(pose);
    },
    setFaded(ids) {
      faded = new Set(ids);
      for (const [id, one] of shown) tint(one, id);
    },
    setSelected(id) {
      selected = id;
      for (const [key, one] of shown) tint(one, key);
    },
    setHandles(handles, active) {
      for (const { mesh } of handleMeshes) overGroup.remove(mesh);
      handleMeshes = handles.map((handle) => {
        const mesh = new Mesh(ball, handle.id === active ? handleHot : handle.id === "lift" ? liftLook : handleLook);
        mesh.renderOrder = 10;
        overGroup.add(mesh);
        return { mesh, handle };
      });
      sizeHandles();
    },
    setGuides(guides, through) {
      if (guideMesh !== null) overGroup.remove(guideMesh);
      guideShape?.dispose();
      guideMesh = null;
      guideShape = null;
      if (guides.length === 0 || through === null) return;
      const points: number[] = [];
      for (const guide of guides) {
        const at: V3 = [through[0], through[1], through[2]];
        at[guide.axis] = guide.at;
        for (const other of [0, 1, 2].filter((axis) => axis !== guide.axis)) {
          const from: V3 = [at[0], at[1], at[2]];
          const to: V3 = [at[0], at[1], at[2]];
          from[other] = (from[other] as number) - 70;
          to[other] = (to[other] as number) + 70;
          points.push(...from, ...to);
        }
      }
      guideShape = new BufferGeometry();
      guideShape.setAttribute("position", new Float32BufferAttribute(points, 3));
      guideMesh = new LineSegments(guideShape, guideLook);
      guideMesh.renderOrder = 9;
      guideMesh.frustumCulled = false;
      overGroup.add(guideMesh);
    },
    setLit(lit) {
      for (const mesh of litMeshes) overGroup.remove(mesh);
      litMeshes = lit.map((one) => {
        const mesh = new Mesh(unitBox, litLooks[one.tone]);
        const pad = 0.6;
        mesh.position.set(((one.box.min[0] as number) + (one.box.max[0] as number)) / 2, ((one.box.min[1] as number) + (one.box.max[1] as number)) / 2, ((one.box.min[2] as number) + (one.box.max[2] as number)) / 2);
        mesh.scale.set(Math.max(1.2, (one.box.max[0] as number) - (one.box.min[0] as number) + pad), Math.max(1.2, (one.box.max[1] as number) - (one.box.min[1] as number) + pad), Math.max(1.2, (one.box.max[2] as number) - (one.box.min[2] as number) + pad));
        mesh.renderOrder = 8;
        overGroup.add(mesh);
        return mesh;
      });
    },
    setStrain(next) {
      const same = strain !== null && next !== null && strain.held === next.held && strain.push === next.push && strain.pose === next.pose && (strain.look === null) === (next.look === null);
      strain = next;
      hidden();
      plate.visible = next === null || next.look === null;
      if (next === null || next.look === null) clearBent();
      else {
        if (bentMesh === null || bentMesh.look !== next.look) {
          clearBent();
          const geometry = new BufferGeometry();
          const places = Float32Array.from(next.look.positions);
          const colours = new Float32Array(places.length);
          geometry.setAttribute("position", new BufferAttribute(places, 3));
          geometry.setAttribute("normal", new BufferAttribute(next.look.normals, 3));
          geometry.setAttribute("color", new BufferAttribute(colours, 3));
          geometry.setIndex(new BufferAttribute(next.look.indices, 1));
          const mesh = new Mesh(geometry, bentLook);
          mesh.matrixAutoUpdate = false;
          mesh.frustumCulled = false;
          partsGroup.add(mesh);
          bentMesh = { mesh, geometry, look: next.look, places, colours };
        }
        const { mesh, geometry, look, places, colours } = bentMesh;
        mesh.matrix.fromArray(next.pose);
        const by = next.kg * next.drawn;
        for (let at = 0; at < places.length; at += 1) places[at] = (look.positions[at] as number) + (look.moves[at] as number) * by;
        for (let at = 0; at < look.near.length; at += 1) heatOf((look.near[at] as number) * next.kg, colours, at * 3);
        for (const name of ["position", "color"]) geometry.getAttribute(name).needsUpdate = true;
      }
      if (!same) {
        clearGrip();
        if (next !== null) for (const tris of next.held) patch(tris, heldLook, next.pose, 6);
        if (next !== null && next.look === null && next.push !== null) patch(next.push, pushLook, next.pose, 7);
      }
      if (arrow !== null) {
        overGroup.remove(arrow.mesh);
        arrow.geometry.dispose();
        arrow = null;
      }
      if (next !== null && next.at !== null && next.way !== null) arrow = patchOf(arrowOf(carried(next), next.way, next.long, next.inwards), arrowLook, next.pose, 11);
    },
    setCam(next) {
      cam = next;
      const from = eye(next);
      camera.position.set(from[0], from[1], from[2]);
      camera.lookAt(new Vector3(next.target[0], next.target[1], next.target[2]));
      sizeHandles();
    },
    resize(width, height, ratio) {
      screen = { width: Math.max(1, width), height: Math.max(1, height) };
      live.setPixelRatio(ratio);
      live.setSize(screen.width, screen.height, false);
      camera.aspect = screen.width / screen.height;
      camera.updateProjectionMatrix();
      sizeHandles();
    },
    render() {
      live.render(scene, camera);
    },
    dispose() {
      for (const one of shown.values()) {
        one.geometry.dispose();
        one.material.dispose();
      }
      shown.clear();
      guideShape?.dispose();
      clearBent();
      clearGrip();
      arrow?.geometry.dispose();
      for (const thing of [plateShape, gridShape, roomShape, roomEdges, ball, unitBox]) thing.dispose();
      for (const thing of [plateLook, gridLook, roomLook, handleLook, handleHot, liftLook, guideLook, litLooks.problem, litLooks.unknown, litLooks.show, bentLook, heldLook, pushLook, arrowLook]) thing.dispose();
      live.forceContextLoss();
      live.dispose();
    },
  };
}
