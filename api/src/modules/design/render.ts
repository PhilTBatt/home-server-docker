import { cutWhole, unseenCharacters } from "../../unseen.js";
import { stlTriangles } from "../modellibrary/mesh.js";

export const designerUrl = "http://openscad:8080";
export const renderWaitMs = 80_000;
export const mostStlBytes = 33 * 1024 * 1024;
export const mostRenderLog = 600;
export const notRunningSays = "The designer isn't running";
export const busySays = "The designer is busy with another model: try again in a moment";

export type RenderFailure = "not running" | "busy" | "refused" | "render failed" | "too slow" | "too big";
export type Rendered = { stl: Buffer; triangles: number } | { failed: RenderFailure; says: string };
export type Renderer = { render(scad: string, values: Record<string, number>, signal?: AbortSignal): Promise<Rendered>; running(): Promise<boolean> };

export function renderLog(value: unknown): string {
  if (typeof value !== "string") return "";
  const lines = value
    .slice(0, 8000)
    .split("\n")
    .map((line) => line.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim())
    .filter((line) => line !== "");
  return cutWhole(lines.join("\n"), mostRenderLog);
}

async function bytesOf(response: Response, most: number): Promise<Buffer | null> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > most || response.body === null) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const pieces: Buffer[] = [];
  let held = 0;
  for await (const piece of response.body as unknown as AsyncIterable<Uint8Array>) {
    held += piece.length;
    if (held > most) return null;
    pieces.push(Buffer.from(piece));
  }
  return Buffer.concat(pieces);
}

export function createRenderer(options: { fetcher?: typeof fetch; url?: string; waitMs?: number } = {}): Renderer {
  const url = options.url ?? designerUrl;
  const ask = (path: string, init: RequestInit) => (options.fetcher ?? fetch)(`${url}${path}`, { ...init, redirect: "error" });
  return {
    async render(scad, values, signal) {
      const limit = AbortSignal.timeout(options.waitMs ?? renderWaitMs);
      let response: Response;
      try {
        response = await ask("/render", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scad, params: values }), signal: signal === undefined ? limit : AbortSignal.any([signal, limit]) });
      } catch {
        return limit.aborted ? { failed: "too slow", says: "The designer took too long to make it, so it was stopped" } : { failed: "not running", says: notRunningSays };
      }
      try {
        if (response.status === 200) {
          const stl = await bytesOf(response, mostStlBytes);
          const triangles = stl === null ? null : stlTriangles(stl.subarray(0, 84), stl.length);
          if (stl === null) return { failed: "too big", says: "The model came out too big to keep" };
          if (triangles === null) return { failed: "render failed", says: "The designer's reply wasn't an STL model" };
          return { stl, triangles };
        }
        const text = (await bytesOf(response, 16 * 1024))?.toString("utf8") ?? "";
        let reply: unknown = null;
        try {
          reply = JSON.parse(text);
        } catch {
          reply = null;
        }
        const fields = typeof reply === "object" && reply !== null ? (reply as Record<string, unknown>) : {};
        const log = renderLog(fields.log);
        if (response.status === 429) return { failed: "busy", says: busySays };
        if (fields.error === "refused") return { failed: "refused", says: log || "The designer refused that model" };
        if (fields.error === "too slow" || fields.error === "too big") return { failed: fields.error, says: log || "The model couldn't be made" };
        if (response.status === 422 || response.status === 400) return { failed: "render failed", says: log || "OpenSCAD couldn't make that model" };
        return { failed: "not running", says: notRunningSays };
      } catch {
        return { failed: "not running", says: notRunningSays };
      }
    },
    async running() {
      try {
        const response = await ask("/health", { signal: AbortSignal.timeout(2000) });
        await response.body?.cancel().catch(() => {});
        return response.status === 200;
      } catch {
        return false;
      }
    },
  };
}
