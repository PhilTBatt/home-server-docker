import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelContainer, BeszelRead } from "../beszel/types.js";
import { skyPage, type SkyPage } from "../sky/sky.js";
import type { PlanesRead, SeenPlane } from "../planes/feed.js";
import { cityBuildings, cityStates, cityWindowPage, coldestOf, frostAtOrBelow, inWindow, windowCredit, windowFrom, windowHighest, windowMostPlanes, windowPlanesCredit, windowStars, windowTo, windowWeather } from "./city-window.js";
import { serverNodes } from "./server-map.js";
import type { WeatherPage } from "./weather.js";

const at = new Date("2026-12-01T21:40:00.000Z");
const seenAt = "2026-12-01T21:39:00.000Z";
const box = (name: string, extra: Partial<BeszelContainer> = {}): BeszelContainer => ({ name, health: "none", status: "Up 3 hours", cpu: 12, memoryMB: 100, image: "example/image:1", seenAt, ...extra });
const read = (containers: BeszelContainer[], extra: Partial<BeszelRead> = {}): BeszelRead => ({ source: { state: "ok", why: null }, host: null, containers, dropped: 0, stale: 0, ...extra });
const everything = cityBuildings.map((spec) => box(`docker-${spec.id}-1`));

function sky(fields: Partial<SkyPage> = {}): SkyPage {
  return {
    kind: "sky",
    at: at.toISOString(),
    dark: "night",
    sunAlt: -40,
    starsUp: 4,
    moon: { az: 120, alt: 30, lit: 0.78, phase: "waxing gibbous", direction: "south-east", up: true, rises: null, sets: "2026-12-02T03:00:00.000Z" },
    planets: [
      { name: "Jupiter", az: 150, alt: 40, mag: -2.5, direction: "south-east", up: true },
      { name: "Mars", az: 20, alt: 30, mag: 1, direction: "north", up: true },
      { name: "Venus", az: 200, alt: -10, mag: -4, direction: "south-west", up: false },
    ],
    stars: [
      [180, 20, 3, 2],
      [100, 10, 0.5, 4],
      [300, 30, 1, 1],
      [180, 80, 2, 3],
    ],
    lines: [
      [170, 10, 190, 12],
      [80, 10, 100, 12],
      [200, 70, 210, 76],
    ],
    credit: "x",
    ...fields,
  };
}

function weather(fields: Partial<WeatherPage> = {}): WeatherPage {
  return {
    kind: "weather",
    state: "ok",
    why: null,
    source: "openmeteo",
    credit: "Weather data by Open-Meteo.com",
    fetchedAt: seenAt,
    stale: false,
    summary: null,
    now: { temp: 5, feels: 3, sky: "clear", windMph: 4, gustMph: 9, rainChance: 0, day: false },
    hours: [
      { time: "22:00", temp: 4, sky: "clear", rainChance: 0, day: false },
      { time: "23:00", temp: 3, sky: "clear", rainChance: 0, day: false },
    ],
    days: [],
    sunrise: "07:58",
    sunset: "15:39",
    ...fields,
  };
}

test("the city has every container of the round 9 districts once: civic centre 5, voice quarter 7, media district 7 and watchtowers 3, 22 in all", () => {
  const ids = cityBuildings.map((spec) => spec.id);
  assert.equal(ids.length, 22);
  assert.equal(new Set(ids).size, 22, "none twice");
  const count = (district: string) => cityBuildings.filter((spec) => spec.district === district).length;
  assert.deepEqual([count("civic"), count("voice"), count("media"), count("watch")], [5, 7, 7, 3]);
  for (const node of serverNodes.filter((one) => one.container !== undefined)) {
    assert.equal(cityBuildings.find((spec) => spec.id === node.id)?.container, node.container, `${node.id} is expected to run as the server map says`);
  }
});

test("the window looks south: east on the left at 90 degrees to west on the right at 270, from the horizon up to 75 degrees", () => {
  assert.deepEqual([windowFrom, windowTo, windowHighest], [90, 270, 75]);
  assert.equal(inWindow(90, 0), true);
  assert.equal(inWindow(270, 75), true);
  assert.equal(inWindow(89.9, 10), false, "north-east is behind the wall");
  assert.equal(inWindow(270.1, 10), false);
  assert.equal(inWindow(180, -0.1), false, "below the horizon");
  assert.equal(inWindow(180, 75.1), false, "too high to see through the window");
});

