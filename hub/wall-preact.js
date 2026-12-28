// @ts-check

import { againEveryMs, gettingAfterMs, retryDelay, retryUrl } from "./wall-retry.js";

export const preactFolder = "./dist/";

/**
 * @typedef {import("./wall-pages.js").PageMapView} PageMapView
 * @typedef {{ drawPageMap: (box: HTMLElement, view: PageMapView) => void, forgetPageMap: (box: HTMLElement) => void }} PageMapDrawer
 * @typedef {{ drawMorning: (box: HTMLElement, view: import("./wall-morning.js").MorningPageView) => void, forgetMorning: (box: HTMLElement) => void }} MorningDrawer
 * @typedef {{ drawLeave: (box: HTMLElement, view: import("./wall-train.js").LeavePageView) => void, forgetLeave: (box: HTMLElement) => void, drawTrains: (box: HTMLElement, view: import("./wall-train.js").TrainPageView, by: string) => void, forgetTrains: (box: HTMLElement) => void }} TrainDrawer
 * @typedef {{ drawDevicesMap: (box: HTMLElement, view: import("./wall-devices-map.js").DevicesMapView) => void, forgetDevicesMap: (box: HTMLElement) => void }} DevicesMapDrawer
 * @typedef {{ drawSweep: (box: HTMLElement, view: import("./wall-explorer-sweep.js").SweepView) => void, forgetSweep: (box: HTMLElement) => void }} SweepDrawer
 * @typedef {import("./wall-projects-r9.js").OrbitView} OrbitView
 * @typedef {import("./wall-projects-r9.js").ProjectView} ProjectView
 * @typedef {{ drawProjects: (box: HTMLElement, view: OrbitView) => void, forgetProjects: (box: HTMLElement) => void }} ProjectsDrawer
 * @typedef {{ drawProject: (box: HTMLElement, view: ProjectView) => void, forgetProject: (box: HTMLElement) => void }} ProjectDrawer
 * @typedef {{ drawGrowth: (box: HTMLElement, view: import("./wall-growth.js").GrowthView) => void, forgetGrowth: (box: HTMLElement) => void }} GrowthDrawer
 * @typedef {import("./wall-window.js").WindowView} WindowView
 * @typedef {{ drawWindow: (box: HTMLElement, view: WindowView) => void, forgetWindow: (box: HTMLElement) => void }} WindowDrawer
 * @typedef {{ drawLibrary: (box: HTMLElement, view: import("./wall-library.js").LibraryView) => void, forgetLibrary: (box: HTMLElement) => void }} LibraryDrawer
 * @typedef {{ drawFootball: (box: HTMLElement, view: import("./wall-football.js").FootballPageView) => void, forgetFootball: (box: HTMLElement) => void }} FootballDrawer
 * @typedef {import("./wall-connections.js").ConnectionsView} ConnectionsView
 * @typedef {{ drawConnections: (box: HTMLElement, view: ConnectionsView) => void, forgetConnections: (box: HTMLElement) => void }} ConnectionsDrawer
 * @typedef {{ drawHouseMap: (box: HTMLElement, view: import("./wall-house.js").HouseView) => void, forgetHouseMap: (box: HTMLElement) => void }} HouseMapDrawer
 * @typedef {{ drawTouch: (box: HTMLElement, view: import("./wall-touch.js").TouchView) => void, forgetTouch: (box: HTMLElement) => void }} TouchDrawer
 * @typedef {import("./wall-orbit.js").RingTagView} RingTagView
 * @typedef {{ drawRingTag: (box: HTMLElement, view: RingTagView) => void, forgetRingTag: (box: HTMLElement) => void }} RingTagDrawer
 * @typedef {import("./wall-mum.js").MumView} MumView
 * @typedef {{ drawMum: (box: HTMLElement, view: MumView | import("./wall-show-off.js").OffView) => void, forgetMum: (box: HTMLElement) => void }} MumDrawer
 * @typedef {import("./wall-goodnight.js").GoodnightView} GoodnightView
 * @typedef {{ drawGoodnight: (box: HTMLElement, view: GoodnightView) => void, forgetGoodnight: (box: HTMLElement) => void }} GoodnightDrawer
 * @typedef {{ drawTrainRun: (box: HTMLElement, view: import("./wall-trainrun.js").TrainRunView) => void, forgetTrainRun: (box: HTMLElement) => void }} TrainRunDrawer
 * @typedef {import("./wall-diagnostics.js").DiagnosticsView} DiagnosticsView
 * @typedef {{ drawDiagnostics: (box: HTMLElement, view: DiagnosticsView) => void, forgetDiagnostics: (box: HTMLElement) => void }} DiagnosticsDrawer
 * @typedef {{ drawRoomTwin: (box: HTMLElement, view: import("./room-twin.js").RoomWallView) => void, forgetRoomTwin: (box: HTMLElement) => void }} RoomDrawer
 * @typedef {{ drawGeo: (box: HTMLElement, view: import("./wall-geo.js").GeoPageView) => void, forgetGeo: (box: HTMLElement) => void }} GeoDrawer
 * @typedef {{ drawTramRadar: (box: HTMLElement, view: import("./wall-tram-radar.js").TramRadarView) => void, forgetTramRadar: (box: HTMLElement) => void }} TramRadarDrawer
 * @typedef {{ drawRailRadar: (box: HTMLElement, page: import("./wall-railradar.js").RadarPage) => void, forgetRailRadar: (box: HTMLElement) => void }} RailRadarDrawer
 * @typedef {{ drawTrainDiagram: (box: HTMLElement, page: import("./wall-trainlines.js").DiagramPage, now?: number) => void, drawTrainMap: (box: HTMLElement, page: import("./wall-trainlines.js").TrainMapPage) => void, forgetTrainLines: (box: HTMLElement) => void }} TrainLinesDrawer
 * @typedef {{ drawNotebook: (box: HTMLElement, view: import("./wall-notebook.js").NotebookView) => void, forgetNotebook: (box: HTMLElement) => void }} NotebookDrawer
 * @typedef {{ drawCircuit: (box: HTMLElement, view: import("./wall-circuit.js").CircuitView) => void, forgetCircuit: (box: HTMLElement) => void }} CircuitDrawer
 * @typedef {{ drawPc: (box: HTMLElement, view: import("./wall-pc.js").PcView) => void, forgetPc: (box: HTMLElement) => void }} PcDrawer
 * @typedef {{ drawModel: (box: HTMLElement, view: import("./wall-model.js").ModelWallView) => void, forgetModel: (box: HTMLElement) => void }} ModelDrawer
 * @typedef {{ drawParty: (box: HTMLElement, view: import("./wall-party.js").PartyView) => void, forgetParty: (box: HTMLElement) => void }} PartyDrawer
 * @typedef {{ drawCanvas: (box: HTMLElement, view: import("./canvas-card.js").CardView, act: (tap: import("./canvas-card.js").Tap) => void) => void, forgetCanvas: (box: HTMLElement) => void }} CanvasDrawer
 * @typedef {{ drawDepartures: (box: HTMLElement, view: import("./wall-departures.js").DeparturesView) => void, forgetDepartures: (box: HTMLElement) => void }} DeparturesDrawer
 * @typedef {{ viewsFor: (name: string) => unknown, early: (name: string) => void, loaded: (name: string) => unknown, watch: (opened: unknown) => void, waiting: (names?: string[]) => boolean, gaveUp: (names?: string[]) => boolean, allIn: () => boolean, failing: () => boolean }} PreactPages
 * @typedef {import("./wall-gaming.js").GamingView} GamingView
 * @typedef {import("./wall-gaming.js").PlayTimeR9View} PlayTimeR9View
 * @typedef {import("./wall-gaming.js").SparkR9View} SparkR9View
 * @typedef {{ drawGaming: (box: HTMLElement, view: GamingView) => void, forgetGaming: (box: HTMLElement) => void, drawPlayTime: (box: HTMLElement, view: PlayTimeR9View) => void, forgetPlayTime: (box: HTMLElement) => void, drawSpark: (box: HTMLElement, view: SparkR9View) => void, forgetSpark: (box: HTMLElement) => void }} GamingDrawer
 */

