import { AddEquation, BackSide, BufferAttribute, BufferGeometry, Camera, CanvasTexture, ClampToEdgeWrapping, CustomBlending, DataTexture, DepthTexture, DoubleSide, FloatType, FrontSide, GLSL3, HalfFloatType, LessEqualCompare, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, RGBAFormat, Scene, Sphere, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget } from "three";
import type { Uniform3 } from "three";
import type { Drawn } from "../forge/engine.js";
import { add, cross, dot, scale, sub, unit } from "../forge/camera.js";
import { bookOf } from "./edges.js";
import type { Coil, Face, V3 } from "./format.js";
import { moves, nameOf, paintPicture } from "./pictures.js";
import type { Bounds, State } from "./film.js";
import { basisOf, swept, tan } from "./lens.js";
import type { Paint } from "./paints.js";
import { addFragment, backFragment, faceFragment, faceVertex, floorFragment, floorVertex, fullVertex, partFragment, partVertex, shadeFragment, shadeVertex, showFragment, smallFragment } from "./shaders.js";

export type Quality = { samples: number; edges: number; shadows: number; taps: number };
export type Shot = { width: number; height: number; quality: Quality; shutter?: number; frame?: number };
export type Loaded = { shapes: ReadonlyMap<string, Drawn>; paints: Readonly<Record<string, Paint>>; coils: readonly Coil[]; faces: readonly Face[]; unit: number; around: Bounds; whole: Bounds; ground: number | null };
export type Drawer = ReturnType<typeof createDrawer>;

export const qualities = {
  light: { samples: 1, edges: 4, shadows: 1024, taps: 6 },
  full: { samples: 1, edges: 4, shadows: 2048, taps: 12 },
  fine: { samples: 6, edges: 0, shadows: 2048, taps: 4 },
  film: { samples: 8, edges: 0, shadows: 2048, taps: 4 },
} as const;

