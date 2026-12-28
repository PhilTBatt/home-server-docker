import { CylinderGeometry, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, ShadowMaterial, SphereGeometry, SpotLight, TorusGeometry, Vector3, WebGLRenderer, type BufferGeometry, type Material, type Object3D } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Block } from "../goals.js";
import type { House } from "./house.js";
import { axleOf, index, yawOf, type Joint, type Part, type Robot } from "../model.js";

export type Look = { x: number; y: number; z: number; far: number; yaw: number; pitch: number };
export type Label = { x: number; y: number };
export type Model = { group: Group; pose: (frame: readonly number[], shift: number) => void; blobs: (on: boolean) => void; free: () => void };
export type Detail = 0 | 1 | 2 | 3;

export const perUnit = 100;
export const colours: Readonly<Record<string, string>> = { plate: "#7fd6e8", beam: "#f2e6cf", foot: "#ff7f6b", wheel: "#2b3040", omni: "#2b3040", ball: "#ffc857", weight: "#8a97a5", model: "#c28fff", pico: "#2fa66f", battery: "#39415a", tilt: "#a48bff", distance: "#a48bff", touch: "#a48bff" };
export const servoBlue = "#4b7be8";
export const horn = "#f6f4f0";
export const tone = "#5ce8a4";
export const shares: readonly number[] = [0.5, 0.75, 1, 1];
export const rollers = 12;
export const middleX = 0.655;
export const middleY = 0.56;
export const seen = 28;

const floorVertex = `varying vec2 at; void main() { vec4 world = modelMatrix * vec4(position, 1.0); at = world.xz; gl_Position = projectionMatrix * viewMatrix * world; }`;
const floorFragment = `precision highp float; varying vec2 at; uniform vec2 middle; uniform float reach;
float rule(float value, float gap, float wide) { float d = abs(fract(value / gap - 0.5) - 0.5) * gap; float w = fwidth(value); return 1.0 - smoothstep(wide, wide + w * 1.4, d); }
void main() {
  float fine = max(rule(at.x, 1.0, 0.004), rule(at.y, 1.0, 0.004));
  float whole = max(rule(at.x, 5.0, 0.012), rule(at.y, 5.0, 0.012));
  float far = distance(at, middle) / reach;
  float fade = 1.0 - smoothstep(0.15, 1.0, far);
  float blur = 1.0 - smoothstep(0.2, 0.7, max(fwidth(at.x), fwidth(at.y)));
  float a = max(fine * 0.2 * blur, whole * 0.42) * fade;
  gl_FragColor = vec4(mix(vec3(0.35, 0.42, 0.55), vec3(0.62, 0.72, 0.88), whole), a);
}`;