/** @type {Record<string, string[]>} */
export const pageViews = {
  train: ["wall-train-view"],
  server: ["wall-city-view"],
  sets: ["wall-sets-view"],
  growth: ["wall-growth-view"],
  football: ["wall-football-view"],
  pages: ["wall-pages-view"],
  projects: ["wall-projects-view", "wall-project-view"],
  library: ["wall-library-view"],
  dealwatch: ["wall-dealwatch-view"],
  connections: ["wall-connections-view"],
  diagnostics: ["wall-diagnostics-view"],
  party: ["wall-party-view"],
  notebook: ["wall-notebook-view"],
  circuit: ["wall-circuit-view"],
  pc: ["wall-pc-view"],
  model: ["wall-model-view"],
  window: ["wall-window-view"],
  mum: ["wall-mum-view"],
  goodnight: ["wall-goodnight-view"],
  departures: ["wall-departures-view"],
  trainrun: ["wall-trainrun-view"],
  explorer: ["wall-explorer-view"],
  house: ["wall-house-view"],
  room: ["wall-room-view"],
  trams: ["wall-tram-radar-view"],
  reach: ["wall-reach-view"],
  traindiagram: ["wall-trainlines-view"],
  trainmap: ["wall-trainlines-view"],
  railradar: ["wall-railradar-view"],
  map: ["wall-geo-view"],
  devices: ["wall-devices-view"],
};

