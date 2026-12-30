import { lstatSync, readdirSync } from "node:fs";
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

export const storePlaces = ["disk", "memory", "brain", "jarvis"] as const;
export type StorePlace = (typeof storePlaces)[number];
export type StoreCount = { items: number | null; unit: string; bytes: number | null; oldest: string | null };
export type ForgetDone = "forgot" | "asked";
export type PersonalStore = {
  id: string;
  title: string;
  holds: string;
  kept: string;
  place: StorePlace;
  count(now: Date): Promise<StoreCount>;
  forget?: (now: Date) => Promise<ForgetDone>;
  waiting?: () => boolean;
  shown?: () => boolean;
  noForget?: string;
};
export type StoreRow = {
  id: string;
  title: string;
  holds: string;
  kept: string;
  place: StorePlace;
  read: "ok" | "failed";
  items: number | null;
  unit: string;
  bytes: number | null;
  oldest: string | null;
  forget: "yes" | "no" | "waiting";
  why: string | null;
};
export type ForgetResult = { done: ForgetDone; row: StoreRow } | { refused: "unknown" | "no forget" | "waiting" | "failed" };
export type PrivacyStores = {
  add(store: PersonalStore): void;
  has(id: string): boolean;
  ids(): string[];
  list(now: Date): Promise<StoreRow[]>;
  forget(id: string, now: Date): Promise<ForgetResult>;
};

export const storeIdPattern = /^[a-z][a-z0-9-]{1,30}$/;
export const mostStores = 80;
export const countWaitMs = 3_000;
const plainText = /^[\x20-\x7E]{1,240}$/;

export class StoreRefused extends Error {
  constructor(why: string) {
    super(why);
  }
}

function checkStore(store: PersonalStore): void {
  if (!storeIdPattern.test(store.id)) throw new StoreRefused("a store's id is 2 to 31 lowercase letters, digits or dashes");
  for (const words of [store.title, store.holds, store.kept, ...(store.noForget === undefined ? [] : [store.noForget])]) if (!plainText.test(words)) throw new StoreRefused(`the store ${store.id}'s words must be 1 to 240 plain characters`);
  if (!(storePlaces as readonly string[]).includes(store.place)) throw new StoreRefused(`the store ${store.id}'s place isn't one of ${storePlaces.join(", ")}`);
  if (store.forget === undefined && store.noForget === undefined) throw new StoreRefused(`the store ${store.id} needs a forget or a reason it has none`);
}

export async function bytesOn(paths: readonly string[]): Promise<number | null> {
  let total = 0;
  for (const path of paths) {
    let found;
    try {
      found = await stat(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      return null;
    }
    if (found.isFile()) total += found.size;
    else if (found.isDirectory()) {
      let names: string[];
      try {
        names = await readdir(path);
      } catch {
        return null;
      }
      for (const name of names) {
        try {
          const one = await stat(join(path, name));
          if (one.isFile()) total += one.size;
        } catch {
          continue;
        }
      }
    }
  }
  return total;
}

export type Leftover = { id: string; title: string; paths: readonly string[]; holds?: string; forget?: () => Promise<void>; noForget?: string; gone?: true };
export const leftTitle = (title: string) => `${title} (switched off)`;
export const leftHolds = "What it saved while it was switched on, still on the server's disk: nothing reads or trims it while it's off";
export const leftKept = "Until you forget it here, or switch it back on and its own limits apply again";
export const goneTitle = (title: string) => `${title} (taken out)`;
export const goneKept = "Until you forget it here: the part that saved it is gone, so nothing adds to it";

function filesIn(path: string): string[] {
  try {
    const found = lstatSync(path);
    if (found.isFile()) return found.size > 0 ? [path] : [];
    if (!found.isDirectory()) return [];
    return readdirSync(path)
      .map((name) => join(path, name))
      .filter((one) => {
        try {
          const inside = lstatSync(one);
          return inside.isFile() && inside.size > 0;
        } catch {
          return false;
        }
      });
  } catch {
    return [];
  }
}

function sizeOf(file: string): number {
  try {
    return lstatSync(file).size;
  } catch {
    return 0;
  }
}

export const leftOn = (paths: readonly string[]): string[] => paths.flatMap((path) => [...filesIn(path), ...filesIn(`${path}.bad`)]);

export function leftoverStore(left: Leftover): PersonalStore {
  const forget = left.forget;
  return {
    id: left.id,
    title: left.gone === true ? goneTitle(left.title) : leftTitle(left.title),
    holds: left.holds ?? leftHolds,
    kept: left.gone === true ? goneKept : leftKept,
    place: "disk",
    async count() {
      const files = leftOn(left.paths);
      return { items: files.length, unit: "files", bytes: files.reduce((sum, file) => sum + sizeOf(file), 0), oldest: null };
    },
    ...(left.noForget !== undefined
      ? { noForget: left.noForget }
      : {
          async forget() {
            if (forget !== undefined) await forget();
            else for (const file of leftOn(left.paths)) await rm(file, { force: true });
            return "forgot" as const;
          },
        }),
    shown: () => leftOn(left.paths).length > 0,
  };
}

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("slow")), ms)))]).finally(() => clearTimeout(timer));
}

export function createPrivacyStores(options: { forgetOn: boolean; waitMs?: number }): PrivacyStores {
  const stores: PersonalStore[] = [];
  const waitMs = options.waitMs ?? countWaitMs;
  let queue: Promise<unknown> = Promise.resolve();

  const rowOf = async (store: PersonalStore, now: Date): Promise<StoreRow> => {
    const waiting = store.waiting?.() === true;
    const forget = store.forget === undefined || !options.forgetOn ? "no" : waiting ? "waiting" : "yes";
    const why = store.forget === undefined ? (store.noForget ?? null) : options.forgetOn && waiting ? "Asked: Jarvis forgets it at his next report" : null;
    const base = { id: store.id, title: store.title, holds: store.holds, kept: store.kept, place: store.place, forget, why } as const;
    try {
      const count = await within(store.count(now), waitMs);
      return { ...base, read: "ok", items: count.items, unit: count.unit, bytes: count.bytes, oldest: count.oldest };
    } catch {
      return { ...base, read: "failed", items: null, unit: "", bytes: null, oldest: null };
    }
  };

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  return {
    add(store) {
      checkStore(store);
      if (stores.some((one) => one.id === store.id)) throw new StoreRefused(`there's already a store called ${store.id}`);
      if (stores.length >= mostStores) throw new StoreRefused(`at most ${mostStores} stores`);
      stores.push(store);
    },
    has: (id) => stores.some((one) => one.id === id),
    ids: () => stores.filter((store) => store.shown?.() !== false).map((store) => store.id),
    list: (now) => Promise.all(stores.filter((store) => store.shown?.() !== false).map((store) => rowOf(store, now))),
    forget(id, now) {
      return inTurn(async (): Promise<ForgetResult> => {
        const store = stores.find((one) => one.id === id && one.shown?.() !== false);
        if (store === undefined) return { refused: "unknown" };
        if (store.forget === undefined || !options.forgetOn) return { refused: "no forget" };
        if (store.waiting?.() === true) return { refused: "waiting" };
        let done: ForgetDone;
        try {
          done = await store.forget(now);
        } catch {
          return { refused: "failed" };
        }
        return { done, row: await rowOf(store, now) };
      });
    },
  };
}
