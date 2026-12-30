import { AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, Object3D, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, SphereGeometry, Vector2, Vector3, WebGLRenderer, type Material, type Texture } from "three";
import { boardDepth, boardTop, boardWidth, boundsOf, canDraw3d, clampOrbit, cornersOf, decalCorners, domeShape, eyeOf, homeView, imuPinNames, orbitLimits, panned, picoPinNames, pressTravel, sceneBounds, sceneOf, tubeMesh, turned, zoomed, type Bounds, type Finish, type Lens, type Orbit, type Solid, type Vec } from "./board3d.js";
import type { Board, Circuit } from "./model.js";

export { canDraw3d };

export type PartState = { glow?: number; rgb?: number[]; burnt?: boolean; pressed?: boolean; spin?: number; whirl?: number };
export type Board3dStats = { renders: number; calls: number; triangles: number; geometries: number; textures: number };
export type Board3d = {
  set(circuit: Circuit): void;
  decorate(states: Readonly<Record<string, PartState>>): void;
  resize(): void;
  reset(): void;
  dispose(): void;
  stats(): Board3dStats;
};
export type RendererLike = Pick<WebGLRenderer, "setPixelRatio" | "setClearColor" | "setSize" | "render" | "dispose" | "forceContextLoss" | "info" | "capabilities">;
export type Hooks = {
  renderer?: (canvas: HTMLCanvasElement, context: unknown) => RendererLike;
  frame?: (draw: () => void) => number;
  cancel?: (id: number) => void;
  pixelRatio?: number;
};

type Spot = { at: Vec; size: number; colour: Color };
type Lamp = { solid: Solid; colour: Color; small: boolean; slot: number };
type Live = {
  lamps: Map<string, Lamp[]>;
  caps: Map<string, { solid: Solid; slot: number; pool: number }>;
  spinners: Map<string, { mesh: Mesh; blur: Mesh; axis: Vector3 }>;
  strips: Map<string, { mesh: InstancedMesh; count: number; solids: Solid[]; halo: number; pool: number }>;
  glow: Glow | null;
};
type Glow = {
  slots: number;
  domes: InstancedMesh | null;
  cores: InstancedMesh | null;
  broken: InstancedMesh | null;
  soot: InstancedMesh | null;
  caps: InstancedMesh | null;
  halos: InstancedMesh | null;
  pools: InstancedMesh | null;
  haloSpots: (Spot | null)[];
};

const fov = 36;
const pixelOff = "#8d8b80";
const burntColour = "#2b2522";
const capColour = "#1b1e23";
const capDown = "#3fb6d6";
const pressColour = "#5fd4f4";
const up = new Vector3(0, 1, 0);
const black = new Color("#000000");
const white = new Color("#ffffff");
const charred = new Color(burntColour);

export const atlasSizes = { small: [1024, 512], big: [2048, 1024] } as const;
export const atlasRegions: Readonly<Record<string, readonly [number, number, number, number]>> = {
  "pp3-top": [0, 0, 530, 263],
  "pp3-side": [0, 272, 530, 155],
  arrow: [540, 0, 48, 48],
  "imu-a": [0, 440, 420, 312],
  "imu-b": [430, 440, 420, 312],
  "pico-a": [1028, 0, 1020, 420],
  "pico-b": [1028, 430, 1020, 420],
};

export function atlasFits(names: readonly string[]): "small" | "big" {
  return names.some((name) => name.startsWith("pico") || name.startsWith("imu")) ? "big" : "small";
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function lettered(pen: CanvasRenderingContext2D, words: string, [x, y]: readonly [number, number], turned: boolean): void {
  pen.save();
  pen.translate(x, y);
  if (turned) pen.rotate(Math.PI);
  pen.fillText(words, 0, 0);
  pen.restore();
}

function pinName(pen: CanvasRenderingContext2D, words: string, [x, y]: readonly [number, number], inward: number, gap: number, turned: boolean): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turned ? -Math.PI / 2 : Math.PI / 2);
  const ahead = turned ? -inward : inward;
  pen.textAlign = ahead > 0 ? "left" : "right";
  pen.fillText(words, ahead * gap, 0);
  pen.restore();
}

function paintPico(pen: CanvasRenderingContext2D, region: readonly [number, number, number, number], turned: boolean): void {
  const [left, top, width, height] = region;
  const scale = width / 51;
  const at = (forward: number, across: number): [number, number] => [left + (forward + 25.5) * scale, top + (across + 10.5) * scale];
  pen.save();
  pen.fillStyle = "#f4f6f1";
  pen.strokeStyle = "#f4f6f1";
  pen.textBaseline = "middle";
  pen.font = `600 ${Math.round(0.95 * scale)}px system-ui, sans-serif`;
  picoPinNames.forEach((name, index) => {
    const first = index < 20;
    const forward = first ? 24.13 - 2.54 * index : -24.13 + 2.54 * (index - 20);
    const across = (first ? -1 : 1) * 8.89;
    pinName(pen, name, at(forward, across), first ? 1 : -1, 1.05 * scale, turned);
    if (index === 0 || index === 19 || index === 20 || index === 39) {
      pen.font = `600 ${Math.round(0.8 * scale)}px system-ui, sans-serif`;
      pen.textAlign = "center";
      lettered(pen, String(index + 1), at(forward + (index === 0 || index === 39 ? -1.3 : 1.3), across * 1.12), turned);
      pen.font = `600 ${Math.round(0.95 * scale)}px system-ui, sans-serif`;
    }
  });
  pen.lineWidth = Math.max(1, 0.14 * scale);
  pen.beginPath();
  const [cx, cy] = at(24.13, -6.4);
  pen.arc(cx, cy, 0.45 * scale, 0, Math.PI * 2);
  pen.fill();
  pen.font = `700 ${Math.round(1.1 * scale)}px system-ui, sans-serif`;
  pen.textAlign = "center";
  lettered(pen, "BOOTSEL", at(12.5, -4.55), turned);
  pen.font = `800 ${Math.round(1.9 * scale)}px system-ui, sans-serif`;
  lettered(pen, "PICO", at(-17.5, 0), turned);
  pen.restore();
}