/**
 * @param {string} name
 * @returns {boolean}
 */
export function isViewsName(name) {
  return /^wall-[a-z][a-z0-9]*(-[a-z][a-z0-9]*)*-view$/.test(name);
}

/**
 * @param {(url: string) => Promise<unknown>} load
 * @param {(run: () => void, ms: number) => void} [later]
 * @param {() => number} [now]
 * @returns {PreactPages}
 */
export function createPreactPages(load, later = (run, ms) => void setTimeout(run, ms), now = Date.now) {
  /** @type {Map<string, { views: unknown, tries: number, failures: number, waiting: boolean, gaveUp: boolean, again: boolean, since: number, failedAt: number }>} */
  const pages = new Map();
  /** @type {Set<string>} */
  const asked = new Set();
  /** @type {unknown} */
  let lastOpened = null;
  /**
   * @param {string} name
   * @param {{ views: unknown, tries: number, failures: number, waiting: boolean, gaveUp: boolean, again: boolean, since: number, failedAt: number }} one
   */
  const attempt = (name, one) => {
    const url = retryUrl(`${preactFolder}${name}.js`, one.tries);
    one.tries += 1;
    one.waiting = true;
    one.again = false;
    load(url).then(
      (views) => {
        one.views = views;
        one.waiting = false;
        one.failures = 0;
        one.gaveUp = false;
      },
      () => {
        one.waiting = false;
        one.failures += 1;
        one.failedAt = now();
        const delay = retryDelay(one.failures);
        if (delay === null) {
          one.gaveUp = true;
          return;
        }
        one.waiting = true;
        later(() => attempt(name, one), delay);
      },
    );
  };
  return {
    viewsFor(name) {
      if (!isViewsName(name)) return null;
      asked.add(name);
      const known = pages.get(name);
      if (known !== undefined) {
        if (!known.waiting && (known.again || (known.gaveUp && now() - known.failedAt >= againEveryMs))) attempt(name, known);
        return known.views;
      }
      const one = { views: /** @type {unknown} */ (null), tries: 0, failures: 0, waiting: false, gaveUp: false, again: false, since: now(), failedAt: 0 };
      pages.set(name, one);
      attempt(name, one);
      return null;
    },
    early(name) {
      if (!isViewsName(name) || pages.has(name)) return;
      const one = { views: /** @type {unknown} */ (null), tries: 0, failures: 0, waiting: false, gaveUp: false, again: false, since: now(), failedAt: 0 };
      pages.set(name, one);
      attempt(name, one);
    },
    loaded(name) {
      return pages.get(name)?.views ?? null;
    },
    watch(opened) {
      if (opened !== null && opened !== lastOpened) {
        for (const one of pages.values()) {
          if (!one.gaveUp) continue;
          one.gaveUp = false;
          one.failures = 0;
          one.again = true;
        }
      }
      lastOpened = opened;
      asked.clear();
    },
    waiting(names = [...asked]) {
      return names.some((name) => {
        const one = pages.get(name);
        return one !== undefined && one.views === null && !one.gaveUp && now() - one.since >= gettingAfterMs;
      });
    },
    gaveUp(names = [...asked]) {
      return names.some((name) => pages.get(name)?.gaveUp === true);
    },
    allIn: () => [...asked].every((name) => (pages.get(name)?.views ?? null) !== null),
    failing: () => [...asked].some((name) => (pages.get(name)?.failures ?? 0) > 0),
  };
}

