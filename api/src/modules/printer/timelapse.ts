import { join } from "node:path";
import { createFileStore, type FileStore } from "../workshop/files.js";
import { isJpeg } from "./camera.js";
import { frameIdPattern } from "./frames.js";

export const lapseFolder = "timelapses";
export const mostLapseFrames = 240;
export const mostLapseFrameBytes = 512 * 1024;
export const mostLapseBytes = 1024 * 1024 * 1024;
export const mostLapseFiles = 12_000;
export const lapseFreshMs = 10_000;
export const lapseFps = 10;
export const mostLayer = 999_999;
export const lapseFilePattern = /^([0-9a-f]{12})-(\d{6})\.jpg$/;

export type LapseFrame = { jpeg: Buffer; at: number };
export type LapseKept = "kept" | "no picture" | "stale" | "big" | "not a picture" | "between" | "not kept";
export type Lapses = {
  store: FileStore;
  layer(id: string, layer: number, layers: number | null, frame: LapseFrame | null): Promise<LapseKept>;
  close(id: string, jpeg: Buffer | null): Promise<LapseKept>;
  frames(id: string): Promise<number[]>;
  read(id: string, layer: number): Promise<Buffer | null>;
  tidy(known: ReadonlySet<string>): Promise<string[]>;
  kept(): Promise<{ items: number; frames: number; bytes: number; oldest: string | null }>;
  forget(): Promise<void>;
  settled(): Promise<void>;
};
export type LapseOptions = { dir: string; now?: () => number; mostFrames?: number; mostBytes?: number; mostFrameBytes?: number; mostFiles?: number };

type Held = { layers: number[]; sizes: Map<number, number>; at: string; stride: number };

export function lapseFileOf(id: string, layer: number): string {
  return `${id}-${String(layer).padStart(6, "0")}.jpg`;
}

export function strideFor(layers: number | null, most: number): number {
  return layers !== null && Number.isInteger(layers) && layers > most ? Math.ceil(layers / most) : 1;
}

export function strideOf(layers: readonly number[]): number {
  let least = 0;
  for (let index = 1; index < layers.length; index++) {
    const gap = layers[index] - layers[index - 1];
    if (gap > 0 && (least === 0 || gap < least)) least = gap;
  }
  return Math.max(1, least);
}

export function thinned(layers: readonly number[]): { keep: number[]; drop: number[] } {
  return { keep: layers.filter((_, index) => index % 2 === 0), drop: layers.filter((_, index) => index % 2 === 1) };
}

