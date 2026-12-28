import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Material } from "three";
import { boardDepth, boardTop, boardWidth, sceneOf, tubeMesh, type Solid, type Vec } from "../circuits/board3d.js";
import { atlasSizes, decalMesh, paintBoard, paintRegion } from "../circuits/board3d-view.js";
import type { Circuit } from "../circuits/model.js";
import { eye, fov, type Cam, type Screen } from "../forge/camera.js";
import type { Drawn } from "../forge/engine.js";
import type { V3 } from "../forge/pose.js";
import { caseRules, type OnFace } from "./case.js";
import type { PartId } from "./format.js";
import { cornersOf, framed, type Looking } from "./frame.js";
import { curve, flattened, headerTall, leadsOf, pulled, ribbonAt, wiresTall, type Made } from "./made.js";
import { boardThick } from "./shapes.js";

export type Tapped = PartId | "board" | "pico" | "case";
export type Shown = { made: Made; base: Drawn; lid: Drawn };
export type RendererLike = Pick<WebGLRenderer, "setPixelRatio" | "setClearColor" | "setSize" | "render" | "dispose" | "forceContextLoss">;
export type GadgetView = ReturnType<typeof createGadgetView>;

export const keypadKeys = "123A456B789C*0#D";
const caseColour = "#66748a";
const lidColour = "#e6e9ee";
const wireRound = 1.3;

