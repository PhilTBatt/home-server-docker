import { ACESFilmicToneMapping, CircleGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, TorusGeometry, Vector3, WebGLRenderer, type BufferGeometry, type Object3D } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { behind, type DroneLook } from "../../drone-pretend.js";
import type { Light } from "../drive-pretend/light.js";
import { createRoom3d } from "../drive-pretend/room3d.js";

export type DroneView = { draw(look: DroneLook, eyes: boolean, ms: number): void; free(): void };

const floor = 0.007;
const restEveryMs = 12;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const blobVertex = `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const blobFragment = `precision mediump float; uniform float dark; varying vec2 at; void main() { float d = clamp(1.0 - dot(at, at), 0.0, 1.0); gl_FragColor = vec4(0.02, 0.01, 0.0, d * d * dark); }`;

function createDrone3d() {
  const freed: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(one: T): T => {
    freed.push(one);
    return one;
  };
  const paint = (color: string, roughness = 0.5, metalness = 0): MeshStandardMaterial => keep(new MeshStandardMaterial({ color, roughness, metalness }));
  const part = (geometry: BufferGeometry, material: MeshStandardMaterial | MeshBasicMaterial, x: number, y: number, z: number, into: Object3D): Mesh => {
    const mesh = new Mesh(keep(geometry), material);
    mesh.position.set(x, y, z);
    into.add(mesh);
    return mesh;
  };
  const shell = paint("#f7efe0");
  const guard = paint("#ff7f5e", 0.45);
  const dark = paint("#23272f", 0.6);
  const glass = paint("#0b1420", 0.12, 0.3);
  const light = keep(new MeshBasicMaterial({ color: "#5ee3b0" }));
  const blur = keep(new MeshBasicMaterial({ color: "#dfe8f2", transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false }));

  const group = new Group();
  const body = new Group();
  body.rotation.order = "YXZ";
  group.add(body);
  part(new RoundedBoxGeometry(0.052, 0.03, 0.096, 4, 0.011), shell, 0, 0.024, 0, body);
  part(new RoundedBoxGeometry(0.036, 0.008, 0.05, 3, 0.003), dark, 0, 0.0395, 0.008, body);
  part(new RoundedBoxGeometry(0.03, 0.018, 0.01, 3, 0.004), dark, 0, 0.024, -0.047, body);
  part(new CylinderGeometry(0.0062, 0.0062, 0.004, 24), glass, 0.003, 0.024, -0.053, body).rotation.x = Math.PI / 2;
  part(new CircleGeometry(0.0026, 16), light, -0.0095, 0.024, -0.0525, body).rotation.y = Math.PI;
  const rotors: { spin: Group; way: number; disc: Mesh; blades: Mesh[] }[] = [];
  for (const [x, z, way] of [[-0.049, -0.049, 1], [0.049, -0.049, -1], [-0.049, 0.049, -1], [0.049, 0.049, 1]] as const) {
    const arm = part(new RoundedBoxGeometry(0.056, 0.008, 0.011, 2, 0.003), shell, x * 0.52, 0.024, z * 0.52, body);
    arm.rotation.y = Math.atan2(-z, x);
    part(new CylinderGeometry(0.0055, 0.0055, 0.022, 18), dark, x, 0.026, z, body);
    part(new CylinderGeometry(0.0035, 0.0045, 0.014, 12), dark, x, 0.008, z, body);
    part(new TorusGeometry(0.04, 0.0022, 8, 40), guard, x, 0.033, z, body).rotation.x = Math.PI / 2;
    for (const turn of [0, Math.PI / 2]) {
      const spoke = part(new RoundedBoxGeometry(0.08, 0.0022, 0.0026, 1, 0.0008), guard, x, 0.0305, z, body);
      spoke.rotation.y = turn + Math.PI / 4;
    }
    const spin = new Group();
    spin.position.set(x, 0.0385, z);
    body.add(spin);
    const blades = [0.019, -0.019].map((at) => {
      const blade = part(new RoundedBoxGeometry(0.034, 0.0014, 0.008, 1, 0.0006), dark, at, 0, 0, spin);
      blade.rotation.x = Math.sign(at) * 0.28;
      return blade;
    });
    const disc = part(new CircleGeometry(0.036, 32), blur, 0, 0.0004, 0, spin);
    disc.rotation.x = -Math.PI / 2;
    rotors.push({ spin, way, disc, blades });
  }

  const shade = { dark: { value: 0.6 } };
  const shadow = new Mesh(keep(new PlaneGeometry(1, 1)), keep(new ShaderMaterial({ uniforms: shade, vertexShader: blobVertex, fragmentShader: blobFragment, transparent: true, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2;
  const sky = new HemisphereLight("#dfeaff", "#a7734a", 1);
  const lamp = new DirectionalLight("#fff0d6", 1);
  lamp.position.set(0.4, 1.4, -1.5);
  group.add(shadow, sky, lamp, lamp.target);
  let pace = 0;

  return {
    group,
    body,
    pose(look: DroneLook, ms: number, room: Light): void {
      const [x, y, z] = [look.x / 1000, look.z / 1000 + floor, -look.y / 1000];
      const over = look.phase === "knocked" ? 1 : 0;
      group.position.set(x, 0, z);
      body.position.y = y + over * 0.046;
      body.rotation.set(-radians(look.lean.fore), -radians(look.turn), -radians(look.lean.side));
      const flying = look.phase === "rising" || look.phase === "flying" || look.phase === "landing";
      pace += ((flying ? 1 : 0) - pace) * Math.min(1, ms / 160);
      const fast = pace > 0.35;
      for (const { spin, way, disc, blades } of rotors) {
        spin.rotation.y += way * pace * ms * (fast ? 0.021 : 0.05);
        disc.visible = fast;
        for (const blade of blades) blade.visible = !fast;
      }
      const above = look.above / 1000;
      shadow.position.y = y - above + 0.005;
      const wide = 0.24 + above * 0.16;
      shadow.scale.set(wide, wide, 1);
      shade.dark.value = 0.62 / (1 + above * 1.1);
      const high = Math.max(0.1, y);
      const [r, g, b] = room.at(x, high, z, 0, 1, 0, 4);
      const sun = room.sunAt(x, high, z);
      sky.intensity = Math.max(0.35, ((r + g + b) / 3 - sun * 2.6) * 2.7);
      lamp.intensity = sun * 8 + sky.intensity * 0.42;
    },
    free(): void {
      for (const one of freed) one.dispose();
    },
  };
}

export async function createDroneView(canvas: HTMLCanvasElement): Promise<DroneView> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.setClearColor("#05070b");
  let restedAt = performance.now();
  const room = await createRoom3d(Math.min(8, renderer.capabilities.getMaxAnisotropy()), () => {
    if (performance.now() - restedAt < restEveryMs) return null;
    return new Promise<void>((done) => setTimeout(done, 0)).then(() => {
      restedAt = performance.now();
    });
  });
  const drone = createDrone3d();
  const world = new Scene();
  world.add(room.group, drone.group);
  const camera = new PerspectiveCamera(60, 1, 0.008, 12);
  camera.rotation.order = "YXZ";
  const aim = new Vector3();
  const spot = new Vector3();
  let turn: number | null = null;
  let shown = "";

  const fit = (): void => {
    const [wide, high, dense] = [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), Math.min(2, window.devicePixelRatio || 1)];
    const key = `${wide} ${high} ${dense}`;
    if (key === shown) return;
    shown = key;
    renderer.setPixelRatio(dense);
    renderer.setSize(wide, high, false);
    camera.aspect = wide / high;
    camera.fov = camera.aspect >= 1 ? 58 : Math.min(84, (Math.atan(Math.tan(radians(25)) / camera.aspect) * 360) / Math.PI);
    camera.updateProjectionMatrix();
  };

  return {
    draw(look, eyes, ms) {
      fit();
      drone.pose(look, ms, room.light);
      drone.body.visible = !eyes;
      const [x, y, z] = [look.x / 1000, look.z / 1000 + floor, -look.y / 1000];
      if (eyes) {
        const way = radians(look.turn);
        camera.position.set(x + Math.sin(way) * 0.055, y + 0.024, z - Math.cos(way) * 0.055);
        camera.rotation.set(-radians(look.lean.fore + 8), -way, -radians(look.lean.side));
        turn = null;
      } else {
        const first = turn === null;
        turn = turn === null ? look.turn : turn + (look.turn - turn) * (1 - Math.exp(-ms / 260));
        const at = behind(look, turn);
        spot.set(at.x / 1000, at.z / 1000, -at.y / 1000);
        aim.set(x, y + 0.03, z);
        if (first) camera.position.copy(spot);
        else camera.position.lerp(spot, 1 - Math.exp(-ms / 120));
        camera.lookAt(aim);
      }
      renderer.render(world, camera);
    },
    free() {
      room.free();
      drone.free();
      renderer.dispose();
    },
  };
}
