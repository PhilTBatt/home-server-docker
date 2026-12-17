import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { greyOf, heatHigh, heatOf, heatWide, outSize, type Point } from "../hands-crop.js";
import { createFollower, followSettings, palmRight, type Found, type Job, type Seen } from "../hands-follow.js";
import { applyLevels, applyTint, levelTable, needsPixels, prepareRecipe, recipeFor, tintTable, type Recipe } from "../hands-prepare.js";

export type CoreOptions = { wasmFolder: string; modelFile: string; expectHand?: number; recipe?: Recipe; grey?: boolean };
export type Tracked = { hands: Seen[]; ms: number; jobs: number; following: number; fresh: boolean };
export type Core = { delegate: "GPU" | "CPU"; track: (source: CanvasImageSource, width: number, height: number, now: number) => Tracked; expect: (hand: number) => void; grey: (on: boolean) => void; close: () => void };
export type FailWhy = "blocked" | "missing" | "failed";
export type Violation = { effectiveDirective?: string; violatedDirective?: string };

export const wasmLoaderName = "vision_wasm_module_internal.js";
export const wasmBinaryName = "vision_wasm_module_internal.wasm";
export const msShare = 0.2;
export const probeSide = 192;
export const gpuSlowMs = 150;
export const policyWaitMs = 50;
export const followSlots = followSettings.mostHands;
export const hideColour = "#808080";
export const sameFrameMs = 40;
export function sameThumb(before: Uint8Array | null, next: Uint8Array): boolean {
  if (before === null || before.length !== next.length) return false;
  for (let index = 0; index < next.length; index += 1) if (before[index] !== next[index]) return false;
  return true;
}

export function softwareDrawn(renderer: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
}

function rendererName(): string {
  try {
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1) : document.createElement("canvas");
    const gl = canvas.getContext("webgl2") as WebGL2RenderingContext | null;
    if (gl === null) return "software";
    const names = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = names === null ? String(gl.getParameter(gl.RENDERER)) : String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return renderer;
  } catch {
    return "software";
  }
}

type Slot = { hands: HandLandmarker; track: number | null; at: number };
type Surface = { canvas: OffscreenCanvas | HTMLCanvasElement; pen: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D };

export function policyRefusal(event: Violation): boolean {
  return /^script-src/.test(event.effectiveDirective ?? event.violatedDirective ?? "");
}

export function whyFailed(error: unknown, refused = false): FailWhy {
  const name = typeof error === "object" && error !== null && "name" in error ? String((error as { name: unknown }).name) : "";
  const words = typeof error === "object" && error !== null && "message" in error ? String((error as { message: unknown }).message) : String(error);
  if (refused || /unsafe-eval|Content Security Policy|blocked by CSP|wasm code generation|disallowed by embedder/i.test(words)) return "blocked";
  if (name === "MissingFile" || name === "CompileError" || name === "LinkError" || /Failed to fetch dynamically imported|error loading dynamically imported|Importing a module script failed|404|not found|CompileError|LinkError|magic word|wasm binary file|fetching of the wasm failed|HTTP status code is not ok/i.test(words)) return "missing";
  return "failed";
}

export function watchPolicy(scope: { addEventListener: (type: "securitypolicyviolation", listener: (event: Violation) => void) => void }): () => Promise<boolean> {
  let refused = false;
  scope.addEventListener("securitypolicyviolation", (event) => {
    if (policyRefusal(event)) refused = true;
  });
  return async () => {
    await new Promise((done) => setTimeout(done, policyWaitMs));
    return refused;
  };
}

export function guardFetch(scope: { fetch: typeof fetch; location: { origin: string } }): void {
  const real = scope.fetch.bind(scope);
  const home = scope.location.origin;
  scope.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const address = typeof input === "string" || input instanceof URL ? String(input) : input.url;
    let origin = "";
    try {
      const asked = new URL(address, home);
      origin = asked.protocol === "https:" || asked.protocol === "http:" ? asked.origin : "";
    } catch {
      origin = "";
    }
    if (origin !== home) return Promise.reject(new TypeError("Only the hub's own address is fetched."));
    return real(input, init);
  };
}

function surface(width: number, height: number, reads = false): Surface {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const pen = canvas.getContext("2d", { willReadFrequently: reads });
    if (pen === null) throw new Error("No drawing surface.");
    return { canvas, pen };
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d", { willReadFrequently: reads });
  if (pen === null) throw new Error("No drawing surface.");
  return { canvas, pen };
}

async function present(url: string): Promise<void> {
  const reply = await fetch(url, { method: "HEAD", cache: "no-store" }).catch(() => null);
  if (reply === null || !reply.ok) throw Object.assign(new Error(`${url} not found`), { name: "MissingFile" });
}

