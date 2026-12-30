import { add, basis, fit, pixelSize, project, scale, startCam, type Cam, type Screen } from "../camera.js";
import { colourHex, emptyDesign, type Design, type Part } from "../model.js";
import { boxOf, type Mat, type V3 } from "../pose.js";
import { createView3d, type View3d } from "../view3d.js";
import type { Picture, Room } from "../../studio/thumb.js";
import type { Forge } from "../worker-client.js";
import { EmptyBed } from "./solids.js";
import { restPose } from "./stage.js";

export type Drawing = { design: Design; poses?: Readonly<Record<string, Mat>>; low?: boolean };

export const pictureGround = "#111926";
const letGoMs = 3000;
const restMs = 40;
const leastRadius = 8;
const bigFrom = 600;
const smallBand = { side: 0.08, top: 0.16, foot: 0.86 };
const lowBand = { side: 0.1, top: 0.28, foot: 0.72 };
const bigBand = { side: 0.08, top: 0.2, foot: 0.66 };

export function markNumber(value: unknown): number {
  const text = JSON.stringify(value) ?? "";
  let mark = 5381;
  for (let at = 0; at < text.length; at += 1) mark = (Math.imul(mark, 33) ^ text.charCodeAt(at)) >>> 0;
  return mark;
}

export function alone(design: Design, part: Part): Design {
  return { ...emptyDesign(), sizes: design.sizes, gap: design.gap, parts: [{ ...part, at: [0, 0, 0] }] };
}

export function snug(corners: readonly V3[], cam: Cam, screen: Screen, band: { side: number; top: number; foot: number }): Cam {
  let now = cam;
  for (let turn = 0; turn < 4; turn += 1) {
    const seen = corners.map((corner) => project(now, corner, screen));
    const left = Math.min(...seen.map((one) => one.x));
    const right = Math.max(...seen.map((one) => one.x));
    const top = Math.min(...seen.map((one) => one.y));
    const foot = Math.max(...seen.map((one) => one.y));
    const grow = Math.max((right - left) / (screen.width * (1 - band.side * 2)), (foot - top) / (screen.height * (band.foot - band.top)));
    const size = pixelSize(now, now.target, screen);
    const way = basis(now);
    const across = ((left + right) / 2 - screen.width / 2) * size;
    const down = ((top + foot) / 2 - (screen.height * (band.top + band.foot)) / 2) * size;
    now = { ...now, dist: now.dist * grow, target: add(now.target, add(scale(way.right, across), scale(way.up, -down))) };
  }
  return now;
}

function whenQuiet(): Promise<void> {
  return new Promise((done) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => done(), { timeout: 600 });
    else setTimeout(done, restMs);
  });
}

export function createPainter(forge: Forge, make: (canvas: HTMLCanvasElement) => View3d | null = createView3d) {
  let held: { canvas: HTMLCanvasElement; view: View3d } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let line: Promise<unknown> = Promise.resolve();
  const letGo = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    held?.view.dispose();
    held = null;
  };
  const one = async ({ design, poses, low }: Drawing, room: Room): Promise<Picture> => {
    if (design.parts.length === 0) return <EmptyBed />;
    await whenQuiet();
    if (room.signal.aborted) return null;
    const answer = await forge.draw(design);
    if (room.signal.aborted || answer.kind !== "drawn" || answer.parts.length === 0) return null;
    if (timer !== null) clearTimeout(timer);
    if (held === null) {
      const canvas = document.createElement("canvas");
      const view = make(canvas);
      if (view === null) return null;
      held = { canvas, view };
    }
    const screen: Screen = { width: room.wide, height: room.tall };
    const { canvas, view } = held;
    const min: V3 = [Infinity, Infinity, Infinity];
    const max: V3 = [-Infinity, -Infinity, -Infinity];
    const corners: V3[] = [];
    view.resize(room.wide, room.tall, 1);
    view.setParts(
      answer.parts.flatMap((drawn) => {
        const pose = poses?.[drawn.id] ?? restPose(design, drawn.id);
        const colour = design.parts.find((part) => part.id === drawn.id)?.colour;
        if (pose === null || colour === undefined) return [];
        const box = boxOf(pose, drawn.min, drawn.max);
        for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) corners.push([x, y, z]);
        for (const k of [0, 1, 2] as const) {
          min[k] = Math.min(min[k], box.min[k]);
          max[k] = Math.max(max[k], box.max[k]);
        }
        return [{ id: drawn.id, colour: colourHex[colour], drawn, pose }];
      }),
    );
    const cam = fit(min, max, screen, screen.height, startCam, leastRadius);
    view.setCam(snug(corners, cam, screen, low === true ? lowBand : room.wide > bigFrom ? bigBand : smallBand));
    view.render();
    const picture = room.canvas();
    const pen = picture.getContext("2d");
    if (pen !== null) {
      pen.fillStyle = pictureGround;
      pen.fillRect(0, 0, room.wide, room.tall);
      pen.drawImage(canvas, 0, 0, room.wide, room.tall);
    }
    view.setParts([]);
    timer = setTimeout(letGo, letGoMs);
    return picture;
  };
  return {
    paint: (drawing: Drawing, room: Room): Promise<Picture> => {
      const mine = line.then(() => one(drawing, room));
      line = mine.catch(() => null);
      return mine;
    },
    stop: letGo,
  };
}
