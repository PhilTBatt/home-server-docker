import { CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, type BufferGeometry, type Object3D } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Wheels } from "../../drive-shared.js";
import { flatOut } from "../../drive-pretend-body.js";
import type { Light } from "./light.js";

export type Pose = { x: number; y: number; turn: number; nod: number; tipped: boolean; wheels: Wheels; shares: readonly number[]; ear: number };
export type Robot3d = { group: Group; pose(at: Pose, ms: number, light: Light): void; free(): void };

export const wheelRound = 0.03;
export const eyeAt = Object.freeze({ up: 0.128, ahead: 0.036 });
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const blobVertex = `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const blobFragment = `precision mediump float; varying vec2 at; void main() { float d = clamp(1.0 - dot(at, at), 0.0, 1.0); gl_FragColor = vec4(0.02, 0.01, 0.0, d * d * 0.62); }`;

export function createRobot3d(): Robot3d {
  const freed: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(one: T): T => {
    freed.push(one);
    return one;
  };
  const paint = (color: string, roughness = 0.6, metalness = 0): MeshStandardMaterial => keep(new MeshStandardMaterial({ color, roughness, metalness }));
  const part = (geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z: number, into: Object3D): Mesh => {
    const mesh = new Mesh(keep(geometry), material);
    mesh.position.set(x, y, z);
    into.add(mesh);
    return mesh;
  };
  const block = (w: number, h: number, d: number, round: number): BufferGeometry => new RoundedBoxGeometry(w, h, d, 3, round);
  const tub = paint("#ff7f5e", 0.55);
  const lid = paint("#f7efe0", 0.5);
  const tyre = paint("#23272f", 0.9);
  const hub = paint("#ffc857", 0.5);
  const black = paint("#14181f", 0.3);
  const silver = paint("#c8d0d8", 0.3, 0.6);
  const board = paint("#2f8f6a", 0.6);
  const blue = paint("#3f77d8", 0.45);

  const group = new Group();
  const body = new Group();
  body.rotation.order = "YXZ";
  const shadow = new Mesh(keep(new PlaneGeometry(1, 1)), keep(new ShaderMaterial({ uniforms: {}, vertexShader: blobVertex, fragmentShader: blobFragment, transparent: true, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.011;
  shadow.scale.set(0.3, 0.32, 1);
  group.add(shadow, body);

  part(block(0.126, 0.05, 0.168, 0.016), tub, 0, 0.046, 0, body);
  part(block(0.136, 0.011, 0.178, 0.005), lid, 0, 0.0755, 0, body);
  const phone = new Group();
  phone.position.set(0, 0.081, -0.022);
  phone.rotation.x = radians(5);
  part(block(0.15, 0.073, 0.0095, 0.0045), black, 0, 0.0375, 0, phone);
  part(block(0.144, 0.066, 0.002, 0.0009), paint("#0b2a3c", 0.15), 0, 0.0375, 0.0046, phone);
  part(block(0.036, 0.02, 0.004, 0.0018), paint("#2d343e", 0.4), 0, 0.05, -0.0056, phone);
  for (const x of [-0.009, 0.009]) part(new CylinderGeometry(0.0062, 0.0062, 0.003, 20), silver, x, 0.05, -0.0082, phone).rotation.x = Math.PI / 2;
  for (const x of [-0.05, 0.05]) part(block(0.012, 0.03, 0.022, 0.003), hub, x, 0.012, 0, phone);
  body.add(phone);
  part(block(0.022, 0.006, 0.052, 0.002), board, -0.036, 0.084, 0.046, body);
  part(block(0.01, 0.004, 0.012, 0.001), silver, -0.036, 0.0885, 0.03, body);
  part(block(0.05, 0.018, 0.06, 0.004), paint("#2b3040", 0.7), 0.026, 0.089, 0.046, body);
  part(block(0.024, 0.026, 0.014, 0.002), blue, 0, 0.055, -0.088, body);

  const ears = new Group();
  ears.position.set(0, 0.076, -0.09);
  part(block(0.046, 0.021, 0.003, 0.001), paint("#2d63b8", 0.5), 0, 0, 0, ears);
  for (const x of [-0.0125, 0.0125]) {
    part(new CylinderGeometry(0.008, 0.008, 0.013, 22), silver, x, 0, -0.007, ears).rotation.x = Math.PI / 2;
    part(new CylinderGeometry(0.0062, 0.0062, 0.0136, 18), black, x, 0, -0.0071, ears).rotation.x = Math.PI / 2;
  }
  body.add(ears);

  const wheelAt = (angle: number, out: number, omni: boolean): Group => {
    const turned = new Group();
    turned.rotation.y = -radians(angle);
    const holder = new Group();
    holder.position.set(0, wheelRound, -out);
    turned.add(holder);
    const wheel = new Group();
    holder.add(wheel);
    const lie = (mesh: Mesh): void => {
      mesh.rotation.x = Math.PI / 2;
    };
    lie(part(new CylinderGeometry(wheelRound * (omni ? 0.86 : 1), wheelRound * (omni ? 0.86 : 1), 0.017, 32), omni ? hub : tyre, 0, 0, 0, wheel));
    lie(part(new CylinderGeometry(wheelRound * 0.62, wheelRound * 0.62, 0.0185, 24), omni ? tyre : hub, 0, 0, 0, wheel));
    if (omni) {
      for (let i = 0; i < 8; i += 1) {
        const spin = new Group();
        spin.rotation.z = (i / 8) * Math.PI * 2;
        part(new CylinderGeometry(0.0052, 0.0052, 0.016, 10), tyre, 0, wheelRound - 0.005, 0, spin).rotation.z = Math.PI / 2;
        wheel.add(spin);
      }
    } else {
      for (let i = 0; i < 3; i += 1) part(block(wheelRound * 1.1, 0.004, 0.02, 0.0015), tyre, 0, 0, 0, wheel).rotation.z = (i * Math.PI) / 3;
    }
    return turned;
  };
  const sets: Record<Wheels, { group: Group; rolls: Object3D[]; ways: number[] }> = {
    two: { group: new Group(), rolls: [], ways: [1, -1] },
    three: { group: new Group(), rolls: [], ways: [-1, -1, -1] },
  };
  for (const [kind, angles, out] of [["two", [-90, 90], 0.074], ["three", [-60, 60, 180], 0.082]] as const) {
    for (const angle of angles) {
      const made = wheelAt(angle, out, kind === "three");
      sets[kind].group.add(made);
      sets[kind].rolls.push((made.children[0] as Object3D).children[0] as Object3D);
    }
    body.add(sets[kind].group);
  }
  part(new CylinderGeometry(0.008, 0.013, 0.02, 16), lid, 0, 0.011, 0.066, sets.two.group);

  const sky = new HemisphereLight("#dfeaff", "#a7734a", 1);
  const lamp = new DirectionalLight("#fff0d6", 1);
  lamp.position.set(0.4, 1.4, -1.5);
  group.add(sky);
  group.add(lamp);
  group.add(lamp.target);

  return {
    group,
    pose(at, ms, light) {
      const [x, z] = [at.x / 1000, -at.y / 1000];
      group.position.set(x, 0.007, z);
      const [r, g, b] = light.at(x, 0.1, z, 0, 1, 0, 4);
      const sun = light.sunAt(x, 0.1, z);
      sky.intensity = ((r + g + b) / 3 - sun * 2.6) * 2.7;
      lamp.intensity = sun * 8 + sky.intensity * 0.42;
      body.rotation.y = -radians(at.turn);
      body.rotation.x = radians(-at.nod * 0.6);
      body.rotation.z = at.tipped ? radians(-88) : 0;
      body.position.y = at.tipped ? 0.077 : 0;
      ears.rotation.y = -radians(at.ear);
      for (const kind of ["two", "three"] as const) {
        const set = sets[kind];
        set.group.visible = at.wheels === kind;
        if (at.wheels !== kind) continue;
        set.rolls.forEach((roll, i) => {
          roll.rotation.z += (set.ways[i] ?? 1) * (at.shares[i] ?? 0) * (flatOut / 1000 / wheelRound) * (ms / 1000);
        });
      }
    },
    free() {
      for (const one of freed) one.dispose();
    },
  };
}
