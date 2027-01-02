import type { FromScanWorker, ToScanWorker } from "./scan/link.js";
import { lookAt, makeScan, type Shot, type Where } from "./scan/scan.js";
import type { Picture } from "./scan/types.js";
import { smaller } from "./scan/ui/frame.js";

type Lent = { kind: "shot"; shot: Shot } | { kind: "go"; line: number };
type Scope = {
  postMessage: (message: FromScanWorker, moved?: Transferable[]) => void;
  addEventListener(type: "message", listener: (event: { data: ToScanWorker }) => void): void;
};

const scope = globalThis as unknown as Scope;
const kept = new Map<number, Shot>();

function see(work: () => Where | null): Where | null {
  try {
    return work();
  } catch {
    return null;
  }
}

function pixelsOf(bitmap: ImageBitmap, width: number, height: number): Picture {
  const pen = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  if (pen === null) throw new Error("No drawing surface.");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(bitmap, 0, 0, width, height);
  return { width, height, data: pen.getImageData(0, 0, width, height).data };
}

function make(shots: Shot[], line: number): void {
  const out = makeScan(shots, line, (step, share) => scope.postMessage({ kind: "step", step, share }));
  if ("why" in out) return scope.postMessage({ kind: "failed", why: out.why });
  scope.postMessage({ kind: "made", made: out }, [out.positions.buffer as ArrayBuffer, out.indices.buffer as ArrayBuffer]);
}

scope.addEventListener("message", ({ data }) => {
  if (data.kind === "look") {
    const { bitmap } = data;
    const where = see(() => lookAt(pixelsOf(bitmap, bitmap.width, bitmap.height)));
    bitmap.close();
    scope.postMessage({ kind: "looked", id: data.id, where });
  } else if (data.kind === "keep") {
    const { bitmap } = data;
    const where = see(() => {
      const small = smaller(bitmap);
      const found = lookAt(pixelsOf(bitmap, small.width, small.height));
      if (found !== null) kept.set(data.id, { camera: data.camera, picture: pixelsOf(bitmap, bitmap.width, bitmap.height) });
      return found;
    });
    bitmap.close();
    scope.postMessage({ kind: "kept", id: data.id, where });
  } else if (data.kind === "drop") kept.delete(data.id);
  else if (data.kind === "clear") kept.clear();
  else if (data.kind === "make") make([...kept.values()], data.line);
  else if (data.kind === "lend") {
    try {
      for (const shot of kept.values()) data.port.postMessage({ kind: "shot", shot } satisfies Lent);
      data.port.postMessage({ kind: "go", line: data.line } satisfies Lent);
    } catch {
      scope.postMessage({ kind: "short" });
    }
  } else if (data.kind === "borrow") {
    const lent: Shot[] = [];
    data.port.onmessage = (event: MessageEvent<Lent>) => {
      if (event.data.kind === "shot") lent.push(event.data.shot);
      else make(lent, event.data.line);
    };
  }
});