export function createLapses(options: LapseOptions): Lapses {
  const now = options.now ?? (() => Date.now());
  const most = options.mostFrames ?? mostLapseFrames;
  const mostBytes = options.mostBytes ?? mostLapseBytes;
  const mostFrameBytes = options.mostFrameBytes ?? mostLapseFrameBytes;
  const mostFiles = options.mostFiles ?? mostLapseFiles;
  const store = createFileStore({ dir: join(options.dir, lapseFolder), mostBytes: mostBytes + (most + 1) * mostFrameBytes, mostFiles: mostFiles + most + 1, mostFileBytes: mostFrameBytes, now: () => new Date(now()) });
  let held: Map<string, Held> | null = null;
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next.catch((error: unknown) => {
      held = null;
      throw error;
    });
  }

  async function all(): Promise<Map<string, Held>> {
    if (held !== null) return held;
    const found = new Map<string, Held>();
    for (const file of await store.list()) {
      const parts = lapseFilePattern.exec(file.name);
      if (parts === null) continue;
      const one = found.get(parts[1]) ?? { layers: [], sizes: new Map<number, number>(), at: file.at, stride: 1 };
      one.layers.push(Number(parts[2]));
      one.sizes.set(Number(parts[2]), file.bytes);
      if (file.at > one.at) one.at = file.at;
      found.set(parts[1], one);
    }
    for (const one of found.values()) {
      one.layers.sort((a, b) => a - b);
      one.stride = strideOf(one.layers);
    }
    held = found;
    return found;
  }

  const bytesOf = (one: Held) => [...one.sizes.values()].reduce((sum, size) => sum + size, 0);

  async function drop(id: string, one: Held, layers: readonly number[]): Promise<boolean> {
    let gone = true;
    for (const layer of layers) {
      await store.remove(lapseFileOf(id, layer)).catch(() => (gone = false));
      one.sizes.delete(layer);
    }
    one.layers = one.layers.filter((layer) => !layers.includes(layer));
    return gone;
  }

  async function trim(found: Map<string, Held>, running: string): Promise<void> {
    const total = () => [...found.values()].reduce((sum, one) => sum + bytesOf(one), 0);
    const files = () => [...found.values()].reduce((sum, one) => sum + one.layers.length, 0);
    const oldest = [...found.entries()].filter(([id]) => id !== running).sort((a, b) => (a[1].at === b[1].at ? (a[0] < b[0] ? -1 : 1) : a[1].at < b[1].at ? -1 : 1));
    for (const [id, one] of oldest) {
      if (total() <= mostBytes && files() <= mostFiles) return;
      await drop(id, one, [...one.layers]);
      found.delete(id);
    }
  }

  async function save(id: string, layer: number, jpeg: Buffer, stride: number | null): Promise<LapseKept> {
    if (jpeg.length > mostFrameBytes) return "big";
    if (!isJpeg(jpeg)) return "not a picture";
    const found = await all();
    const one = found.get(id) ?? { layers: [], sizes: new Map<number, number>(), at: new Date(now()).toISOString(), stride: 1 };
    const last = one.layers.at(-1);
    if (stride !== null) one.stride = Math.max(one.stride, stride);
    if (last !== undefined && (layer <= last || (stride !== null && layer - last < one.stride))) return "between";
    const keep = new Set([...found.entries()].flatMap(([other, kept]) => kept.layers.map((at) => lapseFileOf(other, at))));
    let stored;
    try {
      stored = await store.put(lapseFileOf(id, layer), jpeg, keep);
    } catch {
      return "not kept";
    }
    one.layers.push(layer);
    one.sizes.set(layer, stored.bytes);
    one.at = stored.at;
    found.set(id, one);
    if (one.layers.length > most) {
      await drop(id, one, thinned(one.layers).drop);
      one.stride *= 2;
    }
    await trim(found, id);
    return "kept";
  }

  const good = (id: string, layer: number) => frameIdPattern.test(id) && Number.isInteger(layer) && layer >= 0 && layer <= mostLayer;

  return {
    store,
    layer: (id, layer, layers, frame) =>
      inTurn(async () => {
        if (!good(id, layer)) return "not kept";
        if (frame === null) return "no picture";
        const age = now() - frame.at;
        if (age < 0 || age > lapseFreshMs) return "stale";
        return save(id, layer, frame.jpeg, strideFor(layers, most));
      }),
    close: (id, jpeg) =>
      inTurn(async () => {
        if (!frameIdPattern.test(id)) return "not kept";
        if (jpeg === null) return "no picture";
        const last = (await all()).get(id)?.layers.at(-1);
        if (last === undefined || last >= mostLayer) return "between";
        return save(id, last + 1, jpeg, null);
      }),
    frames: (id) => inTurn(async () => (frameIdPattern.test(id) ? [...((await all()).get(id)?.layers ?? [])] : [])),
    async read(id, layer) {
      if (!good(id, layer)) return null;
      try {
        const bytes = await store.read(lapseFileOf(id, layer));
        return bytes !== null && isJpeg(bytes) ? bytes : null;
      } catch {
        return null;
      }
    },
    tidy: (known) =>
      inTurn(async () => {
        const found = await all();
        const gone: string[] = [];
        let left = false;
        for (const [id, one] of [...found.entries()]) {
          if (known.has(id)) continue;
          if (!(await drop(id, one, [...one.layers]))) left = true;
          found.delete(id);
          gone.push(id);
        }
        if (left) throw new Error("some timelapse pictures couldn't be deleted");
        return gone;
      }),
    kept: () =>
      inTurn(async () => {
        held = null;
        const found = [...(await all()).values()];
        return { items: found.length, frames: found.reduce((sum, one) => sum + one.layers.length, 0), bytes: await store.bytes(), oldest: found.reduce<string | null>((least, one) => (least === null || one.at < least ? one.at : least), null) };
      }),
    forget: () =>
      inTurn(async () => {
        held = null;
        for (const file of await store.list()) await store.remove(file.name);
      }),
    settled: () => inTurn(async () => undefined),
  };
}
