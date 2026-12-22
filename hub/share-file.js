// @ts-check
import { shareAtHeader, shareCache, shareKeepMs, shareKey, shareNameHeader, sharedKind } from "./share-worker.js";

/**
 * @typedef {{ name: string, kind: "3mf" | "stl" | null, blob: Blob }} SharedFile
 * @typedef {{ ok: true, title: string, sliced: boolean } | { ok: false, status: number, words: string }} SharedSent
 * @typedef {{ open(name: string): Promise<{ match(key: string): Promise<Response | undefined> }>, delete(name: string): Promise<boolean> }} CachesLike
 */

/**
 * @param {string} search
 * @returns {"file" | "big" | "failed" | "other" | "refused" | null}
 */
export function sharedFileState(search) {
  const value = new URLSearchParams(search).get("file");
  return value === "file" || value === "big" || value === "failed" || value === "other" || value === "refused" ? value : null;
}

export const sharedOtherWords = "Home Hub keeps 3MF and STL models, and that file is neither, so it wasn't kept.";
export const sharedRefusedWords = "That didn't come from your phone's share sheet: a web page tried to hand Home Hub something, so nothing was taken.";
export const sharedFromWords = "This file reached Home Hub through a share a moment ago. Keep it only if you just shared it yourself.";

/**
 * @param {string} name
 * @returns {string}
 */
export function plainName(name) {
  const last = name.replace(/^.*[\\/]/, "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, "").trim();
  return [...last].slice(-80).join("") || "model";
}

/**
 * @param {number} bytes
 * @returns {string}
 */
export function fileSizeWords(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * @param {string} title
 * @param {boolean} sliced
 * @returns {string}
 */
export function keptWords(title, sliced) {
  return sliced ? `Kept in your models: ${title}. It's a sliced file, so it's marked as ready for the printer.` : `Kept in your models: ${title}.`;
}

/**
 * @param {CachesLike} store
 * @param {number} [now]
 * @returns {Promise<SharedFile | null>}
 */
export async function takeSharedFile(store, now = Date.now()) {
  try {
    const found = await (await store.open(shareCache)).match(shareKey);
    if (found === undefined) return null;
    const at = Number(found.headers.get(shareAtHeader) ?? "");
    if (!Number.isFinite(at) || at <= 0 || now - at > shareKeepMs || at - now > shareKeepMs) {
      await store.delete(shareCache);
      return null;
    }
    let name = "model";
    try {
      name = plainName(decodeURIComponent(found.headers.get(shareNameHeader) ?? ""));
    } catch {
      name = "model";
    }
    const blob = await found.blob();
    return blob.size === 0 ? null : { name, kind: sharedKind(name), blob };
  } catch {
    return null;
  }
}

/**
 * @param {CachesLike} store
 */
export async function forgetSharedFile(store) {
  await store.delete(shareCache).catch(() => false);
}

/**
 * @param {SharedFile} file
 * @param {typeof fetch} send
 * @returns {Promise<SharedSent>}
 */
export async function sendSharedFile(file, send) {
  try {
    const response = await send("/api/model-library/upload", { method: "POST", headers: { "Content-Type": "application/octet-stream", "File-Name": encodeURIComponent(file.name), "Shared-From": "share" }, body: file.blob });
    /** @type {any} */
    const reply = await response.json().catch(() => null);
    if (!response.ok || typeof reply?.model?.title !== "string") return { ok: false, status: response.status, words: typeof reply?.error === "string" ? reply.error.replace(/\.$/, "") : `the hub replied ${response.status}` };
    return { ok: true, title: reply.model.title, sliced: reply.model.sliced === true };
  } catch {
    return { ok: false, status: 0, words: "the hub couldn't be reached, so share it again when you're on the home network or Tailscale" };
  }
}