function canvasOf(width: number, height: number, paint: (pen: CanvasRenderingContext2D, width: number, height: number) => void): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const pen = canvas.getContext("2d");
  if (pen === null) return null;
  paint(pen, canvas.width, canvas.height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const rounded = (pen: CanvasRenderingContext2D, x: number, y: number, wide: number, tall: number, round: number): void => {
  pen.beginPath();
  pen.roundRect(x, y, wide, tall, round);
};

function paintKeypad(pen: CanvasRenderingContext2D, wide: number, tall: number): void {
  pen.fillStyle = "#15181d";
  pen.fillRect(0, 0, wide, tall);
  const across = wide * 0.215;
  const down = tall * 0.2;
  const [kw, kh] = [wide * 0.17, tall * 0.155];
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  [...keypadKeys].forEach((key, at) => {
    const x = wide / 2 + ((at % 4) - 1.5) * across;
    const y = tall / 2 + (Math.floor(at / 4) - 1.5) * down;
    pen.fillStyle = /\d/.test(key) ? "#2f6cb3" : "#b3394a";
    rounded(pen, x - kw / 2, y - kh / 2, kw, kh, kw * 0.16);
    pen.fill();
    const shine = pen.createLinearGradient(0, y - kh / 2, 0, y + kh / 2);
    shine.addColorStop(0, "rgba(255,255,255,0.28)");
    shine.addColorStop(0.35, "rgba(255,255,255,0.02)");
    shine.addColorStop(1, "rgba(0,0,0,0.2)");
    pen.fillStyle = shine;
    pen.fill();
    pen.strokeStyle = "rgba(255,255,255,0.75)";
    pen.lineWidth = Math.max(1, wide * 0.006);
    pen.stroke();
    pen.fillStyle = "#ffffff";
    pen.font = `700 ${Math.round(kh * 0.56)}px system-ui, sans-serif`;
    pen.fillText(key, x, y + kh * 0.03);
  });
}

function paintGlass(pen: CanvasRenderingContext2D, wide: number, tall: number): void {
  pen.fillStyle = "#05070b";
  pen.fillRect(0, 0, wide, tall);
  pen.fillStyle = "#bfeaff";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = `700 ${Math.round(tall * 0.36)}px ui-monospace, monospace`;
  pen.fillText("Hello", wide / 2, tall * 0.52);
}

export function shadesOf(positions: ArrayLike<number>, shell: Pick<Made["shell"], "outside" | "inside">): number[] {
  const [wide, deep] = [shell.outside[0] / 2 - caseRules.wall + 0.05, shell.outside[1] / 2 - caseRules.wall + 0.05];
  const shades: number[] = [];
  for (let at = 0; at < positions.length; at += 3) {
    const [x, y, z] = [positions[at] as number, positions[at + 1] as number, positions[at + 2] as number];
    const inside = Math.abs(x) <= wide && Math.abs(y) <= deep && z > caseRules.floor - 0.1;
    const shade = inside ? 0.3 + 0.5 * Math.max(0, z / shell.inside.top) : 1;
    shades.push(shade, shade, shade);
  }
  return shades;
}

export function createGadgetView(canvas: HTMLCanvasElement, make: (canvas: HTMLCanvasElement) => RendererLike = (target) => new WebGLRenderer({ canvas: target, antialias: true, alpha: true, powerPreference: "low-power" })) {
  let made: RendererLike | null;
  try {
    made = make(canvas);
  } catch {
    made = null;
  }
  if (made === null) return null;
  const renderer = made;
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  scene.add(new HemisphereLight("#eef3ff", "#4a4f5c", 1.5));
  const sun = new DirectionalLight("#fff6e8", 1.9);
  sun.position.set(-160, -120, 260);
  const fill = new DirectionalLight("#cfe0ff", 0.7);
  fill.position.set(200, -80, 90);
  scene.add(sun, fill);
  const camera = new PerspectiveCamera(fov, 1, 2, 6000);
  camera.up.set(0, 0, 1);
  const ray = new Raycaster();

  let bin: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(one: T): T => {
    bin.push(one);
    return one;
  };
  let whole: Group | null = null;
  let boardGroup = new Group();
  let lidGroup = new Group();
  let ribbon: Object3D | null = null;
  let header: Object3D | null = null;
  let leads: { geometry: BufferGeometry; mesh: Mesh } | null = null;
  let shown: Shown | null = null;
  let glowing = new Map<string, (MeshPhongMaterial | MeshLambertMaterial)[]>();
  let chosen: Tapped | null = null;
  let screen: Screen = { width: 1, height: 1 };
  let open = 0;
  let looking: Looking | null = null;
  let waiting: number | null = null;
  let gone = false;

  const soon = (): void => {
    if (waiting !== null || gone) return;
    waiting = window.requestAnimationFrame(() => {
      waiting = null;
      if (!gone) renderer.render(scene, camera);
    });
  };
  const glow = (): void => {
    for (const [id, materials] of glowing) for (const one of materials) (one as MeshPhongMaterial).emissive.set(id === chosen ? "#1d5f7c" : "#000000");
  };
  const matt = (id: Tapped, colour: string, shine = 24, specular = "#242424"): MeshPhongMaterial => {
    const material = own(new MeshPhongMaterial({ color: colour, shininess: shine, specular }));
    glowing.set(id, [...(glowing.get(id) ?? []), material]);
    return material;
  };
  const put = (to: Object3D, id: Tapped, geometry: BufferGeometry, material: Material, at: V3): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.userData.part = id;
    to.add(mesh);
    return mesh;
  };
  const box = (to: Object3D, id: Tapped, size: V3, at: V3, material: Material): Mesh => put(to, id, own(new BoxGeometry(size[0], size[1], size[2])), material, [at[0], at[1], at[2] + size[2] / 2]);
  const post = (to: Object3D, id: Tapped, r: number, tall: number, at: V3, material: Material): Mesh => {
    const mesh = put(to, id, own(new CylinderGeometry(r, r, tall, 40)), material, [at[0], at[1], at[2] + tall / 2]);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  };
  const picture = (to: Object3D, id: Tapped, size: [number, number], at: V3, texture: CanvasTexture | null, plain: string, lit = false): void => {
    if (texture !== null) own(texture);
    const material = own(lit ? new MeshBasicMaterial({ color: texture === null ? plain : "#ffffff" }) : new MeshPhongMaterial({ color: texture === null ? plain : "#ffffff", shininess: 60, specular: "#2c2c2c" }));
    material.map = texture;
    if (!lit) glowing.set(id, [...(glowing.get(id) ?? []), material as MeshPhongMaterial]);
    put(to, id, own(new PlaneGeometry(size[0], size[1])), material, at);
  };
  const printed = (to: Object3D, drawn: Drawn, colour: string, at: V3, hollow: Made["shell"] | null = null): void => {
    const geometry = own(new BufferGeometry());
    geometry.setAttribute("position", new BufferAttribute(drawn.positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(drawn.normals, 3));
    geometry.setIndex(new BufferAttribute(drawn.indices, 1));
    const material = matt("case", colour, 14, "#1a1a1a");
    if (hollow !== null) {
      geometry.setAttribute("color", new Float32BufferAttribute(shadesOf(drawn.positions, hollow), 3));
      material.vertexColors = true;
    }
    put(to, "case", geometry, material, at).frustumCulled = false;
  };

  const seatOn = (one: OnFace, top: number): void => {
    const { id, body, at } = one;
    const [wide, deep, thick] = body.size;
    if (id === "keypad") {
      const face = top + caseRules.lid;
      box(lidGroup, id, [wide, deep, thick], [at[0], at[1], face], matt(id, "#15181d"));
      picture(lidGroup, id, [wide, deep], [at[0], at[1], face + thick + 0.05], canvasOf(1024, (1024 * deep) / wide, paintKeypad), "#23262b");
      const y = at[1] - deep / 2 - (body.tail?.thick ?? 3) / 2 - 0.5;
      const strip = own(new BoxGeometry(body.tail?.wide ?? 20, 0.5, 1));
      ribbon = put(lidGroup, id, strip, matt(id, "#9aa1ab"), [at[0], y, top]);
      header = box(lidGroup, id, [22, 2.6, headerTall], [at[0], y, 0], matt(id, "#16181c"));
      return;
    }
    const back = top - thick;
    if (id === "oled") {
      const opening = body.opening?.shape === "window" ? body.opening : { size: [22, 11] as [number, number], at: [0, 0] as [number, number] };
      box(lidGroup, id, [wide, deep, boardThick], [at[0], at[1], back], matt(id, "#1c4f9c"));
      box(lidGroup, id, [Math.min(wide, opening.size[0] + 3), Math.min(deep, opening.size[1] + 4), Math.max(0.4, thick - boardThick - 0.05)], [at[0] + opening.at[0], at[1] + opening.at[1], back + boardThick], matt(id, "#07090d", 120, "#666666"));
      picture(lidGroup, id, [opening.size[0], opening.size[1]], [at[0] + opening.at[0], at[1] + opening.at[1], top + 0.02], canvasOf(512, (512 * opening.size[1]) / opening.size[0], paintGlass), "#05070b", true);
    } else if (id === "dial" || id === "dialtwo") {
      const [x, y] = [at[0] + (body.opening?.at[0] ?? 0), at[1] + (body.opening?.at[1] ?? 0)];
      const thread = body.opening?.shape === "round" ? body.opening.d / 2 - 0.4 : 3.5;
      box(lidGroup, id, [wide, deep, boardThick], [at[0], at[1], back], matt(id, "#6a2f8f"));
      box(lidGroup, id, [13.5, 13.5, thick - boardThick], [x, y, back + boardThick], matt(id, "#a9b0ba", 90, "#8a8a8a"));
      const steel = matt(id, "#c3cad3", 110, "#a0a0a0");
      post(lidGroup, id, thread, caseRules.lid + 3, [x, y, top], steel);
      const nut = put(lidGroup, id, own(new CylinderGeometry(thread + 2.6, thread + 2.6, 2, 6)), steel, [x, y, top + caseRules.lid + 1]);
      nut.rotation.x = Math.PI / 2;
      post(lidGroup, id, 3, 14, [x, y, top + 2], steel);
    } else {
      box(lidGroup, id, [wide, deep, boardThick], [at[0], at[1], back], matt(id, id === "air" ? "#6b3aa0" : "#1f2f6b"));
      box(lidGroup, id, [3, 3, Math.max(0.6, thick - boardThick - 0.2)], [at[0], at[1], back + boardThick], matt(id, "#c9ced6", 100, "#999999"));
    }
    box(lidGroup, id, [2.54 * 4, 2.5, 2.5], [at[0], at[1] + deep / 2 - 1.6, back - 2.5], matt(id, "#16181c"));
  };

  const seatBoard = (circuit: Circuit, room: number): void => {
    const only: Circuit = { ...circuit, parts: circuit.parts.filter((one) => one.kind === "pico") };
    const solids = sceneOf(only);
    const inner = new Group();
    inner.rotation.x = Math.PI / 2;
    boardGroup.add(inner);
    const geometries = {
      box: own(new BoxGeometry(1, 1, 1)) as BufferGeometry,
      cylinder: own(new CylinderGeometry(0.5, 0.5, 1, 20)) as BufferGeometry,
      half: own(new CylinderGeometry(0.5, 0.5, 1, 14, 1, false, 0, Math.PI)) as BufferGeometry,
      sphere: own(new SphereGeometry(0.5, 14, 10)) as BufferGeometry,
    };
    const batches = new Map<string, Solid[]>();
    const up = new Vector3(0, 1, 0);
    for (const solid of solids) {
      if (!(solid.kind in geometries)) continue;
      const name = `${solid.kind}|${solid.finish}|${solid.part === null ? "board" : "pico"}`;
      batches.set(name, [...(batches.get(name) ?? []), solid]);
    }
    const dummy = new Object3D();
    for (const [name, list] of batches) {
      const [kind, finish, id] = name.split("|") as [keyof typeof geometries, Solid["finish"], "board" | "pico"];
      const mesh = own(new InstancedMesh(geometries[kind], matt(id, "#ffffff", finish === "metal" ? 140 : finish === "gloss" ? 55 : 8, finish === "metal" ? "#b8b8b8" : finish === "gloss" ? "#3c3c3c" : "#101010"), list.length));
      list.forEach((solid, at) => {
        dummy.position.set(solid.at[0], solid.at[1], solid.at[2]);
        if (solid.axis && solid.kind !== "box") dummy.quaternion.setFromUnitVectors(up, new Vector3(solid.axis[0], solid.axis[1], solid.axis[2]));
        else dummy.quaternion.setFromAxisAngle(up, solid.turn ?? 0);
        dummy.scale.set(solid.size[0], solid.size[1], solid.size[2]);
        dummy.updateMatrix();
        mesh.setMatrixAt(at, dummy.matrix);
        mesh.setColorAt(at, new Color(solid.colour));
      });
      mesh.frustumCulled = false;
      mesh.userData.part = id;
      inner.add(mesh);
    }
    const flat = own(new PlaneGeometry(boardWidth(circuit.board), boardDepth)) as BufferGeometry;
    flat.rotateX(-Math.PI / 2);
    const each = Math.min(14, Math.floor(2048 / boardWidth(circuit.board)));
    const face = canvasOf(boardWidth(circuit.board) * each, boardDepth * each, (pen) => paintBoard(pen.canvas, solids, circuit.board));
    const top = own(new MeshLambertMaterial({ color: face === null ? "#ece6d6" : "#ffffff" }));
    top.map = face === null ? null : own(face);
    glowing.set("board", [...(glowing.get("board") ?? []), top]);
    put(inner, "board", flat, top, [0, boardTop + 0.03, 0]);
    const decals = solids.filter((solid) => solid.kind === "decal");
    const names = [...new Set(decals.map((one) => one.text ?? ""))];
    const print = canvasOf(...atlasSizes.big, (pen) => names.forEach((one) => paintRegion(pen, one)));
    if (print !== null && decals.length > 0) {
      const mesh = decalMesh(decals, atlasSizes.big);
      const geometry = own(new BufferGeometry());
      geometry.setAttribute("position", new Float32BufferAttribute(mesh.positions, 3));
      geometry.setAttribute("normal", new Float32BufferAttribute(mesh.normals, 3));
      geometry.setAttribute("uv", new Float32BufferAttribute(mesh.uvs, 2));
      geometry.setIndex(mesh.indices);
      const ink = own(new MeshLambertMaterial({ color: "#ffffff", transparent: true, depthWrite: false }));
      ink.map = own(print);
      ink.polygonOffset = true;
      ink.polygonOffsetFactor = -2;
      ink.polygonOffsetUnits = -2;
      put(inner, "pico", geometry, ink, [0, 0, 0]).renderOrder = 1;
    }
    const tubes = solids.filter((solid) => solid.kind === "tube");
    if (tubes.length > 0) put(inner, "board", tubesOf(tubes.map((one) => ({ path: flattened(one.path ?? [], boardTop, room), colour: one.colour, round: one.size[0] }))), own(new MeshPhongMaterial({ color: "#ffffff", vertexColors: true, shininess: 70, specular: "#4a4a4a" })), [0, 0, 0]).frustumCulled = false;
  };

  const tubesOf = (list: readonly { path: readonly Vec[]; colour: string; round: number }[]): BufferGeometry => {
    const mesh = tubeMesh(list.map((one, at): Solid => ({ id: `t${at}`, part: null, role: "wire", kind: "tube", at: [0, 0, 0], size: [one.round, 0, one.round], colour: one.colour, finish: "gloss", path: [...one.path] })), 7);
    const colours = list.map((one) => new Color(one.colour));
    const geometry = own(new BufferGeometry());
    geometry.setAttribute("position", new Float32BufferAttribute(mesh.positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(mesh.normals, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(mesh.owner.flatMap((which) => [colours[which]?.r ?? 1, colours[which]?.g ?? 1, colours[which]?.b ?? 1]), 3));
    geometry.setIndex(mesh.indices);
    return geometry;
  };

  const pathsNow = (model: Shown) => {
    const lift = pulled(model.made.shell, open);
    return leadsOf(model.made, open).map((lead) => ({ path: curve([lead.from[0], lead.from[1], lead.from[2] + (lead.rides ? lift.lid : 0)], [lead.to[0], lead.to[1], lead.to[2] + lift.board]), colour: lead.colour, round: wireRound }));
  };

  const settle = (): void => {
    if (shown === null) return;
    const { shell } = shown.made;
    const lift = pulled(shell, open);
    boardGroup.position.set(shell.inside.board[0], shell.inside.board[1], caseRules.floor + lift.board);
    lidGroup.position.set(0, 0, lift.lid);
    const long = ribbonAt(open);
    if (ribbon !== null) {
      ribbon.scale.set(1, 1, long + caseRules.lid);
      ribbon.position.z = shell.inside.top + caseRules.lid - (long + caseRules.lid) / 2;
    }
    if (header !== null) header.position.z = shell.inside.top - long - headerTall / 2;
    if (leads !== null) {
      const now = tubeMesh(pathsNow(shown).map((one, at): Solid => ({ id: `t${at}`, part: null, role: "wire", kind: "tube", at: [0, 0, 0], size: [one.round, 0, one.round], colour: one.colour, finish: "gloss", path: one.path })), 7);
      const position = leads.geometry.getAttribute("position");
      const normal = leads.geometry.getAttribute("normal");
      (position.array as Float32Array).set(now.positions);
      (normal.array as Float32Array).set(now.normals);
      position.needsUpdate = true;
      normal.needsUpdate = true;
    }
    aim();
  };

  const bounds = (): V3[] => {
    const shell = shown?.made.shell;
    if (shell === undefined) return cornersOf([-50, -50, 0], [50, 50, 40]);
    const [wide, deep, tall] = shell.outside;
    const lift = pulled(shell, open).lid;
    const low = cornersOf([-wide / 2, -deep / 2, 0], [wide / 2, deep / 2, shell.inside.top]);
    return [...low, ...cornersOf([-wide / 2, -deep / 2, tall + lift - 2], [wide / 2, deep / 2, tall + lift + 2])];
  };
  const aim = (): void => {
    if (looking === null) return;
    const cam: Cam = framed(bounds(), looking, screen);
    const from = eye(cam);
    camera.position.set(from[0], from[1], from[2]);
    camera.lookAt(new Vector3(cam.target[0], cam.target[1], cam.target[2]));
    soon();
  };
  const clear = (): void => {
    if (whole !== null) scene.remove(whole);
    for (const one of bin) one.dispose();
    bin = [];
    whole = null;
    ribbon = null;
    header = null;
    leads = null;
    glowing = new Map();
  };

  return {
    show(next: Shown): void {
      clear();
      shown = next;
      whole = new Group();
      boardGroup = new Group();
      lidGroup = new Group();
      const { shell, laid } = next.made;
      printed(whole, next.base, caseColour, [0, 0, 0], shell);
      printed(lidGroup, next.lid, lidColour, [0, 0, shell.inside.top]);
      for (const one of shell.face) seatOn(one, shell.inside.top);
      seatBoard(laid.circuit, wiresTall - 3);
      const paths = pathsNow(next);
      if (paths.length > 0) {
        const geometry = tubesOf(paths);
        const mesh = put(whole, "board", geometry, own(new MeshPhongMaterial({ color: "#ffffff", vertexColors: true, shininess: 70, specular: "#4a4a4a" })), [0, 0, 0]);
        mesh.frustumCulled = false;
        leads = { geometry, mesh };
      }
      const shade = canvasOf(256, 256, (pen, wide, tall) => {
        const fade = pen.createRadialGradient(wide / 2, tall / 2, 0, wide / 2, tall / 2, wide / 2);
        fade.addColorStop(0, "rgba(0,0,0,0.62)");
        fade.addColorStop(0.6, "rgba(0,0,0,0.42)");
        fade.addColorStop(1, "rgba(0,0,0,0)");
        pen.fillStyle = fade;
        pen.fillRect(0, 0, wide, tall);
      });
      if (shade !== null) {
        const material = own(new MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false }));
        material.map = own(shade);
        const floor = new Mesh(own(new PlaneGeometry(shell.outside[0] * 1.5, shell.outside[1] * 1.5)), material);
        floor.position.set(0, 0, -0.3);
        floor.renderOrder = -1;
        whole.add(floor);
      }
      whole.add(boardGroup, lidGroup);
      scene.add(whole);
      glow();
      settle();
    },
    pull(by: number): void {
      open = Math.min(1, Math.max(0, by));
      settle();
    },
    look(next: Looking): void {
      looking = next;
      aim();
    },
    choose(id: Tapped | null): void {
      chosen = id;
      glow();
      soon();
    },
    tapped(x: number, y: number): Tapped | null {
      if (whole === null) return null;
      ray.setFromCamera(new Vector2((x / screen.width) * 2 - 1, 1 - (y / screen.height) * 2), camera);
      const hit = ray.intersectObjects([whole], true).find((one) => typeof one.object.userData.part === "string");
      return hit === undefined ? null : (hit.object.userData.part as Tapped);
    },
    resize(width: number, height: number, ratio: number): void {
      screen = { width: Math.max(1, width), height: Math.max(1, height) };
      renderer.setPixelRatio(Math.min(2, ratio));
      renderer.setSize(screen.width, screen.height, false);
      camera.aspect = screen.width / screen.height;
      camera.updateProjectionMatrix();
      aim();
    },
    stop(): void {
      gone = true;
      if (waiting !== null) window.cancelAnimationFrame(waiting);
      clear();
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
