import { fitWords, sizeWords } from "./model/bed.js";
import { measureWords } from "./model/measure.js";
import { filePath, meshPath, notReadLine, readMesh, type MeshHeader } from "./model/view.js";
import type { Hooks, Model3d } from "./model/viewer3d.js";

export type Opened = { viewer: Model3d; header: MeshHeader | null; about(): { size: string; fit: string | null }; close(): void };
export type OpenFailed = { failed: "no 3d" | "not read"; says: string };
export type Asked = { id: string; type: "3mf" | "stl"; plate: number | null; colour?: string | null };

export const thumbSide = 384;

export async function loadInto(viewer: Model3d, asked: Asked, get: typeof fetch = fetch): Promise<MeshHeader | null | OpenFailed> {
  let response: Response;
  try {
    response = await get(asked.type === "stl" ? filePath(asked.id) : meshPath(asked.id, asked.plate));
  } catch {
    return { failed: "not read", says: "The hub couldn't be reached for this model." };
  }
  if (!response.ok) {
    const reply: unknown = await response.json().catch(() => null);
    const says = typeof reply === "object" && reply !== null && typeof (reply as { error?: unknown }).error === "string" ? `${(reply as { error: string }).error}.` : notReadLine;
    return { failed: "not read", says };
  }
  let bytes: ArrayBuffer;
  try {
    bytes = await response.arrayBuffer();
  } catch {
    return { failed: "not read", says: "The model stopped part way through arriving from the hub." };
  }
  if (asked.type === "stl") return viewer.setStl(bytes, asked.colour) ? null : { failed: "not read", says: notReadLine };
  const mesh = readMesh(bytes);
  if (mesh === null || !viewer.setMesh(mesh, asked.colour)) return { failed: "not read", says: notReadLine };
  return mesh.header;
}

export function aboutIt(viewer: Pick<Model3d, "size">): { size: string; fit: string | null } {
  const size = viewer.size();
  return size === null ? { size: "", fit: null } : { size: `${sizeWords(size)}.`, fit: fitWords(size) };
}

export async function openModel(canvas: HTMLCanvasElement, asked: Asked, hooks: Hooks & { said?: (words: string) => void } = {}, get: typeof fetch = fetch): Promise<Opened | OpenFailed> {
  const { createModel3d } = await import("./model/viewer3d.js");
  const viewer = createModel3d(canvas, { ...hooks, measured: (marks) => (hooks.measured ?? ((now) => hooks.said?.(measureWords(now))))(marks) });
  if (viewer === null) return { failed: "no 3d", says: "" };
  viewer.resize();
  const loaded = await loadInto(viewer, asked, get);
  if (loaded !== null && "failed" in loaded) {
    viewer.dispose();
    return loaded;
  }
  const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(() => viewer.resize()) : null;
  watcher?.observe(canvas);
  return {
    viewer,
    header: loaded,
    about: () => aboutIt(viewer),
    close() {
      watcher?.disconnect();
      viewer.dispose();
    },
  };
}

export async function sendThumb(viewer: Model3d, id: string, send: typeof fetch = fetch): Promise<boolean> {
  const blob = await viewer.snapshot(thumbSide);
  if (blob === null || blob.size > 600 * 1024) return false;
  try {
    return (await send(`/api/model-library/${id}/picture`, { method: "POST", headers: { "Content-Type": "image/png" }, body: blob })).ok;
  } catch {
    return false;
  }
}
