import { drawBeside, drawSheet, jpegOf, wholeOrbit } from "./pictures.js";
import { openShower, type NotShown } from "./show.js";

export type PieceShow = {
  drawStep(canvas: HTMLCanvasElement, step: number): void;
  beside(photo: CanvasImageSource, width: number, height: number, step: number, holding: boolean): Promise<Blob | null>;
  close(): void;
};
export type Wrote = { ok: true } | { ok: false; says: string };
export type WriteOptions = { get?: typeof fetch; wait?: (ms: number) => Promise<void>; shower?: typeof openShower };

export const drawingSide = 640;
export const askEveryMs = 2_000;
export const askMostMs = 6 * 60_000;
export const noPicturesSays = "This phone couldn't draw the pieces, so there's nothing to show Claude. You can still write the steps yourself.";
export const notReachedSays = "The hub couldn't be reached. Try again in a moment.";
export const tooLongSays = "Nothing came back in time. Try again in a moment.";

export function stepHeading(places: "real" | "rough", step: number): string {
  return places === "rough" ? `DRAWING: roughly how it looks, step ${step}` : `DRAWING: how it should look after step ${step}`;
}

function offPage(side = drawingSide): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  return canvas;
}

const shown = { still: true, pixelRatio: 1 } as const;

export async function openPieces(id: string, get: typeof fetch = fetch): Promise<PieceShow | NotShown> {
  const canvas = offPage();
  const shower = await openShower(canvas, id, { view: shown, orbit: wholeOrbit, get });
  if ("failed" in shower) return shower;
  const after = (step: number): void => {
    shower.viewer.look(wholeOrbit);
    shower.show(step, "after");
    shower.viewer.now();
  };
  return {
    drawStep(target, step) {
      after(step);
      const pen = target.getContext("2d");
      if (pen === null) return;
      const side = Math.min(target.width, target.height);
      pen.clearRect(0, 0, target.width, target.height);
      pen.drawImage(canvas, (target.width - side) / 2, (target.height - side) / 2, side, side);
    },
    async beside(photo, width, height, step, holding) {
      let drawing: HTMLCanvasElement | null = canvas;
      if (holding) drawing = drawSheet(shower, shower.scene, canvas, null);
      else after(step);
      const both = drawing === null ? null : drawBeside(photo, width, height, drawing, holding ? "DRAWINGS: every piece, with its number" : stepHeading(shower.scene.places, step));
      return both === null ? null : jpegOf(both);
    },
    close: () => shower.close(),
  };
}

function wordsOf(reply: unknown, status: number): string {
  const error = typeof reply === "object" && reply !== null ? (reply as { error?: unknown }).error : null;
  return typeof error === "string" ? `${error.replace(/\.$/, "")}.` : `The API replied ${status}.`;
}

export async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

export async function piecesPicture(id: string, title: string, options: WriteOptions = {}): Promise<Blob | null> {
  const canvas = offPage(512);
  const shower = await (options.shower ?? openShower)(canvas, id, { view: shown, orbit: wholeOrbit, get: options.get });
  if ("failed" in shower) return null;
  try {
    const sheet = drawSheet(shower, shower.scene, canvas, title);
    return sheet === null ? null : await jpegOf(sheet);
  } finally {
    shower.close();
  }
}

export async function writeSteps(id: string, words: string | null, options: WriteOptions = {}): Promise<Wrote> {
  const send = options.get ?? fetch;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  try {
    const about = await send(`/api/pieces/${id}`, { cache: "no-store" });
    const model: unknown = await about.json().catch(() => null);
    if (!about.ok) return { ok: false, says: wordsOf(model, about.status) };
    const places = (model as { places?: unknown }).places;
    const picture = await piecesPicture(id, places === "real" ? "All of it, put together" : "All of it, as it's printed", options);
    if (picture === null) return { ok: false, says: noPicturesSays };
    const asked = await send(`/api/pieces/${id}/write`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ picture: await base64Of(picture), words: words === null || words.trim() === "" ? null : words }) });
    if (!asked.ok) return { ok: false, says: wordsOf(await asked.json().catch(() => null), asked.status) };
    for (let waited = 0; waited < askMostMs; waited += askEveryMs) {
      await wait(askEveryMs);
      const reply = await send(`/api/pieces/${id}`, { cache: "no-store" }).catch(() => null);
      const now: unknown = await reply?.json().catch(() => null);
      if (reply === null || reply.status >= 500 || (reply.ok && (now ?? null) === null)) continue;
      if (!reply.ok) return { ok: false, says: wordsOf(now, reply.status) };
      const claude = (now as { claude?: { working?: unknown; failed?: unknown } }).claude;
      if (claude?.working === true) continue;
      return typeof claude?.failed === "string" ? { ok: false, says: `${claude.failed.replace(/\.$/, "")}.` } : { ok: true };
    }
    return { ok: false, says: tooLongSays };
  } catch {
    return { ok: false, says: notReachedSays };
  }
}
