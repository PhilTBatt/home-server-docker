import type { FactsInput } from "./live-facts.js";

export const departuresPageId = "departures";

export function stationBoardFact(input: Pick<FactsInput, "wallPages" | "hubTools">, listedIds: readonly string[]): string | null {
  if (input.wallPages !== "on" || !input.hubTools || !listedIds.includes(departuresPageId)) return null;
  return "When he asks to see a station's departure board, such as show me the board for a station by its name, put it up with show_station_board, giving the station's three-letter code (or one of his own station names, which a refusal lists); get_station_board reads any station's board without showing it. Both replies name the station the board is for: if that isn't the station he meant, say so rather than carrying on.";
}