test("tonight's sky through the window: only the stars, lines and planets in view, brightest stars first, and the moon as it is", () => {
  const page = cityWindowPage(sky(), read(everything), weather(), at);
  assert.equal(page.kind, "window");
  assert.deepEqual(page.stars, [
    [100, 10, 0.5, 4],
    [180, 20, 3, 2],
  ]);
  assert.deepEqual(page.lines, [[170, 10, 190, 12]], "a line goes only if both ends are in view");
  assert.deepEqual(page.planets.map((planet) => planet.name), ["Jupiter"], "Mars is behind the wall and Venus has set");
  assert.equal(page.moon.phase, "waxing gibbous");
  assert.equal(page.dark, "night");
  assert.equal(page.credit, windowCredit);
  assert.equal(page.planes, null, "planes wait for their own source");
});

test("the window never sends more than its share of stars, even on the darkest night", () => {
  const many: [number, number, number, number][] = Array.from({ length: 900 }, (_, i) => [90 + (i % 180), 5 + (i % 60), 4.5 - i / 1000, 2]);
  const page = cityWindowPage(sky({ stars: many }), null, null, at);
  assert.equal(page.stars.length, windowStars);
  assert.ok(page.stars.every((star, i) => i === 0 || page.stars[i - 1][2] <= star[2]), "brightest first");
});

test("the clock and the day are London's", () => {
  const winter = cityWindowPage(sky(), null, null, at);
  assert.deepEqual([winter.clock, winter.day, winter.at], ["21:40", "Tue", at.toISOString()]);
  const summer = cityWindowPage(sky(), null, null, new Date("2026-07-01T21:05:00.000Z"));
  assert.deepEqual([summer.clock, summer.day], ["22:05", "Wed"]);
});

test("each building takes its container's state from Beszel; missing ones that always run are a problem, and the rest are off", () => {
  const containers = everything.filter((one) => !one.name.includes("-sonarr-") && !one.name.includes("-piper-")).map((one) => (one.name.includes("-whisper-") ? { ...one, health: "unhealthy" as const } : one.name.includes("-kuma-") ? { ...one, health: "starting" as const } : one));
  const buildings = cityStates(read(containers));
  const stateOf = (id: string) => buildings.find((one) => one.id === id)?.state;
  assert.equal(stateOf("sonarr"), "problem");
  assert.equal(stateOf("piper"), "off");
  assert.equal(stateOf("whisper"), "problem");
  assert.equal(stateOf("kuma"), "starting");
  assert.equal(stateOf("api"), "up");
  const page = cityWindowPage(sky(), read(containers), null, at);
  assert.equal(page.up, 18);
  assert.equal(page.watched, true);
  assert.equal(cityWindowPage(sky(), read(everything), null, at).up, 22, "all 22 up");
});

test("a building's light is its containers' CPU together, whole and at most 100, and nothing when Beszel didn't say", () => {
  const buildings = cityStates(read([box("docker-jellyfin-1", { cpu: 33.4 }), box("docker-api-1", { cpu: null }), box("docker-ears-1", { cpu: 70 }), box("docker-ears-run-0a1b", { cpu: 60 }), box("docker-whisper-1", { cpu: Number.NaN })]));
  const cpuOf = (id: string) => buildings.find((one) => one.id === id)?.cpu;
  assert.equal(cpuOf("jellyfin"), 33);
  assert.equal(cpuOf("api"), null);
  assert.equal(cpuOf("ears"), 100);
  assert.equal(cpuOf("whisper"), null);
  assert.equal(cpuOf("kuma"), null, "not running");
});

test("without Beszel, or when it couldn't be read, every building is unchecked and nothing claims to be up", () => {
  for (const beszel of [undefined, null, read(everything, { source: { state: "failed", why: "down" } }), read(everything, { source: { state: "off", why: null } })]) {
    const page = cityWindowPage(sky(), beszel, null, at);
    assert.ok(page.buildings.every((one) => one.state === "unchecked" && one.cpu === null));
    assert.equal(page.up, 0);
    assert.equal(page.watched, false);
  }
});

