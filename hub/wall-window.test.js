// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { footprints, frostLineOf, glass, isWindowPage, lightsOf, litShare, moonNoteOf, moonShade, placeInSky, tonightOf, windowMost, windowPageKeys, windowView } from "./wall-window.js";

const ids = Object.keys(footprints);
const districtOf = (/** @type {string} */ id) => (["caddy", "adguard", "api", "mcp", "homepage"].includes(id) ? "civic" : ["openwakeword", "ears", "whisper", "jarvis", "kokoro", "piper", "speech"].includes(id) ? "voice" : ["beszel-agent", "kuma", "beszel"].includes(id) ? "watch" : "media");

/**
 * @param {Partial<import("./wall-window.js").WindowPage>} fields
 * @returns {import("./wall-window.js").WindowPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "window",
    at: "2026-12-01T21:40:00.000Z",
    clock: "21:40",
    day: "Tue",
    dark: "night",
    sunset: "15:39",
    moon: { az: 230, alt: 32, lit: 0.78, phase: "waxing gibbous", direction: "south-west", up: true, rises: null, sets: "2026-12-02T03:00:00.000Z" },
    planets: [{ name: "Jupiter", az: 140, alt: 38, mag: -2.5, direction: "south-east", up: true }],
    stars: [
      [120, 30, 0.1, 4],
      [150, 50, 1.6, 2],
      [200, 20, 2.4, 1],
      [250, 60, 3.9, 3],
      [100, 10, 4.4, 0],
    ],
    lines: [[120, 30, 150, 50]],
    buildings: ids.map((id) => ({ id, district: districtOf(id), state: "up", cpu: 30 })),
    up: 22,
    watched: true,
    weather: { temp: 5, sky: "clear", coldest: 3, frost: false, credit: "Weather data by Open-Meteo.com" },
    planes: null,
    credit: "Sky worked out on the hub \u00b7 stars: Yale Bright Star Catalogue \u00b7 lines: d3-celestial",
    ...fields,
  };
}

test("the window page is opened by its words, waits for its details, and sits with the server's pages on the map of maps", () => {
  assert.ok(detailPages.includes("window"));
  assert.ok(pageGroups.find((group) => group.name === "The server")?.ids.includes("window"));
});

test("only a whole window page from the hub is drawn", () => {
  assert.equal(isWindowPage(samplePage()), true);
  assert.equal(isWindowPage(samplePage({ planes: [{ az: 180, alt: 20, label: "Flight 1347" }] })), true, "planes once their source is in");
  assert.equal(isWindowPage(samplePage({ weather: null, sunset: null })), true);
  const page = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (samplePage()));
  assert.deepEqual(Object.keys(page).sort(), windowPageKeys);
  const bad = [
    null,
    [],
    { ...page, kind: "sky" },
    { ...page, extra: 1 },
    { ...page, clock: "9:40" },
    { ...page, day: "tuesday" },
    { ...page, dark: "dusk" },
    { ...page, sunset: "late" },
    { ...page, stars: [[60, 30, 1, 2]] },
    { ...page, stars: [[180, 80, 1, 2]] },
    { ...page, stars: [[180, 30, 1, 9]] },
    { ...page, stars: Array.from({ length: windowMost.stars + 1 }, () => [180, 30, 1, 2]) },
    { ...page, lines: [[120, 30, 30, 50]] },
    { ...page, planets: [{ name: "Pluto", az: 180, alt: 20, mag: 1, direction: "south", up: true }] },
    { ...page, planets: [{ name: "Mars", az: 10, alt: 20, mag: 1, direction: "north", up: true }] },
    { ...page, buildings: [{ id: "unknown", district: "civic", state: "up", cpu: 1 }] },
    { ...page, buildings: [{ id: "api", district: "civic", state: "up", cpu: 1 }, { id: "api", district: "civic", state: "up", cpu: 1 }], up: 2 },
    { ...page, buildings: [{ id: "api", district: "civic", state: "melting", cpu: 1 }] },
    { ...page, buildings: [{ id: "api", district: "civic", state: "up", cpu: 140 }] },
    { ...page, up: 23 },
    { ...page, weather: { temp: 5, sky: "clear", coldest: 3, frost: "yes", credit: "x" } },
    { ...page, weather: { temp: 5.5, sky: "clear", coldest: 3, frost: false, credit: "x" } },
    { ...page, weather: { temp: 5, sky: "clear", coldest: 3, frost: false, credit: "" } },
    { ...page, planes: [{ az: 180, alt: 20, label: "x".repeat(windowMost.label + 1) }] },
    { ...page, planes: [{ az: 180, alt: 20, label: "a\u0007b" }] },
    { ...page, credit: "" },
    { ...page, moon: { ...samplePage().moon, phase: "blue" } },
  ];
  for (const value of bad) assert.equal(isWindowPage(value), false, JSON.stringify(value).slice(0, 120));
});

test("the sky through the window runs from east on the left to west on the right, and from the city's ground up to 75 degrees", () => {
  assert.deepEqual(placeInSky(90, 0), { x: 0, y: glass.ground });
  assert.deepEqual(placeInSky(270, 75), { x: glass.width, y: 8 });
  assert.deepEqual(placeInSky(180, 37.5), { x: 600, y: 198 });
  const view = windowView(samplePage());
  for (const star of view.stars) assert.ok(star.x >= 0 && star.x <= glass.width && star.y >= 0 && star.y <= glass.ground, JSON.stringify(star));
  assert.equal(view.stars.length, 5);
  assert.deepEqual(view.lines, [{ x1: 200, y1: 236, x2: 400, y2: 134.7 }]);
  assert.deepEqual(view.planets.map((planet) => planet.name), ["Jupiter"]);
});

test("in daylight no stars or lines are drawn, and the words say it's still light", () => {
  const view = windowView(samplePage({ dark: "day" }));
  assert.deepEqual([view.stars.length, view.twinkles.length, view.lines.length], [0, 0, 0]);
  assert.match(view.sub, /^still light/);
  assert.deepEqual(view.planets, [], "nor planets");
  assert.deepEqual(windowView(samplePage({ planets: [{ name: "Venus", az: 230, alt: 9, mag: -4, direction: "south-west", up: true }] })).planets, [], "a planet under 10 degrees is behind the city");
  assert.equal(windowView(samplePage()).sub, "dark since 15:39 \u00b7 looking south over the city");
  assert.equal(windowView(samplePage({ sunset: null })).sub, "looking south over the city");
});

test("the moon is drawn where it is, with its lit part, or a word says where it's gone", () => {
  const view = windowView(samplePage());
  assert.ok(view.moon !== null);
  assert.deepEqual([view.moon?.label, view.moon?.sub], ["The Moon", "78% lit"]);
  assert.equal(moonNoteOf(samplePage()), "");
  const behind = samplePage({ moon: { ...samplePage().moon, az: 40, direction: "north-east" } });
  assert.equal(windowView(behind).moon, null);
  assert.equal(moonNoteOf(behind), "The moon is behind you, north-east");
  assert.equal(moonNoteOf(samplePage({ moon: { ...samplePage().moon, alt: 80 } })), "The moon is high overhead");
  assert.equal(moonNoteOf(samplePage({ moon: { ...samplePage().moon, alt: -5, up: false, rises: "2026-12-02T01:00:00.000Z" } })), "The moon is still to rise");
  assert.equal(moonNoteOf(samplePage({ moon: { ...samplePage().moon, alt: -5, up: false, rises: null } })), "The moon is down");
});

test("the moon's shadow covers the dark side: none when full, all of it when new, the left when waxing and the right when waning", () => {
  const moon = samplePage().moon;
  assert.equal(moonShade({ ...moon, phase: "full", lit: 1 }, 10, 0, 0), "");
  assert.equal(moonShade({ ...moon, phase: "new", lit: 0 }, 10, 0, 0), "M0,-10A10,10 0 1 0 0,10A10,10 0 1 0 0,-10Z");
  assert.equal(moonShade({ ...moon, phase: "waxing crescent", lit: 0.25 }, 10, 0, 0), "M0,-10A10,10 0 0 0 0,10A5,10 0 0 0 0,-10Z");
  assert.equal(moonShade({ ...moon, phase: "waxing gibbous", lit: 0.75 }, 10, 0, 0), "M0,-10A10,10 0 0 0 0,10A5,10 0 0 1 0,-10Z");
  assert.equal(moonShade({ ...moon, phase: "waning gibbous", lit: 0.75 }, 10, 0, 0), "M0,-10A10,10 0 0 1 0,10A5,10 0 0 0 0,-10Z");
  assert.equal(moonShade({ ...moon, phase: "waning crescent", lit: 0.25 }, 10, 0, 0), "M0,-10A10,10 0 0 1 0,10A5,10 0 0 1 0,-10Z");
});

test("each building stands on the ground in its place, and its windows are lit by its container's work", () => {
  assert.equal(ids.length, 22);
  for (const [id, foot] of Object.entries(footprints)) assert.ok(foot.x >= 0 && foot.x + foot.w <= glass.width && foot.h > 0 && foot.h < glass.ground - 120, id);
  const sorted = Object.values(footprints).sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].x >= sorted[i - 1].x + sorted[i - 1].w, "no two buildings overlap");
  assert.equal(litShare({ id: "api", district: "civic", state: "up", cpu: 50 }), 0.58);
  assert.equal(litShare({ id: "api", district: "civic", state: "up", cpu: 100 }), 1);
  assert.equal(litShare({ id: "api", district: "civic", state: "up", cpu: null }), 0.25);
  assert.equal(litShare({ id: "api", district: "civic", state: "off", cpu: null }), 0, "off is dark");
  const busy = lightsOf({ id: "whisper", district: "voice", state: "up", cpu: 90 }, footprints.whisper);
  const quiet = lightsOf({ id: "whisper", district: "voice", state: "up", cpu: 2 }, footprints.whisper);
  assert.equal(busy.length, quiet.length);
  assert.ok(busy.filter((one) => one.on).length > quiet.filter((one) => one.on).length * 3);
  assert.deepEqual(lightsOf({ id: "caddy", district: "civic", state: "up", cpu: 50 }, footprints.caddy), [], "the gate has no windows");
  const view = windowView(samplePage());
  assert.ok(view.buildings.every((one) => one.top + one.h === glass.ground));
  const panes = view.buildings.reduce((sum, one) => sum + one.lights.length, 0);
  assert.ok(panes < 700, `${panes} panes in all, kept light for the projector`);
});

test("a building that needs a look says so under its name, and one that's off says off", () => {
  const page = samplePage();
  const buildings = page.buildings.map((one) => (one.id === "sonarr" ? { ...one, state: "problem" } : one.id === "piper" ? { ...one, state: "off", cpu: null } : one.id === "kuma" ? { ...one, state: "starting" } : one));
  const view = windowView({ ...page, buildings, up: 19 });
  const sub = (/** @type {string} */ id) => view.buildings.find((one) => one.id === id)?.sub;
  assert.deepEqual([sub("sonarr"), sub("piper"), sub("kuma"), sub("api")], ["needs a look", "off", "starting", ""]);
  assert.deepEqual(view.beams.length, 1, "only a watchtower that's up sweeps its light");
  assert.deepEqual(tonightOf({ ...page, buildings, up: 19 }).at(-1), { text: "19 of 22 up", tone: "warm" });
});

