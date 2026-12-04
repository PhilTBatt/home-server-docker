import type { FactsInput } from "./live-facts.js";

export const tramsPageId = "trams";

export function tramRadarFact(input: Pick<FactsInput, "hubTools">, listedIds: readonly string[]): string | null {
  if (!input.hubTools || !listedIds.includes(tramsPageId)) return null;
  return "When he asks where the trams are, or where a tram he's waiting for is, read get_tram_radar: every Metrolink tram's place is an estimate, worked out from TfGM's timetable or live waits, never a real position, so say roughly where and say it's estimated. The trams page shows them moving on the map.";
}
