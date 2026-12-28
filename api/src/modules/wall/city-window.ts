import type { BeszelContainer, BeszelRead } from "../beszel/types.js";
import type { Sky } from "../forecast/types.js";
import type { Dark, SkyMoon, SkyPage, SkyPlanet } from "../sky/sky.js";
import { windowPlanes, type PlanesRead } from "../planes/feed.js";
import { londonNow } from "../trains/alerts.js";
import { matchesContainer, seeing } from "./container-states.js";
import type { WeatherPage } from "./weather.js";

export const cityDistricts = ["civic", "voice", "media", "watch"] as const;
export type CityDistrict = (typeof cityDistricts)[number];
export const windowStates = ["up", "starting", "problem", "off", "unchecked"] as const;
export type WindowState = (typeof windowStates)[number];
export type CitySpec = { id: string; district: CityDistrict; container: "always" | "sometimes" };

export const cityBuildings: readonly CitySpec[] = [
  { id: "caddy", district: "civic", container: "always" },
  { id: "adguard", district: "civic", container: "always" },
  { id: "api", district: "civic", container: "always" },
  { id: "mcp", district: "civic", container: "sometimes" },
  { id: "homepage", district: "civic", container: "always" },
  { id: "openwakeword", district: "voice", container: "sometimes" },
  { id: "ears", district: "voice", container: "sometimes" },
  { id: "whisper", district: "voice", container: "sometimes" },
  { id: "jarvis", district: "voice", container: "sometimes" },
  { id: "kokoro", district: "voice", container: "sometimes" },
  { id: "piper", district: "voice", container: "sometimes" },
  { id: "speech", district: "voice", container: "sometimes" },
  { id: "sonarr", district: "media", container: "always" },
  { id: "jellyfin", district: "media", container: "always" },
  { id: "seerr", district: "media", container: "always" },
  { id: "qbittorrent", district: "media", container: "always" },
  { id: "prowlarr", district: "media", container: "always" },
  { id: "radarr", district: "media", container: "always" },
  { id: "byparr", district: "media", container: "always" },
  { id: "beszel-agent", district: "watch", container: "always" },
  { id: "kuma", district: "watch", container: "always" },
  { id: "beszel", district: "watch", container: "always" },
];

export const windowFrom = 90;
export const windowTo = 270;
export const windowHighest = 75;
export const windowStars = 220;
export const windowLines = 400;
export const frostAtOrBelow = 2;
export const windowCredit = "Sky worked out on the hub \u00b7 stars: Yale Bright Star Catalogue \u00b7 lines: d3-celestial";
export const windowPlanesCredit = `${windowCredit} \u00b7 planes: adsb.lol (ODbL)`;
export const windowMostPlanes = 12;

export type WindowBuilding = { id: string; district: CityDistrict; state: WindowState; cpu: number | null };
export type WindowWeather = { temp: number | null; sky: Sky; coldest: number | null; frost: boolean; credit: string };
export type WindowPlane = { az: number; alt: number; label: string };
export type WindowPage = {
  kind: "window";
  at: string;
  clock: string;
  day: string;
  dark: Dark;
  sunset: string | null;
  moon: SkyMoon;
  planets: SkyPlanet[];
  stars: [number, number, number, number][];
  lines: [number, number, number, number][];
  buildings: WindowBuilding[];
  up: number;
  watched: boolean;
  weather: WindowWeather | null;
  planes: WindowPlane[] | null;
  credit: string;
};

export function inWindow(az: number, alt: number): boolean {
  return az >= windowFrom && az <= windowTo && alt >= 0 && alt <= windowHighest;
}

function stateOf(container: BeszelContainer): WindowState {
  if (container.health === "unhealthy") return "problem";
  if (container.health === "starting") return "starting";
  return "up";
}

const order: readonly WindowState[] = ["unchecked", "off", "up", "starting", "problem"];

export function cityStates(read: BeszelRead | null | undefined): WindowBuilding[] {
  const seen = read !== null && read !== undefined && read.source.state === "ok";
  return cityBuildings.map((spec) => {
    if (!seen) return { id: spec.id, district: spec.district, state: "unchecked", cpu: null };
    const found = read.containers.filter((container) => matchesContainer(spec.id, container.name));
    if (found.length === 0) return { id: spec.id, district: spec.district, state: spec.container === "always" ? "problem" : "off", cpu: null };
    const state = found.map(stateOf).reduce((worst, one) => (order.indexOf(one) > order.indexOf(worst) ? one : worst));
    const cpus = found.map((container) => container.cpu).filter((cpu): cpu is number => cpu !== null && Number.isFinite(cpu) && cpu >= 0);
    const cpu = cpus.length === 0 ? null : Math.min(100, Math.round(cpus.reduce((sum, one) => sum + one, 0)));
    return { id: spec.id, district: spec.district, state, cpu };
  });
}

export function coldestOf(weather: WeatherPage): number | null {
  const temps = [weather.now?.temp ?? null, ...weather.hours.map((hour) => hour.temp)].filter((temp): temp is number => temp !== null && Number.isFinite(temp));
  return temps.length === 0 ? null : Math.min(...temps);
}

export function windowWeather(weather: WeatherPage | null | undefined): WindowWeather | null {
  if (weather === null || weather === undefined || weather.state === "off" || weather.stale || weather.now === null) return null;
  const coldest = coldestOf(weather);
  return { temp: weather.now.temp, sky: weather.now.sky, coldest, frost: coldest !== null && coldest <= frostAtOrBelow, credit: weather.credit };
}

function clockOf(at: Date): string {
  const minutes = londonNow(at).minutes;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function dayOf(at: Date): string {
  const day = londonNow(at).weekday;
  return day === "" ? "" : `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
}

export function cityWindowPage(sky: SkyPage, beszel: BeszelRead | null | undefined, weather: WeatherPage | null | undefined, at: Date = new Date(), planes?: PlanesRead | null): WindowPage {
  const stars = sky.stars
    .filter(([az, alt]) => inWindow(az, alt))
    .sort((a, b) => a[2] - b[2])
    .slice(0, windowStars);
  const lines = sky.lines.filter(([az1, alt1, az2, alt2]) => inWindow(az1, alt1) && inWindow(az2, alt2)).slice(0, windowLines);
  const buildings = cityStates(seeing(beszel));
  const shownWeather = windowWeather(weather);
  return {
    kind: "window",
    at: at.toISOString(),
    clock: clockOf(at),
    day: dayOf(at),
    dark: sky.dark,
    sunset: shownWeather === null ? null : (weather?.sunset ?? null),
    moon: sky.moon,
    planets: sky.planets.filter((planet) => inWindow(planet.az, planet.alt)),
    stars,
    lines,
    buildings,
    up: buildings.filter((building) => building.state === "up").length,
    watched: buildings.some((building) => building.state !== "unchecked"),
    weather: shownWeather,
    planes: planes === undefined || planes === null ? null : windowPlanes(planes, inWindow, windowMostPlanes),
    credit: planes === undefined ? windowCredit : windowPlanesCredit,
  };
}
