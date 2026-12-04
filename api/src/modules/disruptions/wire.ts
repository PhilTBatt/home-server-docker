import type { JourneySearch, JourneysView } from "../journeys/search.js";
import type { DisruptionCard, Disruptions, JourneyDisruption } from "./disruptions.js";

export type WithDisruption = JourneysView & { disruption?: JourneyDisruption };
export const disruptionTickMs = 60_000;

export function withDisruptionLine(search: JourneySearch, disruptions: () => Disruptions | undefined): JourneySearch {
  return {
    ...search,
    async search(ask, extra) {
      const view = await search.search(ask, extra);
      const watch = disruptions();
      if (watch === undefined || extra !== undefined) return view;
      const disruption = await watch.forJourney(view).catch((): JourneyDisruption => ({ state: "failed", line: "Couldn't check for disruption just now.", count: 0, bus: false }));
      return { ...view, disruption } satisfies WithDisruption;
    },
  };
}

export function withDisruptionCard<Picture extends { mode: string | null; morning?: unknown }>(make: () => Promise<Picture>, disruptions: () => Disruptions | undefined, now: () => Date = () => new Date()): () => Promise<Picture & { disruption?: DisruptionCard }> {
  return async () => {
    const picture = await make();
    const watch = disruptions();
    if (watch === undefined || picture.morning === null || picture.morning === undefined) return picture;
    const card = watch.card(now(), picture.mode === "guest");
    return card === null ? picture : { ...picture, disruption: card };
  };
}
