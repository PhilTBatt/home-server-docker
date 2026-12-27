import { jpegOf, type Picture } from "./send-frame.js";
import type { LookPost } from "./types.js";

export const lookPath = "/api/benchcam/look";
export const lookHeader = "bench-look";
export const lookSendMs = 25_000;
export const mostLookBytes = 1_500_000;
export const lookQualities: readonly number[] = [0.88, 0.7, 0.5];

export function lookHeaderOf(post: LookPost): string {
  return btoa(JSON.stringify(post)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export type LookSent = { status: number; words: string };

export async function sendJpeg(jpeg: Blob, post: LookPost): Promise<LookSent> {
  if (jpeg.size > mostLookBytes) return { status: 413, words: "" };
  try {
    const reply = await fetch(lookPath, { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(lookSendMs), headers: { "content-type": "image/jpeg", [lookHeader]: lookHeaderOf(post) }, body: jpeg });
    const json: unknown = await reply.json().catch(() => null);
    const error = typeof json === "object" && json !== null ? (json as Record<string, unknown>).error : undefined;
    return { status: reply.status, words: typeof error === "string" ? error.slice(0, 200) : "" };
  } catch {
    return { status: 0, words: "" };
  }
}

export async function sendLook(picture: Picture, post: LookPost): Promise<LookSent> {
  const jpeg = await jpegOf(picture, lookQualities, mostLookBytes).catch(() => null);
  return jpeg === null ? { status: 413, words: "" } : sendJpeg(jpeg, post);
}
