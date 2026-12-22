import { join } from "node:path";
import { createFileStore, type FileStore } from "../workshop/files.js";
import { isJpeg, mostFrameBytes } from "./camera.js";

export const framesFolder = "frames";
export const mostFrames = 500;
export const mostFramesBytes = 300 * 1024 * 1024;
export const frameIdPattern = /^[0-9a-f]{12}$/;

export type KeptFrame = { id: string; at: string };
export type LastFrames = {
  store: FileStore;
  keep(id: string, jpeg: Buffer, at?: number): Promise<KeptFrame | null>;
  read(id: string): Promise<Buffer | null>;
  has(id: string): Promise<KeptFrame | null>;
  ids(): Promise<Set<string>>;
  newest(): Promise<KeptFrame | null>;
  remove(id: string): Promise<boolean>;
  kept(): Promise<{ items: number; bytes: number; oldest: string | null }>;
  forget(): Promise<void>;
};

export function frameFileOf(id: string): string {
  return `${id}.jpg`;
}

export function createLastFrames(options: { dir: string; now?: () => Date; mostFiles?: number; mostBytes?: number }): LastFrames {
  const store = createFileStore({ dir: join(options.dir, framesFolder), mostBytes: options.mostBytes ?? mostFramesBytes, mostFiles: options.mostFiles ?? mostFrames, mostFileBytes: mostFrameBytes, now: options.now });
  const idOf = (name: string) => (name.endsWith(".jpg") && frameIdPattern.test(name.slice(0, -4)) ? name.slice(0, -4) : null);

  async function all(): Promise<KeptFrame[]> {
    const found: KeptFrame[] = [];
    for (const file of await store.list()) {
      const id = idOf(file.name);
      if (id !== null) found.push({ id, at: file.at });
    }
    return found;
  }

  return {
    store,
    async keep(id, jpeg, at) {
      if (!frameIdPattern.test(id) || jpeg.length > mostFrameBytes || !isJpeg(jpeg)) return null;
      try {
        const stored = await store.put(frameFileOf(id), jpeg);
        return { id, at: at === undefined ? stored.at : new Date(at).toISOString() };
      } catch {
        return null;
      }
    },
    async read(id) {
      if (!frameIdPattern.test(id)) return null;
      try {
        const bytes = await store.read(frameFileOf(id));
        return bytes !== null && isJpeg(bytes) ? bytes : null;
      } catch {
        return null;
      }
    },
    async has(id) {
      return (await all().catch(() => [])).find((one) => one.id === id) ?? null;
    },
    async ids() {
      return new Set((await all()).map((one) => one.id));
    },
    async newest() {
      return (await all().catch(() => [])).reduce<KeptFrame | null>((latest, one) => (latest === null || one.at > latest.at ? one : latest), null);
    },
    async remove(id) {
      return frameIdPattern.test(id) ? store.remove(frameFileOf(id)).catch(() => false) : false;
    },
    async kept() {
      const found = await all();
      return { items: found.length, bytes: await store.bytes(), oldest: found.reduce<string | null>((least, one) => (least === null || one.at < least ? one.at : least), null) };
    },
    async forget() {
      for (const file of await store.list()) await store.remove(file.name);
    },
  };
}
