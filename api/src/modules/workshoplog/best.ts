import type { LogEntry } from "./log.js";

export type BestRow = { what: string; tag: string | null; type: string | null; brand: string | null; judged: number; worked: number; partly: number; failed: number; unmarked: number; enough: boolean; settings: string | null; line: string; entries: string[] };
export type BestPick = { type: string; line: string; brand: string | null; entries: string[] };
export type Best = { fewest: number; filaments: BestRow[]; kinds: BestRow[]; builds: BestRow | null; picks: BestPick[]; unmarked: number };

export const fewestToSay = 3;
export const tooFew = "too few to say";
export const mostRows = 30;

function plainType(type: string): string {
  return type.trim().toUpperCase().replace(/\s+/g, " ");
}

export function common<T extends string | number>(values: readonly (T | null)[]): T | null {
  const counts = new Map<T, number>();
  for (const value of values) if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: T | null = null;
  for (const [value, count] of counts) if (best === null || count > (counts.get(best) as number)) best = value;
  return best;
}

export function bestSettings(successes: readonly LogEntry[]): string | null {
  const settings = successes.map((entry) => entry.print?.settings ?? null);
  const layer = common(settings.map((one) => one?.layerHeight ?? null));
  const nozzle = common(settings.map((one) => one?.nozzleTemp ?? null));
  const bed = common(settings.map((one) => one?.bedType ?? null));
  const parts = [layer === null ? null : `${layer} mm`, nozzle === null ? null : `${nozzle} °C`, bed].filter((one): one is string => one !== null);
  return parts.length === 0 ? null : parts.join(", ");
}

export function rowOf(what: string, about: { tag: string | null; type: string | null; brand: string | null }, entries: readonly LogEntry[], noun = "worked"): BestRow {
  const marked = entries.filter((entry) => entry.worked !== null);
  const successes = marked.filter((entry) => entry.worked === "yes");
  const partly = marked.filter((entry) => entry.worked === "partly").length;
  const enough = marked.length >= fewestToSay;
  const settings = enough && successes.length > 0 ? bestSettings(successes) : null;
  const counted = `${successes.length} of ${marked.length} ${noun}${partly === 0 ? "" : ` (${partly} partly)`}`;
  const line = !enough ? `${what}: ${tooFew} (${marked.length === 0 ? "none marked yet" : `${counted} so far`})` : `${what}: ${counted}${settings === null ? "" : `; best at ${settings}`}`;
  return { what, ...about, judged: marked.length, worked: successes.length, partly, failed: marked.length - successes.length - partly, unmarked: entries.length - marked.length, enough, settings, line, entries: marked.map((entry) => entry.id) };
}

function grouped(entries: readonly LogEntry[], key: (entry: LogEntry) => string | null): Map<string, LogEntry[]> {
  const groups = new Map<string, LogEntry[]>();
  for (const entry of entries) {
    const name = key(entry);
    if (name !== null) groups.set(name, [...(groups.get(name) ?? []), entry]);
  }
  return groups;
}

function ordered(rows: BestRow[]): BestRow[] {
  return rows.sort((a, b) => b.judged - a.judged || (a.what < b.what ? -1 : 1)).slice(0, mostRows);
}

export function whatWorksBest(all: readonly LogEntry[]): Best {
  const prints = all.filter((entry) => entry.kind === "print" && entry.print !== null && entry.print.filament.type !== null);
  const filamentKey = (entry: LogEntry): string => `${plainType(entry.print?.filament.type as string)}\u0000${entry.print?.filament.brand ?? ""}`;
  const filaments = ordered([...grouped(prints, filamentKey).values()].map((group) => {
    const type = plainType(group[0].print?.filament.type as string);
    const brand = group[0].print?.filament.brand ?? null;
    return rowOf(brand === null ? `${type}, brand not known` : `${type}, ${brand}`, { tag: null, type, brand }, group);
  }));
  const kinds = ordered([...grouped(prints.filter((entry) => entry.tag !== null), (entry) => `${entry.tag}\u0000${filamentKey(entry)}`).values()].map((group) => {
    const type = plainType(group[0].print?.filament.type as string);
    const brand = group[0].print?.filament.brand ?? null;
    return rowOf(`${group[0].tag} in ${type}${brand === null ? "" : `, ${brand}`}`, { tag: group[0].tag, type, brand }, group);
  }));
  const built = all.filter((entry) => entry.kind === "build");
  const picks: BestPick[] = [...new Set(filaments.map((row) => row.type as string))].sort().map((type) => {
    const rows = filaments.filter((row) => row.type === type);
    const sure = rows.filter((row) => row.enough && row.brand !== null).sort((a, b) => b.worked / b.judged - a.worked / a.judged || b.judged - a.judged);
    const counted = rows.flatMap((row) => row.entries);
    if (sure.length === 0) return { type, line: `Which ${type} has worked best: ${tooFew} (no brand has ${fewestToSay} marked prints yet)`, brand: null, entries: counted };
    const top = sure[0];
    const tied = sure.filter((row) => row.worked / row.judged === top.worked / top.judged && row.judged === top.judged);
    if (tied.length > 1) return { type, line: `Which ${type} has worked best: ${tied.map((row) => row.brand).join(" and ")} are level, ${top.worked} of ${top.judged} worked each`, brand: null, entries: counted };
    return { type, line: `Which ${type} has worked best: ${top.brand}, ${top.worked} of ${top.judged} worked${sure.length === 1 ? ` (the only ${type} with ${fewestToSay} marked prints)` : `, ahead of ${sure.slice(1).map((row) => `${row.brand} (${row.worked} of ${row.judged})`).join(", ")}`}`, brand: top.brand, entries: counted };
  });
  return { fewest: fewestToSay, filaments, kinds, builds: built.length === 0 ? null : rowOf("Boards you've built", { tag: null, type: null, brand: null }, built), picks, unmarked: all.filter((entry) => entry.worked === null).length };
}
