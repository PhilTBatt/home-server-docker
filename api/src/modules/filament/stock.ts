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
export type SpoolLeg = { spool: string; at: string; from: number | null };
export type PrintRun = { print: string; at: string | null; legs: SpoolLeg[] };
export type Uncounted = { print: string; at: string; grams: number | null; why: Exclude<UseWhy, "by hand"> };
export type StockFile = { v: 1; spools: Spool[]; box: BoxKept; runs: PrintRun[]; uncounted: Uncounted[] };
export type SpoolFields = { type: string; colour: SpoolColour; brand: string | null; pricePence: number | null; bought: string | null; shop: string | null; gramsNew: number; gramsLeft: number };
export type SpoolEdit = Omit<SpoolFields, "gramsLeft"> & { gramsLeft: number | null };
export type EndedPrint = { id: string; result: string; grams: number | null; percent: number | null; filaments: readonly { type: string | null; colour: string | null; grams: number | null }[] };
export type Taken = { spool: string; grams: number | null; why: UseWhy };
export type StockResult<T> = { ok: true; value: T } | { ok: false; why: "damaged" | "full" | "none" | "not kept" };
export type Stock = {
  load(): Promise<void>;
  damaged(): boolean;
  spools(): Spool[];
  box(): BoxKept;
  add(fields: SpoolFields, own?: string): Promise<StockResult<Spool>>;
  edit(id: string, fields: SpoolEdit): Promise<StockResult<Spool>>;
  remove(id: string): Promise<StockResult<true>>;
  putOn(id: string, position: string | null): Promise<StockResult<Spool>>;
  boxed(id: string, inBox: boolean): Promise<StockResult<Spool>>;
  started(print: string, position: string | null): Promise<void>;
  seen(print: string, position: string): Promise<void>;
  ended(print: EndedPrint, position?: string | null): Promise<Taken[]>;
  uncounted(): Uncounted[];
  count(print: string, id: string | null): Promise<StockResult<Spool | null>>;
  onCounted(listener: (print: string) => void): () => void;
  mark(change: { box?: BoxKept; toldOut?: readonly string[]; told?: boolean }): Promise<boolean>;
  costOf(print: string): number | null;
  spoolsOf(print: string): Spool[];
  onChange(listener: (spools: Spool[]) => void): () => void;
  kept(): { items: number; oldest: string | null };
  forget(): Promise<void>;
  settled(): Promise<void>;
};
export type StockOptions = { file: string; now?: () => number; newId?: () => string; save?: (file: string, text: string) => Promise<void>; log?: (event: string) => void; printing?: () => { id: string; percent: number | null } | null };

export const stockFileName = "filament.json";
export const mostSpools = 100;
export const mostUses = 200;
export const mostRuns = 20;
export const mostLegs = 40;
export const mostUncounted = 10;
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

export function readEdit(value: unknown): SpoolEdit | null {
  const fields = readFields(value);
  return fields !== null && isObject(value) && (value.gramsLeft === undefined || value.gramsLeft === null) ? { ...fields, gramsLeft: null } : fields;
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

function readRun(value: unknown): PrintRun | null {
  if (!isObject(value) || Object.keys(value).length !== 3 || typeof value.print !== "string" || !printPattern.test(value.print) || !(value.at === null || (typeof value.at === "string" && positionPattern.test(value.at))) || !Array.isArray(value.legs) || value.legs.length > mostLegs) return null;
  const legs: SpoolLeg[] = [];
  for (const one of value.legs) {
    if (!isObject(one) || Object.keys(one).length !== 3 || typeof one.spool !== "string" || !idPattern.test(one.spool) || typeof one.at !== "string" || !positionPattern.test(one.at) || !(one.from === null || amount(one.from, 100))) return null;
    legs.push({ spool: one.spool, at: one.at, from: one.from });
  }
  return { print: value.print, at: value.at, legs };
}

function readUncounted(value: unknown): Uncounted | null {
  if (!isObject(value) || Object.keys(value).length !== 4 || typeof value.print !== "string" || !printPattern.test(value.print) || !time(value.at) || !(value.grams === null || amount(value.grams, mostGrams)) || (value.why !== "print" && value.why !== "part print" && value.why !== "not known")) return null;
  return { print: value.print, at: value.at, grams: value.grams, why: value.why };
}

export function readStock(text: string): StockFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 5 || value.v !== 1 || !Array.isArray(value.spools) || value.spools.length > mostSpools || !isObject(value.box) || !Array.isArray(value.runs) || value.runs.length > mostRuns || !Array.isArray(value.uncounted) || value.uncounted.length > mostUncounted) return null;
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
  const runs = value.runs.map(readRun).filter((one) => one !== null);
  const uncounted = value.uncounted.map(readUncounted).filter((one) => one !== null);
  if (runs.length !== value.runs.length || uncounted.length !== value.uncounted.length) return null;
  return { v: 1, spools, box: { wetSince: box.wetSince, told: box.told }, runs, uncounted };
}

