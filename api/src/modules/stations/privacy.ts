import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { favouritesFile, mostFavourites, type StationFavourites } from "./favourites.js";

export function stationFavouritesStore(favourites: StationFavourites, file = favouritesFile): PersonalStore {
  return {
    id: "station-favourites",
    title: "Your favourite stations",
    holds: "The stations you starred for the departures page: each one's three-letter code and its name. Never when you looked at one or which trains you took",
    kept: `Until you forget them or pick others, ${mostFavourites} at most`,
    place: "disk",
    async count() {
      const held = await favourites.list().catch(() => null);
      return { items: held?.length ?? null, unit: "stations", bytes: await bytesOn([file]), oldest: null };
    },
    async forget() {
      await favourites.forget();
      return "forgot";
    },
  };
}
