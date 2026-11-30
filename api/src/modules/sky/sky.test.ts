import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Horizon, Observer } from "astronomy-engine";
import { createSky, darkOf, directionOf, directions, faintest, moonPhases, mostSegments, mostStars, phaseOf, planetNames, skyCredit, skyKeptMs, skyPage, skySummary, tintOf } from "./sky.js";
import starList from "./stars.json" with { type: "json" };
import lineList from "./lines.json" with { type: "json" };

const home = { latitude: 10, longitude: 20 };
const night = new Date("2026-12-01T22:30:00Z");

const hubFixture = {"kind":"sky","at":"2026-12-01T22:30:00.000Z","dark":"night","sunAlt":-78,"starsUp":453,"moon":{"az":85.5,"alt":-9.7,"lit":0.43,"phase":"last quarter","direction":"east","up":false,"rises":"2026-12-01T23:10:00.945Z","sets":"2026-12-02T11:32:31.689Z"},"planets":[{"name":"Mercury","az":115.6,"alt":-71.9,"mag":-0.6,"direction":"south-east","up":false},{"name":"Venus","az":92.9,"alt":-49.1,"mag":-4.9,"direction":"east","up":false},{"name":"Mars","az":77.9,"alt":5.4,"mag":0.5,"direction":"east","up":true},{"name":"Jupiter","az":78.2,"alt":11,"mag":-2.2,"direction":"east","up":true},{"name":"Saturn","az":265.2,"alt":29.8,"mag":0.6,"direction":"west","up":true}],"stars":[[128.8,47.6,-1.5,4],[162.1,23,-0.7,4],[13.1,52.7,0.1,2],[149.3,69,0.1,4],[92.3,43.3,0.4,3],[202.7,14,0.5,4]],"lines":[[321.8,44.3,307.8,37.6],[307.8,37.6,300.5,32.4],[300.5,32.4,297.8,25.9],[292.1,37.2,292.9,34.9]],"credit":"Stars: Yale Bright Star Catalogue \u00b7 lines: d3-celestial \u00b7 worked out on the hub"};

function typesOf(value: object): Record<string, string> {
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, one === null ? "null" : Array.isArray(one) ? "array" : typeof one]));
}

test("the sky page's keys and types are pinned, the same as hub/wall-sky.test.js's pasted fixture, which is this page with its stars and lines cut short", () => {
  const page = skyPage(home, night);
  assert.deepEqual(Object.keys(page).sort(), ["at", "credit", "dark", "kind", "lines", "moon", "planets", "starsUp", "stars", "sunAlt"].sort());
  assert.deepEqual(typesOf(page), { kind: "string", at: "string", dark: "string", sunAlt: "number", starsUp: "number", moon: "object", planets: "array", stars: "array", lines: "array", credit: "string" });
  assert.deepEqual(typesOf(page.moon), { az: "number", alt: "number", lit: "number", phase: "string", direction: "string", up: "boolean", rises: "string", sets: "string" });
  for (const planet of page.planets) assert.deepEqual(typesOf(planet), { name: "string", az: "number", alt: "number", mag: "number", direction: "string", up: "boolean" });
  assert.deepEqual({ ...page, stars: page.stars.slice(0, 6), lines: page.lines.slice(0, 4) }, hubFixture);
});

test("every star and line on the page is above the horizon, within the limits, and only the fixed planets in a fixed order", () => {
  const page = skyPage(home, night);
  assert.ok(page.stars.length > 300 && page.stars.length <= mostStars);
  assert.equal(page.starsUp, page.stars.length);
  for (const [az, alt, mag, tint] of page.stars) {
    assert.ok(az >= 0 && az < 360 && alt > 0 && alt <= 90 && mag <= faintest && Number.isInteger(tint) && tint >= 0 && tint <= 4);
  }
  assert.ok(page.lines.length > 100 && page.lines.length <= mostSegments);
  for (const [az1, alt1, az2, alt2] of page.lines) assert.ok(az1 >= 0 && az1 < 360 && az2 >= 0 && az2 < 360 && alt1 > 0 && alt2 > 0);
  assert.deepEqual(page.planets.map((planet) => planet.name), [...planetNames]);
  for (const planet of page.planets) assert.equal(planet.up, planet.alt > 0);
  assert.equal(page.moon.up, page.moon.alt > 0);
  assert.ok(moonPhases.includes(page.moon.phase) && directions.includes(page.moon.direction));
  assert.equal(page.credit, skyCredit);
});

test("a star's place matches Astronomy Engine's own Horizon within half a degree (J2000 against today's equator), so the rotation is the right way round", () => {
  const sirius = { ra: 101.287, dec: -16.716 };
  const page = skyPage(home, night);
  const own = Horizon(night, new Observer(10, 20, 0), sirius.ra / 15, sirius.dec, "normal");
  const found = page.stars.find(([, , mag]) => mag === -1.5);
  assert.ok(found !== undefined);
  assert.ok(Math.abs(found[0] - own.azimuth) < 0.5 && Math.abs(found[1] - own.altitude) < 0.5);
});

test("by day the sun is up and the page says day; the sky's place is never in what it gives", () => {
  const noon = skyPage(home, new Date("2026-12-01T10:30:00Z"));
  assert.equal(noon.dark, "day");
  assert.ok(noon.sunAlt > 0);
  const text = JSON.stringify(skyPage({ latitude: 12.34, longitude: 56.78 }, night));
  assert.doesNotMatch(text, /12\.34|56\.78|latitude|longitude/);
});

