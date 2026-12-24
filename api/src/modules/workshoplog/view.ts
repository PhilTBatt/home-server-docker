import type { PrintCost } from "../printer/cost.js";
import { whatWorksBest, type Best } from "./best.js";
import { mostEntries, mostEntryPhotos, mostNotes, suggestTag, wrongChoices, type LogEntry } from "./log.js";
import { settingsLine } from "./sliced-file.js";

export type EntryView = LogEntry & { suggest: string | null; settingsLine: string | null; cost: PrintCost | null; frame: boolean; inPast: boolean };
export type LogView = { at: string; guest?: true; damaged: boolean; count: number; entries: EntryView[]; more: number; best: Best; wrong: readonly string[]; most: { entries: number; photos: number; notes: number }; asked: string | null };
export type PrintFacts = { cost: PrintCost | null; frame: boolean };

export const shownMost = 60;
export const askedMost = 80;

export function askedWords(value: unknown): string[] | null {
  if (value === undefined || value === "") return [];
  if (typeof value !== "string" || value.length > askedMost) return null;
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((word) => word !== "").slice(0, 8);
}

export function matches(entry: LogEntry, words: readonly string[]): boolean {
  const hay = ` ${[entry.title, entry.notes, entry.tag ?? "", entry.model?.title ?? "", entry.print?.name ?? "", entry.print?.filament.type ?? "", entry.print?.filament.brand ?? "", entry.print?.filament.colour ?? ""].join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return words.every((word) => hay.includes(` ${word}`));
}

export function entryView(entry: LogEntry, facts: PrintFacts | undefined): EntryView {
  return { ...entry, suggest: entry.tag === null ? suggestTag(entry.model?.title ?? entry.title) : null, settingsLine: entry.print === null ? null : settingsLine(entry.print.settings), cost: entry.print?.cost ?? facts?.cost ?? null, frame: facts?.frame === true, inPast: facts !== undefined };
}

export function logView(now: number, entries: readonly LogEntry[], facts: ReadonlyMap<string, PrintFacts>, damaged: boolean, words: readonly string[], handLogged: readonly LogEntry[] = []): LogView {
  const found = words.length === 0 ? entries : entries.filter((entry) => matches(entry, words));
  return { at: new Date(now).toISOString(), damaged, count: entries.length, entries: found.slice(0, shownMost).map((entry) => entryView(entry, entry.print === null ? undefined : facts.get(entry.print.id))), more: Math.max(0, found.length - shownMost), best: whatWorksBest([...entries, ...handLogged]), wrong: wrongChoices, most: { entries: mostEntries, photos: mostEntryPhotos, notes: mostNotes }, asked: words.length === 0 ? null : words.join(" ") };
}

export function guestLog(now: number): LogView {
  return { ...logView(now, [], new Map(), false, []), guest: true };
}
