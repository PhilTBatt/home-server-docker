import type { BeszelRead } from "../beszel/types.js";
import type { DevicesPage } from "../devices/devices.js";
import type { Sky } from "../forecast/types.js";
import type { NetworkPage } from "../network/network.js";
import type { SkySummary } from "../sky/sky.js";
import type { WeatherPage } from "./weather.js";

export const tourStops = ["hello", "weather", "house", "server", "music", "sky", "fact"] as const;
export type TourStop = (typeof tourStops)[number];
export const defaultStops: readonly TourStop[] = ["hello", "weather", "house", "server", "music", "fact"];
export const stopSeconds: Readonly<Record<TourStop, number>> = { hello: 8, weather: 10, house: 12, server: 12, music: 10, sky: 10, fact: 8 };
export const mostDots = 16;
export const mostCount = 1_000_000;
export const mostSay = 3;
export const rainLikely = 60;
export const rainUnlikely = 20;

export type MumStop = { id: TourStop; from: number; to: number; title: string; line: string; big: string | null; small: string | null; dots: number };
export type MumPage = { kind: "mum"; stops: MumStop[]; seconds: number; say: string[]; credit: string | null };
export type MumSources = {
  weather?: () => WeatherPage;
  devices?: () => Promise<DevicesPage>;
  network?: () => Promise<NetworkPage>;
  containers?: () => Promise<BeszelRead | null>;
  sky?: () => SkySummary;
  music: boolean;
  pagesOn: (id: string) => boolean;
};

export const handOverWords: readonly { page: string; say: string }[] = [
  { page: "weather", say: "show me the weather" },
  { page: "sky", say: "show me the stars" },
  { page: "network", say: "show me the devices" },
  { page: "server", say: "show me the server" },
];

const skyWords: Readonly<Record<Sky, string>> = { clear: "clear", partly: "partly cloudy", cloudy: "cloudy", fog: "foggy", drizzle: "drizzly", rain: "raining", "heavy-rain": "pouring", showers: "showery", sleet: "sleety", hail: "hailing", snow: "snowing", thunder: "stormy", unknown: "hard to tell" };

export function readStops(text: string): TourStop[] | null {
  const ids = text
    .split(",")
    .map((one) => one.trim())
    .filter((one) => one !== "");
  if (ids.length === 0) return [...defaultStops];
  if (!ids.every((one) => (tourStops as readonly string[]).includes(one))) return null;
  const chosen = [...new Set(ids as TourStop[])].filter((one) => one !== "hello");
  return ["hello", ...chosen];
}

export function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, mostCount) : null;
}

type Glance = { title: string; line: string; big: string | null; small: string | null; dots: number; credit?: string };

function weatherGlance(page: WeatherPage): Glance | null {
  if (page.state !== "ok" || page.now === null || page.now.temp === null) return null;
  const temp = page.now.temp;
  const next = page.hours.slice(0, 12);
  const wet = next.find((hour) => hour.rainChance !== null && hour.rainChance >= rainLikely);
  const dry = next.length >= 6 && next.every((hour) => hour.rainChance !== null && hour.rainChance < rainUnlikely);
  const rain = wet === undefined ? (dry ? " Dry for the next few hours." : "") : next.indexOf(wet) === 0 ? " Rain is likely now." : /^\d{2}:\d{2}$/.test(wet.time) ? ` Rain is likely from ${wet.time}.` : "";
  return { title: "The weather", line: `${temp} degrees outside, and ${skyWords[page.now.sky]}.${rain}`, big: `${temp}\u00b0`, small: "outside now", dots: 0, credit: page.credit };
}

function houseGlance(online: number | null): Glance | null {
  if (online === null || online === 0) return null;
  return { title: "The house", line: "Every light is a thing on the home network.", big: String(online), small: online === 1 ? "thing on the network now" : "things on the network now", dots: Math.min(online, mostDots) };
}

function serverGlance(read: BeszelRead | null): Glance | null {
  if (read === null || read.source.state !== "ok") return null;
  const up = Math.min(read.containers.filter((one) => one.health !== "unhealthy").length, mostCount);
  if (up === 0) return null;
  return { title: "The server", line: `This is my home. ${up} ${up === 1 ? "helper orbits" : "helpers orbit"} it.`, big: String(up), small: up === 1 ? "helper running" : "helpers running", dots: Math.min(up, mostDots) };
}

