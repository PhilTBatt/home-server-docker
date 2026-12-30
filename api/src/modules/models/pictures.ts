import { createHash } from "node:crypto";
import type { FileStore } from "../workshop/files.js";
import { PoliteBusy, type Polite } from "./polite.js";
import { printablesMediaHost } from "./printables.js";
import { thingiverseMediaHosts } from "./thingiverse.js";
import { modelAgent, modelCallMs, type ModelPicture } from "./types.js";

export const pictureHosts: readonly string[] = [printablesMediaHost, ...thingiverseMediaHosts];
export const pictureMostBytes = 2 * 1024 * 1024;
export const pictureStoreBytes = 80 * 1024 * 1024;
export const pictureStoreFiles = 400;
export const pictureKnownMost = 800;
export const pictureKeyPattern = /^[0-9a-f]{32}$/;
export const pictureTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type PictureType = (typeof pictureTypes)[number];
export type PictureRead = { type: PictureType; body: Buffer } | "unknown" | "failed";
export type ModelPictures = { keyOf(picture: ModelPicture | null): string | null; read(key: string): Promise<PictureRead>; forget(): Promise<number>; kept(): Promise<{ items: number; bytes: number; oldest: string | null }> };

export function pictureKey(picture: ModelPicture): string {
  return createHash("sha256").update(`${picture.host}\n${picture.path}`).digest("hex").slice(0, 32);
}

export function pictureType(body: Buffer): PictureType | null {
  if (body.length >= 4 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return "image/jpeg";
  if (body.length >= 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (body.length >= 12 && body.subarray(0, 4).toString("latin1") === "RIFF" && body.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

async function cappedBytes(response: Response, most: number): Promise<Buffer | null> {
  const stated = Number(response.headers.get("content-length") ?? "");
  if ((Number.isFinite(stated) && stated > most) || response.body === null) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > most) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export const pictureFailedMs = 60 * 60_000;

export function createModelPictures(options: { store: FileStore; polite: Polite; fetcher?: typeof fetch; now?: () => number; resting?: (host: string) => boolean; log?: (facts: Record<string, string | number>) => void }): ModelPictures {
  const fetcher = options.fetcher ?? ((...sent: Parameters<typeof fetch>) => fetch(...sent));
  const now = options.now ?? Date.now;
  const known = new Map<string, ModelPicture>();
  const failed = new Map<string, number>();
  const missed = (key: string): PictureRead => {
    failed.delete(key);
    failed.set(key, now());
    while (failed.size > pictureKnownMost) failed.delete(failed.keys().next().value as string);
    return "failed";
  };
  const asking = new Map<string, Promise<PictureRead>>();
  let forgotten = 0;
  const nameOf = (key: string) => `${key}.img`;
  const fetched = async (key: string, picture: ModelPicture): Promise<PictureRead> => {
    if (!pictureHosts.includes(picture.host)) return "unknown";
    if (options.resting?.(picture.host) === true) return "failed";
    const before = forgotten;
    try {
      const body = await options.polite.run(async () => {
        const response = await fetcher(`https://${picture.host}${picture.path}`, { method: "GET", headers: { accept: pictureTypes.join(", "), "user-agent": modelAgent }, redirect: "error", signal: AbortSignal.timeout(modelCallMs) });
        const said = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        if (response.status !== 200 || !(pictureTypes as readonly string[]).includes(said)) {
          await response.body?.cancel().catch(() => undefined);
          return null;
        }
        return cappedBytes(response, pictureMostBytes);
      });
      const type = body === null ? null : pictureType(body);
      if (body === null || type === null) {
        options.log?.({ event: "picture refused", host: picture.host });
        return missed(key);
      }
      if (before === forgotten) await options.store.put(nameOf(key), body).catch(() => undefined);
      return { type, body };
    } catch (error) {
      options.log?.({ event: error instanceof PoliteBusy ? "picture busy" : "picture failed", host: picture.host });
      return error instanceof PoliteBusy ? "failed" : missed(key);
    }
  };
  return {
    keyOf(picture) {
      if (picture === null || !pictureHosts.includes(picture.host)) return null;
      const key = pictureKey(picture);
      known.delete(key);
      known.set(key, picture);
      while (known.size > pictureKnownMost) known.delete(known.keys().next().value as string);
      return key;
    },
    async read(key) {
      if (!pictureKeyPattern.test(key)) return "unknown";
      const held = await options.store.read(nameOf(key)).catch(() => null);
      const type = held === null ? null : pictureType(held);
      if (held !== null && type !== null) return { type, body: held };
      const picture = known.get(key);
      if (picture === undefined) return "unknown";
      const failedAt = failed.get(key);
      if (failedAt !== undefined) {
        if (now() - failedAt < pictureFailedMs) return "failed";
        failed.delete(key);
      }
      const already = asking.get(key);
      if (already !== undefined) return already;
      const work = fetched(key, picture).finally(() => asking.delete(key));
      asking.set(key, work);
      return work;
    },
    async forget() {
      forgotten += 1;
      known.clear();
      failed.clear();
      const files = await options.store.list();
      const problems: unknown[] = [];
      let gone = 0;
      for (const file of files) {
        try {
          if (await options.store.remove(file.name)) gone++;
        } catch (error) {
          problems.push(error);
        }
      }
      if (problems.length > 0) throw new Error("some of the model pictures couldn't be deleted");
      return gone;
    },
    async kept() {
      const files = await options.store.list();
      return { items: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0), oldest: files.length === 0 ? null : (files.map((file) => file.at).sort()[0] ?? null) };
    },
  };
}
