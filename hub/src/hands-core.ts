import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { greyOf, heatHigh, heatOf, heatWide, outSize, type Box, type Point } from "../hands-crop.js";
import { createFollower, followSettings, type Found, type Seen } from "../hands-follow.js";
import { applyLevels, levelTable, needsPixels, prepareRecipe, type Recipe } from "../hands-prepare.js";

export type CoreOptions = { wasmFolder: string; modelFile: string; expectHand?: number; recipe?: Recipe };
export type Tracked = { hands: Seen[]; ms: number; jobs: number; following: number };
export type Core = { delegate: "GPU" | "CPU"; track: (source: CanvasImageSource, width: number, height: number, now: number) => Tracked; expect: (hand: number) => void; close: () => void };
export type FailWhy = "blocked" | "missing" | "failed";
export type Violation = { effectiveDirective?: string; violatedDirective?: string };

export const wasmLoaderName = "vision_wasm_module_internal.js";
export const wasmBinaryName = "vision_wasm_module_internal.wasm";
export const msShare = 0.2;
export const probeSide = 192;
export const gpuSlowMs = 150;
export const policyWaitMs = 50;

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
  const make = async (delegate: "GPU" | "CPU"): Promise<HandLandmarker> => {
    const loaded = (await import(loader)) as { default: unknown };
    scope.ModuleFactory = loaded.default;
    return Maker.createFromOptions(fileset, { baseOptions: { modelAssetPath: options.modelFile, delegate }, runningMode: "IMAGE", numHands: 2 });
  };
  let delegate: "GPU" | "CPU" = "CPU";
  let hands: HandLandmarker | null = null;
  if (!softwareDrawn(rendererName())) {
    try {
      const quick = await make("GPU");
      const probe = surface(probeSide, probeSide);
      quick.detect(probe.canvas);
      const began = performance.now();
      quick.detect(probe.canvas);
      if (performance.now() - began <= gpuSlowMs) {
        hands = quick;
        delegate = "GPU";
      } else quick.close();
    } catch (error) {
      if (whyFailed(error) !== "failed") throw error;
    }
  }
  const made = hands ?? (await make("CPU"));
  const tracker = made;
  const follower = createFollower();
  follower.expect(options.expectHand ?? 0);
  const recipe = options.recipe ?? prepareRecipe;
  const table = needsPixels(recipe) ? levelTable(recipe) : null;
  const surfaces = new Map<string, Surface>();
  const small = surface(heatWide, heatHigh, true);
  let grey: Uint8Array | null = null;
  let msPerJob = 0;

  const moved = (source: CanvasImageSource): Uint8Array => {
    small.pen.drawImage(source, 0, 0, heatWide, heatHigh);
    const next = greyOf(small.pen.getImageData(0, 0, heatWide, heatHigh).data);
    const heat = heatOf(grey, next);
    grey = next;
    return heat;
  };

  const run = (source: CanvasImageSource, box: Box): Found[] => {
    const out = outSize(box);
    const key = `${out.width}x${out.height}`;
    let drawn = surfaces.get(key);
    if (drawn === undefined) {
      drawn = surface(out.width, out.height);
      surfaces.set(key, drawn);
    }
    if (recipe.filter !== "none" && "filter" in drawn.pen) drawn.pen.filter = recipe.filter;
    drawn.pen.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
    if (table !== null) {
      const pixels = drawn.pen.getImageData(0, 0, out.width, out.height);
      applyLevels(pixels.data, table);
      drawn.pen.putImageData(pixels, 0, 0);
    }
    const result = tracker.detect(drawn.canvas);
    return result.landmarks.map((landmarks, index) => {
      const hand = result.handedness[index]?.[0];
      return { points: landmarks.map((one) => [one.x, one.y, one.z] as Point), sure: hand?.score ?? 0, right: hand?.categoryName === "Right" };
    });
  };

  return {
    delegate,
    track(source, width, height, now) {
      const picture = { width, height };
      const began = performance.now();
      const jobs = follower.plan(picture, now, msPerJob, follower.following() < followSettings.mostHands ? moved(source) : undefined);
      const found = jobs.map((job) => run(source, job.box));
      const seen = follower.take(jobs, found, picture, now);
      const ms = performance.now() - began;
      if (jobs.length > 0) msPerJob += (ms / jobs.length - msPerJob) * (msPerJob === 0 ? 1 : msShare);
      return { hands: seen, ms, jobs: jobs.length, following: follower.following() };
    },
    expect(hand) {
      follower.expect(hand);
    },
    close() {
      tracker.close();
      surfaces.clear();
    },
  };
}