function skyGlance(sky: SkySummary): Glance {
  const lit = Math.round(Math.max(0, Math.min(1, sky.moon.lit)) * 100);
  const planets = sky.planets.filter((one) => one.up).length;
  const planetWords = planets === 0 ? "No planets are up just now." : `${planets} ${planets === 1 ? "planet is" : "planets are"} up right now.`;
  return { title: "The sky", line: `Tonight's moon: ${sky.moon.phase}, ${lit}% lit. ${planetWords}`, big: `${lit}%`, small: "of the moon lit", dots: 0 };
}

export function lastDays(hours: number | null): string {
  const days = Math.round((hours ?? 24) / 24);
  return days <= 1 ? "in the last day" : `in the last ${days} days`;
}

function factGlance(page: NetworkPage): Glance | null {
  if (page.adguard.state !== "ok") return null;
  const blocked = count(page.adguard.blocked);
  if (blocked === null || blocked === 0) return null;
  const shown = blocked.toLocaleString("en-GB");
  return { title: "A fun fact", line: `This house blocked ${shown} ads and trackers ${lastDays(page.adguard.statsHours)}.`, big: shown, small: "ads and trackers blocked", dots: 0 };
}

export function wordsToSay(words: readonly { page: string; say: string }[], pagesOn: (id: string) => boolean, most: number): string[] {
  return words.filter((one) => pagesOn(one.page)).slice(0, most).map((one) => one.say);
}

export function laidOut<Id extends string, Made extends object>(stops: readonly Id[], seconds: Readonly<Record<Id, number>>, make: (id: Id) => Made | null): { stops: ({ id: Id; from: number; to: number } & Made)[]; seconds: number } {
  const out: ({ id: Id; from: number; to: number } & Made)[] = [];
  let at = 0;
  for (const id of stops) {
    const made = make(id);
    if (made === null) continue;
    out.push({ id, from: at, to: at + seconds[id], ...made });
    at += seconds[id];
  }
  return { stops: out, seconds: at };
}

async function settled<T>(read: (() => Promise<T>) | undefined): Promise<T | null> {
  if (read === undefined) return null;
  return read().catch(() => null);
}

export function caught<T>(read: (() => T) | undefined): T | null {
  if (read === undefined) return null;
  try {
    return read();
  } catch {
    return null;
  }
}

export async function showMumPage(stops: readonly TourStop[], sources: MumSources): Promise<MumPage> {
  const wants = (id: TourStop) => stops.includes(id);
  const [devices, network, containers] = await Promise.all([wants("house") ? settled(sources.devices) : null, wants("house") || wants("fact") ? settled(sources.network) : null, wants("server") ? settled(sources.containers) : null]);
  const weather = wants("weather") ? caught(sources.weather) : null;
  const sky = wants("sky") ? caught(sources.sky) : null;
  const online = devices?.scout.state === "ok" ? count(devices.counts.online) : network !== null && network.devices.length > 0 ? count(network.devices.filter((one) => one.online === true).length) : null;
  const glances: Record<TourStop, () => Glance | null> = {
    hello: () => ({ title: "Hello", line: "Hello! I'm Jarvis. I was built right here at home. Want to see what I can do?", big: null, small: null, dots: 0 }),
    weather: () => (weather === null ? null : weatherGlance(weather)),
    house: () => houseGlance(online),
    server: () => serverGlance(containers),
    music: () => (sources.music ? { title: "The music", line: "I can play music on the speakers here, any song you like.", big: null, small: null, dots: 0 } : null),
    sky: () => (sky === null ? null : skyGlance(sky)),
    fact: () => (network === null ? null : factGlance(network)),
  };
  let credit: string | null = null;
  const tour = laidOut(stops, stopSeconds, (id) => {
    const glance = glances[id]();
    if (glance === null) return null;
    if (glance.credit !== undefined) credit = glance.credit.slice(0, 80);
    return { title: glance.title, line: glance.line, big: glance.big, small: glance.small, dots: glance.dots };
  });
  return { kind: "mum", stops: tour.stops, seconds: tour.seconds, say: wordsToSay(handOverWords, sources.pagesOn, mostSay), credit };
}
