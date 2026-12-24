import { randomBytes } from "node:crypto";
import { createPosterCache } from "../mediapage/posters.js";
import type { Picture } from "../mediapage/types.js";
import type { Fetcher } from "./auth.js";

export const coverHost = "i.scdn.co";
export const coverMs = 8_000;
export const coverMostBytes = 1024 * 1024;
export const mostCovers = 60;
export const mostCoverPictures = 24;
export const mostCoverBytes = 6 * 1024 * 1024;
export const coverWidth = 640;
export const coverTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const coverIdPattern = /^[0-9a-f]{16}$/;
export const coverRead = "GET /spotify/cover/:id";

export type Covers = { learn(uri: string, images: unknown): void; idFor(uri: string): string | null; picture(id: string): Promise<Picture | null>; size(): { known: number; pictures: number; bytes: number } };

export function coverAddress(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 200 || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== coverHost || url.port !== "" || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "" || !/^\/image\/[A-Za-z0-9]{16,64}$/.test(url.pathname)) return null;
  return `https://${coverHost}${url.pathname}`;
}

export function bestImage(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  const sized = images.slice(0, 10).flatMap((image) => {
    const url = coverAddress((image as { url?: unknown } | null)?.url);
    const width = (image as { width?: unknown } | null)?.width;
    return url === null ? [] : [{ url, width: typeof width === "number" && Number.isFinite(width) ? width : 0 }];
  });
  const fit = sized.filter((one) => one.width <= coverWidth).sort((a, b) => b.width - a.width)[0];
  return (fit ?? sized.sort((a, b) => a.width - b.width)[0])?.url ?? null;
}

async function fetchCover(address: string, fetcher: Fetcher | undefined, ms: number): Promise<Picture | null> {
  const response = await (fetcher ?? fetch)(address, { redirect: "error", headers: { Accept: coverTypes.join(", ") }, signal: AbortSignal.timeout(ms) });
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (response.status !== 200 || response.body === null || !(coverTypes as readonly string[]).includes(type) || Number(response.headers.get("content-length") ?? "0") > coverMostBytes) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > coverMostBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return size === 0 ? null : { type, body: Buffer.concat(chunks) };
}

export function createCovers(options: { fetcher?: Fetcher; now?: () => number; ms?: number; makeId?: () => string } = {}): Covers {
  const makeId = options.makeId ?? (() => randomBytes(8).toString("hex"));
  const byUri = new Map<string, string>();
  const byAddress = new Map<string, string>();
  const byId = new Map<string, string>();
  const pictures = createPosterCache<string>((address) => fetchCover(address, options.fetcher, options.ms ?? coverMs), options.now, (id) => byId.get(id) ?? null, { pictures: mostCoverPictures, bytes: mostCoverBytes });
  const trim = <Key, Value>(map: Map<Key, Value>, most: number, dropped: (value: Value) => void = () => undefined) => {
    for (const [key, value] of map) {
      if (map.size <= most) return;
      map.delete(key);
      dropped(value);
    }
  };
  return {
    learn(uri, images) {
      const address = bestImage(images);
      byUri.delete(uri);
      if (address === null) return;
      const id = byAddress.get(address) ?? makeId();
      byAddress.delete(address);
      byAddress.set(address, id);
      byId.set(id, address);
      byUri.set(uri, id);
      trim(byAddress, mostCovers, (old) => byId.delete(old));
      trim(byUri, mostCovers);
    },
    idFor(uri) {
      const id = byUri.get(uri);
      return id !== undefined && byId.has(id) ? id : null;
    },
    picture: (id) => (coverIdPattern.test(id) && byId.has(id) ? pictures.get(id) : Promise.resolve(null)),
    size: () => ({ known: byId.size, pictures: pictures.size().entries, bytes: pictures.size().bytes }),
  };
}
