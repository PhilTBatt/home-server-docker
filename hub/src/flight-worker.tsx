import { canRead, drawUpright, fitted, greyOf, kept, readFrames, upright } from "./flight/clip.js";
import { mostFilm, type Shown, steadied } from "./flight/film.js";
import { flightsIn } from "./flight/follow.js";
import type { FromFlightWorker, ToFlightWorker } from "./flight/link.js";
import type { Clip } from "./flight/mp4.js";
import { readClip } from "./flight/mp4.js";
import { createWatch } from "./flight/watch.js";

type Scope = {
  postMessage: (message: FromFlightWorker, moved?: Transferable[]) => void;
  addEventListener(type: "message", listener: (event: { data: ToFlightWorker }) => void): void;
};
type Open = { file: Blob; clip: Clip; times: number[]; sheets: number[][]; small: { width: number; height: number } };

const scope = globalThis as unknown as Scope;
const each = 1 / 33;
const longestSeconds = 180;
const smallest = 480;
const shown = 640;
let now: Open | null = null;

function penFor(width: number, height: number, read = false): OffscreenCanvasRenderingContext2D {
  const pen = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: read });
  if (pen === null) throw new Error("No drawing surface.");
  pen.imageSmoothingQuality = "high";
  return pen;
}

async function open(file: Blob): Promise<void> {
  const clip = await readClip(file);
  if ("why" in clip) return scope.postMessage({ kind: "failed", why: clip.why });
  if (!(await canRead(clip))) return scope.postMessage({ kind: "failed", why: "cant" });
  const wanted = new Set(kept(clip, each).map((n) => Math.round(clip.samples[n].seconds * 1e6)));
  const end = clip.samples.reduce((most, one) => Math.max(most, one.seconds), 0);
  if (end > longestSeconds) return scope.postMessage({ kind: "failed", why: "long" });
  const small = fitted(upright(clip), smallest);
  const pen = penFor(small.width, small.height, true);
  const watch = createWatch(small.width, small.height);
  let told = 0;
  await readFrames(file, clip, { from: 0, to: Infinity }, (frame, seconds) => {
    if (!wanted.has(frame.timestamp)) return;
    drawUpright(pen, frame, clip.turned, small.width, small.height);
    watch.add({ ...small, data: greyOf(pen.getImageData(0, 0, small.width, small.height).data) }, seconds);
    const share = end === 0 ? 1 : seconds / end;
    if (share - told < 0.01) return;
    told = share;
    scope.postMessage({ kind: "share", share });
  }, () => true);
  const { times, sheets, frames } = watch.end();
  if (times.length < 2) return scope.postMessage({ kind: "failed", why: "empty" });
  now = { file, clip, times, sheets, small };
  scope.postMessage({ kind: "found", found: { ...small, fps: clip.samples.length < 2 || end === 0 ? 30 : (clip.samples.length - 1) / end, filmed: clip.filmed, times, sheets, tracks: flightsIn(frames, small.width, small.height) } });
}

async function still(id: number, frame: number): Promise<void> {
  let picture: ImageBitmap | null = null;
  if (now !== null && now.times[frame] !== undefined) {
    const { clip, file, times } = now;
    const size = fitted(upright(clip), 1280);
    const pen = penFor(size.width, size.height);
    await readFrames(file, clip, { from: times[frame], to: times[frame] }, (one) => drawUpright(pen, one, clip.turned, size.width, size.height), () => true);
    picture = pen.canvas.transferToImageBitmap();
  }
  scope.postMessage({ kind: "still", id, picture }, picture === null ? [] : [picture]);
}

async function film(id: number, frames: number[], marks: [number, number, number][], release: number): Promise<void> {
  if (now === null || frames.length === 0) return scope.postMessage({ kind: "film", id, film: null });
  const { clip, file, times, sheets, small } = now;
  const plan = steadied(small, sheets, frames, new Map(marks.map(([frame, x, y]) => [frame, { x, y }])), shown);
  const first = new Map(plan.frames.map((one) => [Math.round(times[one.frame] * 1e6), one]));
  const pictures: { seconds: number; x: number; y: number; canvas: OffscreenCanvas }[] = [];
  await readFrames(file, clip, { from: times[frames[0]], to: times[frames[frames.length - 1]] }, (frame) => {
    const one = first.get(frame.timestamp);
    if (one === undefined) return;
    const pen = penFor(plan.width, plan.height);
    pen.fillStyle = "#0a0f17";
    pen.fillRect(0, 0, plan.width, plan.height);
    pen.setTransform(one.move.a, one.move.b, one.move.c, one.move.d, one.move.e, one.move.f);
    drawUpright(pen, frame, clip.turned, small.width, small.height);
    pictures.push({ seconds: times[one.frame] - release, x: one.mark?.x ?? NaN, y: one.mark?.y ?? NaN, canvas: pen.canvas });
  }, () => true);
  let out: Shown[] = [];
  for (const quality of [0.72, 0.5, 0.3]) {
    out = [];
    for (const { seconds, x, y, canvas } of pictures) out.push({ seconds, x, y, jpeg: new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality })).arrayBuffer()) });
    if (out.reduce((sum, one) => sum + one.jpeg.length + 16, 12) <= mostFilm) break;
  }
  scope.postMessage({ kind: "film", id, film: out.length === 0 ? null : { width: plan.width, height: plan.height, frames: out } });
}

let line: Promise<void> = Promise.resolve();
scope.addEventListener("message", ({ data }) => {
  line = line.then(async () => {
    try {
      if (data.kind === "open") await open(data.file);
      else if (data.kind === "still") await still(data.id, data.frame);
      else await film(data.id, data.frames, data.marks, data.release);
    } catch {
      if (data.kind === "open") scope.postMessage({ kind: "failed", why: "broke" });
      else if (data.kind === "still") scope.postMessage({ kind: "still", id: data.id, picture: null });
      else scope.postMessage({ kind: "film", id: data.id, film: null });
    }
  });
});