const blobVertex = `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const blobFragment = `precision mediump float; varying vec2 at; uniform float strong; void main() { float d = clamp(1.0 - dot(at, at), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, d * d * strong); }`;

type Made = { mesh: Object3D; free: (() => void)[] };

function partOf(part: Part, ghost: boolean): Made {
  const free: (() => void)[] = [];
  const paint = (hex: string, roughness = 0.62, metalness = 0): Material => {
    const made = ghost ? new MeshBasicMaterial({ color: "#8fb8d8", transparent: true, opacity: 0.16, depthWrite: false }) : new MeshStandardMaterial({ color: hex, roughness, metalness });
    free.push(() => made.dispose());
    return made;
  };
  const shaped = (geometry: BufferGeometry, material: Material): Mesh => {
    free.push(() => geometry.dispose());
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = !ghost;
    mesh.receiveShadow = !ghost;
    return mesh;
  };
  const [x, y, z] = part.size.map((one) => one / perUnit) as [number, number, number];
  const group = new Group();
  const least = Math.min(x, y, z);
  if (part.kind === "wheel") {
    const across = (part.size[index(part.axis)] as number) / perUnit;
    const wide = (part.size[(index(part.axis) + 1) % 3] as number) / perUnit;
    const wheel = new Group();
    wheel.add(shaped(new CylinderGeometry(wide / 2, wide / 2, across, 40), paint(colours.wheel as string, 0.9)));
    if (!ghost) {
      wheel.add(shaped(new CylinderGeometry(wide * 0.36, wide * 0.36, across * 1.04, 32), paint("#ffc857", 0.5)));
      const spoke = paint("#2b3040", 0.8);
      for (let at = 0; at < 3; at += 1) {
        const bar = shaped(new RoundedBoxGeometry(wide * 0.6, across * 1.1, wide * 0.07, 1, wide * 0.02), spoke);
        bar.rotation.y = (at * Math.PI) / 3;
        wheel.add(bar);
      }
    }
    if (part.axis === "x") wheel.rotation.z = Math.PI / 2;
    if (part.axis === "z") wheel.rotation.x = Math.PI / 2;
    group.add(wheel);
  } else if (part.kind === "omni") {
    const across = (part.size[index(part.axis)] as number) / perUnit;
    const wide = y;
    const wheel = new Group();
    wheel.add(shaped(new CylinderGeometry(wide * 0.36, wide * 0.36, across, 32), paint("#ffc857", 0.5)));
    const roller = new CylinderGeometry(wide * 0.1, wide * 0.1, wide * 0.23, 14);
    const rubber = paint(colours.omni as string, 0.85);
    for (let at = 0; at < rollers; at += 1) {
      const angle = (at / rollers) * 2 * Math.PI;
      const one = shaped(roller, rubber);
      one.position.set(Math.cos(angle) * wide * 0.4, at % 2 === 0 ? across * 0.22 : -across * 0.22, Math.sin(angle) * wide * 0.4);
      one.rotation.set(0, -angle - Math.PI / 2, Math.PI / 2);
      wheel.add(one);
    }
    if (part.axis === "z") wheel.rotation.x = Math.PI / 2;
    else wheel.rotation.set(0, yawOf(part.axis), Math.PI / 2);
    group.add(wheel);
  } else if (part.kind === "ball") group.add(shaped(new SphereGeometry(x / 2, 28, 20), paint(colours.ball as string, 0.35)));
  else if (part.kind === "battery" && !ghost) {
    group.add(shaped(new RoundedBoxGeometry(x, y * 0.72, z, 2, least * 0.12), paint(colours.battery as string, 0.8)));
    const cells = 4;
    const cell = paint("#ff9e4a", 0.45, 0.1);
    const end = paint("#d8dee8", 0.35, 0.6);
    for (let at = 0; at < cells; at += 1) {
      const lane = ((at + 0.5) / cells - 0.5) * z * 0.94;
      const body = shaped(new CylinderGeometry(z / cells / 2.2, z / cells / 2.2, x * 0.74, 20), at % 2 === 0 ? cell : paint("#4b5674", 0.45));
      body.rotation.z = Math.PI / 2;
      body.position.set(-x * 0.03, y * 0.2, lane);
      const cap = shaped(new CylinderGeometry(z / cells / 2.3, z / cells / 2.3, x * 0.1, 20), end);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(x * 0.385, y * 0.2, lane);
      group.add(body, cap);
    }
  } else if (part.kind === "pico" && !ghost) {
    group.add(shaped(new RoundedBoxGeometry(x, y * 0.5, z, 1, 0.008), paint(colours.pico as string, 0.7)));
    const chip = shaped(new RoundedBoxGeometry(0.075, y * 0.4, 0.075, 1, 0.004), paint("#15181f", 0.4));
    chip.position.set(0, y * 0.42, 0);
    const shield = shaped(new RoundedBoxGeometry(0.11, y * 0.45, 0.13, 1, 0.006), paint("#c9d3e0", 0.3, 0.7));
    shield.position.set(x * 0.27, y * 0.45, 0);
    const plug = shaped(new RoundedBoxGeometry(0.055, y * 0.6, 0.08, 1, 0.006), paint("#e6ebf2", 0.3, 0.8));
    plug.position.set(-x * 0.47, y * 0.45, 0);
    group.add(chip, shield, plug);
  } else {
    group.add(shaped(new RoundedBoxGeometry(x, y, z, 2, Math.min(0.03, least * 0.28)), paint(colours[part.kind] ?? "#b8afa2", part.kind === "foot" ? 0.95 : 0.6)));
  }
  return { mesh: group, free };
}

function motorOf(joint: Joint, carrier: Part): Made {
  const free: (() => void)[] = [];
  const geometry = <G extends BufferGeometry>(made: G): G => (free.push(() => made.dispose()), made);
  const blue = new MeshStandardMaterial({ color: servoBlue, roughness: 0.45 });
  const cream = new MeshStandardMaterial({ color: horn, roughness: 0.5 });
  free.push(() => blue.dispose(), () => cream.dispose());
  const group = new Group();
  const k = index(joint.axis);
  const toward = Math.sign(axleOf(joint.axis).reduce((sum, one, at) => sum + one * ((carrier.at[at] as number) - (joint.at[at] as number)), 0)) || -1;
  const small = Math.min(...carrier.size) < 10 || carrier.kind === "beam";
  const box = joint.motor === "tt" ? [0.7, 0.22, 0.19] : small && carrier.kind === "beam" ? [0.13, 0.13, 0.13] : [0.23, 0.12, 0.225];
  const body = new Mesh(geometry(new RoundedBoxGeometry(box[0], box[1], box[2], 1, 0.012)), blue);
  const disc = new Mesh(geometry(new CylinderGeometry(0.05, 0.05, 0.035, 24)), cream);
  if (joint.axis === "z") disc.rotation.x = Math.PI / 2;
  if (k === 0) disc.rotation.z = Math.PI / 2;
  const shift = (much: number): [number, number, number] => [k === 0 ? much : 0, k === 1 ? much : 0, k === 2 ? much : 0];
  if (carrier.kind !== "beam") {
    if (joint.axis === "y") body.rotation.x = Math.PI / 2;
    body.position.set(...shift(toward * 0.12));
    group.add(body);
  }
  disc.position.set(...shift(carrier.kind === "beam" ? -toward * 0.065 : toward * -0.015));
  group.add(disc);
  if (carrier.kind === "beam") {
    const other = new Mesh(disc.geometry, cream);
    other.rotation.x = disc.rotation.x;
    other.rotation.z = disc.rotation.z;
    other.position.set(...shift(toward * 0.065));
    group.add(other);
  }
  group.traverse((one) => (one.castShadow = true));
  const at = joint.at.map((one, axis) => (one - (carrier.at[axis] as number)) / perUnit) as [number, number, number];
  const holder = new Group();
  holder.position.set(...at);
  holder.rotation.y = yawOf(joint.axis);
  holder.add(group);
  return { mesh: holder, free };
}

export function modelOf(robot: Robot, ghost: boolean, load = 0): Model {
  const group = new Group();
  const free: (() => void)[] = [];
  const parts = robot.parts.map((part) => {
    const made = partOf(part, ghost);
    free.push(...made.free);
    const holder = new Group();
    holder.add(made.mesh);
    if (!ghost) {
      for (const joint of robot.joints) {
        if (joint.a !== part.id || joint.motor === null) continue;
        const motor = motorOf(joint, part);
        free.push(...motor.free);
        holder.add(motor.mesh);
      }
    }
    group.add(holder);
    return holder;
  });
  const blobs = new Group();
  const flatPlane = new PlaneGeometry(1, 1);
  free.push(() => flatPlane.dispose());
  const spots = ghost
    ? []
    : robot.parts.map((part) => {
        const paint = new ShaderMaterial({ uniforms: { strong: { value: 0 } }, vertexShader: blobVertex, fragmentShader: blobFragment, transparent: true, depthWrite: false });
        free.push(() => paint.dispose());
        const mesh = new Mesh(flatPlane, paint);
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = -1;
        mesh.scale.set((part.size[0] / perUnit) * 1.5 + 0.12, (part.size[2] / perUnit) * 1.5 + 0.12, 1);
        blobs.add(mesh);
        return { mesh, paint };
      });
  blobs.visible = false;
  group.add(blobs);
  if (load > 0 && !ghost && parts[0] !== undefined) {
    const steel = new MeshStandardMaterial({ color: "#8a97a5", roughness: 0.35, metalness: 0.6 });
    const shape = new CylinderGeometry(0.16, 0.16, 0.12, 28);
    free.push(() => steel.dispose(), () => shape.dispose());
    const high = Math.max(...robot.parts.map((part) => part.at[1] + part.size[1] / 2));
    const weight = new Mesh(shape, steel);
    weight.castShadow = true;
    weight.position.set(0, (high - (robot.parts[0] as Part).at[1]) / perUnit + 0.06, 0);
    (parts[0] as Group).add(weight);
  }
  return {
    group,
    pose(frame, shift) {
      parts.forEach((holder, at) => {
        const o = at * 7;
        holder.position.set((frame[o] as number) / 10 / perUnit, (frame[o + 1] as number) / 10 / perUnit, (frame[o + 2] as number) / 10 / perUnit + shift);
        holder.quaternion.set((frame[o + 3] as number) / 10000, (frame[o + 4] as number) / 10000, (frame[o + 5] as number) / 10000, (frame[o + 6] as number) / 10000);
        const spot = spots[at];
        if (spot === undefined || !blobs.visible) return;
        spot.mesh.position.set(holder.position.x - 0.05 * holder.position.y, 0.003 + at * 0.0001, holder.position.z - 0.08 * holder.position.y);
        (spot.paint.uniforms.strong as { value: number }).value = 0.55 / (1 + holder.position.y * 2.2);
      });
    },
    blobs: (on) => void (blobs.visible = on),
    free: () => free.forEach((one) => one()),
  };
}

export function createStageScene(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor("#000000", 0);
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(seen, 16 / 9, 0.05, 80);
  scene.add(new HemisphereLight("#dfeaff", "#2a2440", 1.25));
  const sun = new SpotLight("#fff1dc", 520, 40, 0.5, 0.9, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0006;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 24;
  const rim = new SpotLight("#7fb4ff", 190, 40, 0.6, 1, 2);
  scene.add(sun, sun.target, rim, rim.target);
  const uniforms = { middle: { value: [0, 0] as number[] }, reach: { value: 24 } };
  const grid = new Mesh(new PlaneGeometry(90, 90), new ShaderMaterial({ uniforms, vertexShader: floorVertex, fragmentShader: floorFragment, transparent: true, depthWrite: false }));
  grid.rotation.x = -Math.PI / 2;
  grid.renderOrder = -2;
  const shade = new Mesh(new PlaneGeometry(26, 26), new ShadowMaterial({ transparent: true, opacity: 0.5 }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.002;
  shade.receiveShadow = true;
  shade.renderOrder = -1;
  scene.add(grid, shade);
  const blocks = new Group();
  const marks = new Group();
  scene.add(blocks, marks);
  const spare: (() => void)[] = [];
  let wide = 1280;
  let tall = 720;
  let scale = 1;
  let detail: Detail = 3;
  const point = new Vector3();
  let house: House | null = null;

  const resize = (): void => {
    renderer.setPixelRatio(Math.min(2, scale) * (shares[detail] as number));
    renderer.setSize(wide, tall, false);
    camera.aspect = wide / tall;
    camera.setViewOffset(wide, tall, wide * (0.5 - middleX), tall * (0.5 - middleY), wide, tall);
    camera.updateProjectionMatrix();
    renderer.shadowMap.enabled = detail >= 2;
    shade.visible = detail >= 2 && house === null;
  };
  resize();

  const models: Model[] = [];

  return {
    scene,
    add(model: Model) {
      models.push(model);
      model.blobs(detail < 2);
      scene.add(model.group);
    },
    drop(model: Model) {
      if (models.includes(model)) models.splice(models.indexOf(model), 1);
      scene.remove(model.group);
      model.free();
    },
    size(nextWide: number, nextTall: number, nextScale: number) {
      if (nextWide === wide && nextTall === tall && nextScale === scale) return;
      wide = nextWide;
      tall = nextTall;
      scale = nextScale;
      resize();
    },
    detail(next: Detail) {
      if (next === detail) return;
      detail = next;
      for (const model of models) model.blobs(detail < 2);
      house?.blobs(detail < 2);
      resize();
    },
    house(next: House | null) {
      if (house !== null) {
        scene.remove(house.group);
        house.free();
      }
      house = next;
      grid.visible = shade.visible = next === null;
      shade.visible &&= detail >= 2;
      sun.intensity = next === null ? 520 : 1150;
      if (next !== null) scene.add(next.group);
      next?.blobs(detail < 2);
    },
    blocks(list: readonly Block[], target: readonly [number, number] | null) {
      for (const one of spare.splice(0)) one();
      for (const group of [blocks, marks]) while (group.children.length > 0) group.remove(group.children[0] as Object3D);
      list.forEach((block, at) => {
        const deep = Math.min(block.size[2], 700);
        const shape = new RoundedBoxGeometry(block.size[0] / perUnit, block.size[1] / perUnit, deep / perUnit, 1, 0.01);
        const paint = new MeshStandardMaterial({ color: at % 2 === 0 ? "#3a4358" : "#465069", roughness: 0.9 });
        spare.push(() => shape.dispose(), () => paint.dispose());
        const mesh = new Mesh(shape, paint);
        mesh.position.set(block.at[0] / perUnit, block.at[1] / perUnit, block.at[2] / perUnit);
        mesh.receiveShadow = true;
        blocks.add(mesh);
      });
      if (target !== null) {
        const ring = new TorusGeometry(0.42, 0.035, 10, 48);
        const paint = new MeshBasicMaterial({ color: tone });
        spare.push(() => ring.dispose(), () => paint.dispose());
        const mesh = new Mesh(ring, paint);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(target[0] / perUnit, 0.03, target[1] / perUnit);
        blocks.add(mesh);
      }
    },
    flags(list: readonly { x: number; strong: number }[]) {
      while (marks.children.length > 0) {
        const gone = marks.children[0] as Mesh;
        marks.remove(gone);
        gone.geometry.dispose();
        (gone.material as Material).dispose();
      }
      for (const flag of list) {
        const line = new Mesh(new PlaneGeometry(0.04, 2.5), new MeshBasicMaterial({ color: tone, transparent: true, opacity: flag.strong, depthWrite: false }));
        line.rotation.x = -Math.PI / 2;
        line.position.set(flag.x / perUnit, 0.004, 0);
        marks.add(line);
      }
    },
    look(at: Look) {
      const flat = Math.cos(at.pitch) * at.far;
      camera.position.set(at.x + flat * Math.sin(at.yaw), at.y + Math.sin(at.pitch) * at.far, at.z + flat * Math.cos(at.yaw));
      camera.lookAt(point.set(at.x, at.y, at.z));
      if (house === null) sun.position.set(at.x + 3.2, 11, at.z + 4.2);
      else sun.position.set(at.x + 4.5, 17, at.z + 5);
      sun.target.position.set(at.x, 0, at.z);
      rim.position.set(at.x - 6, 5, at.z - 7);
      rim.target.position.set(at.x, 0.3, at.z);
      uniforms.middle.value = [at.x, at.z];
      uniforms.reach.value = Math.max(9, at.far * 2.1);
      shade.position.x = at.x;
      shade.position.z = at.z;
    },
    where(x: number, y: number, z: number): Label | null {
      point.set(x, y, z).project(camera);
      return point.z > 1 || Math.abs(point.x) > 1.4 || Math.abs(point.y) > 1.4 ? null : { x: ((point.x + 1) / 2) * wide, y: ((1 - point.y) / 2) * tall };
    },
    draw: () => renderer.render(scene, camera),
    end() {
      house?.free();
      for (const one of spare.splice(0)) one();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export type StageScene = ReturnType<typeof createStageScene>;
