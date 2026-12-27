import { readMesh, type Bounds, type Orbit, type PlateMesh } from "../model/view.js";
import type { Hooks, Model3d } from "../model/viewer3d.js";
import type { Placing } from "../model/pieces3d.js";
import { afterStep, around, between, betweenBounds, eased, planOf, posesAt, readScene, stillShare, type Scene, type StepPoses } from "./place.js";

export type Fetched = { scene: Scene; mesh: PlateMesh };
export type NotShown = { failed: "no 3d" | "not read"; says: string };
export type SlideHooks = { frame?: (draw: (at: number) => void) => number; cancel?: (id: number) => void; now?: () => number; later?: (work: () => void, ms: number) => unknown; forget?: (timer: unknown) => void };
export type Shower = { viewer: Model3d; scene: Scene; show(step: number, how: "slide" | "still" | "after"): void; only(piece: string | null, orbit: Orbit): void; stop(): void; close(): void };

export const slideMs = 1500;
export const restMs = 6000;
export const slidesEach = 3;
export const turnToMs = 0.45;
export const noDrawingSays = "This screen can't draw 3D, so here are the words for each step instead.";
export const notReadSays = "The hub couldn't draw this model's pieces just now.";

const scenePath = (id: string): string => `/api/pieces/${id}/scene`;
const pieceMeshPath = (id: string): string => `/api/pieces/${id}/mesh`;

async function saysOf(response: Response): Promise<string> {
  const reply: unknown = await response.json().catch(() => null);
  return typeof reply === "object" && reply !== null && typeof (reply as { error?: unknown }).error === "string" ? `${(reply as { error: string }).error}.` : notReadSays;
}

export async function fetchPieces(id: string, get: typeof fetch = fetch): Promise<Fetched | NotShown> {
  try {
    const [scene, mesh] = await Promise.all([get(scenePath(id), { cache: "no-store" }), get(pieceMeshPath(id))]);
    if (!scene.ok) return { failed: "not read", says: await saysOf(scene) };
    if (!mesh.ok) return { failed: "not read", says: await saysOf(mesh) };
    const readings = readScene(await scene.json());
    const shape = readMesh(await mesh.arrayBuffer());
    if (readings === null || shape === null || shape.header.parts.length !== readings.pieces.length) return { failed: "not read", says: notReadSays };
    return { scene: readings, mesh: shape };
  } catch {
    return { failed: "not read", says: notReadSays };
  }
}

export function placingsAt(poses: StepPoses, share: number): Placing[] {
  return poses.poses.map((pose) => ({ id: pose.id, look: pose.look, at: pose.look === "now" ? between(pose.from, pose.at, share) : pose.at, tilt: pose.tilt, yaw: pose.yaw, middle: pose.middle }));
}

export function createShower(viewer: Model3d, fetched: Fetched, hooks: SlideHooks = {}, colour?: string | null): Shower {
  const { scene, mesh } = fetched;
  const plan = planOf(scene);
  const frame = hooks.frame ?? ((draw: (at: number) => void) => requestAnimationFrame(draw));
  const cancel = hooks.cancel ?? ((id: number) => cancelAnimationFrame(id));
  const now = hooks.now ?? (() => performance.now());
  const later = hooks.later ?? ((work: () => void, ms: number) => setTimeout(work, ms));
  const forget = hooks.forget ?? ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  let framed: number | null = null;
  let resting: unknown = null;
  let seen: Bounds | null = null;
  viewer.setPieces(mesh, scene.pieces.map((piece) => piece.id), colour);

  const stop = (): void => {
    if (framed !== null) cancel(framed);
    if (resting !== null) forget(resting);
    framed = null;
    resting = null;
  };

  const slide = (poses: StepPoses, from: Bounds, left: number): void => {
    const began = now();
    const draw = (): void => {
      const share = Math.min(1, (now() - began) / slideMs);
      framed = share < 1 ? frame(draw) : null;
      viewer.place(placingsAt(poses, eased((share - 0.15) / 0.85)), betweenBounds(from, poses.bounds, eased(share / turnToMs)));
      if (share >= 1 && left > 1) resting = later(() => slide(poses, poses.bounds, left - 1), restMs);
    };
    draw();
  };

  return {
    viewer,
    scene,
    only(piece, orbit) {
      stop();
      const lying = scene.pieces.filter((one) => piece === null || one.id === piece);
      const box = around(lying.map((one) => ({ min: one.min, max: one.max })));
      if (box === null) return;
      const at = (one: Scene["pieces"][number]) => between(one.min, one.max, 0.5);
      viewer.look(orbit);
      viewer.place(scene.pieces.map((one) => ({ id: one.id, look: lying.includes(one) ? "done" : "hidden", at: at(one), tilt: { axis: "x", quarters: 0 }, yaw: 0, middle: at(one) })), box);
      viewer.now();
    },
    show(step, how) {
      stop();
      const poses = posesAt(scene, step, plan);
      if (how === "after") {
        const after = afterStep(poses);
        seen = after.bounds;
        viewer.place(placingsAt(after, 1), after.bounds);
        return;
      }
      if (how === "still" || !poses.poses.some((pose) => pose.look === "now")) {
        seen = poses.bounds;
        viewer.place(placingsAt(poses, stillShare), poses.bounds);
        return;
      }
      const from = seen ?? poses.bounds;
      seen = poses.bounds;
      slide(poses, from, slidesEach);
    },
    stop,
    close() {
      stop();
      viewer.dispose();
    },
  };
}

export async function openShower(canvas: HTMLCanvasElement, id: string, options: { view?: Hooks; slide?: SlideHooks; get?: typeof fetch; orbit?: Orbit; colour?: string | null } = {}): Promise<Shower | NotShown> {
  const { createModel3d } = await import("../model/viewer3d.js");
  const viewer = createModel3d(canvas, options.view);
  if (viewer === null) return { failed: "no 3d", says: noDrawingSays };
  viewer.resize();
  if (options.orbit !== undefined) viewer.look(options.orbit);
  const fetched = await fetchPieces(id, options.get);
  if ("failed" in fetched) {
    viewer.dispose();
    return fetched;
  }
  const shower = createShower(viewer, fetched, options.slide, options.colour);
  const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(() => viewer.resize()) : null;
  watcher?.observe(canvas);
  return {
    ...shower,
    close() {
      watcher?.disconnect();
      shower.close();
    },
  };
}