function paintImu(pen: CanvasRenderingContext2D, region: readonly [number, number, number, number], turned: boolean): void {
  const [left, top, width] = region;
  const scale = width / 21;
  const at = (forward: number, across: number): [number, number] => [left + (forward + 10.5) * scale, top + (across + 7.8) * scale];
  pen.save();
  pen.fillStyle = "#eef2fb";
  pen.textBaseline = "middle";
  pen.font = `600 ${Math.round(0.95 * scale)}px system-ui, sans-serif`;
  imuPinNames.forEach((name, index) => pinName(pen, name, at(-8.89 + 2.54 * index, 6.2), -1, scale, turned));
  pen.textAlign = "center";
  pen.font = `700 ${Math.round(1.2 * scale)}px system-ui, sans-serif`;
  lettered(pen, "GY-521", at(0.5, -5.2), turned);
  pen.font = `600 ${Math.round(0.9 * scale)}px system-ui, sans-serif`;
  lettered(pen, "MPU-6050", at(0.5, -3.4), turned);
  pen.restore();
}

function paintLabel(pen: CanvasRenderingContext2D, region: readonly [number, number, number, number], top: boolean): void {
  const [left, y, width, height] = region;
  const split = 0.66;
  pen.save();
  pen.fillStyle = "#16171b";
  pen.fillRect(left, y, width, height);
  const band = pen.createLinearGradient(left, y, left, y + height);
  band.addColorStop(0, "#f3b636");
  band.addColorStop(1, "#dc9418");
  pen.fillStyle = band;
  pen.fillRect(left, y, width * split, height);
  pen.fillStyle = "#f7f3e6";
  pen.fillRect(left + width * split, y, width * 0.012, height);
  pen.textBaseline = "middle";
  pen.textAlign = "center";
  pen.fillStyle = "#16171b";
  pen.font = `900 ${Math.round(height * (top ? 0.46 : 0.62))}px system-ui, sans-serif`;
  pen.fillText("9V", left + width * split * 0.5, y + height * (top ? 0.4 : 0.52));
  const dark = left + width * (split + (1 - split) / 2);
  pen.fillStyle = "#f7f3e6";
  if (top) {
    pen.fillStyle = "#16171b";
    pen.font = `700 ${Math.round(height * 0.11)}px system-ui, sans-serif`;
    pen.fillText("ALKALINE BATTERY", left + width * split * 0.5, y + height * 0.8);
    pen.fillStyle = "#f7f3e6";
    pen.font = `700 ${Math.round(height * 0.1)}px system-ui, sans-serif`;
    pen.fillText("6LR61", dark - width * 0.03, y + height * 0.5);
    pen.font = `800 ${Math.round(height * 0.2)}px system-ui, sans-serif`;
    pen.fillText("+", left + width * 0.95, y + height * 0.24);
    pen.fillText("−", left + width * 0.95, y + height * 0.76);
  } else {
    pen.font = `700 ${Math.round(height * 0.17)}px system-ui, sans-serif`;
    pen.fillText("9 VOLT", dark, y + height * 0.5);
  }
  pen.restore();
}

function paintArrow(pen: CanvasRenderingContext2D, region: readonly [number, number, number, number]): void {
  const [left, top, width, height] = region;
  pen.save();
  pen.fillStyle = "#4b4f57";
  pen.beginPath();
  pen.moveTo(left + width * 0.15, top + height * 0.22);
  pen.lineTo(left + width * 0.9, top + height * 0.5);
  pen.lineTo(left + width * 0.15, top + height * 0.78);
  pen.closePath();
  pen.fill();
  pen.restore();
}

export function paintRegion(pen: CanvasRenderingContext2D, name: string): void {
  const region = atlasRegions[name];
  if (!region) return;
  if (name === "pico-a" || name === "pico-b") paintPico(pen, region, name === "pico-a");
  else if (name === "imu-a" || name === "imu-b") paintImu(pen, region, name === "imu-a");
  else if (name === "pp3-top" || name === "pp3-side") paintLabel(pen, region, name === "pp3-top");
  else if (name === "arrow") paintArrow(pen, region);
}

export function decalMesh(decals: readonly Solid[], size: readonly [number, number]): { positions: number[]; normals: number[]; uvs: number[]; indices: number[] } {
  const out = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], indices: [] as number[] };
  for (const decal of decals) {
    const region = atlasRegions[decal.text ?? ""];
    if (!region) continue;
    const [origin, across, down, far] = decalCorners(decal) as [Vec, Vec, Vec, Vec];
    const a: Vec = [across[0] - origin[0], across[1] - origin[1], across[2] - origin[2]];
    const d: Vec = [down[0] - origin[0], down[1] - origin[1], down[2] - origin[2]];
    const n: Vec = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const length = Math.hypot(n[0], n[1], n[2]) || 1;
    const first = out.positions.length / 3;
    const [x, y, w, h] = region;
    const u0 = x / size[0];
    const u1 = (x + w) / size[0];
    const v0 = 1 - y / size[1];
    const v1 = 1 - (y + h) / size[1];
    for (const [point, u, v] of [[origin, u0, v0], [across, u1, v0], [down, u0, v1], [far, u1, v1]] as const) {
      out.positions.push(point[0], point[1], point[2]);
      out.normals.push(n[0] / length, n[1] / length, n[2] / length);
      out.uvs.push(u, v);
    }
    out.indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
  }
  return out;
}

function canvasOf(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function textureOf(canvas: HTMLCanvasElement | null): CanvasTexture | null {
  if (canvas === null) return null;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function spotCanvas(stops: readonly (readonly [number, string])[]): HTMLCanvasElement | null {
  const canvas = canvasOf(128, 128);
  const pen = canvas?.getContext("2d");
  if (!canvas || !pen) return null;
  const fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, colour] of stops) fade.addColorStop(at, colour);
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 128, 128);
  return canvas;
}

