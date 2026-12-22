import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { unseenCharacters } from "../../unseen.js";

export type UseWhy = "print" | "part print" | "by hand" | "not known";
export type SpoolUse = { at: string; print: string | null; grams: number | null; left: number; pence: number | null; why: UseWhy };
export type SpoolColour = { name: string; hex: string };
export type Spool = {
  id: string;
  type: string;
  colour: SpoolColour;
  brand: string | null;
  pricePence: number | null;
  bought: string | null;
  shop: string | null;
  gramsNew: number;
  gramsLeft: number;
  boxed: boolean;
  since: string;
  on: string | null;
  toldOut: boolean;
  added: string;
  uses: SpoolUse[];
};
export type BoxKept = { wetSince: string | null; told: boolean };
export type PrintStart = { print: string; spool: string };
export type StockFile = { v: 1; spools: Spool[]; box: BoxKept; starts: PrintStart[] };
export type SpoolFields = { type: string; colour: SpoolColour; brand: string | null; pricePence: number | null; bought: string | null; shop: string | null; gramsNew: number; gramsLeft: number };
export type EndedPrint = { id: string; result: string; grams: number | null; percent: number | null; filaments: readonly { type: string | null; colour: string | null; grams: number | null }[] };
export type Taken = { spool: string; grams: number | null; why: UseWhy };
export type StockResult<T> = { ok: true; value: T } | { ok: false; why: "damaged" | "full" | "none" | "not kept" };
export type Stock = {
  load(): Promise<void>;
  damaged(): boolean;
  spools(): Spool[];
  box(): BoxKept;
  add(fields: SpoolFields): Promise<StockResult<Spool>>;
  edit(id: string, fields: SpoolFields): Promise<StockResult<Spool>>;
  remove(id: string): Promise<StockResult<true>>;
  putOn(id: string, position: string | null): Promise<StockResult<Spool>>;
  boxed(id: string, inBox: boolean): Promise<StockResult<Spool>>;
  started(print: string, position: string | null): Promise<void>;
  ended(print: EndedPrint): Promise<Taken[]>;
  mark(change: { box?: BoxKept; toldOut?: readonly string[] }): Promise<boolean>;
  costOf(print: string): number | null;
  spoolsOf(print: string): Spool[];
  onChange(listener: (spools: Spool[]) => void): () => void;
  kept(): { items: number; oldest: string | null };
  forget(): Promise<void>;
  settled(): Promise<void>;
};
export type StockOptions = { file: string; now?: () => number; newId?: () => string; save?: (file: string, text: string) => Promise<void>; log?: (event: string) => void };