/**
 * @param {unknown} views
 * @returns {views is PageMapDrawer}
 */
export function isPageMapDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawPageMap?: unknown }} */ (views).drawPageMap) === "function" && typeof (/** @type {{ forgetPageMap?: unknown }} */ (views).forgetPageMap) === "function";
}

/**
 * @typedef {{ drawSetChooser: (box: HTMLElement, view: import("./wall-sets.js").SetChooserView) => void, forgetSetChooser: (box: HTMLElement) => void, drawSetShow: (box: HTMLElement, view: import("./wall-sets.js").SetShowView) => void, forgetSetShow: (box: HTMLElement) => void }} SetsDrawer
 */

/**
 * @param {unknown} views
 * @returns {views is SetsDrawer}
 */
export function isSetsDrawer(views) {
  if (typeof views !== "object" || views === null) return false;
  const one = /** @type {Record<string, unknown>} */ (views);
  return ["drawSetChooser", "forgetSetChooser", "drawSetShow", "forgetSetShow"].every((name) => typeof one[name] === "function");
}

/**
 * @param {unknown} views
 * @returns {views is MorningDrawer}
 */
export function isMorningDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawMorning?: unknown }} */ (views).drawMorning) === "function" && typeof (/** @type {{ forgetMorning?: unknown }} */ (views).forgetMorning) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is TrainDrawer}
 */
export function isTrainDrawer(views) {
  if (typeof views !== "object" || views === null) return false;
  const named = /** @type {Record<string, unknown>} */ (views);
  return ["drawLeave", "forgetLeave", "drawTrains", "forgetTrains"].every((name) => typeof named[name] === "function");
}

/**
 * @param {unknown} views
 * @param {string} draw
 * @param {string} forget
 * @returns {boolean}
 */
function hasPair(views, draw, forget) {
  if (typeof views !== "object" || views === null) return false;
  const one = /** @type {Record<string, unknown>} */ (views);
  return typeof one[draw] === "function" && typeof one[forget] === "function";
}

/**
 * @param {unknown} views
 * @returns {views is DevicesMapDrawer}
 */
export function isDevicesMapDrawer(views) {
  return hasPair(views, "drawDevicesMap", "forgetDevicesMap");
}

/**
 * @param {unknown} views
 * @returns {views is SweepDrawer}
 */
export function isSweepDrawer(views) {
  return hasPair(views, "drawSweep", "forgetSweep");
}

export const gamingDrawerParts = ["drawGaming", "forgetGaming", "drawPlayTime", "forgetPlayTime", "drawSpark", "forgetSpark"];

/**
 * @param {unknown} views
 * @returns {views is GamingDrawer}
 */
export function isGamingDrawer(views) {
  if (typeof views !== "object" || views === null) return false;
  const parts = /** @type {Record<string, unknown>} */ (views);
  return gamingDrawerParts.every((name) => typeof parts[name] === "function");
}

/**
 * @param {unknown} views
 * @returns {views is ProjectsDrawer}
 */
export function isProjectsDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawProjects?: unknown }} */ (views).drawProjects) === "function" && typeof (/** @type {{ forgetProjects?: unknown }} */ (views).forgetProjects) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is ProjectDrawer}
 */
export function isProjectDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawProject?: unknown }} */ (views).drawProject) === "function" && typeof (/** @type {{ forgetProject?: unknown }} */ (views).forgetProject) === "function";
}

/**
 * @typedef {{ drawCity: (box: HTMLElement, view: import("./wall-city.js").CityView) => void, forgetCity: (box: HTMLElement) => void }} CityDrawer
 */

/**
 * @param {unknown} views
 * @returns {views is CityDrawer}
 */
export function isCityDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawCity?: unknown }} */ (views).drawCity) === "function" && typeof (/** @type {{ forgetCity?: unknown }} */ (views).forgetCity) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is GrowthDrawer}
 */
export function isGrowthDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawGrowth?: unknown }} */ (views).drawGrowth) === "function" && typeof (/** @type {{ forgetGrowth?: unknown }} */ (views).forgetGrowth) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is WindowDrawer}
 */