test("an agent of Beszel's that's gone quiet leaves every building unchecked, never needing a look", () => {
  const page = cityWindowPage(sky(), read([], { stale: 22 }), null, at);
  assert.ok(page.buildings.every((one) => one.state === "unchecked"));
  assert.deepEqual([page.up, page.watched], [0, false]);
});

test("a forecast that's gone old says nothing about now", () => {
  const page = cityWindowPage(sky(), null, weather({ stale: true }), at);
  assert.deepEqual([page.weather, page.sunset], [null, null]);
});

test("frost shows when it's at or below 2 degrees now or in the next twelve hours of the forecast", () => {
  assert.equal(frostAtOrBelow, 2);
  assert.equal(windowWeather(weather())?.frost, false, "3 degrees at the coldest");
  assert.equal(windowWeather(weather({ hours: [{ time: "03:00", temp: 2, sky: "clear", rainChance: 0, day: false }] }))?.frost, true, "2 degrees later");
  const cold = windowWeather(weather({ now: { temp: -1, feels: -4, sky: "fog", windMph: 0, gustMph: 0, rainChance: 0, day: false }, hours: [] }));
  assert.deepEqual(cold, { temp: -1, sky: "fog", coldest: -1, frost: true, credit: "Weather data by Open-Meteo.com" });
  assert.equal(coldestOf(weather({ now: { temp: null, feels: null, sky: "unknown", windMph: null, gustMph: null, rainChance: null, day: null }, hours: [] })), null);
});

test("with no forecast, or one not read yet, the window has no weather, no frost and no sunset time", () => {
  for (const one of [null, undefined, weather({ state: "off" }), weather({ now: null })]) {
    const page = cityWindowPage(sky(), null, one, at);
    assert.equal(page.weather, null);
    assert.equal(page.sunset, null);
  }
  assert.equal(cityWindowPage(sky(), null, weather(), at).sunset, "15:39");
});

test("the real sky over a made-up place gives a window with stars in view only", () => {
  const real = skyPage({ latitude: 10, longitude: 20 }, at);
  const page = cityWindowPage(real, null, null, at);
  assert.ok(page.stars.length > 0);
  assert.ok(page.stars.every(([az, alt]) => inWindow(az, alt)));
  assert.ok(page.lines.every(([a, b, c, d]) => inWindow(a, b) && inWindow(c, d)));
});

test("planes stay null with PLANES off, exactly as before; on, the window gets the planes in its view, nearest first, up to 12, and the credit names adsb.lol", () => {
  const off = cityWindowPage(sky(), read(everything), null, at);
  assert.deepEqual([off.planes, off.credit], [null, windowCredit]);
  const seen = (az: number, alt: number, km: number, callsign: string | null): SeenPlane => ({ callsign, type: "A320", kind: "large", km, az, alt, feet: 8040, mph: 300, heading: "west" });
  const planes: PlanesRead = { at, planes: [seen(180.04, 20.06, 3, "NEAR1"), seen(20, 30, 4, "BEHIND"), seen(200, 80, 5, "HIGH"), seen(250, 5, 9, null), ...Array.from({ length: 20 }, (_, i) => seen(150, 10, 10 + i, `MORE${i}`))], inRadius: 24, left: 100 };
  const on = cityWindowPage(sky(), read(everything), null, at, planes);
  assert.equal(on.credit, windowPlanesCredit);
  assert.ok(windowPlanesCredit.length <= 120 && windowPlanesCredit.endsWith("planes: adsb.lol (ODbL)"));
  assert.equal(on.planes?.length, windowMostPlanes);
  assert.deepEqual(on.planes?.slice(0, 2), [{ az: 180, alt: 20.1, label: "NEAR1 \u00b7 8,000 ft" }, { az: 250, alt: 5, label: "A320 \u00b7 8,000 ft" }], "behind the window and too high are left out");
  const failed = cityWindowPage(sky(), read(everything), null, at, null);
  assert.deepEqual([failed.planes, failed.credit], [null, windowPlanesCredit], "a feed that failed or was slow draws no planes");
});
