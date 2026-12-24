import type { FactsInput } from "./live-facts.js";

export const mapPageId = "map";

export function tramRadarFact(input: Pick<FactsInput, "hubTools">, listedIds: readonly string[]): string | null {
  if (!input.hubTools || !listedIds.includes(mapPageId)) return null;
  return "When he asks where the trams are, or where a tram he's waiting for is, read get_tram_radar: every Metrolink tram's place is an estimate, worked out from TfGM's timetable or live waits, never a real position, so say roughly where and say it's estimated. If the hub says it's switched off, say so: it has no page on the wall.";
}
