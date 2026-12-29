import type { Config } from "../../config.js";
import { sourcesOf } from "../forecast/settings.js";
import { openXblLimitPerHour } from "../xbox/settings.js";
import { projectsOn } from "../projects/settings.js";

export const limitPers = ["hour", "day"] as const;
export type LimitPer = (typeof limitPers)[number];
export type ConnectionLimit = { most: number; per: LimitPer };
export type Connection = { id: string; name: string; hosts: readonly string[]; switches: readonly string[]; on: (config: Config) => boolean; limit?: ConnectionLimit; expiry?: readonly string[] };

export const metOfficeLimitPerDay = 360;
export const planesLimitPerDay = 500;
export const rttLimitPerDay = 1_000;

export const connectionList: readonly Connection[] = [
  { id: "steam", name: "Steam", hosts: ["api.steampowered.com"], switches: ["STEAM_API_KEY", "STEAM_ID"], on: (config) => config.steam?.on === true },
  { id: "xbox", name: "Xbox (OpenXBL)", hosts: ["xbl.io"], switches: ["XBOX"], on: (config) => config.xbox?.on === true, limit: { most: openXblLimitPerHour, per: "hour" }, expiry: ["openxbl", "xbox"] },
  { id: "google", name: "Google (and YouTube's API)", hosts: ["accounts.google.com", "googleapis.com"], switches: ["GOOGLE_CALENDAR", "GMAIL", "EMAIL_READER", "DELIVERIES", "LIBRARY_YOUTUBE", "LIBRARY_YOUTUBE_SUBS"], on: (config) => config.google?.on === true || (config.library?.youtube ?? null) !== null },
  { id: "youtube", name: "YouTube pictures", hosts: ["ytimg.com", "youtube.com"], switches: ["LIBRARY_YOUTUBE"], on: (config) => (config.library?.youtube ?? null) !== null },
  { id: "github", name: "GitHub", hosts: ["api.github.com"], switches: ["GITHUB", "CATCH_UP_REPOS", "PROJECTS"], on: (config) => config.github.on || config.catchUp.repos.length > 0 || projectsOn(config.projects) },
  { id: "spotify", name: "Spotify", hosts: ["accounts.spotify.com", "api.spotify.com"], switches: ["SPOTIFY_CLIENT_ID", "SPOTIFY_REDIRECT_URI"], on: (config) => config.features.spotify },
  { id: "spotifycovers", name: "Spotify album covers", hosts: ["i.scdn.co"], switches: ["SPOTIFY_CLIENT_ID", "SPOTIFY_REDIRECT_URI"], on: (config) => config.features.spotify },
  { id: "tfgm", name: "Trams (TfGM)", hosts: ["tfgm.com"], switches: ["TRAMS", "TRAM_TIMETABLE"], on: (config) => config.trams !== undefined || config.tramTimetable !== undefined },
  { id: "trains", name: "Trains (Rail Data)", hosts: ["raildata.org.uk"], switches: ["RAIL_DATA_KEY", "TRAIN_ALERTS"], on: (config) => config.features.trains || config.features.trainAlerts || config.stationBoards !== undefined || config.disruptions !== undefined, expiry: ["rail data"] },
  { id: "openmeteo", name: "Open-Meteo", hosts: ["api.open-meteo.com"], switches: ["FORECAST_LATITUDE", "FORECAST_LONGITUDE"], on: (config) => config.forecast.on && sourcesOf(config.forecast.source).includes("openmeteo") },
  { id: "nasa", name: "The space station's path (NASA)", hosts: ["nasa-public-data.s3.amazonaws.com"], switches: ["WALL_TOKEN", "FORECAST_LATITUDE", "FORECAST_LONGITUDE"], on: (config) => config.wall.sky !== undefined },
  { id: "metoffice", name: "Met Office", hosts: ["metoffice.gov.uk"], switches: ["FORECAST_SOURCE"], on: (config) => config.forecast.on && sourcesOf(config.forecast.source).includes("metoffice"), limit: { most: metOfficeLimitPerDay, per: "day" }, expiry: ["met office", "metoffice"] },
  { id: "ebay", name: "eBay", hosts: ["ebay.com", "ebay.co.uk"], switches: ["DEALS"], on: (config) => config.features.deals },
  { id: "printables", name: "Printables (model search)", hosts: ["printables.com"], switches: ["MODELS"], on: (config) => config.models?.on === true },
  { id: "thingiverse", name: "Thingiverse (model search)", hosts: ["thingiverse.com"], switches: ["MODELS", "THINGIVERSE_TOKEN"], on: (config) => config.models?.on === true && config.models.thingiverseToken !== null },
  { id: "hotukdeals", name: "HotUKDeals feed", hosts: ["hotukdeals.com"], switches: ["DEALS"], on: (config) => config.features.deals },
  { id: "bins", name: "Bin days (Leeds open data)", hosts: ["opendata.leeds.gov.uk"], switches: ["BINS_HOUSE", "BINS_STREET", "BINS_POSTCODE"], on: (config) => config.bins !== undefined },
  { id: "planes", name: "Planes (adsb.lol)", hosts: ["adsb.lol"], switches: ["PLANES"], on: (config) => config.planes !== undefined, limit: { most: planesLimitPerDay, per: "day" } },
  { id: "rtt", name: "Train explorer (Realtime Trains)", hosts: ["rtt.io"], switches: ["TRAIN_EXPLORER"], on: (config) => config.trainExplorer !== undefined && !config.trainExplorer.standIn, limit: { most: rttLimitPerDay, per: "day" }, expiry: ["realtime trains"] },
  { id: "naptan", name: "Station places (NaPTAN)", hosts: ["naptan.api.dft.gov.uk"], switches: ["TRAIN_EXPLORER", "RAIL_RADAR_BOX"], on: (config) => config.railStations !== undefined },
  { id: "football", name: "Football (football-data.org)", hosts: ["football-data.org"], switches: ["FOOTBALL"], on: (config) => config.football?.on === true },
  { id: "ntfy", name: "Phone alerts (ntfy)", hosts: ["ntfy.sh"], switches: ["NTFY_TOPIC"], on: (config) => config.ntfyTopic !== "" },
  { id: "healthchecks", name: "Healthchecks", hosts: ["hc-ping.com", "healthchecks.io"], switches: ["HEALTHCHECK_URL"], on: (config) => config.features.heartbeat },
  { id: "tailscale", name: "Tailscale", hosts: ["api.tailscale.com"], switches: ["TAILSCALE_CLIENT_ID", "TAILSCALE_CLIENT_SECRET"], on: (config) => config.network.tailscale },
  { id: "dockerhub", name: "Docker Hub", hosts: ["docker.io"], switches: ["UPDATE_WATCH"], on: (config) => config.updateWatch?.on === true, expiry: ["docker hub"] },
  { id: "ghcr", name: "GitHub images", hosts: ["ghcr.io"], switches: ["UPDATE_WATCH"], on: (config) => config.updateWatch?.on === true, expiry: ["ghcr"] },
  { id: "micropython", name: "MicroPython (for a new Pico)", hosts: ["micropython.org"], switches: ["PICO_GADGETS"], on: (config) => config.picoGadgets?.on === true },
];
