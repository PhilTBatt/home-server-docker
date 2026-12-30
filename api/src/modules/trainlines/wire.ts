import type { JourneySearch } from "../journeys/search.js";
import { standInPlaces } from "../railstations/stand-in.js";
import { createRailStations, type RailStations, type StationPlaces, type StationsLog } from "../railstations/stations.js";
import type { TrainExplorer } from "../trainexplorer/explorer.js";
import type { PlaceBook } from "../wall/map-marks.js";
import type { WatcherView } from "../watchers/watchers.js";
import { createTrainDiagram, type DiagramFacts, type TrainDiagram } from "./diagram.js";
import { createLastJourney, type LastJourney, type LastOptions } from "./last.js";
import { createTrainMap, type TrainMap } from "./map-line.js";
import { placesReader, stationBook } from "./places.js";
import type { LinesRouteOptions, LinesView, MyMapTrain, OpenLines } from "./routes.js";
import { mostRouteStations, type TrainLinesSettings } from "./settings.js";

export const routeStationsFolder = "rail-routes";
export const linePages: Record<LinesView, string> = { diagram: "traindiagram", map: "trainmap" };

export function createRouteStations(settings: TrainLinesSettings | undefined, options: { dir?: string; fetcher?: typeof fetch; log?: StationsLog } = {}): RailStations | undefined {
  if (settings === undefined || !settings.map || settings.routeBox === null) return undefined;
  return createRailStations({ settings: { box: settings.routeBox }, folder: routeStationsFolder, most: mostRouteStations, setting: "RAIL_ROUTE_BOX", ...options });
}

export type TrainLines = { routes: Omit<LinesRouteOptions, "guest" | "locked">; diagram?: TrainDiagram; map?: TrainMap; last?: LastJourney; books?: PlaceBook[] };

export function trainLinesFor(options: { settings?: TrainLinesSettings; explorer?: TrainExplorer; search?: JourneySearch; wall: boolean; wallMap: boolean; stations?: RailStations; routeStations?: RailStations; watched?: () => WatcherView[]; mine?: MyMapTrain; last?: Omit<LastOptions, "explorer" | "places" | "log">; open: (page: string, by: "jarvis" | "words") => "opened" | "private" | "binned"; log?: (facts: DiagramFacts) => void }): TrainLines {
  const settings = options.settings;
  const explorer = options.explorer;
  if (settings === undefined || explorer === undefined) return { routes: {} };
  const stores: (() => Promise<StationPlaces | null>)[] = explorer.client.standIn ? [async () => standInPlaces()] : [() => options.routeStations?.places() ?? Promise.resolve(null), () => options.stations?.places() ?? Promise.resolve(null)];
  const places = placesReader(stores);
  const diagram = settings.diagram ? createTrainDiagram(explorer, options.search, { log: (facts) => options.log?.({ part: "diagram", ...facts }) }) : undefined;
  const map = settings.map ? createTrainMap(explorer, places, { watched: options.watched, log: (facts) => options.log?.({ part: "map", ...facts }) }) : undefined;
  const last = map === undefined || options.last === undefined ? undefined : createLastJourney({ ...options.last, explorer, places, log: (facts) => options.log?.({ part: "last", ...facts }) });
  const opener = (view: LinesView): OpenLines => (_view, by) => options.open(linePages[view], by);
  return {
    routes: { explorer, search: options.search, diagram, map, mine: options.mine, last, openDiagram: diagram !== undefined && options.wall ? opener("diagram") : undefined, openMap: map !== undefined && options.wall && options.wallMap ? opener("map") : undefined },
    diagram: diagram !== undefined && options.wall ? diagram : undefined,
    map: map !== undefined && options.wall && options.wallMap ? map : undefined,
    last,
    books: map === undefined ? undefined : [stationBook(places)],
  };
}