export function isWindowDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawWindow?: unknown }} */ (views).drawWindow) === "function" && typeof (/** @type {{ forgetWindow?: unknown }} */ (views).forgetWindow) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is LibraryDrawer}
 */
export function isLibraryDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawLibrary?: unknown }} */ (views).drawLibrary) === "function" && typeof (/** @type {{ forgetLibrary?: unknown }} */ (views).forgetLibrary) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is FootballDrawer}
 */
export function isFootballDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawFootball?: unknown }} */ (views).drawFootball) === "function" && typeof (/** @type {{ forgetFootball?: unknown }} */ (views).forgetFootball) === "function";
}

/**
 * @typedef {import("./wall-dealwatch.js").DealWatchView} DealWatchView
 * @typedef {{ drawDealWatch: (box: HTMLElement, view: DealWatchView) => void, forgetDealWatch: (box: HTMLElement) => void }} DealWatchDrawer
 */

/**
 * @param {unknown} views
 * @returns {views is DealWatchDrawer}
 */
export function isDealWatchDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawDealWatch?: unknown }} */ (views).drawDealWatch) === "function" && typeof (/** @type {{ forgetDealWatch?: unknown }} */ (views).forgetDealWatch) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is typeof import("./src/wall-look-view.tsx")}
 */
export function isLookDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawFrame?: unknown }} */ (views).drawFrame) === "function" && typeof (/** @type {{ forgetFrame?: unknown }} */ (views).forgetFrame) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is ConnectionsDrawer}
 */
export function isConnectionsDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawConnections?: unknown }} */ (views).drawConnections) === "function" && typeof (/** @type {{ forgetConnections?: unknown }} */ (views).forgetConnections) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is HouseMapDrawer}
 */
export function isHouseMapDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawHouseMap?: unknown }} */ (views).drawHouseMap) === "function" && typeof (/** @type {{ forgetHouseMap?: unknown }} */ (views).forgetHouseMap) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is TouchDrawer}
 */
export function isTouchDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawTouch?: unknown }} */ (views).drawTouch) === "function" && typeof (/** @type {{ forgetTouch?: unknown }} */ (views).forgetTouch) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is RingTagDrawer}
 */
export function isRingTagDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawRingTag?: unknown }} */ (views).drawRingTag) === "function" && typeof (/** @type {{ forgetRingTag?: unknown }} */ (views).forgetRingTag) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is MumDrawer}
 */
export function isMumDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawMum?: unknown }} */ (views).drawMum) === "function" && typeof (/** @type {{ forgetMum?: unknown }} */ (views).forgetMum) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is DiagnosticsDrawer}
 */
export function isDiagnosticsDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawDiagnostics?: unknown }} */ (views).drawDiagnostics) === "function" && typeof (/** @type {{ forgetDiagnostics?: unknown }} */ (views).forgetDiagnostics) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is RoomDrawer}
 */
export function isRoomDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawRoomTwin?: unknown }} */ (views).drawRoomTwin) === "function" && typeof (/** @type {{ forgetRoomTwin?: unknown }} */ (views).forgetRoomTwin) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is NotebookDrawer}
 */
export function isNotebookDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawNotebook?: unknown }} */ (views).drawNotebook) === "function" && typeof (/** @type {{ forgetNotebook?: unknown }} */ (views).forgetNotebook) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is CircuitDrawer}
 */
export function isCircuitDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawCircuit?: unknown }} */ (views).drawCircuit) === "function" && typeof (/** @type {{ forgetCircuit?: unknown }} */ (views).forgetCircuit) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is ModelDrawer}
 */
export function isModelDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawModel?: unknown }} */ (views).drawModel) === "function" && typeof (/** @type {{ forgetModel?: unknown }} */ (views).forgetModel) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is PcDrawer}
 */
export function isPcDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawPc?: unknown }} */ (views).drawPc) === "function" && typeof (/** @type {{ forgetPc?: unknown }} */ (views).forgetPc) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is GoodnightDrawer}
 */
export function isGoodnightDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawGoodnight?: unknown }} */ (views).drawGoodnight) === "function" && typeof (/** @type {{ forgetGoodnight?: unknown }} */ (views).forgetGoodnight) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is DeparturesDrawer}
 */
