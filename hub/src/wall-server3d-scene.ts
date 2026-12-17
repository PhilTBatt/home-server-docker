import { AdditiveBlending, BoxGeometry, BufferGeometry, Color, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Object3D } from "three";
import { cameraAway, stageSize, type Layout, type Placed } from "../wall-server3d.js";

export type ServerScene = {
  show(layout: Layout, placed: Placed[], blend: number): void;
  lost(): boolean;
  dispose(): void;
};

export const glass = 0.13;
export const coreShare = 0.34;
export const shellShare = 1.28;
export const linkFaint = 0.1;
export const linkBright = 0.34;
export const outsideDim = 0.55;

function block(size: number, colour: string, opacity: number): Mesh {
  return new Mesh(new BoxGeometry(size, size, size), new MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending }));
}

function frame(size: number, colour: string, opacity: number): LineSegments {
  return new LineSegments(new EdgesGeometry(new BoxGeometry(size, size, size)), new LineBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending }));
}

export function buildPieces(layout: Layout): Group {
  const group = new Group();
  for (const piece of layout.pieces) {
    const one = new Group();
    one.userData.key = piece.id;
    const dim = piece.state === "off" || piece.group === "outside" ? outsideDim : 1;
    one.add(block(piece.size, piece.colour, glass * dim));
    one.add(frame(piece.size, piece.colour, 0.95 * dim));
    if (piece.state !== "off") one.add(block(piece.size * coreShare, piece.colour, 0.7 * dim));
    if (piece.host) one.add(frame(piece.size * shellShare, piece.colour, 0.3));
    one.position.set(piece.home.x, piece.home.y, piece.home.z);
    group.add(one);
  }
  const ends: number[] = [];
  for (const link of layout.links) {
    const from = layout.pieces[link.from].home;
    const to = layout.pieces[link.to].home;
    ends.push(from.x, from.y, from.z, to.x, to.y, to.z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(ends, 3));
  const lines = new LineSegments(geometry, new LineBasicMaterial({ color: "#8fb8d8", transparent: true, opacity: linkFaint, depthWrite: false, blending: AdditiveBlending }));
  lines.userData.links = true;
  group.add(lines);
  return group;
}

export function placeInto(group: Group, layout: Layout, placed: Placed[], blend: number): void {
  placed.forEach((one, index) => {
    const piece = group.children[index];
    if (piece === undefined || piece.userData.key !== one.id) return;
    piece.position.set(one.x, one.y, one.z);
    piece.rotation.x = one.turnX;
    piece.rotation.y = one.turnY;
    const size = one.held ? 1.25 : 1;
    piece.scale.set(size, size, size);
  });
  const lines = group.children[group.children.length - 1];
  if (lines === undefined || lines.userData.links !== true) return;
  const line = lines as LineSegments;
  const spots = line.geometry.getAttribute("position");
  layout.links.forEach((link, index) => {
    const from = placed[link.from];
    const to = placed[link.to];
    if (from === undefined || to === undefined) return;
    spots.setXYZ(index * 2, from.x, from.y, from.z);
    spots.setXYZ(index * 2 + 1, to.x, to.y, to.z);
  });
  spots.needsUpdate = true;
  line.material.opacity = linkFaint + (linkBright - linkFaint) * Math.min(1, Math.max(0, blend));
}

function disposeAll(object: Object3D): void {
  object.traverse((one) => {
    const mesh = one as Partial<Mesh>;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) for (const each of material) each.dispose();
    else material?.dispose();
  });
}

export function createServerScene(canvas: HTMLCanvasElement, options: { pixelRatio?: number; antialias?: boolean } = {}): ServerScene {
  const renderer = new WebGLRenderer({ canvas, antialias: (options.antialias ?? true) && (options.pixelRatio ?? 1) <= 1, alpha: true, powerPreference: "low-power" });
  let gone = false;
  canvas.addEventListener("webglcontextlost", () => {
    gone = true;
  });
  renderer.setPixelRatio(options.pixelRatio ?? 1);
  renderer.setClearColor(new Color("#000000"), 0);
  renderer.setSize(stageSize.width, stageSize.height, false);
  const world = new Scene();
  const camera = new PerspectiveCamera((2 * Math.atan(stageSize.height / 2 / cameraAway) * 180) / Math.PI, stageSize.width / stageSize.height, 20, cameraAway * 4);
  camera.position.set(0, 0, cameraAway);
  camera.lookAt(new Vector3(0, 0, 0));
  let group: Group | null = null;
  let shown: Layout | null = null;

  return {
    show(layout, placed, blend) {
      if (shown !== layout || group === null) {
        if (group !== null) {
          world.remove(group);
          disposeAll(group);
        }
        group = buildPieces(layout);
        world.add(group);
        shown = layout;
      }
      placeInto(group, layout, placed, blend);
      renderer.render(world, camera);
    },
    lost: () => gone,
    dispose() {
      if (group !== null) disposeAll(group);
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