export function sameFilament(a: { type: string | null; hex: string | null }, b: { type: string | null; hex: string | null }): boolean {
  return a.type !== null && b.type !== null && a.hex !== null && b.hex !== null && a.type.trim().toUpperCase() === b.type.trim().toUpperCase() && a.hex.toUpperCase() === b.hex.toUpperCase();
}

export function penceFor(grams: number, spool: Pick<Spool, "pricePence" | "gramsNew">): number | null {
  const pence = spool.pricePence === null ? null : tenth((grams * spool.pricePence) / spool.gramsNew);
  return pence === null || pence > mostPricePence ? null : pence;
}

function printed(print: EndedPrint): { end: number | null; whole: number | null; why: "print" | "part print" } {
  const known = print.filaments.filter((one) => one.grams !== null && one.grams > 0);
  const whole = print.grams ?? (known.length === 0 ? null : known.reduce((sum, one) => sum + (one.grams as number), 0));
  if (print.result === "finished") return { end: 100, whole, why: "print" };
  return { end: (print.result === "failed" || print.result === "stopped") && print.percent !== null ? Math.min(100, Math.max(0, print.percent)) : null, whole, why: "part print" };
}

type Span = { spool: string; long: number | null };

function spansAt(legs: readonly SpoolLeg[], end: number): Span[] {
  return legs.map((leg, index) => {
    const until = index + 1 < legs.length ? legs[index + 1].from : end;
    return { spool: leg.spool, long: leg.from === null || until === null ? null : Math.max(0, Math.min(end, until) - Math.min(end, leg.from)) };
  });
}

function split(spans: readonly Span[], grams: number): { spool: string; grams: number }[] | null {
  if (new Set(spans.map((one) => one.spool)).size === 1) return [{ spool: spans[0].spool, grams: tenth(grams) }];
  if (spans.some((one) => one.long === null)) return null;
  const total = spans.reduce((sum, one) => sum + (one.long as number), 0);
  if (total === 0) return [{ spool: spans[spans.length - 1].spool, grams: tenth(grams) }];
  const parts = new Map<string, number>();
  for (const one of spans) if (one.long !== 0) parts.set(one.spool, (parts.get(one.spool) ?? 0) + (grams * (one.long as number)) / total);
  return [...parts].map(([spool, part]) => ({ spool, grams: tenth(part) }));
}

export function shares(print: EndedPrint, spools: readonly Spool[], legs: readonly SpoolLeg[], at: string | null): Taken[] {
  const places = [...new Set(legs.map((leg) => leg.at))];
  const place = at ?? (places.length === 1 ? places[0] : null);
  const held = legs.filter((leg) => leg.at === place);
  const here = (one: { spool: string }): boolean => spools.some((spool) => spool.id === one.spool);
  const unsure = (ids: readonly string[]): Taken[] => ids.map((spool) => ({ spool, grams: null, why: "not known" }));
  const { end, whole, why } = printed(print);
  const used = print.filaments.filter((one) => one.grams !== null && one.grams > 0);
  if (end !== null && used.length >= 2) {
    const taken: Taken[] = [];
    let lost = false;
    for (const one of used) {
      const fits = new Set(spools.filter((spool) => sameFilament({ type: spool.type, hex: spool.colour.hex }, { type: one.type, hex: one.colour })).map((spool) => spool.id));
      const homes = places.filter((each) => legs.some((leg) => leg.at === each && fits.has(leg.spool)));
      const parts = homes.length === 1 ? split(spansAt(legs.filter((leg) => leg.at === homes[0]), end).filter((span) => fits.has(span.spool)), ((one.grams as number) * end) / 100) : null;
      if (parts === null) lost = true;
      else taken.push(...parts.map((part) => ({ ...part, why })));
    }
    const teller = held.filter(here).at(-1)?.spool ?? taken[0]?.spool;
    return lost && teller !== undefined ? [...taken, ...unsure([teller])] : taken;
  }
  const parts = held.length === 0 || end === null || whole === null ? null : split(spansAt(held, end), (whole * end) / 100);
  if (parts === null) return unsure([...new Set(held.filter(here).map((leg) => leg.spool))]);
  const taken: Taken[] = parts.filter(here).map((part) => ({ ...part, why }));
  return taken.length === 0 || taken.length === parts.length ? taken : [...taken, ...unsure([taken[taken.length - 1].spool])];
}