export function isDeparturesDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawDepartures?: unknown }} */ (views).drawDepartures) === "function" && typeof (/** @type {{ forgetDepartures?: unknown }} */ (views).forgetDepartures) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is PartyDrawer}
 */
export function isPartyDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawParty?: unknown }} */ (views).drawParty) === "function" && typeof (/** @type {{ forgetParty?: unknown }} */ (views).forgetParty) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is CanvasDrawer}
 */
export function isCanvasDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawCanvas?: unknown }} */ (views).drawCanvas) === "function" && typeof (/** @type {{ forgetCanvas?: unknown }} */ (views).forgetCanvas) === "function";
}

/**
 * @typedef {{ drawClaudePage: (box: HTMLElement, view: import("./claude-page.js").PageFrameView, act: (what: "keep" | "back") => void) => void, forgetClaudePage: (box: HTMLElement) => void }} ClaudePageDrawer
 */

/**
 * @param {unknown} views
 * @returns {views is ClaudePageDrawer}
 */
export function isClaudePageDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawClaudePage?: unknown }} */ (views).drawClaudePage) === "function" && typeof (/** @type {{ forgetClaudePage?: unknown }} */ (views).forgetClaudePage) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is GeoDrawer}
 */
export function isGeoDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawGeo?: unknown }} */ (views).drawGeo) === "function" && typeof (/** @type {{ forgetGeo?: unknown }} */ (views).forgetGeo) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is TramRadarDrawer}
 */
export function isTramRadarDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawTramRadar?: unknown }} */ (views).drawTramRadar) === "function" && typeof (/** @type {{ forgetTramRadar?: unknown }} */ (views).forgetTramRadar) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is TrainRunDrawer}
 */
export function isTrainRunDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawTrainRun?: unknown }} */ (views).drawTrainRun) === "function" && typeof (/** @type {{ forgetTrainRun?: unknown }} */ (views).forgetTrainRun) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is RailRadarDrawer}
 */
export function isRailRadarDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawRailRadar?: unknown }} */ (views).drawRailRadar) === "function" && typeof (/** @type {{ forgetRailRadar?: unknown }} */ (views).forgetRailRadar) === "function";
}

/**
 * @typedef {{ drawReach: (box: HTMLElement, page: import("./wall-reach.js").ReachPage) => void, forgetReach: (box: HTMLElement) => void }} ReachDrawer
 */

/**
 * @param {unknown} views
 * @returns {views is ReachDrawer}
 */
export function isReachDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawReach?: unknown }} */ (views).drawReach) === "function" && typeof (/** @type {{ forgetReach?: unknown }} */ (views).forgetReach) === "function";
}

/**
 * @param {unknown} views
 * @returns {views is TrainLinesDrawer}
 */
export function isTrainLinesDrawer(views) {
  const one = /** @type {{ drawTrainDiagram?: unknown, drawTrainMap?: unknown, forgetTrainLines?: unknown }} */ (views);
  return typeof views === "object" && views !== null && typeof one.drawTrainDiagram === "function" && typeof one.drawTrainMap === "function" && typeof one.forgetTrainLines === "function";
}

/**
 * @typedef {{ drawHands: (box: HTMLElement, view: import("./wall-hands.js").HandsView) => void, forgetHands: (box: HTMLElement) => void }} HandsDrawer
 */

/**
 * @param {unknown} views
 * @returns {views is HandsDrawer}
 */
export function isHandsDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawHands?: unknown }} */ (views).drawHands) === "function" && typeof (/** @type {{ forgetHands?: unknown }} */ (views).forgetHands) === "function";
}

/**
 * @typedef {{ now: number, still: () => boolean, open: () => boolean }} Server3dHow
 * @typedef {{ drawServer3d: (box: HTMLElement, map: import("./wall-map.js").ServerMap, signal: import("./wall-hands-show.js").Signal, how: Server3dHow) => boolean, forgetServer3d: (box: HTMLElement) => void }} Server3dDrawer
 */

/**
 * @param {unknown} views
 * @returns {views is Server3dDrawer}
 */
export function isServer3dDrawer(views) {
  return typeof views === "object" && views !== null && typeof (/** @type {{ drawServer3d?: unknown }} */ (views).drawServer3d) === "function" && typeof (/** @type {{ forgetServer3d?: unknown }} */ (views).forgetServer3d) === "function";
}
