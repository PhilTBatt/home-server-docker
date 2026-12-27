import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelRead } from "../beszel/types.js";
import type { DevicesPage } from "../devices/devices.js";
import type { NetworkPage } from "../network/network.js";
import type { SkySummary } from "../sky/sky.js";
import type { WeatherPage } from "./weather.js";
import { defaultStops, handOverWords, mostDots, readStops, showMumPage, stopSeconds, tourStops, type MumSources } from "./show-mum.js";

const weather: WeatherPage = {
  kind: "weather",
  state: "ok",
  why: null,
  source: "openmeteo",
  credit: "Weather data by Open-Meteo.com",
  fetchedAt: "2026-12-01T09:00:00.000Z",
  stale: false,
  summary: "Example Town 5°C and rain now",
  now: { temp: 5, feels: 2, sky: "rain", windMph: 10, gustMph: 20, rainChance: 80, day: true },
  hours: [
    { time: "10:00", temp: 5, sky: "rain", rainChance: 40, day: true },
    { time: "11:00", temp: 6, sky: "rain", rainChance: 70, day: true },
  ],
  days: [],
  sunrise: "07:50",
  sunset: "15:50",
};

const devices: DevicesPage = {
  kind: "devices",
  guest: true,
  scout: { state: "ok", why: null, at: "2026-12-01T09:00:00.000Z", ping: "off", pingWhy: null, answered: 9, others: [] },
  counts: { known: 30, online: 23, newToday: 1, named: 12 },
  devices: [{ id: "a1", name: "Kitchen speaker", named: true, kind: "other", online: true, firstSeen: null, lastSeen: null, today: null, days: [], ip: null, mac: null, random: null }],
};

const network: NetworkPage = {
  kind: "network",
  guest: true,
  adguard: { state: "ok", why: null, queries: 40000, blocked: 1284, statsHours: 24, logCapped: false },
  tailscale: { state: "ok", why: null },
  devices: [{ name: "Laptop of someone", addresses: ["192.168.1.20"], adguard: true, tailscale: false, online: true, lastSeen: null, os: null, kind: "computer", queries: 10, blocked: 2, topBlocked: ["ads.example.com"] }],
};

const container = (name: string, health: "none" | "unhealthy" = "none") => ({ name, health, status: "Up", cpu: 4, memoryMB: 100, image: "example/image:1", seenAt: "2026-12-01T09:00:00.000Z" });
const beszel: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: [container("docker-api-1"), container("docker-jarvis-1"), container("docker-caddy-1"), container("docker-sonarr-1", "unhealthy")], dropped: 0, stale: 0 };

const sky: SkySummary = { at: "2026-12-01T21:00:00.000Z", dark: "night", sunAlt: -30, starsUp: 400, moon: { az: 180, alt: 30, lit: 0.62, phase: "waxing gibbous", direction: "south", up: true, rises: null, sets: null }, planets: [{ name: "Jupiter", az: 120, alt: 20, mag: -2.4, direction: "south-east", up: true }, { name: "Mars", az: 300, alt: -5, mag: 1, direction: "north-west", up: false }] };

function sources(fields: Partial<MumSources> = {}): MumSources {
  return { weather: () => weather, devices: async () => devices, network: async () => network, containers: async () => beszel, sky: () => sky, music: true, pagesOn: () => true, ...fields };
}

test("the tour's stops are a fixed list; the setting picks some in order, hello always first, and anything else is refused", () => {
  assert.deepEqual([...tourStops], ["hello", "weather", "house", "server", "music", "sky", "fact"]);
  assert.deepEqual(readStops(""), [...defaultStops]);
  assert.deepEqual(readStops("weather, music"), ["hello", "weather", "music"]);
  assert.deepEqual(readStops("fact,hello,fact"), ["hello", "fact"]);
  for (const bad of ["brain", "weather,playtime", "Weather", "mail"]) assert.equal(readStops(bad), null, bad);
  assert.ok(defaultStops.reduce((sum, id) => sum + stopSeconds[id], 0) === 60, "the default tour is a minute, as the board's");
});

