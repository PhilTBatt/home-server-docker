import { posterMostBytes } from "./ask.js";
import { posterAddress, type PosterAddress, type Picture } from "./types.js";

export const posterKeptMs = 60 * 60 * 1000;
export const posterMissKeptMs = 60 * 1000;
export const mostPosters = 200;
export const mostPosterBytes = 30 * 1024 * 1024;
export const mostMisses = 500;
export const mostPosterAsks = 16;
export const posterTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"] as const;

export type PosterCache = { get: (id: string) => Promise<Picture | null>; size: () => { entries: number; bytes: number } };

export function fitPicture(value: unknown): Picture | null {
  if (typeof value !== "object" || value === null) return null;
  const { type, body } = value as { type?: unknown; body?: unknown };
  if (typeof type !== "string" || !(body instanceof Uint8Array)) return null;
  const plain = type.split(";")[0].trim().toLowerCase();
  if (!plain.startsWith("image/") || !posterTypes.some((one) => one === plain)) return null;
  if (body.byteLength === 0 || body.byteLength > posterMostBytes) return null;
  return { type: plain, body };
}

export function createPosterCache<Address = PosterAddress>(fetchPoster: (address: Address) => Promise<unknown> | null, now: () => number = Date.now, addressOf: (id: string) => Address | null = posterAddress as unknown as (id: string) => Address | null, most: { pictures: number; bytes: number } = { pictures: mostPosters, bytes: mostPosterBytes }): PosterCache {
  const kept = new Map<string, { at: number; picture: Picture }>();
  const misses = new Map<string, number>();
  const asking = new Map<string, Promise<Picture | null>>();
  let bytes = 0;
  let running = 0;
  const waiting: (() => void)[] = [];

  const slot = async (): Promise<() => void> => {
    if (running >= mostPosterAsks) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    let freed = false;
    return () => {
      if (freed) return;
      freed = true;
      const next = waiting.shift();
      if (next === undefined) running -= 1;
      else next();
    };
  };

  const forget = (id: string) => {
    const one = kept.get(id);
    if (one === undefined) return;
    bytes -= one.picture.body.byteLength;
    kept.delete(id);
  };

  const keep = (id: string, picture: Picture) => {
    forget(id);
    kept.set(id, { at: now(), picture });
    bytes += picture.body.byteLength;
    while (kept.size > most.pictures || bytes > most.bytes) {
      const oldest = kept.keys().next().value;
      if (oldest === undefined) break;
      forget(oldest);
    }
  };

  const miss = (id: string) => {
    misses.delete(id);
    misses.set(id, now());
    while (misses.size > mostMisses) {
      const oldest = misses.keys().next().value;
      if (oldest === undefined) break;
      misses.delete(oldest);
    }
  };

  return {
    size: () => ({ entries: kept.size, bytes }),
    get: async (id) => {
      const address = addressOf(id);
      if (address === null) return null;
      const at = now();
      const one = kept.get(id);
      if (one !== undefined) {
        if (at - one.at < posterKeptMs && at >= one.at) {
          kept.delete(id);
          kept.set(id, one);
          return one.picture;
        }
        forget(id);
      }
      const missed = misses.get(id);
      if (missed !== undefined) {
        if (at - missed < posterMissKeptMs && at >= missed) return null;
        misses.delete(id);
      }
      const already = asking.get(id);
      if (already !== undefined) return already;
      const going = slot().then(async (free) => {
        try {
          const asked = fetchPoster(address);
          if (asked === null) return null;
          const picture = fitPicture(await asked);
          if (picture === null) miss(id);
          else keep(id, picture);
          return picture;
        } catch {
          miss(id);
          return null;
        } finally {
          free();
        }
      }).finally(() => asking.delete(id));
      asking.set(id, going);
      return going;
    },
  };
}