test("tonight's strip: the temperature, the sky, frost when it's near freezing, and the city's count", () => {
  assert.deepEqual(tonightOf(samplePage()), [
    { text: "5\u00b0", tone: "plain" },
    { text: "clear", tone: "mint" },
    { text: "all 22 up", tone: "mint" },
  ]);
  const cold = samplePage({ weather: { temp: 1, sky: "fog", coldest: -2, frost: true, credit: "Weather data by Open-Meteo.com" } });
  assert.deepEqual(tonightOf(cold), [
    { text: "1\u00b0", tone: "plain" },
    { text: "fog", tone: "mint" },
    { text: "all 22 up", tone: "mint" },
  ]);
  assert.equal(frostLineOf(cold), "Frost tonight \u00b7 down to \u22122\u00b0", "frost gets its own line under the strip");
  assert.equal(frostLineOf(samplePage({ weather: { temp: 1, sky: "clear", coldest: null, frost: true, credit: "x" } })), "Frost tonight");
  assert.equal(frostLineOf(samplePage()), "");
  assert.equal(frostLineOf(samplePage({ weather: null })), "");
  assert.deepEqual(tonightOf(samplePage({ weather: null, watched: false, up: 0 })), [{ text: "22 containers", tone: "plain" }], "no forecast and no Beszel: no claims");
  assert.equal(windowView(cold).frost, true);
  assert.equal(windowView(samplePage()).frost, false);
  assert.equal(windowView(cold).credit, `${samplePage().credit} \u00b7 Weather data by Open-Meteo.com`, "the forecast's credit goes wherever it's shown");
});