test("each stop is built from counts and fixed words only, in order, back to back", async () => {
  const page = await showMumPage(["hello", "weather", "house", "server", "music", "sky", "fact"], sources());
  assert.equal(page.kind, "mum");
  assert.deepEqual(page.stops.map((stop) => [stop.id, stop.from, stop.to]), [["hello", 0, 8], ["weather", 8, 18], ["house", 18, 30], ["server", 30, 42], ["music", 42, 52], ["sky", 52, 62], ["fact", 62, 70]]);
  assert.equal(page.seconds, 70);
  const by = Object.fromEntries(page.stops.map((stop) => [stop.id, stop]));
  assert.equal(by.weather.line, "5 degrees outside, and raining. Rain is likely from 11:00.");
  assert.equal(by.weather.big, "5°");
  assert.equal(by.house.big, "23");
  assert.equal(by.house.dots, mostDots, "the glowing dots are capped");
  assert.equal(by.server.line, "This is my home. 3 helpers orbit it.", "an unhealthy container isn't counted as a helper");
  assert.equal(by.server.dots, 3);
  assert.equal(by.sky.line, "Tonight's moon: waxing gibbous, 62% lit. 1 planet is up right now.");
  assert.equal(by.fact.line, "This house blocked 1,284 ads and trackers in the last day.");
  assert.equal(by.fact.big, "1,284");
  assert.equal(page.credit, "Weather data by Open-Meteo.com", "anything showing the forecast carries its credit");
  assert.deepEqual(page.say, handOverWords.slice(0, 3).map((one) => one.say));
});

test("it's guest-safe: no device, container or domain name, no address and no forecast summary reaches the page", async () => {
  const text = JSON.stringify(await showMumPage([...tourStops], sources()));
  for (const never of ["Kitchen speaker", "Laptop of someone", "192.168.1", "ads.example.com", "docker-", "sonarr", "jarvis-1", "Example Town", "example/image"]) assert.ok(!text.includes(never), never);
});

test("a stop whose source is off, failing or empty is left out, and the rest close up; hello is always there", async () => {
  const page = await showMumPage([...defaultStops], sources({ weather: undefined, devices: async () => Promise.reject(new Error("no")), network: async () => ({ ...network, adguard: { ...network.adguard, state: "failed", blocked: null } }), containers: async () => ({ ...beszel, source: { state: "failed", why: "x" } }), music: false }));
  assert.deepEqual(page.stops.map((stop) => [stop.id, stop.from, stop.to]), [["hello", 0, 8], ["house", 8, 20]], "with devices failing, the network's own online count is used");
  assert.equal(page.stops[1].big, "1");
  assert.equal(page.stops[1].small, "thing on the network now");
  assert.equal(page.credit, null);
  const bare = await showMumPage([...defaultStops], { music: false, pagesOn: () => false });
  assert.deepEqual(bare.stops.map((stop) => stop.id), ["hello"]);
  assert.deepEqual(bare.say, [], "nothing to say for pages that are off or private");
  const throwing = await showMumPage(["hello", "weather", "sky"], sources({ weather: () => { throw new Error("no"); }, sky: () => { throw new Error("no"); } }));
  assert.deepEqual(throwing.stops.map((stop) => stop.id), ["hello"]);
  const waiting = await showMumPage(["hello", "weather", "fact"], sources({ weather: () => ({ ...weather, state: "waiting", now: null }), network: async () => ({ ...network, adguard: { ...network.adguard, blocked: 0 } }) }));
  assert.deepEqual(waiting.stops.map((stop) => stop.id), ["hello"], "no weather yet and nothing blocked: both left out");
});

test("with nothing looking at the network just now, the house stop counts what the network page can see or is left out, never 0 things", async () => {
  const quiet = { ...devices, scout: { ...devices.scout, state: "stale" as const, why: "The network check has gone quiet" }, counts: { ...devices.counts, online: 0 } };
  const counted = await showMumPage(["hello", "house"], sources({ devices: async () => quiet }));
  assert.deepEqual([counted.stops[1].big, counted.stops[1].dots], ["1", 1]);
  const unseen = { ...network, devices: network.devices.map((one) => ({ ...one, online: null })) };
  for (const read of [undefined, async () => unseen]) assert.deepEqual((await showMumPage(["hello", "house"], sources({ devices: async () => quiet, network: read }))).stops.map((stop) => stop.id), ["hello"]);
});

test("the fun fact says how long AdGuard's count really covers", async () => {
  const line = async (statsHours: number | null) => (await showMumPage(["hello", "fact"], sources({ network: async () => ({ ...network, adguard: { ...network.adguard, statsHours } }) }))).stops[1].line;
  assert.equal(await line(7 * 24), "This house blocked 1,284 ads and trackers in the last 7 days.");
  for (const hours of [24, null]) assert.equal(await line(hours), "This house blocked 1,284 ads and trackers in the last day.");
});

test("only the stops asked for are read", async () => {
  const asked: string[] = [];
  await showMumPage(["hello", "music"], sources({ weather: () => (asked.push("weather"), weather), devices: async () => (asked.push("devices"), devices), network: async () => (asked.push("network"), network), containers: async () => (asked.push("containers"), beszel), sky: () => (asked.push("sky"), sky) }));
  assert.deepEqual(asked, []);
});

test("the things to say at the end are only pages that are on and not private, at most three", async () => {
  const page = await showMumPage(["hello"], sources({ pagesOn: (id) => id !== "weather" && id !== "sky" }));
  assert.deepEqual(page.say, ["show me the devices", "show me the server"]);
});
