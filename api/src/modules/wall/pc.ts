import { dealPage } from "../deals/page.js";
import type { DealWatcher } from "../deals/watcher.js";
import type { Drawer } from "../parts/drawer.js";
import { costLines, totalsOf, type Prices } from "../pc/costs.js";
import { kindNames, type Build, type Kind, type Part } from "../pc/model.js";
import type { Saved } from "../pc/store.js";

export type PcParts = { all: number; fitted: number; toBuy: number };
export type PcTotal = { spent: number; paidParts: number; unpaidParts: number; toBuy: number | null; priced: number; unpriced: number; guessed: number; budget: number | null; left: number | null; prices: "live" | "off" };
export type PcWallPage = { kind: "pc"; guest: boolean; name: string | null; build: Build | null; missing: string[]; parts: PcParts | null; total: PcTotal | null };

export const pricesOffWords = "the deal watcher's page is off";
export const noPrices: Prices = { off: pricesOffWords };
export const missingOrder: readonly Kind[] = ["case", "board", "cpu", "cooler", "memory", "storage", "gpu", "psu"];

function capital(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export function missingOf(build: Build): string[] {
  const has = (kind: Kind) => build.parts.some((part) => part.kind === kind);
  const cpu = build.parts.find((part): part is Extract<Part, { kind: "cpu" }> => part.kind === "cpu") ?? null;
  const needed = (kind: Kind): boolean => {
    if (kind === "cooler") return cpu === null || cpu.facts.cooler !== true;
    if (kind === "gpu") return cpu !== null && cpu.facts.graphics === false;
    return true;
  };
  return missingOrder.filter((kind) => needed(kind) && !has(kind)).map((kind) => kindNames[kind]);
}

export function partsOf(build: Build): PcParts {
  return { all: build.parts.length, fitted: build.parts.filter((part) => part.kind === "case" || part.at !== null).length, toBuy: build.parts.filter((part) => part.have === "need").length };
}

export function shapesOnly(build: Build): Build {
  return { ...build, budget: null, parts: build.parts.map((part) => ({ ...part, name: capital(kindNames[part.kind]), ref: null, guess: false, have: "need", paid: null }) as Part) };
}

export function totalOf(build: Build, prices: Prices): PcTotal {
  const sums = totalsOf(build, costLines(build, prices), prices);
  const live = "live" in prices;
  const left = sums.budget === null ? null : live ? sums.left : sums.budget - sums.spent;
  return { spent: sums.spent, paidParts: sums.paidParts, unpaidParts: sums.unpaidParts, toBuy: live ? sums.toBuy : null, priced: live ? sums.priced : 0, unpriced: sums.unpriced, guessed: live ? sums.guessed : 0, budget: sums.budget, left, prices: live ? "live" : "off" };
}

export function pcWallPage(open: Saved | null, guest: boolean, prices: Prices): PcWallPage {
  if (open === null) return { kind: "pc", guest, name: null, build: null, missing: [], parts: null, total: null };
  if (guest) return { kind: "pc", guest: true, name: null, build: shapesOnly(open.build), missing: missingOf(open.build), parts: partsOf(open.build), total: null };
  return { kind: "pc", guest: false, name: open.name, build: open.build, missing: missingOf(open.build), parts: partsOf(open.build), total: totalOf(open.build, prices) };
}

export async function pcPrices(source: { watcher?: DealWatcher | undefined; drawer?: Drawer | undefined; now: Date }): Promise<Prices> {
  const watcher = source.watcher;
  if (watcher === undefined) return noPrices;
  const rows = dealPage(watcher, {}, source.now).rows.map((row) => ({ id: row.id, matches: row.matches, best: row.best, snoozed: row.snoozed, problem: row.problem }));
  const searches = watcher.searches(source.now).map((search) => ({ id: search.id, name: search.name, group: search.group, on: search.on, source: search.source, query: search.query }));
  const shown = source.drawer === undefined ? null : await source.drawer.view().catch(() => null);
  const drawer = (shown?.parts ?? []).map((part) => ({ id: part.id, name: part.name, count: part.count, want: part.want, deal: part.deal === null ? null : { words: part.deal.words, most: part.deal.most }, missing: part.missing }));
  return { live: { searches, rows, drawer } };
}
