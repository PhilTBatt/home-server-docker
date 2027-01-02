import { join } from "node:path";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostCrafts, mostFlights } from "./flights.js";
import { flightsFolder, type FlightStore } from "./store.js";

export function flightsPersonal(store: FlightStore, folder = flightsFolder): PersonalStore {
  return {
    id: "flights",
    title: "Flights you've tracked",
    holds: "Each flight's path, numbers and your note, the gliders you've added with their sizes, and, where you kept one, the few small pictures of that flight, which show the room it was filmed in",
    kept: `Until you delete it on the Flight tracker or forget them here, up to ${mostFlights} flights and ${mostCrafts} gliders (the flights folder). Pictures of a flight are never in the backup`,
    place: "disk",
    async count() {
      const held = await store.held().catch(() => null);
      return { items: held?.items ?? null, unit: "flights", bytes: await bytesOn([folder, join(folder, "paths"), join(folder, "films")]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}