const halton = (at: number, base: number): number => {
  let f = 1;
  let r = 0;
  for (let i = at; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
};

const lens = { real: 0.0034, close: 0.0085 };

export function lightsFor(around: Bounds): { at: V3; x: V3; y: V3; glow: V3 }[] {
  const centre: V3 = [(around.min[0] + around.max[0]) / 2, (around.min[1] + around.max[1]) / 2, (around.min[2] + around.max[2]) / 2];
  const r = Math.hypot(...sub(around.max, around.min)) / 2;
  const panel = (at: V3, wide: number, tall: number, glow: V3) => {
    const to = unit(scale(at, -1));
    const x = unit(cross([0, 0, 1], to));
    const y = unit(cross(to, x));
    return { at: add(centre, scale(at, r)), x: scale(x, wide * r), y: scale(y, tall * r), glow };
  };
  return [
    panel([-0.55, 0.9, 2.35], 1.25, 0.9, [12.5, 12.1, 11.6]),
    panel([-2.5, 1.2, 0.8], 1.05, 0.95, [5.2, 5.3, 5.6]),
    panel([2.6, -1.9, 1.0], 0.9, 0.95, [4.4, 4.3, 4.15]),
    panel([-1.4, -2.9, 1.7], 1.0, 0.55, [4.6, 4.7, 4.9]),
    panel([1.3, 2.8, 0.7], 1.2, 0.26, [6.0, 6.2, 6.8]),
  ];
}

export function createDrawer(canvas: HTMLCanvasElement, options: { keep?: boolean } = {}) {
  let made: WebGLRenderer;
  try {
    made = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: options.keep === true } as ConstructorParameters<typeof WebGLRenderer>[0]);
  } catch {
    return null;
  }
  const renderer = made;
  renderer.autoClear = false;
  const gl = renderer.getContext();
  const deep = gl.getExtension("EXT_float_blend") !== null && gl.getExtension("EXT_color_buffer_float") !== null;
  const camera = new Camera();
  const shared = {
    uSeen: { value: new Matrix4() },
    uEye: { value: new Vector3() },
    uSlice: { value: new Vector4(0, 0, 1, 0) },
    uSliceAxis: { value: new Vector3(0, 1, 0) },
    uLightAt: { value: Array.from({ length: 5 }, () => new Vector3()) },
    uLightX: { value: Array.from({ length: 5 }, () => new Vector3()) },
    uLightY: { value: Array.from({ length: 5 }, () => new Vector3()) },
    uLightGlow: { value: Array.from({ length: 5 }, () => new Vector3()) },
    uCentre: { value: new Vector3() },
    uReach: { value: 1 },
    uShadeA: { value: null as unknown },
    uShadeB: { value: null as unknown },
    uSunA: { value: new Matrix4() },
    uSunB: { value: new Matrix4() },
    uWayA: { value: new Vector3() },
    uWayB: { value: new Vector3() },
    uShade: { value: new Vector4() },
    uTurn: { value: 0 },
    uFloor: { value: new Vector3(0.060, 0.064, 0.072) },
    uBack: { value: new Vector3(0.050, 0.054, 0.062) },
    uSweep: { value: new Vector4() },
    uSweepWay: { value: new Vector3(1, 0, 0) },
    uBackSweep: { value: new Vector2() },
    uLook: { value: 0 },
    uLooked: { value: 0 },
    uUnit: { value: 1 },
    uPixel: { value: 1 },
    uScreen: { value: new Vector4() },
    uTechLight: { value: new Vector4() },
    uGround: { value: 0 },
    uGroundAt: { value: 0 },
    uGloss: { value: 1 },
    uFine: { value: 4 },
  };
  type Uniforms = Record<string, Uniform3>;
  const raw = (vertexShader: string, fragmentShader: string, uniforms: Uniforms, more: Record<string, unknown> = {}) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: vertexShader.replace("#version 300 es\n", ""), fragmentShader: fragmentShader.replace("#version 300 es\n", ""), uniforms, ...more });

  const full = new BufferGeometry();
  full.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const square = new BufferGeometry();
  square.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  const alone = (geometry: BufferGeometry, material: RawShaderMaterial): Scene => {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    const scene = new Scene();
    scene.matrixWorldAutoUpdate = false;
    scene.add(mesh);
    return scene;
  };
  const flatState = { depthTest: false, depthWrite: false };
  const backMaterial = raw(fullVertex, backFragment, shared as unknown as Uniforms, flatState);
  const backScene = alone(full, backMaterial);
  const floorMaterial = raw(floorVertex, floorFragment, shared as unknown as Uniforms, { side: DoubleSide });
  const floorScene = alone(square, floorMaterial);
  const addUniforms = { uFrom: { value: null as unknown }, uShare: { value: 1 } };
  const addMaterial = raw(fullVertex, addFragment, addUniforms as unknown as Uniforms, { ...flatState, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor });
  const addScene = alone(full, addMaterial);
  const smallUniforms = { uFrom: { value: null as unknown }, uStep: { value: new Vector2() }, uFloorAt: { value: 0 } };
  const smallScene = alone(full, raw(fullVertex, smallFragment, smallUniforms as unknown as Uniforms, { ...flatState, blending: NoBlending }));
  const showUniforms = { uFrom: { value: null as unknown }, uBloom: { value: null as unknown }, uGlow: { value: 0.05 }, uFade: { value: 1 }, uExposure: { value: 1 }, uFrame: { value: 0 }, uTechNow: { value: 0 }, uScreen: shared.uScreen };
  const showScene = alone(full, raw(fullVertex, showFragment, showUniforms as unknown as Uniforms, { ...flatState, blending: NoBlending }));

  type Piece = { key: string; id: string; model: Matrix4; uniforms: Record<string, { value: unknown }>; solid: Mesh; cap: Mesh; first: Mesh; glass: Mesh; shade: Mesh; under: Mesh; underCap: Mesh; paint: Paint; big: number; geometry: BufferGeometry; coil: Coil | null; texture: DataTexture | null };
  const unders = new Scene();
  const solids = new Scene();
  const panes = new Scene();
  const shades = new Scene();
  for (const scene of [unders, solids, panes, shades]) scene.matrixWorldAutoUpdate = false;
  const pieces = new Map<string, Piece>();
  const books = new WeakMap<Drawn, { near: number; book: ReturnType<typeof bookOf> }>();
  let loaded: Loaded | null = null;
  let whole = { centre: [0, 0, 0] as V3, r: 1 };

  type Screen3 = { face: Face; mesh: Mesh; model: Matrix4; uniforms: Record<string, { value: unknown }>; pages: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: CanvasTexture; shows: string }[] };
  let screens: Screen3[] = [];
  type Target = WebGLRenderTarget;
  let sizes = "";
  let scenes: Target | null = null;
  let sum: Target | null = null;
  let blooms: Target[] = [];
  let shadeMaps: Target[] = [];
  let shadeSize = 0;

  let stale: (() => void)[] = [];
  const clear = () => {
    for (const one of stale) one();
    stale = [];
  };
  const drop = () => {
    for (const piece of pieces.values()) {
      for (const [scene, mesh] of [[unders, piece.under], [unders, piece.underCap], [solids, piece.solid], [solids, piece.cap], [panes, piece.first], [panes, piece.glass], [shades, piece.shade]] as const) {
        scene.remove(mesh);
        stale.push(() => (mesh.material as RawShaderMaterial).dispose());
      }
      stale.push(() => {
        piece.geometry.dispose();
        piece.texture?.dispose();
      });
    }
    pieces.clear();
    for (const one of screens) {
      panes.remove(one.mesh);
      stale.push(() => {
        (one.mesh.material as RawShaderMaterial).dispose();
        for (const page of one.pages) page.texture.dispose();
      });
    }
    screens = [];
  };
  const dropTargets = () => {
    for (const one of [scenes, sum, ...blooms]) one?.dispose();
    scenes = null;
    sum = null;
    blooms = [];
    sizes = "";
  };

  const makePiece = (key: string, id: string, geometry: BufferGeometry, paint: Paint, coil: Coil | null, more: Record<string, { value: unknown }>, texture: DataTexture | null, big: number) => {
    const model = new Matrix4();
    const uniforms: Record<string, { value: unknown }> = {
      ...(shared as unknown as Record<string, { value: unknown }>),
      uModel: { value: model },
      uCuts: { value: 0 },
      uColour: { value: new Vector3(...paint.colour) },
      uInside: { value: new Vector3(...paint.inside) },
      uMetal: { value: new Vector4(paint.metal, paint.rough, paint.coat, paint.bump) },
      uGrain: { value: new Vector4(...paint.grain) },
      uGrainInfo: { value: new Vector4(...paint.info) },
      uCalm: { value: new Vector3(...paint.calm) },
      uKind: { value: paint.kind },
      uLit: { value: 0 },
      uMute: { value: 0 },
      uGlass: { value: 0 },
      uSeenBy: { value: 1 },
      uHatch: { value: 1 },
      ...more,
    };
    const defines = coil === null ? {} : { defines: { COIL: 1 } };
    const proud = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 };
    const caps = { defines: coil === null ? { CAP: 1 } : { COIL: 1, CAP: 1 } };
    const mesh = (material: RawShaderMaterial, scene: Scene): Mesh => {
      const one = new Mesh(geometry, material);
      one.frustumCulled = false;
      one.matrixAutoUpdate = false;
      one.visible = false;
      scene.add(one);
      return one;
    };
    const piece: Piece = {
      key,
      id,
      model,
      uniforms,
      paint,
      big,
      geometry,
      coil,
      texture,
      solid: mesh(raw(partVertex, partFragment, uniforms as unknown as Uniforms, defines), solids),
      cap: mesh(raw(partVertex, partFragment, uniforms as unknown as Uniforms, { ...caps, side: BackSide, ...proud }), solids),
      under: mesh(raw(partVertex, shadeFragment, uniforms as unknown as Uniforms, { ...defines, colorWrite: false }), unders),
      underCap: mesh(raw(partVertex, shadeFragment, uniforms as unknown as Uniforms, { ...defines, side: BackSide, colorWrite: false, ...proud }), unders),
      first: mesh(raw(shadeVertex, shadeFragment, uniforms as unknown as Uniforms, { ...defines, colorWrite: false }), panes),
      glass: mesh(raw(partVertex, partFragment, uniforms as unknown as Uniforms, { ...defines, transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }), panes),
      shade: mesh(raw(shadeVertex, shadeFragment, uniforms as unknown as Uniforms, { ...defines, side: DoubleSide }), shades),
    };
    pieces.set(key, piece);
  };

  function load(next: Loaded): void {
    drop();
    loaded = next;
    const lights = lightsFor(next.around);
    lights.forEach((light, at) => {
      shared.uLightAt.value[at]?.set(...light.at);
      shared.uLightX.value[at]?.set(...light.x);
      shared.uLightY.value[at]?.set(...light.y);
      shared.uLightGlow.value[at]?.set(...light.glow);
    });
    const centre: V3 = [(next.around.min[0] + next.around.max[0]) / 2, (next.around.min[1] + next.around.max[1]) / 2, (next.around.min[2] + next.around.max[2]) / 2];
    const r = Math.hypot(...sub(next.around.max, next.around.min)) / 2;
    shared.uCentre.value.set(...centre);
    shared.uReach.value = r;
    shared.uUnit.value = next.unit;
    shared.uGround.value = next.ground ?? 0;
    shared.uGroundAt.value = next.ground ?? next.around.min[2];
    const wide: V3 = [(next.whole.min[0] + next.whole.max[0]) / 2, (next.whole.min[1] + next.whole.max[1]) / 2, (next.whole.min[2] + next.whole.max[2]) / 2];
    whole = { centre: wide, r: Math.min(r * 1.9, (Math.hypot(...sub(next.whole.max, next.whole.min)) / 2) * 1.05) };
    const bevel = Math.min(0.14 * next.unit, r * 0.01);
    for (const [key, drawn] of next.shapes) {
      const id = key.slice(key.indexOf(":") + 1);
      const paint = next.paints[key] ?? next.paints[id];
      if (paint === undefined) continue;
      const span = Math.hypot(...sub(drawn.max, drawn.min));
      const least = Math.min(drawn.max[0] - drawn.min[0], drawn.max[1] - drawn.min[1], drawn.max[2] - drawn.min[2]);
      const own = Math.min(bevel, least * 0.07);
      const near = Math.max(own * 2.6, r * 0.0055);
      const known = books.get(drawn);
      const book = known?.near === near ? known.book : bookOf(drawn, near);
      books.set(drawn, { near, book });
      const texture = new DataTexture(book.data, book.width, book.height, RGBAFormat, FloatType);
      texture.minFilter = NearestFilter;
      texture.magFilter = NearestFilter;
      texture.needsUpdate = true;
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(drawn.positions, 3));
      geometry.setAttribute("normal", new BufferAttribute(drawn.normals, 3));
      geometry.setIndex(new BufferAttribute(drawn.indices, 1));
      makePiece(key, id, geometry, paint, null, { uBook: { value: texture }, uBookLow: { value: new Vector4(...book.low, book.cell) }, uBookSize: { value: new Vector4(...book.size, book.count > 0 ? 1 : 0) }, uBevel: { value: own } }, texture, span);
    }
    next.coils.forEach((coil) => {
      const paint = next.paints[coil.id];
      if (paint === undefined) return;
      const along = Math.ceil(coil.turns * 28);
      const about = 10;
      const spots = new Float32Array((along + 1) * (about + 1) * 2);
      const faces = new Uint32Array(along * about * 6);
      let f = 0;
      for (let i = 0; i <= along; i += 1) for (let j = 0; j <= about; j += 1) {
        spots.set([i / along, (j / about) * Math.PI * 2], (i * (about + 1) + j) * 2);
        if (i < along && j < about) {
          const a = i * (about + 1) + j;
          faces.set([a, a + 1, a + about + 1, a + 1, a + about + 2, a + about + 1], f);
          f += 6;
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(spots, 2));
      geometry.boundingSphere = new Sphere(new Vector3(), 1);
      geometry.setIndex(new BufferAttribute(faces, 1));
      makePiece(`coil/${coil.id}`, coil.id, geometry, paint, coil, { uFrom: { value: new Vector3() }, uTo: { value: new Vector3() }, uCoil: { value: new Vector3(coil.r, coil.wire / 2, coil.turns) }, uBook: { value: null }, uBookLow: { value: new Vector4(0, 0, 0, 1) }, uBookSize: { value: new Vector4(1, 1, 1, 0) }, uBevel: { value: 0.001 } }, null, coil.r * 4);
    });
    for (const face of next.faces) {
      const drawn = next.shapes.get(face.part);
      if (drawn === undefined) continue;
      const { min, max } = drawn;
      const inset = face.inset ?? 0;
      const out = Math.max(r * 0.0008, 0.02);
      const way = face.side.endsWith("+") ? 1 : -1;
      const k = face.side.startsWith("x") ? 0 : face.side.startsWith("y") ? 1 : 2;
      const across: V3 = k === 0 ? [0, way, 0] : k === 1 ? [-way, 0, 0] : [1, 0, 0];
      const up: V3 = k === 2 ? [0, way, 0] : [0, 0, 1];
      const half = scale(sub(max, min), 0.5);
      const middle: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      middle[k] = (way === 1 ? max[k] : min[k]) + way * out;
      const wide = Math.abs(dot(across, half)) * 2 - inset * 2;
      const tall = Math.abs(dot(up, half)) * 2 - inset * 2;
      if (wide <= 0 || tall <= 0) continue;
      const model = new Matrix4();
      const pages = [0, 1].map(() => {
        const page = document.createElement("canvas");
        page.width = wide >= tall ? 1024 : Math.round((1024 * wide) / tall);
        page.height = wide >= tall ? Math.round((1024 * tall) / wide) : 1024;
        const texture = new CanvasTexture(page);
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        texture.generateMipmaps = false;
        return { canvas: page, ctx: page.getContext("2d") as CanvasRenderingContext2D, texture, shows: "" };
      });
      const uniforms: Record<string, { value: unknown }> = { ...(shared as unknown as Record<string, { value: unknown }>), uModel: { value: model }, uCorner: { value: new Vector3(...sub(sub(middle, scale(across, wide / 2)), scale(up, tall / 2))) }, uAcross: { value: new Vector3(...scale(across, wide)) }, uUp: { value: new Vector3(...scale(up, tall)) }, uOld: { value: pages[0]?.texture }, uNew: { value: pages[1]?.texture }, uSwept: { value: 1 }, uSeenBy: { value: 1 }, uGlass: { value: 0 } };
      const mesh = new Mesh(square, raw(faceVertex, faceFragment, uniforms as unknown as Uniforms, { side: DoubleSide, transparent: true, depthWrite: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }));
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = -1;
      panes.add(mesh);
      screens.push({ face, mesh, model, uniforms, pages });
    }
    let odd = 0;
    for (const piece of pieces.values()) {
      (piece.uniforms.uHatch as { value: number }).value = odd % 2 === 0 ? 1 : -1;
      odd += 1;
    }
  }

  const target = (width: number, height: number, type: unknown, samples: number, depth: boolean, linear: boolean): Target => new WebGLRenderTarget(width, height, { type, format: RGBAFormat, samples, depthBuffer: depth, stencilBuffer: false, minFilter: linear ? LinearFilter : NearestFilter, magFilter: linear ? LinearFilter : NearestFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, generateMipmaps: false });

  const targetsFor = (shot: Shot) => {
    const { width, height, quality } = shot;
    const many = quality.samples > 1;
    const key = `${width}x${height}:${quality.edges}:${many}`;
    if (key !== sizes) {
      dropTargets();
      sizes = key;
      scenes = target(width, height, HalfFloatType, quality.edges, true, true);
      if (many) sum = target(width, height, deep ? FloatType : HalfFloatType, 0, false, !deep || gl.getExtension("OES_texture_float_linear") !== null);
      const w = Math.max(2, Math.round(width / 4));
      const h = Math.max(2, Math.round(height / 4));
      blooms = [target(w, h, HalfFloatType, 0, false, true), target(w, h, HalfFloatType, 0, false, true)];
    }
    if (shadeSize !== quality.shadows) {
      for (const one of shadeMaps) one.dispose();
      shadeSize = quality.shadows;
      shadeMaps = [0, 1].map(() => {
        const map = target(shadeSize, shadeSize, undefined, 0, true, false);
        const depth = new DepthTexture(shadeSize, shadeSize, UnsignedIntType);
        depth.compareFunction = LessEqualCompare;
        depth.minFilter = LinearFilter;
        depth.magFilter = LinearFilter;
        map.depthTexture = depth;
        return map;
      });
      shared.uShadeA.value = shadeMaps[0]?.depthTexture;
      shared.uShadeB.value = shadeMaps[1]?.depthTexture;
    }
  };

  const sunMatrix = (into: Matrix4, way: V3) => {
    const x = unit(Math.abs(way[2]) > 0.98 ? cross([0, 1, 0], way) : cross([0, 0, 1], way));
    const y = cross(way, x);
    const s = 1 / whole.r;
    const d = 1 / (whole.r * 2.2);
    const c = whole.centre;
    into.fromArray([x[0] * s, y[0] * s, -way[0] * d, 0, x[1] * s, y[1] * s, -way[1] * d, 0, x[2] * s, y[2] * s, -way[2] * d, 0, -dot(x, c) * s, -dot(y, c) * s, dot(way, c) * d, 1]);
  };

  const place = (state: State) => {
    const slice = state.slice;
    shared.uSlice.value.set(slice?.at ?? 0, 0, slice?.keep ?? 1, slice === null ? 0 : 1);
    if (slice !== null) shared.uSliceAxis.value.set(slice.axis === 0 ? 1 : 0, slice.axis === 1 ? 1 : 0, slice.axis === 2 ? 1 : 0);
    let mute = 0;
    for (const one of [...state.parts, ...state.coils]) mute = Math.max(mute, one.lit);
    for (const piece of pieces.values()) for (const mesh of [piece.under, piece.underCap, piece.solid, piece.cap, piece.first, piece.glass, piece.shade]) mesh.visible = false;
    const show = (piece: Piece | undefined, one: { seen: number; glass: number; lit: number; id: string }) => {
      if (piece === undefined || one.seen < 0.004) return;
      const set = (name: string, value: number) => {
        (piece.uniforms[name] as { value: number }).value = value;
      };
      set("uSeenBy", one.seen);
      set("uGlass", one.glass);
      set("uLit", one.lit);
      set("uMute", mute);
      const cut = slice !== null && !slice.whole.has(one.id);
      set("uCuts", cut ? 1 : 0);
      const through = one.seen < 0.996 || one.glass > 0.004 || piece.paint.kind > 3.5;
      const side = cut ? DoubleSide : FrontSide;
      for (const mesh of [piece.first, piece.glass]) (mesh.material as RawShaderMaterial).side = side;
      piece.solid.visible = !through;
      piece.under.visible = !through;
      piece.cap.visible = cut && !through;
      piece.underCap.visible = cut && !through;
      piece.first.visible = through;
      piece.glass.visible = through;
      piece.first.renderOrder = piece.big * 2;
      piece.glass.renderOrder = piece.big * 2 + 0.0001;
      piece.shade.visible = one.seen > 0.5 && one.glass < 0.5 && piece.paint.kind < 3.5;
    };
    for (const part of state.parts) {
      const piece = pieces.get(part.shape);
      piece?.model.fromArray(part.pose);
      show(piece, part);
    }
    for (const coil of state.coils) {
      const piece = pieces.get(`coil/${coil.id}`);
      if (piece === undefined) continue;
      (piece.uniforms.uFrom as { value: Vector3 }).value.set(...coil.from);
      (piece.uniforms.uTo as { value: Vector3 }).value.set(...coil.to);
      show(piece, coil);
    }
  };

  const light = (state: State) => {
    for (const one of screens) {
      const shown = state.faces[one.face.id];
      const part = state.parts.find((other) => other.id === one.face.part);
      one.mesh.visible = shown !== undefined && part !== undefined && part.seen > 0.004;
      if (shown === undefined || part === undefined) continue;
      one.model.fromArray(part.pose);
      (one.uniforms.uSeenBy as { value: number }).value = part.seen;
      (one.uniforms.uGlass as { value: number }).value = part.glass;
      (one.uniforms.uSwept as { value: number }).value = shown.swept;
      [shown.from, shown.to].forEach((showing, k) => {
        const page = one.pages[k];
        if (page === undefined) return;
        const name = moves(showing) ? `${nameOf(showing)}@${state.t.toFixed(3)}` : nameOf(showing);
        if (page.shows === name) return;
        page.shows = name;
        paintPicture(page.ctx, showing, page.canvas.width, page.canvas.height, state.t);
        page.texture.needsUpdate = true;
      });
    }
  };

  function render(stateAt: (offset: number) => State, shot: Shot): void {
    if (loaded === null) return;
    const { width, height, quality } = shot;
    targetsFor(shot);
    const aspect = width / height;
    const now = stateAt(0);
    light(now);
    const looks = now.look;
    const tech = looks.from + (looks.to - looks.from) * looks.swept;
    const half = (shot.shutter ?? 0) / 2;
    const streak = half === 0 ? 0 : (swept(stateAt(-half).pose, stateAt(half).pose) / (2 * tan)) * height;
    const samples = quality.samples > 6 && looks.from === 1 && looks.to === 1 && streak < 2.5 ? Math.ceil(quality.samples / 2) : quality.samples;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    shared.uScreen.value.set(width, height, 0, 0);
    shared.uPixel.value = (2 * tan) / height;
    shared.uFine.value = samples >= 12 ? 1.7 : samples >= 4 ? 2.8 : 4.2;
    if (sum !== null && samples > 1) {
      renderer.setRenderTarget(sum);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
    }
    for (let k = 0; k < samples; k += 1) {
      const shutter = shot.shutter ?? 0;
      const state = samples === 1 || shutter === 0 ? now : stateAt(((k + 0.5) / samples - 0.5) * shutter);
      place(state);
      const basis = basisOf(state.pose);
      const dist = state.pose.dist;
      const u = halton(k + 1, 2);
      const v = halton(k + 1, 3);
      const reach = shared.uReach.value;
      const near = Math.max(0, Math.min(1, 1 - dist / (reach * 3.2)));
      const wide = samples < 4 ? 0 : (lens.real + lens.close * near) * dist * (1 - tech);
      const ring = Math.sqrt(u) * wide;
      const turn = v * Math.PI * 2;
      const lx = ring * Math.cos(turn);
      const ly = ring * Math.sin(turn);
      const eye = add(basis.eye, add(scale(basis.right, lx), scale(basis.up, ly)));
      const jx = samples === 1 ? 0 : (halton(k + 1, 5) - 0.5) * 1.15;
      const jy = samples === 1 ? 0 : (halton(k + 1, 7) - 0.5) * 1.15;
      const sx = lx / (dist * tan * aspect) + (jx * 2) / width;
      const sy = ly / (dist * tan) + (jy * 2) / height;
      const n = Math.max(dist * 0.04, 0.05);
      const f = dist + reach * 60;
      const { right: r, up, forward: d } = basis;
      const px = 1 / (tan * aspect);
      const py = 1 / tan;
      const row = (a: V3, by: number, shift: number): [number, number, number, number] => {
        const w = [a[0] * by + d[0] * shift, a[1] * by + d[1] * shift, a[2] * by + d[2] * shift] as V3;
        return [w[0], w[1], w[2], -dot(w, eye)];
      };
      const x = row(r, px, sx);
      const y = row(up, py, sy);
      const za = (f + n) / (f - n);
      const zb = (-2 * f * n) / (f - n);
      const z: [number, number, number, number] = [d[0] * za, d[1] * za, d[2] * za, -dot(d, eye) * za + zb];
      const w: [number, number, number, number] = [d[0], d[1], d[2], -dot(d, eye)];
      shared.uSeen.value.fromArray([x[0], y[0], z[0], w[0], x[1], y[1], z[1], w[1], x[2], y[2], z[2], w[2], x[3], y[3], z[3], w[3]]);
      shared.uEye.value.set(...eye);
      const key = lightsFor(loaded.around)[0] as ReturnType<typeof lightsFor>[number];
      const many = samples >= 4;
      const spot = many ? add(key.at, add(scale(key.x, (halton(k + 1, 2) * 2 - 1) * 0.92), scale(key.y, (halton(k + 1, 3) * 2 - 1) * 0.92))) : key.at;
      const wayA = unit(sub(spot, [shared.uCentre.value.x, shared.uCentre.value.y, shared.uCentre.value.z]));
      const lean = unit(add(scale([0, 0, 1], 1), scale(basis.forward, -0.75)));
      let wayB: V3 = lean;
      if (many) {
        const a = halton(k + 1, 3) * Math.PI * 2;
        const s = Math.sqrt(halton(k + 1, 2)) * 0.95;
        const side = unit(cross(lean, Math.abs(lean[2]) > 0.95 ? [1, 0, 0] : [0, 0, 1]));
        const over = cross(lean, side);
        wayB = unit(add(scale(lean, Math.sqrt(1 - s * s)), add(scale(side, s * Math.cos(a)), scale(over, s * Math.sin(a)))));
        if (wayB[2] < 0.05) wayB = unit([wayB[0], wayB[1], 0.05]);
      }
      sunMatrix(shared.uSunA.value, wayA);
      sunMatrix(shared.uSunB.value, wayB);
      shared.uWayA.value.set(...wayA);
      shared.uWayB.value.set(...wayB);
      const texel = (2 * whole.r) / quality.shadows;
      const soft4 = Math.min(1.35, Math.sqrt(12 / samples));
      shared.uShade.value.set(many ? 0.0072 * quality.shadows * soft4 : 0.011 * quality.shadows, many ? 0.017 * quality.shadows * soft4 : 0.026 * quality.shadows, texel * 1.1, quality.taps);
      shared.uTurn.value = (k * 2.399963) % (Math.PI * 2);
      for (const at of [0, 1] as const) {
        const map = shadeMaps[at] as Target;
        const kept = shared.uSeen.value;
        const seen = new Matrix4();
        seen.copy(kept);
        kept.copy(at === 0 ? shared.uSunA.value : shared.uSunB.value);
        const bound = [shared.uShadeA.value, shared.uShadeB.value];
        shared.uShadeA.value = null;
        shared.uShadeB.value = null;
        renderer.setRenderTarget(map);
        renderer.clear(true, true, false);
        renderer.render(shades, camera);
        shared.uShadeA.value = bound[0];
        shared.uShadeB.value = bound[1];
        kept.copy(seen);
      }
      const across = unit(add(scale(basis.right, 1), scale(basis.up, 0.32)));
      const middle = dot(across, state.pose.target);
      const half = state.pose.dist * tan * aspect * 1.25;
      const front = middle + half * (looks.swept * 2 - 1);
      const crossing = looks.from !== looks.to && looks.swept > 0 && looks.swept < 1;
      shared.uSweep.value.set(crossing ? front : middle + half * 9, half * 0.055, half * 0.012, crossing ? 1 - Math.abs(looks.swept * 2 - 1) ** 6 : 0);
      shared.uSweepWay.value.set(...across);
      shared.uLook.value = crossing ? looks.to : looks.swept >= 1 ? looks.to : looks.from;
      shared.uLooked.value = crossing ? looks.from : shared.uLook.value;
      shared.uBackSweep.value.set((looks.swept * 2 - 1) * 1.25, 0.07);
      if (!crossing) shared.uBackSweep.value.set(9, 0.12);
      const lamp = unit(add(add(scale(basis.right, -0.45), scale(basis.up, 0.62)), scale(basis.forward, -0.62)));
      shared.uTechLight.value.set(lamp[0], lamp[1], lamp[2], Math.max(reach * 0.013, dist * tan * 0.017));
      renderer.setRenderTarget(scenes);
      renderer.clear(true, true, false);
      renderer.render(backScene, camera);
      renderer.render(unders, camera);
      renderer.render(solids, camera);
      if (loaded.ground !== null) renderer.render(floorScene, camera);
      renderer.render(panes, camera);
      if (samples > 1 && sum !== null) {
        addUniforms.uFrom.value = scenes?.texture;
        addUniforms.uShare.value = 1 / samples;
        renderer.setRenderTarget(sum);
        renderer.render(addScene, camera);
      }
    }
    const from = samples > 1 ? sum : scenes;
    const [one, two] = blooms as [Target, Target];
    smallUniforms.uFrom.value = from?.texture;
    smallUniforms.uStep.value.set(2.2 / width, 0);
    smallUniforms.uFloorAt.value = 1.1;
    renderer.setRenderTarget(one);
    renderer.render(smallScene, camera);
    smallUniforms.uFloorAt.value = 0;
    smallUniforms.uFrom.value = one.texture;
    smallUniforms.uStep.value.set(0, 6 / height);
    renderer.setRenderTarget(two);
    renderer.render(smallScene, camera);
    smallUniforms.uFrom.value = two.texture;
    smallUniforms.uStep.value.set(9 / width, 0);
    renderer.setRenderTarget(one);
    renderer.render(smallScene, camera);
    showUniforms.uFrom.value = from?.texture;
    showUniforms.uBloom.value = one.texture;
    showUniforms.uGlow.value = 0.10 * (1 - tech);
    showUniforms.uFade.value = now.fade;
    showUniforms.uExposure.value = 1 + (1 - tech) * 0.45;
    showUniforms.uFrame.value = (shot.frame ?? Math.round(now.t * 60)) % 4096;
    showUniforms.uTechNow.value = tech;
    renderer.setRenderTarget(null);
    renderer.render(showScene, camera);
    clear();
  }

  return {
    load,
    render,
    deep,
    dispose() {
      drop();
      dropTargets();
      for (const one of shadeMaps) one.dispose();
      for (const thing of [full, square]) thing.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
    lost: () => gl.isContextLost(),
  };
}
