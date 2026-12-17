import type { Config, Features } from "../../config.js";
import { projectsOn } from "../projects/settings.js";

const shownSources = {
  devices: (config: Config) => config.devices.on,
  explorer: (config: Config) => config.explorer.on && config.devices.on,
  devicesR9: (config: Config) => config.wall.devicesR9 === true && config.devices.on,
  football: (config: Config) => config.football?.on === true,
  houseMap: (config: Config) => config.houseMap?.on === true && config.devices.on,
  roomTwin: (config: Config) => config.roomTwin?.on === true,
  playTime: (config: Config) => config.playTime?.on === true && (config.steam?.on === true || config.xbox?.on === true),
  projects: (config: Config) => projectsOn(config.projects),
  projectsR9: (config: Config) => projectsOn(config.projects) && config.wall.projectsR9 === true,
  calendar: (config: Config) => config.google?.calendar === true,
  mail: (config: Config) => config.google?.gmail === true,
  deliveries: (config: Config) => config.deliveries?.on === true,
  library: (config: Config) => config.library !== undefined,
  libraryPlay: (config: Config) => config.library?.play === true,
  libraryPhone: (config: Config) => config.library?.phone === true,
  libraryYoutube: (config: Config) => config.library !== undefined && config.library.youtube !== null,
  libraryWall: (config: Config) => config.library !== undefined && config.features.wall && config.wall.preact === true && config.wall.library === true,
  dealsPage: (config: Config) => config.features.deals && config.deals.page === true,
  connections: (config: Config) => config.connections?.on === true,
  goodnight: (config: Config) => config.goodnight?.on === true,
  privacy: (config: Config) => config.privacy?.on === true,
  location: (config: Config) => config.location?.on === true,
  forecastHere: (config: Config) => config.forecastHere?.on === true,
  commute: (config: Config) => config.commute?.on === true && config.features.trainAlerts,
  dayMap: (config: Config) => config.dayMap?.on === true,
  recap: (config: Config) => config.recap?.on === true,
  wrapped: (config: Config) => config.wrapped?.on === true,
  diagnostics: (config: Config) => config.diagnostics?.on === true,
  labNotebook: (config: Config) => config.labNotebook?.on === true,
  party: (config: Config) => config.party?.on === true,
  canvas: (config: Config) => config.canvas?.on === true,
  canvasPages: (config: Config) => config.canvas?.pages === true,
  stationBoards: (config: Config) => config.stationBoards !== undefined,
  stationBoardsWall: (config: Config) => config.stationBoards !== undefined && config.features.wall && config.wall.preact === true,
  bins: (config: Config) => config.bins !== undefined,
  countdowns: (config: Config) => config.countdowns?.on === true,
  phoneInbox: (config: Config) => config.phoneInbox?.on === true,
  shared: (config: Config) => config.shared?.on === true,
  lists: (config: Config) => config.lists?.on === true,
  pageReview: (config: Config) => config.pageReview?.on === true,
  circuitsPhotoCheck: (config: Config) => config.circuitsPhotoCheck?.on === true,
  trackpad: (config: Config) => config.wall.trackpad === true,
  hands: (config: Config) => config.features.wall && config.wall.wand && config.wall.hands === true,
  pairWindow: (config: Config) => config.features.wall && config.wall.pairWindow === true,
  settings: (config: Config) => config.settings?.on === true,
  settingsGeneral: (config: Config) => config.settingsGeneral?.on === true,
  trainExplorer: (config: Config) => config.trainExplorer !== undefined,
  trainJourneys: (config: Config) => config.trainExplorer?.journeys === true,
  trainShare: (config: Config) => config.trainExplorer !== undefined && config.trainShare !== undefined,
  railRadar: (config: Config) => config.railRadar !== undefined,
  reach: (config: Config) => config.reach !== undefined,
  leavePlan: (config: Config) => config.leavePlan !== undefined && config.leave?.nudge === true,
  disruptions: (config: Config) => config.disruptions !== undefined,
  search: (config: Config) => config.search?.on === true,
  routines: (config: Config) => config.routines?.on === true,
  trainDiagram: (config: Config) => config.trainLines?.diagram === true && config.features.wall && config.wall.preact === true,
} satisfies Record<string, (config: Config) => boolean>;

export type ShownFeatures = Features & { loginSessions?: true; imageUpdates?: true; deck?: true; nfc?: true; wand?: true; touch?: true; cast?: true; explain?: true } & Partial<Record<keyof typeof shownSources, true>>;

export function featuresShown(config: Config, loginSessions: boolean): ShownFeatures {
  const shown: ShownFeatures = { ...config.features, ...(loginSessions ? { loginSessions: true as const } : {}), ...(config.updateWatch?.on === true ? { imageUpdates: true as const } : {}), ...(config.deck !== undefined ? { deck: true as const } : {}), ...(config.nfc?.on === true ? { nfc: true as const } : {}), ...(config.features.wall && config.wall.wand ? { wand: true as const } : {}), ...(config.features.wall && config.wall.wand && config.wall.touch === true ? { touch: true as const } : {}), ...(config.features.wall && config.wall.cast === true ? { cast: true as const } : {}), ...(config.explain?.on === true ? { explain: true as const } : {}) };
  for (const [key, on] of Object.entries(shownSources)) if (on(config)) shown[key as keyof typeof shownSources] = true;
  return shown;
}
