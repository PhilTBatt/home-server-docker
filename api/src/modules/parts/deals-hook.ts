import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { readSearches } from "../deals/searches.js";
import { isMissing, type Part, type PartsChanged, type PartsNote } from "./drawer.js";

export const wantedFile = "parts-wanted.json";
export const wantedEveryMinutes = 360;
export const mostWanted = 20;
export const dealSources = ["ebay", "hotukdeals"];

export type WantedSearch = { id: string; name: string; group: "other"; switch: "off"; query: string; maxPrice?: number; everyMinutes: number };

export function wantedSearches(parts: readonly Part[]): WantedSearch[] {
  return parts
    .filter((part) => isMissing(part) && part.deal !== null)
    .map((part) => {
      const deal = part.deal as NonNullable<Part["deal"]>;
      return { id: `part-${part.id}`, name: part.name, group: "other" as const, switch: "off" as const, query: deal.words, ...(deal.most === null ? {} : { maxPrice: deal.most }), everyMinutes: wantedEveryMinutes };
    })
    .slice(0, mostWanted);
}

export function wantedText(parts: readonly Part[]): string {
  return `${JSON.stringify({ searches: wantedSearches(parts) }, null, 2)}\n`;
}

export function wantedFileFits(text: string): boolean {
  try {
    readSearches(JSON.stringify({ more: [{ file: wantedFile, switch: "off" }], searches: [] }), dealSources, { [wantedFile]: text });
    return true;
  } catch {
    return false;
  }
}

export function dealsHook(options: { dir?: string; note?: PartsNote; save?: (file: string, text: string) => Promise<void> } = {}): PartsChanged {
  const path = join(options.dir ?? "/deals", wantedFile);
  const save = options.save ?? saveAtomically;
  let last: string | null = null;
  return async (parts) => {
    const text = wantedText(parts);
    if (text === last) return;
    if (!wantedFileFits(text)) {
      options.note?.({ event: "not written" }, "the missing parts didn't make a search list the deal watcher would take, so its file wasn't changed");
      return;
    }
    await save(path, text);
    last = text;
    options.note?.({ event: "written", searches: wantedSearches(parts).length }, "handed the missing parts to the deal watcher");
  };
}
