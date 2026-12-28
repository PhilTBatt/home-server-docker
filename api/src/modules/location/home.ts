import type { WhoHome } from "../whohome/home.js";

export type PlacesHome = { arrivals: () => number; departures: () => number };

export function joinedHome(whoHome: WhoHome | undefined, places: PlacesHome | undefined): WhoHome | undefined {
  if (whoHome === undefined || places === undefined) return whoHome;
  return {
    arrivals: () => whoHome.arrivals() + places.arrivals(),
    departures: () => (whoHome.departures?.() ?? 0) + places.departures(),
    ...(whoHome.home === undefined ? {} : { home: whoHome.home }),
    settled: () => whoHome.settled(),
  };
}