export const stockFileName = "filament.json";
export const mostSpools = 100;
export const mostUses = 200;
export const mostStarts = 20;
export const mostGrams = 10_000;
export const defaultGrams = 1000;
export const mostPricePence = 100_000;
export const mostType = 24;
export const mostWords = 40;
export const idPattern = /^[0-9a-f]{8}$/;
export const printPattern = /^[0-9a-f]{12}$/;
export const typePattern = /^[A-Za-z0-9][A-Za-z0-9 +_.-]{0,23}$/;
export const hexPattern = /^#[0-9A-F]{6}$/;
export const wordsPattern = /^[A-Za-z0-9][A-Za-z0-9 .,&'()+_/-]{0,39}$/;
export const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
export const positionPattern = /^(external|ams-[0-3]-[0-3])$/;
const whys: readonly string[] = ["print", "part print", "by hand", "not known"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function time(value: unknown): value is string {
  return typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function amount(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most;
}

function day(value: unknown): value is string {
  return typeof value === "string" && dayPattern.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
}

function words(value: unknown): value is string {
  return typeof value === "string" && wordsPattern.test(value) && value.trim() === value;
}

export function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

export function tidy(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > 400) return null;
  const flat = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  return flat === "" || flat.length > most ? null : flat;
}

export function readFields(value: unknown): SpoolFields | null {
  if (!isObject(value) || Object.keys(value).some((key) => !["type", "colour", "brand", "pricePence", "bought", "shop", "gramsNew", "gramsLeft"].includes(key))) return null;
  const type = tidy(value.type, mostType);
  const colour = value.colour;
  if (type === null || !typePattern.test(type) || !isObject(colour) || Object.keys(colour).length !== 2) return null;
  const name = tidy(colour.name, mostWords);
  const hex = typeof colour.hex === "string" ? colour.hex.toUpperCase() : "";
  if (name === null || !wordsPattern.test(name) || !hexPattern.test(hex)) return null;
  const brand = value.brand === null || value.brand === undefined || value.brand === "" ? null : tidy(value.brand, mostWords);
  const shop = value.shop === null || value.shop === undefined || value.shop === "" ? null : tidy(value.shop, mostWords);
  if ((brand === null && typeof value.brand === "string" && value.brand !== "") || (brand !== null && !wordsPattern.test(brand))) return null;
  if ((shop === null && typeof value.shop === "string" && value.shop !== "") || (shop !== null && !wordsPattern.test(shop))) return null;
  const pricePence = value.pricePence === null || value.pricePence === undefined ? null : value.pricePence;
  if (pricePence !== null && !(amount(pricePence, mostPricePence) && Number.isInteger(pricePence))) return null;
  const bought = value.bought === null || value.bought === undefined || value.bought === "" ? null : value.bought;
  if (bought !== null && !day(bought)) return null;
  const gramsNew = value.gramsNew === undefined || value.gramsNew === null ? defaultGrams : value.gramsNew;
  if (!amount(gramsNew, mostGrams) || gramsNew < 1) return null;
  const gramsLeft = value.gramsLeft === undefined || value.gramsLeft === null ? gramsNew : value.gramsLeft;
  if (!amount(gramsLeft, gramsNew)) return null;
  return { type, colour: { name, hex }, brand, pricePence: pricePence as number | null, bought: bought as string | null, shop, gramsNew: tenth(gramsNew), gramsLeft: tenth(gramsLeft) };
}

function readUse(value: unknown): SpoolUse | null {
  if (!isObject(value) || Object.keys(value).length !== 6) return null;
  const { at, print, grams, left, pence, why } = value;
  if (!time(at) || !(print === null || (typeof print === "string" && printPattern.test(print))) || !(grams === null || amount(grams, mostGrams)) || !amount(left, mostGrams)) return null;
  if (!(pence === null || amount(pence, mostPricePence)) || typeof why !== "string" || !whys.includes(why)) return null;
  return { at, print, grams, left, pence, why: why as UseWhy };
}

export function readSpool(value: unknown): Spool | null {
  if (!isObject(value) || Object.keys(value).length !== 15) return null;
  const { id, type, colour, brand, pricePence, bought, shop, gramsNew, gramsLeft, boxed, since, on, toldOut, added, uses } = value;
  if (typeof id !== "string" || !idPattern.test(id) || typeof type !== "string" || !typePattern.test(type) || !isObject(colour) || Object.keys(colour).length !== 2 || !words(colour.name) || typeof colour.hex !== "string" || !hexPattern.test(colour.hex)) return null;
  if (!(brand === null || words(brand)) || !(shop === null || words(shop)) || !(pricePence === null || (amount(pricePence, mostPricePence) && Number.isInteger(pricePence))) || !(bought === null || day(bought))) return null;
  if (!amount(gramsNew, mostGrams) || gramsNew < 1 || !amount(gramsLeft, gramsNew) || typeof boxed !== "boolean" || !time(since) || !time(added) || typeof toldOut !== "boolean") return null;
  if (!(on === null || (typeof on === "string" && positionPattern.test(on))) || (on !== null && boxed) || !Array.isArray(uses) || uses.length > mostUses) return null;
  const read: SpoolUse[] = [];
  for (const one of uses) {
    const use = readUse(one);
    if (use === null) return null;
    read.push(use);
  }
  return { id, type, colour: { name: colour.name, hex: colour.hex }, brand, pricePence, bought, shop, gramsNew, gramsLeft, boxed, since, on, toldOut, added, uses: read };
}

export function readStock(text: string): StockFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 4 || value.v !== 1 || !Array.isArray(value.spools) || value.spools.length > mostSpools || !isObject(value.box) || !Array.isArray(value.starts) || value.starts.length > mostStarts) return null;
  const box = value.box;
  if (Object.keys(box).length !== 2 || !(box.wetSince === null || time(box.wetSince)) || typeof box.told !== "boolean") return null;
  const spools: Spool[] = [];
  const ids = new Set<string>();
  const places = new Set<string>();
  for (const one of value.spools) {
    const spool = readSpool(one);
    if (spool === null || ids.has(spool.id) || (spool.on !== null && places.has(spool.on))) return null;
    ids.add(spool.id);
    if (spool.on !== null) places.add(spool.on);
    spools.push(spool);
  }
  const starts: PrintStart[] = [];
  for (const one of value.starts) {
    if (!isObject(one) || Object.keys(one).length !== 2 || typeof one.print !== "string" || !printPattern.test(one.print) || typeof one.spool !== "string" || !idPattern.test(one.spool)) return null;
    starts.push({ print: one.print, spool: one.spool });
  }
  return { v: 1, spools, box: { wetSince: box.wetSince, told: box.told }, starts };
}

