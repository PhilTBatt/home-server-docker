import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { PersonalStore } from "../privacy/stores.js";
import { dayAfter, dayPattern } from "../rtt/clock.js";

export const platformsFile = "/data/train-explorer/platforms.json";
export const keptPlatformDays = 60;
export const mostSlots = 500;
export const seenPerSlot = 10;
export const fewestForUsual = 2;
export const mostPlatformsBytes = 256 * 1024;

export type Seen = { day: string; platform: string };
export type Slots = Map<string, Seen[]>;
export type PlatformMemory = {
  load(): Promise<void>;
  usual(code: string, booked: string): string | null;
  note(code: string, booked: string, platform: string, day: string): void;
  saved(): Promise<void>;
  kept(): { slots: number; sightings: number; oldest: string | null };
  forget(): Promise<void>;
};

export function slotKey(code: string, booked: string): string {
  return createHash("sha256").update(`platform|${code.toUpperCase()}|${booked}`).digest("hex").slice(0, 20);
}

export function usualOf(seen: readonly Seen[]): string | null {
  if (seen.length < fewestForUsual) return null;
  const counts = new Map<string, { count: number; last: number }>();
  seen.forEach((one, i) => counts.set(one.platform, { count: (counts.get(one.platform)?.count ?? 0) + 1, last: i }));
  const best = [...counts.entries()].sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last)[0];
  return best[1].count >= fewestForUsual ? best[0] : null;
}

export function readPlatformsFile(text: string): Slots | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const slots = (body as Record<string, unknown>).slots;
  if (typeof slots !== "object" || slots === null || Array.isArray(slots)) return null;
  const read: Slots = new Map();
  for (const [key, list] of Object.entries(slots)) {
    if (!/^[0-9a-f]{20}$/.test(key) || !Array.isArray(list) || list.length > seenPerSlot) return null;
    const seen: Seen[] = [];
    for (const one of list) {
      if (typeof one !== "object" || one === null || Array.isArray(one)) return null;
      const { day, platform } = one as Record<string, unknown>;
      if (typeof day !== "string" || !dayPattern.test(day) || typeof platform !== "string" || !/^[A-Z0-9]{1,5}$/.test(platform)) return null;
      seen.push({ day, platform });
    }
    read.set(key, seen);
  }
  return read.size > mostSlots ? null : read;
}

export function trimmed(slots: Slots, today: string): Slots {
  const oldest = dayAfter(today, -keptPlatformDays);
  const kept: Slots = new Map();
  for (const [key, seen] of slots) {
    const fresh = seen.filter((one) => one.day >= oldest).slice(-seenPerSlot);
    if (fresh.length > 0) kept.set(key, fresh);
  }
  const newest = (seen: Seen[]) => seen[seen.length - 1]?.day ?? "";
  return new Map([...kept.entries()].sort((a, b) => (newest(b[1]) < newest(a[1]) ? -1 : newest(b[1]) > newest(a[1]) ? 1 : 0)).slice(0, mostSlots));
}

export function createPlatformMemory(options: { file?: string; memoryOnly?: boolean; save?: (file: string, text: string) => Promise<void>; log?: (facts: Record<string, number | string>) => void } = {}): PlatformMemory {
  const file = options.file ?? platformsFile;
  const save =
    options.save ??
    (options.memoryOnly === true ? async () => {} : async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let slots: Slots = new Map();
  let loaded: Promise<void> | null = null;
  let queue: Promise<void> = Promise.resolve();
  const write = () => {
    const text = JSON.stringify({ slots: Object.fromEntries(slots) });
    queue = queue.then(
      () => save(file, text).catch(() => options.log?.({ platforms: "not saved" })),
      () => undefined,
    );
  };
  return {
    load() {
      loaded ??= (async () => {
        if (options.memoryOnly === true) return;
        try {
          const size = (await stat(file)).size;
          if (size > mostPlatformsBytes) {
            options.log?.({ platforms: "too big", bytes: size });
            return;
          }
          const read = readPlatformsFile(await readFile(file, "utf8"));
          if (read === null) options.log?.({ platforms: "unreadable" });
          else slots = read;
        } catch {
          slots = new Map();
        }
      })();
      return loaded;
    },
    usual(code, booked) {
      return usualOf(slots.get(slotKey(code, booked)) ?? []);
    },
    note(code, booked, platform, day) {
      const key = slotKey(code, booked);
      const seen = slots.get(key) ?? [];
      if (seen.some((one) => one.day === day)) return;
      slots.set(key, [...seen, { day, platform }]);
      slots = trimmed(slots, day);
      write();
    },
    saved: () => queue,
    kept() {
      const all = [...slots.values()].flat();
      const oldest = all.reduce<string | null>((low, one) => (low === null || one.day < low ? one.day : low), null);
      return { slots: slots.size, sightings: all.length, oldest };
    },
    async forget() {
      slots = new Map();
      await queue;
      if (options.memoryOnly !== true) await rm(file, { force: true });
    },
  };
}

export function platformStore(memory: PlatformMemory, file = platformsFile): PersonalStore {
  return {
    id: "train-platforms",
    title: "Usual platforms",
    holds: "For trains you looked up in the train explorer: each stop's confirmed platform by day, filed under a hash of the station's code and the train's time there, never the station's name",
    kept: `${keptPlatformDays} days, at most ${seenPerSlot} days a stop and ${mostSlots} stops`,
    place: "disk",
    async count() {
      await memory.load();
      const held = memory.kept();
      let bytes: number | null = 0;
      try {
        bytes = (await stat(file)).size;
      } catch {
        bytes = 0;
      }
      return { items: held.sightings, unit: "platforms", bytes, oldest: held.oldest };
    },
    async forget() {
      await memory.forget();
      return "forgot";
    },
  };
}