export async function createCore(options: CoreOptions): Promise<Core> {
  const loader = `${options.wasmFolder}/${wasmLoaderName}`;
  await present(loader);
  await present(`${options.wasmFolder}/${wasmBinaryName}`);
  await present(options.modelFile);
  const { HandLandmarker: Maker } = await import("@mediapipe/tasks-vision");
  const scope = globalThis as unknown as { ModuleFactory?: unknown };
  const fileset = { wasmLoaderPath: "", wasmBinaryPath: `${options.wasmFolder}/${wasmBinaryName}` };
  const make = async (delegate: "GPU" | "CPU", runningMode: "IMAGE" | "VIDEO" = "IMAGE", numHands = 2): Promise<HandLandmarker> => {
    const loaded = (await import(loader)) as { default: unknown };
    scope.ModuleFactory = loaded.default;
    return Maker.createFromOptions(fileset, { baseOptions: { modelAssetPath: options.modelFile, delegate }, runningMode, numHands });
  };
  let delegate: "GPU" | "CPU" = "CPU";
  let hands: HandLandmarker | null = null;
  if (!softwareDrawn(rendererName())) {
    let quick: HandLandmarker | null = null;
    try {
      quick = await make("GPU");
      const probe = surface(probeSide, probeSide);
      quick.detect(probe.canvas);
      const began = performance.now();
      quick.detect(probe.canvas);
      if (performance.now() - began <= gpuSlowMs) {
        hands = quick;
        delegate = "GPU";
      }
    } catch {
      hands = null;
    }
    if (hands === null) quick?.close();
  }
  const made = hands ?? (await make("CPU"));
  const tracker = made;
  const follower = createFollower();
  follower.expect(options.expectHand ?? 0);
  const plain = options.recipe ?? prepareRecipe;
  let recipe = options.grey === true ? recipeFor(true) : plain;
  let levelled = recipe.low > 0 || recipe.high < 255 || recipe.gamma !== 1;
  let table = levelled ? levelTable(recipe) : null;
  const tint = tintTable();
  const surfaces = new Map<string, Surface>();
  const small = surface(heatWide, heatHigh, true);
  let grey: Uint8Array | null = null;
  let freshAt = -Infinity;
  let msPerJob = 0;
  const slots: Slot[] = [];
  for (let count = 0; count < followSlots; count += 1) {
    const one = await make(delegate, "VIDEO", 1).catch(() => (delegate === "GPU" ? make("CPU", "VIDEO", 1).catch(() => null) : null));
    if (one !== null) slots.push({ hands: one, track: null, at: 0 });
  }

  const slotFor = (track: number): Slot | null => {
    const held = slots.find((slot) => slot.track === track);
    if (held !== undefined) return held;
    const free = slots.find((slot) => slot.track === null);
    if (free !== undefined) free.track = track;
    return free ?? null;
  };

  const thumb = (source: CanvasImageSource): Uint8Array => {
    small.pen.drawImage(source, 0, 0, heatWide, heatHigh);
    return greyOf(small.pen.getImageData(0, 0, heatWide, heatHigh).data);
  };

  const run = (source: CanvasImageSource, job: Job, now: number): Found[] => {
    const box = job.box;
    const out = outSize(box);
    const key = `${out.width}x${out.height}`;
    let drawn = surfaces.get(key);
    if (drawn === undefined) {
      drawn = surface(out.width, out.height);
      surfaces.set(key, drawn);
    }
    if (recipe.filter !== "none" && "filter" in drawn.pen) drawn.pen.filter = recipe.filter;
    drawn.pen.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
    const slot = job.track !== null && job.alone && job.steady ? slotFor(job.track) : null;
    if ((slot !== null || job.track === null) && job.hide.length > 0) {
      drawn.pen.fillStyle = hideColour;
      for (const other of job.hide) drawn.pen.fillRect(((other.x - box.x) * out.width) / box.w, ((other.y - box.y) * out.height) / box.h, (other.w * out.width) / box.w, (other.h * out.height) / box.h);
    }
    if (needsPixels(recipe)) {
      const pixels = drawn.pen.getImageData(0, 0, out.width, out.height);
      if (table !== null) applyLevels(pixels.data, table);
      if (recipe.tint === true) applyTint(pixels.data, tint);
      drawn.pen.putImageData(pixels, 0, 0);
    }
    let result;
    if (slot === null) result = tracker.detect(drawn.canvas);
    else {
      slot.at = Math.max(slot.at + 1, Math.round(now));
      result = slot.hands.detectForVideo(drawn.canvas, slot.at);
    }
    return result.landmarks.map((landmarks, index) => {
      const hand = result.handedness[index]?.[0];
      const points = landmarks.map((one) => [one.x, one.y, one.z] as Point);
      return { points, sure: hand?.score ?? 0, right: recipe.tint === true ? palmRight(points) : hand?.categoryName === "Right" };
    });
  };

  return {
    delegate,
    track(source, width, height, now) {
      const picture = { width, height };
      const began = performance.now();
      const next = thumb(source);
      if (sameThumb(grey, next) && now - freshAt < sameFrameMs) return { hands: [], ms: performance.now() - began, jobs: 0, following: follower.following(), fresh: false };
      const heat = heatOf(grey, next);
      grey = next;
      freshAt = now;
      const jobs = follower.plan(picture, now, msPerJob, follower.following() < followSettings.mostHands ? heat : undefined);
      const found = jobs.map((job) => run(source, job, now));
      const seen = follower.take(jobs, found, picture, now);
      const alive = follower.ids();
      for (const slot of slots) if (slot.track !== null && !alive.includes(slot.track)) slot.track = null;
      const ms = performance.now() - began;
      if (jobs.length > 0 && jobs.every((job) => job.track === null)) msPerJob += (ms / jobs.length - msPerJob) * (msPerJob === 0 ? 1 : msShare);
      return { hands: seen, ms, jobs: jobs.length, following: follower.following(), fresh: true };
    },
    expect(hand) {
      follower.expect(hand);
    },
    grey(on) {
      recipe = on ? recipeFor(true) : plain;
      levelled = recipe.low > 0 || recipe.high < 255 || recipe.gamma !== 1;
      table = levelled ? levelTable(recipe) : null;
    },
    close() {
      tracker.close();
      for (const slot of slots) slot.hands.close();
      slots.length = 0;
      surfaces.clear();
    },
  };
}