export function sameFilament(a: { type: string | null; hex: string | null }, b: { type: string | null; hex: string | null }): boolean {
  return a.type !== null && b.type !== null && a.hex !== null && b.hex !== null && a.type.trim().toUpperCase() === b.type.trim().toUpperCase() && a.hex.toUpperCase() === b.hex.toUpperCase();
}

export function penceFor(grams: number, spool: Pick<Spool, "pricePence" | "gramsNew">): number | null {
  return spool.pricePence === null ? null : tenth((grams * spool.pricePence) / spool.gramsNew);
}

export function shares(print: EndedPrint, spools: readonly Spool[], started: string | null): Taken[] {
  if (print.result !== "finished" && print.result !== "failed" && print.result !== "stopped") return started === null ? [] : [{ spool: started, grams: null, why: "not known" }];
  const part = print.result !== "finished";
  const scale = !part ? 1 : print.percent === null ? null : Math.min(100, Math.max(0, print.percent)) / 100;
  const why: UseWhy = part ? "part print" : "print";
  const used = print.filaments.filter((one) => one.grams !== null && one.grams > 0);
  if (used.length >= 2) {
    const taken: Taken[] = [];
    let lost = false;
    for (const one of used) {
      const fits = spools.filter((spool) => spool.on !== null && sameFilament({ type: spool.type, hex: spool.colour.hex }, { type: one.type, hex: one.colour }));
      if (fits.length !== 1 || scale === null) lost = true;
      else taken.push({ spool: fits[0].id, grams: tenth((one.grams as number) * scale), why });
    }
    if (lost && started !== null && !taken.some((one) => one.spool === started)) taken.push({ spool: started, grams: null, why: "not known" });
    return taken;
  }
  if (started === null) return [];
  const whole = print.grams ?? (used.length === 1 ? used[0].grams : null);
  if (whole === null || scale === null) return [{ spool: started, grams: null, why: "not known" }];
  return [{ spool: started, grams: tenth(whole * scale), why }];
}