test("the place is rounded to 2 decimal places before anything is worked out", () => {
  assert.deepEqual(skyPage({ latitude: 10.004, longitude: 20.004 }, night), skyPage(home, night));
});

test("moon phases, directions, darkness and star tints come from fixed words", () => {
  assert.deepEqual([0, 45, 90, 135, 180, 225, 270, 315, 355].map(phaseOf), ["new", "waxing crescent", "first quarter", "waxing gibbous", "full", "waning gibbous", "last quarter", "waning crescent", "new"]);
  assert.deepEqual([0, 22, 23, 90, 180, 270, 337, 338, -45, 720].map(directionOf), ["north", "north", "north-east", "east", "south", "west", "north-west", "north", "north-west", "north"]);
  assert.deepEqual([-20, -12, -6, -0.833, 5].map(darkOf), ["night", "twilight", "twilight", "day", "day"]);
  assert.deepEqual([0, 30, 45, 55, 65, 100].map(tintOf), [3, 0, 1, 2, 3, 4]);
});

test("the summary is the page without its stars and lines, for Jarvis and Claude Code", () => {
  const page = skyPage(home, night);
  const summary = skySummary(page);
  assert.deepEqual(Object.keys(summary).sort(), ["at", "dark", "moon", "planets", "starsUp", "sunAlt"]);
  assert.deepEqual(summary.moon.phase, page.moon.phase);
  assert.deepEqual(summary.planets.map((planet) => planet.name), [...planetNames]);
});

test("the summary rounds the sun's, moon's and planets' places to whole degrees, since with the time they imply where home is", () => {
  const page = skyPage(home, night);
  const summary = skySummary(page);
  const places = [summary.sunAlt, summary.moon.az, summary.moon.alt, ...summary.planets.flatMap((planet) => [planet.az, planet.alt])];
  for (const one of places) assert.ok(Number.isInteger(one) && !Object.is(one, -0), String(one));
  assert.ok(summary.moon.az >= 0 && summary.moon.az < 360);
  assert.equal(summary.moon.alt, Math.round(page.moon.alt) || 0);
  assert.deepEqual([summary.moon.up, summary.moon.direction, summary.moon.lit, summary.moon.rises], [page.moon.up, page.moon.direction, page.moon.lit, page.moon.rises]);
  assert.deepEqual(summary.planets.map((planet) => [planet.up, planet.mag, planet.direction]), page.planets.map((planet) => [planet.up, planet.mag, planet.direction]));
  assert.ok(page.planets.some((planet) => !Number.isInteger(planet.alt)), "the wall's own page keeps tenths");
});

test("the API image ships the sky's data licences beside the data, and tsc puts the star and line lists in dist", async () => {
  const dockerfile = await readFile(new URL("../../../Dockerfile", import.meta.url), "utf8");
  const runtime = dockerfile.slice(dockerfile.lastIndexOf("FROM "));
  assert.match(runtime, /^COPY src\/modules\/sky\/DATA-LICENCES\.txt \.\/dist\/modules\/sky\/DATA-LICENCES\.txt$/m);
  assert.ok(runtime.indexOf("DATA-LICENCES") > runtime.indexOf("COPY --from=build /app/dist ./dist"), "after dist is copied in");
  const ignored = (await readFile(new URL("../../../.dockerignore", import.meta.url), "utf8")).split("\n").map((line) => line.trim()).filter((line) => line !== "");
  for (const one of ignored) assert.ok(!["src", "src/modules", "src/modules/sky", "*.txt", "**/*.txt"].includes(one), one);
  for (const name of ["stars.json", "lines.json"]) assert.ok((await readFile(new URL(`./${name}`, import.meta.url), "utf8")).length > 1000, name);
});

test("createSky keeps a page for a minute and works it out again after", () => {
  let now = night.getTime();
  const sky = createSky(home, () => now);
  const first = sky.page();
  now += skyKeptMs - 1;
  assert.equal(sky.page(), first);
  now += 1;
  assert.notEqual(sky.page(), first);
  assert.equal(sky.page().at, new Date(night.getTime() + skyKeptMs).toISOString());
});

test("the star list is the Yale Bright Star Catalogue to magnitude 4.5 and the lines are d3-celestial's, both shipped with their licences", async () => {
  const stars = starList as unknown as number[][];
  assert.equal(stars.length, 904);
  for (const [ra, dec, mag, hundreds] of stars) assert.ok(ra >= 0 && ra < 360 && dec >= -90 && dec <= 90 && mag <= faintest && Number.isInteger(hundreds));
  const lines = lineList as unknown as number[][][];
  assert.equal(lines.length, 150);
  for (const line of lines) for (const [ra, dec] of line) assert.ok(ra >= 0 && ra < 360 && dec >= -90 && dec <= 90);
  const licences = await readFile(new URL("../../../src/modules/sky/DATA-LICENCES.txt", import.meta.url), "utf8");
  for (const words of [/Yale Bright Star Catalogue/, /Copyright \(c\) 2016 Bretton Wade/, /MIT License/, /Copyright \(c\) 2015, Olaf Frohn/, /Redistributions of source code must retain the above copyright notice/]) assert.match(licences, words);
});