function scorchCanvas(): HTMLCanvasElement | null {
  const canvas = canvasOf(128, 128);
  const pen = canvas?.getContext("2d");
  if (!canvas || !pen) return null;
  const random = seeded(7);
  const blot = (x: number, y: number, radius: number, alpha: number): void => {
    const fade = pen.createRadialGradient(x, y, 0, x, y, radius);
    fade.addColorStop(0, `rgba(14,10,8,${alpha})`);
    fade.addColorStop(0.55, `rgba(38,26,16,${alpha * 0.6})`);
    fade.addColorStop(1, "rgba(60,40,20,0)");
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 128, 128);
  };
  blot(64, 64, 40, 0.95);
  for (let index = 0; index < 11; index += 1) {
    const angle = random() * Math.PI * 2;
    const out = 14 + random() * 26;
    blot(64 + Math.cos(angle) * out, 64 + Math.sin(angle) * out, 10 + random() * 16, 0.35 + random() * 0.4);
  }
  return canvas;
}

export function brokenDome(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute("position");
  const colours: number[] = [];
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    let y = position.getY(index);
    const z = position.getZ(index);
    const angle = Math.atan2(z, x);
    const cut = 0.06 + 0.1 * (0.5 + 0.5 * Math.sin(7 * angle)) + 0.05 * Math.sin(17 * angle + 1);
    let pull = 1;
    if (y > cut) {
      y = cut;
      pull = 0.94;
    }
    position.setXYZ(index, x * pull, y, z * pull);
    const rise = Math.min(1, Math.max(0, (y + 0.5) / (cut + 0.5)));
    const shade = 0.95 - 0.8 * rise ** 1.6;
    colours.push(shade, shade * 0.92, shade * 0.85);
  }
  position.needsUpdate = true;
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function softRect(pen: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, blur: number, alpha: number): void {
  const away = 4000;
  pen.save();
  pen.shadowColor = `rgba(0,0,0,${alpha})`;
  pen.shadowBlur = blur;
  pen.shadowOffsetX = away;
  pen.fillStyle = "#000";
  pen.fillRect(x - away, y, width, height);
  pen.restore();
}

export function paintBoard(canvas: HTMLCanvasElement, solids: readonly Solid[], board: Board): void {
  const pen = canvas.getContext("2d");
  if (!pen) return;
  const width = boardWidth(board);
  const scale = canvas.width / width;
  const px = (x: number): number => (x + width / 2) * scale;
  const pz = (z: number): number => (z + boardDepth / 2) * scale;
  pen.fillStyle = "#ece6d6";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  for (const solid of solids) {
    if (solid.part !== null) break;
    if (solid.role === "channel") {
      const top = pz(solid.at[2] - solid.size[2] / 2);
      const tall = solid.size[2] * scale;
      const groove = pen.createLinearGradient(0, top, 0, top + tall);
      groove.addColorStop(0, "#8e8777");
      groove.addColorStop(0.3, "#b9b2a0");
      groove.addColorStop(0.8, "#cfc8b6");
      groove.addColorStop(1, "#f6f1e3");
      pen.fillStyle = groove;
      pen.fillRect(0, top, canvas.width, tall);
    } else if (solid.role === "rail") {
      pen.fillStyle = solid.colour;
      pen.fillRect(px(solid.at[0] - solid.size[0] / 2), pz(solid.at[2] - solid.size[2] / 2), solid.size[0] * scale, solid.size[2] * scale);
    } else if (solid.role === "mark" && solid.text !== undefined) {
      pen.fillStyle = solid.colour;
      pen.font = `600 ${Math.round(solid.size[2] * scale)}px system-ui, sans-serif`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(solid.text, px(solid.at[0]), pz(solid.at[2]));
    } else if (solid.kind === "holes" && solid.spots) {
      const side = solid.size[0] * scale;
      const lip = Math.max(1, side * 0.16);
      for (const spot of solid.spots) {
        const x = px(spot[0]) - side / 2;
        const y = pz(spot[2]) - side / 2;
        pen.fillStyle = "#fbf8ee";
        pen.fillRect(x - lip * 0.6, y - lip * 0.2, side + lip * 1.4, side + lip * 1.1);
        pen.fillStyle = "#b7b09d";
        pen.fillRect(x - lip * 0.6, y - lip * 0.8, side + lip * 1.2, side + lip * 0.9);
        pen.fillStyle = solid.colour;
        pen.fillRect(x, y, side, side);
        pen.fillStyle = "#3a3c40";
        pen.fillRect(x + side * 0.22, y + side * 0.5, side * 0.56, side * 0.5);
      }
    }
  }
}

function paintContact(canvas: HTMLCanvasElement, base: HTMLCanvasElement, solids: readonly Solid[], board: Board): void {
  const pen = canvas.getContext("2d");
  if (!pen) return;
  const width = boardWidth(board);
  const scale = canvas.width / width;
  pen.drawImage(base, 0, 0);
  for (const solid of solids) {
    if (solid.part === null || solid.kind === "tube" || solid.kind === "flat" || solid.kind === "holes" || solid.kind === "decal") continue;
    const box = boundsOf(solid);
    const lift = box.min[1] - boardTop;
    if (lift < -0.01 || lift > 7 || Math.abs(solid.at[2]) > boardDepth / 2) continue;
    const grow = 0.4 + lift * 0.25;
    softRect(pen, (box.min[0] - grow + width / 2 + 0.5) * scale, (box.min[2] - grow + boardDepth / 2 + 0.7) * scale, (box.max[0] - box.min[0] + 2 * grow) * scale, (box.max[2] - box.min[2] + 2 * grow) * scale, (1.2 + lift * 0.5) * scale, 0.34 - lift * 0.03);
  }
}

function paintShadow(canvas: HTMLCanvasElement, solids: readonly Solid[], bounds: Bounds, margin: number): void {
  const pen = canvas.getContext("2d");
  if (!pen) return;
  const wide = bounds.max[0] - bounds.min[0] + 2 * margin;
  const scale = canvas.width / wide;
  pen.clearRect(0, 0, canvas.width, canvas.height);
  for (const solid of solids) {
    if (solid.kind === "tube" || solid.kind === "flat" || solid.kind === "holes" || solid.kind === "decal") continue;
    const box = boundsOf(solid);
    if (box.min[1] > 4) continue;
    softRect(pen, (box.min[0] - bounds.min[0] + margin + 1) * scale, (box.min[2] - bounds.min[2] + margin + 2) * scale, (box.max[0] - box.min[0]) * scale, (box.max[2] - box.min[2]) * scale, 7 * scale, solid.part === null ? 0.7 : 0.4);
  }
}