export function createStock(options: StockOptions): Stock {
  const now = options.now ?? (() => Date.now());
  const save = options.save ?? saveAtomically;
  const listeners = new Set<(spools: Spool[]) => void>();
  let kept: StockFile = { v: 1, spools: [], box: { wetSince: null, told: false }, starts: [] };
  let loaded = false;
  let bad = false;
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  function copy(spool: Spool): Spool {
    return { ...spool, colour: { ...spool.colour }, uses: spool.uses.map((use) => ({ ...use })) };
  }

  function stamp(): string {
    return new Date(now()).toISOString();
  }

  async function persist(next: StockFile): Promise<boolean> {
    try {
      await mkdir(dirname(options.file), { recursive: true, mode: 0o700 });
      await save(options.file, `${JSON.stringify(next)}\n`);
    } catch {
      options.log?.("not kept");
      return false;
    }
    kept = next;
    for (const listener of [...listeners]) {
      try {
        listener(kept.spools.map(copy));
      } catch {
        options.log?.("a listener failed");
      }
    }
    return true;
  }

  function change<T>(work: (file: StockFile) => { next: StockFile; value: T } | "none" | "full"): Promise<StockResult<T>> {
    return inTurn(async () => {
      if (!loaded || bad) return { ok: false, why: "damaged" };
      const made = work({ ...kept, spools: kept.spools.map(copy), starts: kept.starts.map((one) => ({ ...one })) });
      if (made === "none" || made === "full") return { ok: false, why: made };
      return (await persist(made.next)) ? { ok: true, value: made.value } : { ok: false, why: "not kept" };
    });
  }

  function used(spool: Spool, use: Omit<SpoolUse, "left">, left: number): void {
    spool.gramsLeft = left;
    spool.uses = [{ ...use, left }, ...spool.uses].slice(0, mostUses);
  }

  return {
    async load() {
      await inTurn(async () => {
        let text: string | null = null;
        try {
          text = await readFile(options.file, "utf8");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") bad = true;
        }
        const read = text === null ? null : readStock(text);
        if (text !== null && read === null) bad = true;
        if (bad) options.log?.("unreadable");
        if (read !== null) kept = read;
        loaded = true;
      });
    },
    damaged: () => bad,
    spools: () => kept.spools.map(copy),
    box: () => ({ ...kept.box }),
    add: (fields) =>
      change((file) => {
        if (file.spools.length >= mostSpools) return "full";
        let id = (options.newId ?? (() => randomBytes(4).toString("hex")))();
        while (!idPattern.test(id) || file.spools.some((one) => one.id === id)) id = randomBytes(4).toString("hex");
        const at = stamp();
        const spool: Spool = { id, ...fields, boxed: true, since: at, on: null, toldOut: false, added: at, uses: [] };
        return { next: { ...file, spools: [spool, ...file.spools] }, value: copy(spool) };
      }),
    edit: (id, fields) =>
      change((file) => {
        const spool = file.spools.find((one) => one.id === id);
        if (spool === undefined) return "none";
        const before = spool.gramsLeft;
        Object.assign(spool, { type: fields.type, colour: fields.colour, brand: fields.brand, pricePence: fields.pricePence, bought: fields.bought, shop: fields.shop, gramsNew: fields.gramsNew });
        if (fields.gramsLeft !== before) used(spool, { at: stamp(), print: null, grams: null, pence: null, why: "by hand" }, fields.gramsLeft);
        return { next: file, value: copy(spool) };
      }),
    remove: (id) =>
      change((file) => {
        if (!file.spools.some((one) => one.id === id)) return "none";
        return { next: { ...file, spools: file.spools.filter((one) => one.id !== id), starts: file.starts.filter((one) => one.spool !== id) }, value: true as const };
      }),
    putOn: (id, position) =>
      change((file) => {
        const spool = file.spools.find((one) => one.id === id);
        if (spool === undefined || (position !== null && !positionPattern.test(position))) return "none";
        if (position !== null) {
          for (const other of file.spools) if (other.on === position) other.on = null;
          if (spool.boxed) spool.since = stamp();
          spool.boxed = false;
        }
        spool.on = position;
        return { next: file, value: copy(spool) };
      }),
    boxed: (id, inBox) =>
      change((file) => {
        const spool = file.spools.find((one) => one.id === id);
        if (spool === undefined) return "none";
        if (spool.boxed !== inBox) spool.since = stamp();
        spool.boxed = inBox;
        if (inBox) Object.assign(spool, { on: null, toldOut: false });
        return { next: file, value: copy(spool) };
      }),
    async started(print, position) {
      await change((file) => {
        if (!printPattern.test(print)) return "none";
        const loadedNow = file.spools.filter((one) => one.on !== null);
        const spool = (position === null ? undefined : file.spools.find((one) => one.on === position)) ?? (loadedNow.length === 1 ? loadedNow[0] : undefined);
        if (spool === undefined) return "none";
        return { next: { ...file, starts: [{ print, spool: spool.id }, ...file.starts.filter((one) => one.print !== print)].slice(0, mostStarts) }, value: true };
      });
    },
    async ended(print) {
      const done = await change((file) => {
        if (!printPattern.test(print.id) || file.spools.some((spool) => spool.uses.some((use) => use.print === print.id))) return "none";
        const start = file.starts.find((one) => one.print === print.id);
        const started = start !== undefined && file.spools.some((one) => one.id === start.spool) ? start.spool : null;
        const taken = shares(print, file.spools, started);
        if (taken.length === 0 && start === undefined) return "none";
        for (const one of taken) {
          const spool = file.spools.find((each) => each.id === one.spool) as Spool;
          const grams = one.grams === null ? null : Math.min(one.grams, mostGrams);
          used(spool, { at: stamp(), print: print.id, grams, pence: grams === null ? null : penceFor(grams, spool), why: one.why }, grams === null ? spool.gramsLeft : tenth(Math.max(0, spool.gramsLeft - grams)));
        }
        return { next: { ...file, starts: file.starts.filter((one) => one.print !== print.id) }, value: taken };
      });
      return done.ok ? done.value : [];
    },
    async mark(marks) {
      const done = await change((file) => {
        for (const spool of file.spools) if (marks.toldOut?.includes(spool.id)) spool.toldOut = true;
        return { next: { ...file, box: marks.box ?? file.box }, value: true };
      });
      return done.ok;
    },
    costOf(print) {
      let total: number | null = null;
      for (const spool of kept.spools) {
        for (const use of spool.uses) {
          if (use.print !== print) continue;
          if (use.pence === null) return null;
          total = (total ?? 0) + use.pence;
        }
      }
      return total === null ? null : tenth(total);
    },
    spoolsOf(print) {
      const start = kept.starts.find((one) => one.print === print);
      return kept.spools.filter((spool) => spool.id === start?.spool || spool.uses.some((use) => use.print === print)).map(copy);
    },
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    kept: () => ({ items: kept.spools.length, oldest: kept.spools.reduce<string | null>((least, one) => (least === null || one.added < least ? one.added : least), null) }),
    forget: () =>
      inTurn(async () => {
        await rm(options.file, { force: true });
        await rm(`${options.file}.bad`, { force: true });
        kept = { v: 1, spools: [], box: { wetSince: null, told: false }, starts: [] };
        bad = false;
        loaded = true;
        for (const listener of [...listeners]) {
          try {
            listener([]);
          } catch {
            options.log?.("a listener failed");
          }
        }
      }),
    settled: () => inTurn(async () => undefined),
  };
}
