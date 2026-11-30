import type { Card } from "./cards.js";
import type { StoredRun } from "./run.js";

export type Rate = { runs: number; won: number; rate: number | null; few: boolean };
export type ElementRate = Rate & { element: string; cards: number };
export type CardRate = Rate & { id: string; name: string | null; element: string; type: string | null; cost: number | null; numbers: Record<string, number> | null; copies: number; changedAt: string | null; sinceChange: Rate | null };
export type RecentRun = { id: string; seed: string; version: string; startedAt: string; endedAt: string; floor: number; act: number | null; won: boolean; endedBy: string; cards: number; elements: Record<string, number> };
export type Summary = { runs: Rate; element: string | null; elements: ElementRate[]; cards: CardRate[]; unknownMore: number; recent: RecentRun[]; versions: string[] };

export const fewRuns = 5;
export const recentShown = 10;
export const unknownElement = "Unknown";
export const unknownShown = 20;

export function rateOf(runs: number, won: number): Rate {
  return { runs, won, rate: runs === 0 ? null : Math.round((won / runs) * 1000) / 1000, few: runs < fewRuns };
}

function elementOf(table: ReadonlyMap<string, Card>, id: string): string {
  return table.get(id)?.element ?? unknownElement;
}

function sameWord(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function summarise(runs: readonly StoredRun[], cards: readonly Card[], element: string | null = null): Summary {
  const table = new Map(cards.map((card) => [card.id, card]));
  const picked = new Map<string, { runs: number; won: number; copies: number; since: { runs: number; won: number } }>();
  const byElement = new Map<string, { runs: number; won: number }>();
  for (const run of runs) {
    const seenCards = new Set<string>();
    const seenElements = new Set<string>();
    for (const id of run.cards) {
      const tally = picked.get(id) ?? { runs: 0, won: 0, copies: 0, since: { runs: 0, won: 0 } };
      tally.copies += 1;
      if (!seenCards.has(id)) {
        seenCards.add(id);
        tally.runs += 1;
        if (run.won) tally.won += 1;
        const changedAt = table.get(id)?.changedAt;
        if (changedAt !== undefined && Date.parse(run.startedAt) >= Date.parse(changedAt)) {
          tally.since.runs += 1;
          if (run.won) tally.since.won += 1;
        }
      }
      picked.set(id, tally);
      seenElements.add(elementOf(table, id));
    }
    for (const name of seenElements) {
      const tally = byElement.get(name) ?? { runs: 0, won: 0 };
      tally.runs += 1;
      if (run.won) tally.won += 1;
      byElement.set(name, tally);
    }
  }
  const names = [...new Set([...cards.map((card) => card.element), ...byElement.keys()])];
  const elements: ElementRate[] = names
    .map((name) => {
      const tally = byElement.get(name) ?? { runs: 0, won: 0 };
      return { element: name, cards: cards.filter((card) => card.element === name).length, ...rateOf(tally.runs, tally.won) };
    })
    .sort((a, b) => b.runs - a.runs || a.element.localeCompare(b.element));
  const focus = element === null ? null : (names.find((name) => sameWord(name, element)) ?? element);
  const unknownIds = [...picked.keys()].filter((id) => !table.has(id)).sort((a, b) => (picked.get(b)?.runs ?? 0) - (picked.get(a)?.runs ?? 0) || a.localeCompare(b));
  const ids = [...cards.map((card) => card.id), ...unknownIds.slice(0, unknownShown)];
  const cardRates: CardRate[] = ids
    .map((id) => {
      const card = table.get(id);
      const tally = picked.get(id) ?? { runs: 0, won: 0, copies: 0, since: { runs: 0, won: 0 } };
      return {
        id,
        name: card?.name ?? null,
        element: card?.element ?? unknownElement,
        type: card?.type ?? null,
        cost: card?.cost ?? null,
        numbers: card === undefined ? null : { ...card.numbers },
        copies: tally.copies,
        changedAt: card?.changedAt ?? null,
        sinceChange: card?.changedAt === undefined ? null : rateOf(tally.since.runs, tally.since.won),
        ...rateOf(tally.runs, tally.won),
      };
    })
    .filter((card) => focus === null || sameWord(card.element, focus))
    .sort((a, b) => b.runs - a.runs || a.id.localeCompare(b.id));
  const recent = [...runs]
    .filter((run) => focus === null || run.cards.some((id) => sameWord(elementOf(table, id), focus)))
    .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt))
    .slice(0, recentShown)
    .map((run): RecentRun => {
      const counts = new Map<string, number>();
      for (const id of run.cards) {
        const name = elementOf(table, id);
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
      return { id: run.id, seed: run.seed, version: run.version, startedAt: run.startedAt, endedAt: run.endedAt, floor: run.floor, act: run.act ?? null, won: run.won, endedBy: run.endedBy, cards: run.cards.length, elements: Object.fromEntries(counts) };
    });
  const versions = [...new Set([...runs].sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt)).map((run) => run.version))].slice(0, 10);
  return { runs: rateOf(runs.length, runs.filter((run) => run.won).length), element: focus, elements: focus === null ? elements : elements.filter((one) => sameWord(one.element, focus)), cards: cardRates, unknownMore: focus === null || sameWord(focus, unknownElement) ? Math.max(0, unknownIds.length - unknownShown) : 0, recent, versions };
}
