import { newSaveKey, saveKeyHeader } from "../../save-key.js";
import { isObject } from "./api.js";

export const logPath = "/api/workshop-log";
export const photoSendMs = 30_000;
export const photoSide = 1_600;
export const photoQuality = 0.85;
export const freshMs = 10 * 60_000;

export function entryFor(listing: unknown, guide: string | null, title: string, now: number): string | null {
  if (!isObject(listing) || !Array.isArray(listing.entries)) return null;
  for (const entry of listing.entries as unknown[]) {
    if (!isObject(entry) || entry.kind !== "build" || typeof entry.id !== "string" || !/^[0-9a-z-]{4,40}$/.test(entry.id)) continue;
    if (typeof entry.at !== "string" || Math.abs(now - Date.parse(entry.at)) > freshMs) continue;
    if ((guide !== null && entry.guide === guide) || entry.title === title) return entry.id;
  }
  return null;
}

async function stillOf(picture: ImageBitmap): Promise<Blob | null> {
  const k = Math.min(1, photoSide / Math.max(picture.width, picture.height));
  const canvas = new OffscreenCanvas(Math.round(picture.width * k), Math.round(picture.height * k));
  const pen = canvas.getContext("2d");
  if (pen === null) return null;
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: "image/jpeg", quality: photoQuality });
}

export async function sendPhoto(picture: ImageBitmap, guide: string | null, title: string, now: number): Promise<boolean> {
  try {
    const listing = await fetch(logPath, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(photoSendMs) });
    const id = listing.ok ? entryFor(await listing.json(), guide, title, now) : null;
    const jpeg = id === null ? null : await stillOf(picture);
    if (id === null || jpeg === null) return false;
    const reply = await fetch(`${logPath}/${id}/photos`, { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(photoSendMs), headers: { "content-type": "image/jpeg", [saveKeyHeader]: newSaveKey() }, body: jpeg });
    return reply.ok;
  } catch {
    return false;
  }
}
