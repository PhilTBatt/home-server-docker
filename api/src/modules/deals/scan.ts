import { lookingPlace } from "./looking.js";
import { hasPhrase } from "./match.js";
import { electronicsKinds, type Kind, type Search } from "./searches.js";
import type { FullListing, Listing } from "./source.js";
import type { MatchedListing } from "./watcher.js";

export type ScanAsk = { searches: string[] } | { group: string } | { kind: string } | { words: string };

export type ScanSearch = { id: string; name: string; kind: string | null; why: string | null; matches: number | null; total: number | null; complete: boolean | null; problem: string | null };

export type ScanListing = MatchedListing & { search: string; searchName: string; searchWhy: string | null; source: string; conditionNote: string | null; collection: FullListing["collection"] };

export type ScanView = {
  asked: string;
  startedAt: string;
  finishedAt: string | null;
  running: boolean;
  calls: number;
  searches: ScanSearch[];
  leftOut: string[];
  stopped: string | null;
  count: number;
  listings: ScanListing[];
};

export type Scanned = { callsLeft: number; scan: ScanView | null };

export type ScanStart = { status: "started"; scanned: Scanned } | { status: "running" } | { status: "unknown" } | { status: "waiting" } | { status: "limit"; leftOut: string[] } | { status: "list"; message: string };

export type ScanFound = { search: Search; listing: Listing; matched: Listing[]; place: number; at: number };

export const scanListingsShown = 60;
export const scanListingsEach = 10;
export const scanNotesRead = 10;
const fillers = new Set(["a", "an", "any", "and", "cheap", "for", "me", "my", "of", "old", "or", "some", "the", "to"]);

function kindPlace(kind: Kind | null): number {
  return kind === null ? electronicsKinds.length : electronicsKinds.indexOf(kind);
}

export function scanWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "" && !fillers.has(word))
    .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word));
}

export function askedFor(searches: readonly Search[], ask: ScanAsk): Search[] {
  let fits: (search: Search) => boolean;
  if ("searches" in ask) fits = (search) => ask.searches.includes(search.id);
  else if ("kind" in ask) fits = (search) => search.kind === ask.kind;
  else if ("group" in ask) fits = (search) => search.group === ask.group;
  else {
    const words = scanWords(ask.words);
    fits = (search) => {
      const text = `${search.name} ${search.id} ${search.query} ${search.group ?? ""} ${search.kind ?? ""} ${search.why ?? ""}`;
      return words.length > 0 && words.every((word) => hasPhrase(text, `${word}*`));
    };
  }
  return searches.filter(fits).sort((a, b) => kindPlace(a.kind) - kindPlace(b.kind));
}

export function askedName(ask: ScanAsk, picked: readonly Search[]): string {
  if ("kind" in ask) return ask.kind;
  if ("group" in ask) return ask.group;
  if ("words" in ask) return ask.words.trim();
  return picked.length === 1 ? picked[0].name : `${picked.length} searches`;
}

export function scanCost(search: Search): number {
  return 1 + Object.keys(search.hideDetails ?? {}).length;
}

export function fitScan(picked: readonly Search[], room: number, free: (search: Search) => boolean): { going: Search[]; leftOut: Search[] } {
  let left = room;
  let used = false;
  const going: Search[] = [];
  const leftOut: Search[] = [];
  for (const search of picked) {
    const cost = free(search) ? 0 : scanCost(search);
    if (cost > 0 && (used || cost > left)) {
      used = true;
      leftOut.push(search);
      continue;
    }
    left -= cost;
    going.push(search);
  }
  return { going, leftOut };
}

export function placed(search: Search, listing: Listing, matched: Listing[]): ScanFound {
  return { search, listing, matched, place: lookingPlace(search, listing), at: listing.listedAt === null ? 0 : Date.parse(listing.listedAt) };
}

export function gathered(found: readonly ScanFound[]): ScanFound[] {
  const best = new Map<string, ScanFound>();
  for (const one of found) {
    const other = best.get(one.listing.id);
    if (other === undefined || one.place < other.place) best.set(one.listing.id, one);
  }
  return [...best.values()].sort((a, b) => a.place - b.place || b.at - a.at);
}

export function scanShown(found: readonly ScanFound[], each = scanListingsEach, most = scanListingsShown): ScanFound[] {
  const shown = new Map<string, number>();
  return found
    .filter(({ search }) => {
      const had = shown.get(search.id) ?? 0;
      shown.set(search.id, had + 1);
      return had < each;
    })
    .slice(0, most);
}