function loadedLegs(spools: readonly Spool[]): SpoolLeg[] {
  return spools.flatMap((spool) => (spool.on === null ? [] : [{ spool: spool.id, at: spool.on, from: 0 }]));
}

export function createStock(options: StockOptions): Stock {
  const now = options.now ?? (() => Date.now());
  const save = options.save ?? saveAtomically;
  const listeners = new Set<(spools: Spool[]) => void>();
  const pickers = new Set<(print: string) => void>();
  let kept: StockFile = { v: 1, spools: [], box: { wetSince: null, told: false }, runs: [], uncounted: [] };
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
      const made = work({ ...kept, spools: kept.spools.map(copy) });
      if (made === "none" || made === "full") return { ok: false, why: made };
      return (await persist(made.next)) ? { ok: true, value: made.value } : { ok: false, why: "not kept" };
    });
  }

  function used(spool: Spool, use: Omit<SpoolUse, "left">, left: number): void {
    spool.gramsLeft = left;
    spool.uses = [{ ...use, left }, ...spool.uses].slice(0, mostUses);
  }

  function rewritten(spool: Spool, fields: SpoolEdit): Spool {
    const before = spool.gramsLeft;
    const left = fields.gramsLeft ?? Math.min(before, fields.gramsNew);
    Object.assign(spool, { type: fields.type, colour: fields.colour, brand: fields.brand, pricePence: fields.pricePence, bought: fields.bought, shop: fields.shop, gramsNew: fields.gramsNew });
    if (left !== before) used(spool, { at: stamp(), print: null, grams: null, pence: null, why: "by hand" }, left);
    return copy(spool);
  }

  function take(spool: Spool, print: string, wanted: number | null, why: UseWhy): void {
    const grams = wanted === null ? null : Math.min(wanted, mostGrams);
    used(spool, { at: stamp(), print, grams, pence: grams === null ? null : penceFor(grams, spool), why }, grams === null ? spool.gramsLeft : tenth(Math.max(0, spool.gramsLeft - grams)));
  }

  function live(file: StockFile): { run: PrintRun; percent: number | null } | null {
    const now = options.printing?.() ?? null;
    if (now === null || !printPattern.test(now.id)) return null;
    return { run: file.runs.find((one) => one.print === now.id) ?? { print: now.id, at: null, legs: loadedLegs(file.spools) }, percent: now.percent === null ? null : Math.min(100, Math.max(0, now.percent)) };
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
    add: (fields, own) =>
      change((file) => {
        const mine = own === undefined ? undefined : file.spools.find((one) => one.id === own);
        if (mine !== undefined) return { next: file, value: rewritten(mine, mine.uses.some((use) => use.print !== null) ? { ...fields, gramsLeft: null } : fields) };
        if (file.spools.length >= mostSpools) return "full";
        let id = own ?? (options.newId ?? (() => randomBytes(4).toString("hex")))();
        while (!idPattern.test(id) || file.spools.some((one) => one.id === id)) id = randomBytes(4).toString("hex");
        const at = stamp();
        const spool: Spool = { id, ...fields, boxed: true, since: at, on: null, toldOut: false, added: at, uses: [] };
        return { next: { ...file, spools: [spool, ...file.spools] }, value: copy(spool) };
      }),
    edit: (id, fields) =>
      change((file) => {
        const spool = file.spools.find((one) => one.id === id);
        return spool === undefined ? "none" : { next: file, value: rewritten(spool, fields) };
      }),
    remove: (id) =>
      change((file) => {
        if (!file.spools.some((one) => one.id === id)) return "none";
        return { next: { ...file, spools: file.spools.filter((one) => one.id !== id) }, value: true as const };
      }),
    putOn: (id, position) =>
      change((file) => {
        const spool = file.spools.find((one) => one.id === id);
        if (spool === undefined || (position !== null && !positionPattern.test(position))) return "none";
        const printing = position === null ? null : live(file);
        if (position !== null) {
          for (const other of file.spools) if (other.on === position) other.on = null;
          if (spool.boxed) spool.since = stamp();
          spool.boxed = false;
        }
        spool.on = position;
        if (position === null || printing === null) return { next: file, value: copy(spool) };
        const { run, percent } = printing;
        const here = run.legs.filter((leg) => leg.at === position);
        const legs = here.at(-1)?.spool === id || run.legs.length >= mostLegs ? run.legs : [...run.legs, { spool: id, at: position, from: here.length === 0 ? 0 : percent }];
        return { next: { ...file, runs: [{ ...run, legs }, ...file.runs.filter((one) => one.print !== run.print)].slice(0, mostRuns) }, value: copy(spool) };
      }),
    boxed: (id, inBox) =>
      change((file) => {
        const spool = file.spools.find((one) => one.id === id);
        if (spool === undefined) return "none";
        if (spool.boxed !== inBox) spool.since = stamp();
        spool.boxed = inBox;
        spool.on = null;
        if (inBox) spool.toldOut = false;
        return { next: file, value: copy(spool) };
      }),
    async started(print, position) {
      await change((file) => {
        const legs = file.runs.find((one) => one.print === print)?.legs ?? loadedLegs(file.spools);
        if (!printPattern.test(print) || legs.length === 0) return "none";
        return { next: { ...file, runs: [{ print, at: position !== null && positionPattern.test(position) ? position : null, legs }, ...file.runs.filter((one) => one.print !== print)].slice(0, mostRuns) }, value: true };
      });
    },
    async seen(print, position) {
      if (kept.runs.find((one) => one.print === print)?.at !== null || !positionPattern.test(position)) return;
      await change((file) => ({ next: { ...file, runs: file.runs.map((one) => (one.print === print && one.at === null ? { ...one, at: position } : one)) }, value: true }));
    },
    async ended(print, position = null) {
      const done = await change((file) => {
        if (!printPattern.test(print.id) || file.spools.length === 0 || file.uncounted.some((one) => one.print === print.id) || file.spools.some((spool) => spool.uses.some((use) => use.print === print.id))) return "none";
        const run = file.runs.find((one) => one.print === print.id);
        const legs = run?.legs ?? [];
        const all = [...legs, ...loadedLegs(file.spools).filter((leg) => !legs.some((one) => one.at === leg.at))];
        const taken = shares(print, file.spools, all, [run?.at ?? null, position].find((at) => at !== null && all.some((leg) => leg.at === at)) ?? run?.at ?? position);
        for (const one of taken) take(file.spools.find((each) => each.id === one.spool) as Spool, print.id, one.grams, one.why);
        const { end, whole, why } = printed(print);
        const grams = end === null || whole === null ? null : Math.min(mostGrams, tenth((whole * end) / 100));
        const missed: Uncounted[] = taken.length > 0 ? [] : [{ print: print.id, at: stamp(), grams, why: grams === null ? "not known" : why }];
        return { next: { ...file, runs: file.runs.filter((one) => one.print !== print.id), uncounted: [...missed, ...file.uncounted].slice(0, mostUncounted) }, value: taken };
      });
      return done.ok ? done.value : [];
    },
    uncounted: () => kept.uncounted.map((one) => ({ ...one })),
    async count(print, id) {
      const done = await change<Spool | null>((file) => {
        const missed = file.uncounted.find((one) => one.print === print);
        const spool = id === null ? null : file.spools.find((one) => one.id === id);
        if (missed === undefined || spool === undefined) return "none";
        if (spool !== null) take(spool, print, missed.grams, missed.why);
        return { next: { ...file, uncounted: file.uncounted.filter((one) => one !== missed) }, value: spool === null ? null : copy(spool) };
      });
      if (done.ok && done.value !== null) {
        for (const listener of [...pickers]) {
          try {
            listener(print);
          } catch {
            options.log?.("a listener failed");
          }
        }
      }
      return done;
    },
    onCounted(listener) {
      pickers.add(listener);
      return () => void pickers.delete(listener);
    },
    async mark(marks) {
      const done = await change((file) => {
        for (const spool of file.spools) if (marks.toldOut?.includes(spool.id)) spool.toldOut = marks.told ?? true;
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
      const run = kept.runs.find((one) => one.print === print);
      return kept.spools.filter((spool) => run?.legs.some((leg) => leg.spool === spool.id) === true || spool.uses.some((use) => use.print === print)).map(copy);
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
        kept = { v: 1, spools: [], box: { wetSince: null, told: false }, runs: [], uncounted: [] };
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