test("planes have a slot: none are drawn until their source sends them", () => {
  assert.deepEqual(windowView(samplePage()).planes, []);
  const view = windowView(samplePage({ planes: [{ az: 180, alt: 37.5, label: "Flight 1347" }] }));
  assert.deepEqual(view.planes, [{ x: 600, y: 198, label: "Flight 1347" }]);
});

test("the page is light: a handful of moving layers, counted, with every animation stopped in low power and for reduced motion", () => {
  const view = windowView(samplePage());
  assert.equal(view.layers, 6, "twinkles, window flickers, two lighthouse beams, Jarvis's ring and one car");
  assert.ok(view.twinkles.length <= 10 && view.flickers.length <= 8);
  assert.equal(windowView(samplePage({ planes: [{ az: 180, alt: 20, label: "Flight 1347" }] })).layers, 7, "each plane is one more");
  const css = readFileSync(new URL("./wall-window.css", import.meta.url), "utf8");
  const animated = [...css.matchAll(/^\.([a-z0-9-]+) \{[^}]*?animation: cw-/gm)].map((match) => match[1]);
  assert.deepEqual(animated.sort(), ["cw-beam-0", "cw-beam-1", "cw-car", "cw-flicker", "cw-orb", "cw-twinkle"]);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n {2}\.cw-page \* \{\n {4}animation: none !important;/);
  const lowPower = readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8");
  assert.match(lowPower, /^body\.low-power \*,\nbody\.low-power \*::before,\nbody\.low-power \*::after \{\n {2}animation: none !important;/);
});

test("the page's classes are its own, and none clashes with the wall's other styles", () => {
  const css = readFileSync(new URL("./wall-window.css", import.meta.url), "utf8");
  const ours = new Set([...css.matchAll(/\.(cw-[a-z0-9-]+)/g)].map((match) => match[1]));
  assert.ok(ours.size > 20);
  const others = ["wall.css", "wall-sky.css", "wall-low-power.css", "wall-pong.css", "style.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of ours) assert.ok(!new RegExp(`\\.${name}(?![a-z0-9-])`).test(others), name);
  const plainClasses = [...css.matchAll(/^\.([a-z][a-z0-9-]*)/gm)].map((match) => match[1]).filter((name) => !name.startsWith("cw-") && name !== "stage");
  assert.deepEqual(plainClasses, [], "every rule starts from a cw- class, or the stage while the page shows");
});

test("a plane's label sits over the buildings' names, so a live plane is never hidden behind one", () => {
  const css = readFileSync(new URL("./wall-window.css", import.meta.url), "utf8");
  const zOf = (/** @type {string} */ name) => [...css.matchAll(/^([^{}]+) \{([^}]*)\}/gm)].filter((rule) => rule[1].split(",").map((one) => one.trim()).includes(`.${name}`)).map((rule) => /z-index: (\d+);/.exec(rule[2])?.[1]).filter((one) => one !== undefined).map(Number).pop();
  assert.equal(zOf("cw-label"), 2);
  assert.ok((zOf("cw-plane") ?? 0) > (zOf("cw-label") ?? 0));
});

test("every word on the page is at least 14px", () => {
  const css = readFileSync(new URL("./wall-window.css", import.meta.url), "utf8");
  for (const match of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(match[1]) >= 14, match[0]);
});

test("the wall shows the page full screen, so nothing behind it can be pointed at, and its words stay clear of Jarvis's caption", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /fullPages\.push\("cw-shown"\);/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-window\.css">/);
  assert.match(html, /<section id="window" class="cw-page" aria-label="The window over the city" hidden>/);
  const css = readFileSync(new URL("./wall-window.css", import.meta.url), "utf8");
  const block = (/** @type {string} */ name) => css.slice(css.indexOf(`.${name} {`), css.indexOf("}", css.indexOf(`.${name} {`)));
  const tonight = block("cw-tonight");
  assert.match(tonight, /left: 40px;/);
  assert.match(tonight, /max-width: 345px;/, "the strip ends before the caption starts at 390px");
  assert.match(block("cw-frost-line"), /left: 40px;\n {2}top: 616px;\n {2}width: 345px;/);
  assert.match(block("cw-credit"), /right: 40px;\n {2}top: 560px;\n {2}width: 340px;/, "and the credit starts after it ends at 890px");
});
