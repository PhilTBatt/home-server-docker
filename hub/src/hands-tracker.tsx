import type { Seen } from "../hands-follow.js";
import type { Core, FailWhy, Tracked } from "./hands-core.js";

export type ToWorker =
  | { kind: "start"; wasmFolder: string; modelFile: string; expectHand: number; grey: boolean }
  | { kind: "frame"; picture: ImageBitmap; width: number; height: number; now: number }
  | { kind: "expect"; hand: number }
  | { kind: "grey"; on: boolean }
  | { kind: "stop" };
export type ToPage = { kind: "ready"; delegate: "GPU" | "CPU" } | { kind: "failed"; why: FailWhy } | { kind: "hands"; now: number; hands: Seen[]; ms: number; jobs: number; following: number; fresh: boolean };
export type Tracker = { where: "worker" | "page"; delegate: "GPU" | "CPU"; paced: boolean; track: (video: HTMLVideoElement, now: number) => Promise<Tracked | null>; expect: (hand: number) => void; grey: (on: boolean) => void; stop: () => void };
export type TrackerOptions = { expectHand?: number; grey?: boolean };

export const workerFile = "hands-worker.js";
export const wasmFolderName = "hands-wasm";
export const modelPath = "../hands-model/hand_landmarker.task";
export const startMostMs = 60_000;
export const frameMostMs = 15_000;
export class TrackerFailed extends Error {
  why: FailWhy;
  constructor(why: FailWhy) {
    super(why);
    this.name = "TrackerFailed";
    this.why = why;
  }
}

function addresses(): { worker: URL; wasmFolder: string; modelFile: string } {
  return { worker: new URL(`./${workerFile}`, import.meta.url), wasmFolder: new URL(`./${wasmFolderName}`, import.meta.url).href, modelFile: new URL(modelPath, import.meta.url).href };
}

function inWorker(options: TrackerOptions): Promise<Tracker> {
  const { worker: address, wasmFolder, modelFile } = addresses();
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(address, { type: "module" });
    } catch {
      reject(new TrackerFailed("failed"));
      return;
    }
    let waiting: ((tracked: Tracked | null) => void) | null = null;
    let ready = false;
    let failed: FailWhy | null = null;
    let overdue: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      if (ready) return;
      worker.terminate();
      reject(new TrackerFailed("failed"));
    }, startMostMs);
    const fail = (why: FailWhy) => {
      failed = why;
      clearTimeout(timer);
      clearTimeout(overdue);
      worker.terminate();
      if (!ready) reject(new TrackerFailed(why));
      if (waiting !== null) waiting(null);
      waiting = null;
    };
    worker.addEventListener("error", () => fail(ready ? "failed" : "missing"));
    worker.addEventListener("message", (event: MessageEvent<ToPage>) => {
      const message = event.data;
      if (message.kind === "failed") return fail(message.why);
      if (message.kind === "ready") {
        ready = true;
        clearTimeout(timer);
        resolve({
          where: "worker",
          delegate: message.delegate,
          paced: true,
          async track(video, now) {
            if (failed !== null) throw new TrackerFailed(failed);
            if (waiting !== null || video.videoWidth === 0) return null;
            const picture = await createImageBitmap(video);
            if (failed !== null) {
              picture.close();
              throw new TrackerFailed(failed);
            }
            return new Promise((done) => {
              waiting = done;
              overdue = setTimeout(() => fail("failed"), frameMostMs);
              const frame: ToWorker = { kind: "frame", picture, width: picture.width, height: picture.height, now };
              worker.postMessage(frame, [picture]);
            });
          },
          expect(hand) {
            const message: ToWorker = { kind: "expect", hand };
            worker.postMessage(message);
          },
          grey(on) {
            const message: ToWorker = { kind: "grey", on };
            worker.postMessage(message);
          },
          stop() {
            const message: ToWorker = { kind: "stop" };
            worker.postMessage(message);
            worker.terminate();
            clearTimeout(overdue);
            if (waiting !== null) waiting(null);
            waiting = null;
          },
        });
        return;
      }
      clearTimeout(overdue);
      const done = waiting;
      waiting = null;
      if (done !== null) done(message.fresh ? { hands: message.hands, ms: message.ms, jobs: message.jobs, following: message.following, fresh: true } : null);
    });
    const start: ToWorker = { kind: "start", wasmFolder, modelFile, expectHand: options.expectHand ?? 0, grey: options.grey === true };
    worker.postMessage(start);
  });
}

async function onPage(options: TrackerOptions): Promise<Tracker> {
  const { wasmFolder, modelFile } = addresses();
  const { createCore, guardFetch, watchPolicy, whyFailed } = await import("./hands-core.js");
  guardFetch(window);
  const refused = watchPolicy(document);
  let core: Core;
  try {
    core = await createCore({ wasmFolder, modelFile, expectHand: options.expectHand ?? 0, grey: options.grey === true });
  } catch (error) {
    throw new TrackerFailed(whyFailed(error, await refused()));
  }
  return {
    where: "page",
    delegate: core.delegate,
    paced: false,
    async track(video, now) {
      if (video.videoWidth === 0) return null;
      const tracked = core.track(video, video.videoWidth, video.videoHeight, now);
      return tracked.fresh ? tracked : null;
    },
    expect(hand) {
      core.expect(hand);
    },
    grey(on) {
      core.grey(on);
    },
    stop() {
      core.close();
    },
  };
}

export async function startTracker(options: TrackerOptions = {}): Promise<Tracker> {
  if (typeof Worker === "function" && typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap === "function") {
    try {
      return await inWorker(options);
    } catch (error) {
      if (!(error instanceof TrackerFailed) || error.why !== "failed") throw error;
    }
  }
  return onPage(options);
}