export function createBoard3d(canvas: HTMLCanvasElement, hooks: Hooks = {}): Board3d | null {
  let context: unknown = null;
  let renderer: RendererLike;
  try {
    context = canvas.getContext("webgl2", { alpha: true, antialias: true, depth: true, stencil: false, powerPreference: "low-power" });
    if (context === null || context === undefined) return null;
    const options = { canvas, context, antialias: true, alpha: true };
    renderer = hooks.renderer ? hooks.renderer(canvas, context) : new WebGLRenderer(options);
  } catch {
    return null;
  }
  const ratio = Math.min(2, Math.max(1, hooks.pixelRatio ?? (globalThis as { devicePixelRatio?: number }).devicePixelRatio ?? 1));
  renderer.setPixelRatio(ratio);
  renderer.setClearColor(new Color("#000000"), 0);
  if (canvas.style) canvas.style.touchAction = "none";

  const frame = hooks.frame ?? ((draw: () => void) => requestAnimationFrame(draw));
  const cancel = hooks.cancel ?? ((id: number) => (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame(id) : undefined));

  const world = new Scene();
  world.add(new HemisphereLight("#eef3ff", "#4a4f5c", 1.55));
  const key = new DirectionalLight("#fff6e8", 1.75);
  key.position.set(-0.55, 1, -0.3);
  world.add(key);
  const fill = new DirectionalLight("#cfe0ff", 1.1);
  fill.position.set(0.5, 0.45, 0.8);
  world.add(fill);
  const camera = new PerspectiveCamera(fov, 1, 2, 4000);

  const shapes = {
    box: new BoxGeometry(1, 1, 1) as BufferGeometry,
    cylinder: new CylinderGeometry(0.5, 0.5, 1, 24) as BufferGeometry,
    sphere: new SphereGeometry(0.5, 16, 12) as BufferGeometry,
    half: new CylinderGeometry(0.5, 0.5, 1, 14, 1, false, 0, Math.PI) as BufferGeometry,
    bulb: new LatheGeometry(domeShape.map(([radius, y]) => new Vector2(radius, y)), 28) as BufferGeometry,
    plane: new PlaneGeometry(1, 1) as BufferGeometry,
    flat: (new PlaneGeometry(1, 1) as BufferGeometry).rotateX(-Math.PI / 2),
  };
  const finishes: Record<Finish, Material> = {
    matte: new MeshLambertMaterial({ color: "#ffffff" }),
    gloss: new MeshPhongMaterial({ color: "#ffffff", specular: "#3c3c3c", shininess: 55 }),
    metal: new MeshPhongMaterial({ color: "#ffffff", specular: "#b8b8b8", shininess: 140 }),
  };
  const tubeMaterial = new MeshPhongMaterial({ color: "#ffffff", specular: "#4a4a4a", shininess: 70, vertexColors: true });
  const pixelMaterial = new MeshBasicMaterial({ color: "#ffffff" });
  const capMaterial = new MeshPhongMaterial({ color: "#ffffff", specular: "#3c3c3c", shininess: 55 });
  const domeMaterial = new MeshPhongMaterial({ color: "#ffffff", specular: "#ffffff", shininess: 120, transparent: true, opacity: 0.6, depthWrite: false });
  const coreMaterial = new MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false });
  coreMaterial.blending = AdditiveBlending;
  const brokenMaterial = new MeshPhongMaterial({ color: "#ffffff", specular: "#202020", shininess: 10, vertexColors: true, side: DoubleSide });
  const haloTexture = textureOf(spotCanvas([[0, "rgba(255,255,255,1)"], [0.18, "rgba(255,255,255,0.62)"], [0.45, "rgba(255,255,255,0.16)"], [1, "rgba(255,255,255,0)"]]));
  let sootTexture: CanvasTexture | null = null;
  const tableTexture = textureOf(spotCanvas([[0, "rgba(27,38,56,1)"], [0.35, "rgba(21,30,45,0.92)"], [0.75, "rgba(13,20,32,0.4)"], [1, "rgba(8,12,19,0)"]]));
  const glowMaterial = (texture: Texture | null, additive: boolean): MeshBasicMaterial => {
    const material = new MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false });
    material.map = texture;
    if (additive) material.blending = AdditiveBlending;
    return material;
  };
  const haloMaterial = glowMaterial(haloTexture, true);
  const poolMaterial = glowMaterial(haloTexture, true);
  const sootMaterial = glowMaterial(sootTexture, false);
  const decalMaterial = new MeshLambertMaterial({ color: "#ffffff", transparent: true, depthWrite: false });
  decalMaterial.polygonOffset = true;
  decalMaterial.polygonOffsetFactor = -2;
  decalMaterial.polygonOffsetUnits = -2;
  let atlasTexture: CanvasTexture | null = null;
  let atlas: { canvas: HTMLCanvasElement; fit: "small" | "big"; painted: Set<string> } | null = null;
  let broken: BufferGeometry | null = null;
  const shadowCanvas = canvasOf(512, 512);
  const shadowTexture = textureOf(shadowCanvas);
  const flatMaterial = (texture: Texture | null, opacity: number): MeshBasicMaterial => {
    const material = new MeshBasicMaterial({ color: texture === null ? "#101826" : "#ffffff", transparent: true, opacity, depthWrite: false });
    material.map = texture;
    return material;
  };
  const tableMaterial = flatMaterial(tableTexture, 1);
  const shadowMaterial = flatMaterial(shadowTexture, shadowTexture === null ? 0 : 1);
  const lay = (mesh: Mesh, order: number): Mesh => {
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = order;
    world.add(mesh);
    return mesh;
  };
  const table = lay(new Mesh(shapes.plane, tableMaterial), -3);
  const shadow = lay(new Mesh(shapes.plane, shadowMaterial), -2);
  shadow.position.set(0, 0.03, 0);
  const topMaterial = new MeshLambertMaterial({ color: "#ffffff" });
  const top = new Mesh(shapes.plane, topMaterial);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, boardTop + 0.02, 0);
  world.add(top);

  let topCanvas: HTMLCanvasElement | null = null;
  let topBase: HTMLCanvasElement | null = null;
  let topTexture: CanvasTexture | null = null;
  let topBoard: Board | null = null;
  let group: Group | null = null;
  let made: { geometries: BufferGeometry[]; materials: Material[]; meshes: InstancedMesh[] } = { geometries: [], materials: [], meshes: [] };
  const empty = (): Live => ({ lamps: new Map(), caps: new Map(), spinners: new Map(), strips: new Map(), glow: null });
  let live: Live = empty();
  let shown: Circuit | null = null;
  let states: Readonly<Record<string, PartState>> = {};
  let applied = new Map<string, string>();
  let bounds: Bounds = sceneBounds([]);
  let lens: Lens = { fov, aspect: 1 };
  let corners: Vec[] = cornersOf([]);
  let home: Orbit = homeView(corners, bounds, lens);
  let orbit: Orbit = home;
  let size = { width: 0, height: 0 };
  let touched = false;
  let waiting: number | null = null;
  let lost = false;
  let gone = false;
  let renders = 0;
  const dummy = new Object3D();
  const target = new Vector3();

  const face = (): void => {
    const glow = live.glow;
    if (glow === null || glow.halos === null || !glow.halos.visible) return;
    glow.haloSpots.forEach((spot, index) => {
      dummy.position.set(spot ? spot.at[0] : 0, spot ? spot.at[1] : 0, spot ? spot.at[2] : 0);
      dummy.quaternion.copy(camera.quaternion);
      const reach = spot ? spot.size : 0;
      dummy.scale.set(reach, reach, reach);
      dummy.updateMatrix();
      (glow.halos as InstancedMesh).setMatrixAt(index, dummy.matrix);
    });
    glow.halos.instanceMatrix.needsUpdate = true;
  };

  const draw = (): void => {
    waiting = null;
    if (lost || gone) return;
    const eye = eyeOf(orbit);
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.lookAt(target.set(orbit.x, boardTop, orbit.z));
    face();
    renderer.render(world, camera);
    renders += 1;
  };

  const soon = (): void => {
    if (waiting !== null || lost || gone) return;
    waiting = frame(draw);
  };

  const look = (next: Orbit): void => {
    const held = clampOrbit(next, bounds, home.radius * orbitLimits.mostZoomOut);
    if (held.theta === orbit.theta && held.phi === orbit.phi && held.radius === orbit.radius && held.x === orbit.x && held.z === orbit.z) return;
    orbit = held;
    soon();
  };

  const settle = (): void => {
    home = homeView(corners, bounds, lens);
    orbit = touched ? clampOrbit(orbit, bounds, home.radius * orbitLimits.mostZoomOut) : home;
  };

  const clear = (): void => {
    if (group !== null) world.remove(group);
    for (const mesh of made.meshes) mesh.dispose();
    for (const geometry of made.geometries) geometry.dispose();
    for (const material of made.materials) material.dispose();
    made = { geometries: [], materials: [], meshes: [] };
    live = empty();
    applied = new Map();
    group = null;
  };

  const seat = (object: Object3D, solid: Solid): void => {
    object.position.set(solid.at[0], solid.at[1], solid.at[2]);
    if (solid.axis && solid.kind !== "box") object.quaternion.setFromUnitVectors(up, new Vector3(solid.axis[0], solid.axis[1], solid.axis[2]));
    else object.quaternion.setFromAxisAngle(up, solid.turn ?? 0);
    object.scale.set(solid.size[0], solid.size[1], solid.size[2]);
  };

  const own = <T extends Material>(material: T): T => {
    made.materials.push(material);
    return material;
  };

  const place = (mesh: InstancedMesh | null, index: number, solid: Solid | null, grow = 1, drop = 0): void => {
    if (mesh === null) return;
    dummy.quaternion.identity();
    if (solid === null) {
      dummy.position.set(0, -50, 0);
      dummy.scale.set(0, 0, 0);
    } else {
      seat(dummy, solid);
      dummy.position.y -= drop;
      dummy.scale.set(solid.size[0] * grow, solid.size[1] * grow, solid.size[2] * grow);
    }
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  };

  const flat = (mesh: InstancedMesh | null, index: number, spot: Spot | null): void => {
    if (mesh === null) return;
    dummy.quaternion.identity();
    dummy.position.set(spot ? spot.at[0] : 0, spot ? spot.at[1] : -50, spot ? spot.at[2] : 0);
    const reach = spot ? spot.size : 0;
    dummy.scale.set(reach, 1, reach);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.setColorAt(index, spot ? spot.colour : black);
  };

  const build = (circuit: Circuit): void => {
    clear();
    const solids = sceneOf(circuit);
    bounds = sceneBounds(solids);
    corners = cornersOf(solids);
    const next = new Group();
    const batches = new Map<string, Solid[]>();
    const tubes: Solid[] = [];
    const decals: Solid[] = [];
    const pixels = new Map<string, Solid[]>();
    const lamps: Lamp[] = [];
    const caps: Solid[] = [];
    let halos = 0;
    let pools = 0;
    const batch = (solid: Solid): void => {
      const name = `${solid.kind}|${solid.finish}`;
      const list = batches.get(name) ?? [];
      list.push(solid);
      batches.set(name, list);
    };
    for (const solid of solids) {
      if (solid.kind === "flat" || solid.kind === "holes") continue;
      if (solid.kind === "tube") tubes.push(solid);
      else if (solid.kind === "decal") decals.push(solid);
      else if ((solid.role === "dome" || solid.role === "lamp") && solid.part !== null) {
        const lamp: Lamp = { solid, colour: new Color(solid.colour), small: solid.role === "lamp", slot: lamps.length };
        lamps.push(lamp);
        live.lamps.set(solid.part, [...(live.lamps.get(solid.part) ?? []), lamp]);
        if (lamp.small) batch(solid);
      } else if (solid.role === "pixel" && solid.part !== null) pixels.set(solid.part, [...(pixels.get(solid.part) ?? []), solid]);
      else if (solid.role === "cap" && solid.part !== null) {
        live.caps.set(solid.part, { solid, slot: caps.length, pool: 0 });
        caps.push(solid);
      } else if (solid.role === "spinner" && solid.part !== null) {
        const material = own(new MeshPhongMaterial({ color: solid.colour, specular: "#3c3c3c", shininess: 55 }));
        const mesh = new Mesh(shapes.box, material);
        seat(mesh, { ...solid, axis: undefined });
        next.add(mesh);
        const fade = own(new MeshBasicMaterial({ color: solid.colour, transparent: true, opacity: 0, depthWrite: false }));
        const blur = new Mesh(shapes.cylinder, fade);
        seat(blur, { ...solid, size: [solid.size[1], 0.4, solid.size[1]] });
        blur.visible = false;
        blur.renderOrder = 2;
        next.add(blur);
        live.spinners.set(solid.part, { mesh, blur, axis: new Vector3(...(solid.axis ?? [1, 0, 0])) });
      } else batch(solid);
    }
    const fillBatch = (list: Solid[], geometry: BufferGeometry, material: Material): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, list.length);
      list.forEach((solid, index) => {
        dummy.quaternion.identity();
        seat(dummy, solid);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        mesh.setColorAt(index, new Color(solid.colour));
      });
      mesh.frustumCulled = false;
      made.meshes.push(mesh);
      next.add(mesh);
      return mesh;
    };
    for (const list of batches.values()) {
      const first = list[0] as Solid;
      fillBatch(list, shapes[first.kind as "box" | "cylinder" | "sphere" | "half"], finishes[first.finish]);
    }
    const lampCount = lamps.length;
    halos = lampCount;
    pools = lampCount;
    for (const cap of live.caps.values()) cap.pool = pools++;
    for (const [part, list] of pixels) {
      list.sort((left, right) => (left.index ?? 0) - (right.index ?? 0));
      live.strips.set(part, { mesh: fillBatch(list.map((solid) => ({ ...solid, colour: pixelOff })), shapes.cylinder, pixelMaterial), count: list.length, solids: list, halo: halos, pool: pools });
      halos += list.length;
      pools += list.length;
    }
    const domes = lamps.filter((lamp) => !lamp.small);
    const instanced = (geometry: BufferGeometry, material: Material, count: number, order: number): InstancedMesh | null => {
      if (count === 0) return null;
      const mesh = new InstancedMesh(geometry, material, count);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      made.meshes.push(mesh);
      next.add(mesh);
      return mesh;
    };
    const glow: Glow = {
      slots: domes.length > 0 ? lampCount : 0,
      domes: instanced(shapes.bulb, domeMaterial, domes.length > 0 ? lampCount : 0, 1),
      cores: instanced(shapes.bulb, coreMaterial, lampCount, 2),
      broken: null,
      soot: null,
      caps: instanced(shapes.cylinder, capMaterial, caps.length, 0),
      halos: instanced(shapes.plane, haloMaterial, haloTexture ? halos : 0, 3),
      pools: instanced(shapes.flat, poolMaterial, haloTexture ? pools : 0, 2),
      haloSpots: Array.from({ length: halos }, () => null),
    };
    live.glow = glow;
    caps.forEach((cap, index) => {
      place(glow.caps, index, cap);
      glow.caps?.setColorAt(index, new Color(capColour));
    });
    for (const mesh of [glow.broken, glow.soot, glow.halos, glow.pools, glow.cores]) {
      if (mesh === null) continue;
      mesh.visible = false;
      for (let index = 0; index < mesh.count; index += 1) {
        place(mesh, index, null);
        mesh.setColorAt(index, black);
      }
    }
    for (const lamp of lamps) place(glow.domes, lamp.slot, lamp.small ? null : lamp.solid);
    if (tubes.length > 0) {
      const mesh = tubeMesh(tubes);
      const colours: number[] = [];
      const tints = tubes.map((tube) => new Color(tube.colour));
      for (const which of mesh.owner) {
        const tint = tints[which] as Color;
        colours.push(tint.r, tint.g, tint.b);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(mesh.positions, 3));
      geometry.setAttribute("normal", new Float32BufferAttribute(mesh.normals, 3));
      geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
      geometry.setIndex(mesh.indices);
      made.geometries.push(geometry);
      const wires = new Mesh(geometry, tubeMaterial);
      wires.frustumCulled = false;
      next.add(wires);
    }
    if (decals.length > 0) {
      const names = [...new Set(decals.map((decal) => decal.text ?? ""))];
      const fit = atlasFits(names);
      if (atlas === null || (fit === "big" && atlas.fit === "small")) {
        const canvas = canvasOf(atlasSizes[fit][0], atlasSizes[fit][1]);
        atlasTexture?.dispose();
        atlasTexture = textureOf(canvas);
        atlas = canvas ? { canvas, fit, painted: new Set() } : null;
        if (atlasTexture) atlasTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        decalMaterial.map = atlasTexture;
        decalMaterial.needsUpdate = true;
      }
      const pen = atlas?.canvas.getContext("2d");
      const missing = names.filter((name) => atlas !== null && !atlas.painted.has(name));
      if (atlas !== null && pen && missing.length > 0 && atlasTexture !== null) {
        for (const name of missing) {
          paintRegion(pen, name);
          atlas.painted.add(name);
        }
        atlasTexture.needsUpdate = true;
      }
      if (atlasTexture !== null && atlas !== null) {
        const mesh = decalMesh(decals, atlasSizes[atlas.fit]);
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(mesh.positions, 3));
        geometry.setAttribute("normal", new Float32BufferAttribute(mesh.normals, 3));
        geometry.setAttribute("uv", new Float32BufferAttribute(mesh.uvs, 2));
        geometry.setIndex(mesh.indices);
        made.geometries.push(geometry);
        const printed = new Mesh(geometry, decalMaterial);
        printed.frustumCulled = false;
        printed.renderOrder = 1;
        next.add(printed);
      }
    }
    group = next;
    world.add(next);

    const width = boardWidth(circuit.board);
    top.scale.set(width, boardDepth, 1);
    if (topBoard !== circuit.board) {
      topTexture?.dispose();
      const each = Math.min(16, Math.floor(2048 / width));
      topCanvas = canvasOf(width * each, boardDepth * each);
      topBase = canvasOf(width * each, boardDepth * each);
      if (topBase) paintBoard(topBase, solids, circuit.board);
      topTexture = textureOf(topCanvas);
      if (topTexture) topTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      topMaterial.map = topTexture;
      topMaterial.color.set(topTexture === null ? "#ece6d6" : "#ffffff");
      topMaterial.needsUpdate = true;
      topBoard = circuit.board;
    }
    if (topCanvas && topBase && topTexture) {
      paintContact(topCanvas, topBase, solids, circuit.board);
      topTexture.needsUpdate = true;
    }
    const margin = 24;
    const wide = bounds.max[0] - bounds.min[0] + 2 * margin;
    const deep = bounds.max[2] - bounds.min[2] + 2 * margin;
    if (shadowCanvas && shadowTexture) {
      shadowCanvas.height = Math.max(1, Math.round((512 * deep) / wide));
      paintShadow(shadowCanvas, solids, bounds, margin);
      shadowTexture.dispose();
      shadowTexture.needsUpdate = true;
    }
    shadow.scale.set(wide, deep, 1);
    shadow.position.set((bounds.min[0] + bounds.max[0]) / 2, 0.03, (bounds.min[2] + bounds.max[2]) / 2);
    const reach = Math.max(wide, deep) * 3.2;
    table.scale.set(reach, reach, 1);
    table.position.set(shadow.position.x, -0.02, shadow.position.z);
  };

  const burnable = (glow: Glow): void => {
    const into = group;
    if (glow.broken !== null || into === null || glow.slots === 0) return;
    if (broken === null) broken = brokenDome(new LatheGeometry(domeShape.map(([radius, y]) => new Vector2(radius, y)), 28) as BufferGeometry);
    if (sootTexture === null) {
      sootTexture = textureOf(scorchCanvas());
      sootMaterial.map = sootTexture;
      sootMaterial.needsUpdate = true;
    }
    const make = (geometry: BufferGeometry, material: Material, order: number): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, glow.slots);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      for (let index = 0; index < glow.slots; index += 1) {
        place(mesh, index, null);
        mesh.setColorAt(index, black);
      }
      made.meshes.push(mesh);
      into.add(mesh);
      return mesh;
    };
    glow.broken = make(broken, brokenMaterial, 0);
    glow.soot = sootTexture === null ? null : make(shapes.flat, sootMaterial, 1);
  };

  const apply = (): void => {
    let changed = false;
    const glow = live.glow;
    const mark = (id: string, state: PartState): boolean => {
      const sign = `${state.glow ?? 0}|${state.burnt === true}|${state.pressed === true}|${state.spin ?? 0}|${state.whirl ?? 0}|${state.rgb ? state.rgb.join(",") : ""}`;
      if (applied.get(id) === sign) return false;
      applied.set(id, sign);
      changed = true;
      return true;
    };
    const tint = new Color();
    let touchedLamps = false;
    for (const [id, lamps] of live.lamps) {
      const state = states[id] ?? {};
      if (glow === null || !mark(id, state)) continue;
      touchedLamps = true;
      const burnt = state.burnt === true;
      const level = burnt ? 0 : Math.min(1.5, Math.max(0, Number.isFinite(state.glow) ? (state.glow as number) : 0));
      const shown = Math.min(1, level);
      for (const lamp of lamps) {
        const solid = lamp.solid;
        if (!lamp.small) {
          if (burnt) burnable(glow);
          place(glow.domes, lamp.slot, burnt ? null : solid);
          glow.domes?.setColorAt(lamp.slot, tint.copy(lamp.colour).multiplyScalar(0.6 + 0.4 * shown));
          place(glow.broken, lamp.slot, burnt ? solid : null);
          glow.broken?.setColorAt(lamp.slot, tint.copy(lamp.colour).lerp(charred, 0.92));
          flat(glow.soot, lamp.slot, burnt ? { at: [solid.at[0], boardTop + 0.05, solid.at[2]], size: 21, colour: white } : null);
        }
        const core = level > 0;
        if (glow.cores) {
          if (lamp.small) {
            dummy.quaternion.identity();
            seat(dummy, solid);
            dummy.scale.set(core ? solid.size[0] * 1.25 : 0, core ? solid.size[1] * 1.6 : 0, core ? solid.size[2] * 1.3 : 0);
            dummy.updateMatrix();
            glow.cores.setMatrixAt(lamp.slot, dummy.matrix);
          } else place(glow.cores, lamp.slot, core ? solid : null, 0.9);
          glow.cores.setColorAt(lamp.slot, core ? tint.copy(lamp.colour).multiplyScalar(0.2 + 0.6 * shown) : black);
        }
        const middle: Vec = lamp.small ? [solid.at[0], solid.at[1] + 0.4, solid.at[2]] : [solid.at[0], solid.at[1] + 0.3, solid.at[2]];
        glow.haloSpots[lamp.slot] = core ? { at: middle, size: lamp.small ? 2.5 + 5 * shown : 9 + 20 * shown, colour: tint.copy(lamp.colour).multiplyScalar(0.3 + 0.55 * shown).clone() } : null;
        if (glow.halos) glow.halos.setColorAt(lamp.slot, glow.haloSpots[lamp.slot]?.colour ?? black);
        if (!lamp.small) flat(glow.pools, lamp.slot, core ? { at: [solid.at[0], boardTop + 0.08, solid.at[2]], size: 12 + 28 * shown, colour: tint.copy(lamp.colour).multiplyScalar(0.25 + 0.5 * shown).clone() } : null);
      }
    }
    for (const [id, cap] of live.caps) {
      const state = states[id] ?? {};
      if (glow === null || !mark(id, state)) continue;
      touchedLamps = true;
      const down = state.pressed === true;
      place(glow.caps, cap.slot, cap.solid, 1, down ? pressTravel : 0);
      glow.caps?.setColorAt(cap.slot, new Color(down ? capDown : capColour));
      flat(glow.pools, cap.pool, down ? { at: [cap.solid.at[0], boardTop + 0.1, cap.solid.at[2]], size: 22, colour: new Color(pressColour).multiplyScalar(0.7) } : null);
    }
    for (const [id, spinner] of live.spinners) {
      const state = states[id] ?? {};
      if (!mark(id, state)) continue;
      spinner.mesh.quaternion.setFromAxisAngle(spinner.axis, Number.isFinite(state.spin) ? (state.spin as number) : 0);
      const whirl = Math.min(1, Math.max(0, Number.isFinite(state.whirl) ? (state.whirl as number) : 0));
      spinner.blur.visible = whirl > 0.02;
      (spinner.blur.material as MeshBasicMaterial).opacity = 0.12 + 0.3 * whirl;
    }
    for (const [id, strip] of live.strips) {
      const state = states[id] ?? {};
      if (!mark(id, state)) continue;
      touchedLamps = true;
      const rgb = state.rgb ?? [];
      const packed = rgb.length > 0 && rgb.length < strip.count * 3 && rgb.length <= strip.count;
      for (let index = 0; index < strip.count; index += 1) {
        const one = packed ? [((rgb[index] ?? 0) >> 16) & 255, ((rgb[index] ?? 0) >> 8) & 255, (rgb[index] ?? 0) & 255] : [rgb[index * 3] ?? 0, rgb[index * 3 + 1] ?? 0, rgb[index * 3 + 2] ?? 0];
        const [red, green, blue] = one.map((value) => Math.min(255, Math.max(0, Math.round(Number.isFinite(value) ? (value as number) : 0)))) as [number, number, number];
        const most = Math.max(red, green, blue);
        const solid = strip.solids[index] as Solid;
        if (most === 0) tint.set(pixelOff);
        else {
          const lift = 255 / most;
          const shine = 0.55 + 0.45 * (most / 255);
          tint.set(`rgb(${Math.round(red * lift * shine)},${Math.round(green * lift * shine)},${Math.round(blue * lift * shine)})`);
        }
        strip.mesh.setColorAt(index, tint);
        if (glow !== null) {
          const light = most / 255;
          const colour = new Color(`rgb(${red},${green},${blue})`).multiplyScalar(0.4 + 0.6 * light);
          glow.haloSpots[strip.halo + index] = most > 0 ? { at: [solid.at[0], solid.at[1] + 0.6, solid.at[2]], size: 6 + 7 * light, colour } : null;
          glow.halos?.setColorAt(strip.halo + index, most > 0 ? colour : black);
          flat(glow.pools, strip.pool + index, most > 0 ? { at: [solid.at[0], 0.56, solid.at[2]], size: 8 + 5 * light, colour: colour.clone().multiplyScalar(0.8) } : null);
        }
      }
      if (strip.mesh.instanceColor) strip.mesh.instanceColor.needsUpdate = true;
    }
    if (glow !== null && touchedLamps) {
      for (const mesh of [glow.domes, glow.cores, glow.broken, glow.soot, glow.caps, glow.halos, glow.pools]) {
        if (mesh === null) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      const burnt = [...live.lamps.entries()].some(([id, lamps]) => states[id]?.burnt === true && lamps.some((lamp) => !lamp.small));
      if (glow.broken) glow.broken.visible = burnt;
      if (glow.soot) glow.soot.visible = burnt;
      if (glow.domes) glow.domes.visible = [...live.lamps.entries()].some(([id, lamps]) => states[id]?.burnt !== true && lamps.some((lamp) => !lamp.small));
      if (glow.cores) glow.cores.visible = glow.haloSpots.slice(0, [...live.lamps.values()].reduce((sum, list) => sum + list.length, 0)).some((spot) => spot !== null);
      if (glow.halos) glow.halos.visible = glow.haloSpots.some((spot) => spot !== null);
      if (glow.pools) glow.pools.visible = glow.halos?.visible === true || [...live.caps.keys()].some((id) => states[id]?.pressed === true);
    }
    if (changed) soon();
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
    if (topTexture) topTexture.needsUpdate = true;
    soon();
  };

  const listeners: [string, (event: never) => void, boolean][] = [
    ["pointerdown", onDown, false],
    ["pointermove", onMove, false],
    ["pointerup", onUp, false],
    ["pointercancel", onUp, false],
    ["wheel", onWheel, true],
    ["contextmenu", onMenu, true],
    ["webglcontextlost", onLost, true],
    ["webglcontextrestored", onRestored, false],
  ];
  for (const [name, listener, active] of listeners) canvas.addEventListener(name, listener as EventListener, active ? { passive: false } : undefined);

  const resize = (): void => {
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
    set(circuit) {
      if (gone || circuit === shown) return;
      shown = circuit;
      build(circuit);
      settle();
      apply();
      soon();
    },
    decorate(next) {
      if (gone) return;
      states = next;
      apply();
    },
    resize,
    reset,
    stats() {
      return { renders, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
    },
    dispose() {
      if (gone) return;
      gone = true;
      if (waiting !== null) cancel(waiting);
      waiting = null;
      for (const [name, listener] of listeners) canvas.removeEventListener(name, listener as EventListener);
      pointers.clear();
      clear();
      for (const geometry of [...Object.values(shapes), broken]) geometry?.dispose();
      for (const material of [...Object.values(finishes), tubeMaterial, pixelMaterial, capMaterial, domeMaterial, coreMaterial, brokenMaterial, haloMaterial, poolMaterial, sootMaterial, decalMaterial, tableMaterial, shadowMaterial, topMaterial]) material.dispose();
      for (const texture of [haloTexture, sootTexture, tableTexture, shadowTexture, topTexture, atlasTexture]) texture?.dispose();
      atlasTexture = null;
      topTexture = null;
      topCanvas = null;
      topBase = null;
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
