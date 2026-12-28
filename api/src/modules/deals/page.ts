import type { GuideStep, Guides } from "./guides.js";
import { isAuctionOnly, priceKnown } from "./match.js";
import { isElectronics } from "./searches.js";
import type { Listing } from "./source.js";
import type { DealWatcher, MatchedListing } from "./watcher.js";

export const verdicts = ["great", "under", "over", "check", "none", "empty", "hidden"] as const;
export type Verdict = (typeof verdicts)[number];

export type DealPageRow = {
  id: string;
  name: string;
  group: string | null;
  why?: string;
  source: string;
  snoozed: boolean;
  problem: boolean;
  checked: string | null;
  matches: number | null;
  best: number | null;
  under: number | null;
  verdict: Verdict;
  guide: number | null;
  history: GuideStep[];
};

export type WideSlot = { state: "none"; why: string };

export type DealPage = { kind: "dealwatch"; at: string | null; checked: string | null; unread: boolean; watching: number; worth: number; great: number; prices: boolean; rows: DealPageRow[]; wide: WideSlot };
export type DealWallPage = { kind: "dealwatch"; guest: boolean; at: string | null; watching: number; worth: number; great: number; rows: Omit<DealPageRow, "checked">[]; more: number; unread?: true; wide: WideSlot };

export const wideSlot: WideSlot = { state: "none", why: "No UK deals feed has terms that clearly allow the hub to read it yet, so this part waits for one" };
export const unreadList = "deals-list";
export const wallRowsMost = 30;
export const wallStepsMost = 6;

const order: Record<Verdict, number> = { great: 0, under: 1, over: 2, check: 3, none: 4, empty: 5, hidden: 6 };

function priced(listing: Listing): boolean {
  return priceKnown(listing) && !isAuctionOnly(listing);
}

function verdictOf(matches: number | null, best: MatchedListing | null, guide: number | null): Verdict {
  if (matches === null || matches === 0) return "empty";
  if (best === null) return "check";
  if (guide === null || best.underGuide === null) return "none";
  if (best.great) return "great";
  return best.underGuide >= 0 ? "under" : "over";
}

function cheapest(listings: MatchedListing[]): MatchedListing | null {
  return listings.reduce<MatchedListing | null>((low, one) => (low === null || one.total < low.total ? one : low), null);
}

export function dealPage(watcher: DealWatcher, guides: Guides, now: Date): DealPage {
  const groups = new Map(watcher.matches(now, 50, priced).map((group) => [group.id, group]));
  const status = watcher.status(now);
  const searches = watcher.searches(now).filter((search) => search.on);
  const checked = searches.reduce<string | null>((latest, { lastChecked }) => (lastChecked !== null && (latest === null || lastChecked > latest) ? lastChecked : latest), null);
  const rows = searches
    .map((search): DealPageRow => {
      const best = cheapest(groups.get(search.id)?.listings ?? []);
      const fresh = groups.has(search.id) || search.matches === 0;
      const matches = fresh ? search.matches : null;
      const shown = matches === null || matches === 0 ? null : best;
      return {
        id: search.id,
        name: search.name,
        group: search.group,
        ...(search.why === null ? {} : { why: search.why }),
        source: search.source,
        snoozed: search.snoozed,
        problem: search.problem !== null,
        checked: search.lastChecked,
        matches,
        best: shown?.total ?? null,
        under: shown?.underGuide ?? null,
        verdict: verdictOf(matches, shown, search.guidePrice),
        guide: search.guidePrice,
        history: guides[search.id] ?? [],
      };
    })
    .sort((a, b) => Number(isElectronics(a)) - Number(isElectronics(b)) || order[a.verdict] - order[b.verdict] || (b.under ?? -Infinity) - (a.under ?? -Infinity) || a.name.localeCompare(b.name, "en-GB"));
  const great = rows.filter((row) => row.verdict === "great").length;
  return { kind: "dealwatch", at: status.lastRun, checked, unread: status.problems.some((problem) => problem.code === unreadList), watching: rows.length, worth: great + rows.filter((row) => row.verdict === "under").length, great, prices: true, rows, wide: wideSlot };
}

export function aiDealPage(page: DealPage, ai: boolean): DealPage {
  if (ai) return page;
  return { ...page, worth: 0, great: 0, prices: false, rows: page.rows.map((row) => ({ ...row, best: null, under: null, verdict: row.matches === null || row.matches === 0 ? "empty" : "hidden" })) };
}

export function dealWallPage(page: DealPage | null, guest: boolean): DealWallPage {
  if (guest || page === null) return { kind: "dealwatch", guest, at: null, watching: 0, worth: 0, great: 0, rows: [], more: 0, wide: wideSlot };
  const rows = page.rows.slice(0, wallRowsMost).map(({ checked: _, ...row }) => ({ ...row, history: row.history.slice(-wallStepsMost) }));
  return { kind: "dealwatch", guest: false, at: page.checked, watching: page.watching, worth: page.worth, great: page.great, rows, more: page.rows.length - rows.length, ...(page.unread ? { unread: true as const } : {}), wide: page.wide };
}
