// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { backDome, backShown, backWakes, compassMarks, nameSpots, drawSky, isSkyPage, moonKeys, pageDome, pageKeys, planetKeys, project, skyPlan, skyView, starAlpha, starSize } from "./wall-sky.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

/** @type {import("./wall-sky.js").SkyPage} */
const fromTheApi = {"kind":"sky","at":"2026-12-01T22:30:00.000Z","dark":"night","sunAlt":-78,"starsUp":453,"moon":{"az":85.5,"alt":-9.7,"lit":0.43,"phase":"last quarter","direction":"east","up":false,"rises":"2026-12-01T23:10:00.945Z","sets":"2026-12-02T11:32:31.689Z"},"planets":[{"name":"Mercury","az":115.6,"alt":-71.9,"mag":-0.6,"direction":"south-east","up":false},{"name":"Venus","az":92.9,"alt":-49.1,"mag":-4.9,"direction":"east","up":false},{"name":"Mars","az":77.9,"alt":5.4,"mag":0.5,"direction":"east","up":true},{"name":"Jupiter","az":78.2,"alt":11,"mag":-2.2,"direction":"east","up":true},{"name":"Saturn","az":265.2,"alt":29.8,"mag":0.6,"direction":"west","up":true}],"stars":[[128.8,47.6,-1.5,4],[162.1,23,-0.7,4],[13.1,52.7,0.1,2],[149.3,69,0.1,4],[92.3,43.3,0.4,3],[202.7,14,0.5,4]],"lines":[[321.8,44.3,307.8,37.6],[307.8,37.6,300.5,32.4],[300.5,32.4,297.8,25.9],[292.1,37.2,292.9,34.9]],"credit":"Stars: Yale Bright Star Catalogue \u00b7 lines: d3-celestial \u00b7 worked out on the hub"};

/**
 * @param {(page: any) => void} change
 * @returns {unknown}
 */
function changed(change) {
  const page = structuredClone(fromTheApi);
  change(page);
  return page;
}

test("the API's real sky page, pasted from skyPage() with its stars and lines cut short, is taken as it is", () => {
  assert.equal(isSkyPage(fromTheApi), true);
  assert.deepEqual(Object.keys(fromTheApi).sort(), pageKeys);
  assert.deepEqual(Object.keys(fromTheApi.moon).sort(), moonKeys);
  assert.deepEqual(Object.keys(fromTheApi.planets[0]).sort(), planetKeys);
});

test("anything else is refused: extra or missing keys, a star below the horizon, a planet out of order, words that aren't fixed, too many stars", () => {
  const refused = [
    changed((page) => (page.extra = 1)),
    changed((page) => delete page.credit),
    changed((page) => (page.kind = "weather")),
    changed((page) => (page.dark = "dusk")),
    changed((page) => (page.at = "yesterday")),
    changed((page) => (page.stars[0][1] = -1)),
    changed((page) => (page.stars[0][0] = 360)),
    changed((page) => (page.stars[0][3] = 9)),
    changed((page) => page.stars[0].push(1)),
    changed((page) => (page.lines[0][3] = -0.1)),
    changed((page) => page.planets.reverse()),
    changed((page) => page.planets.pop()),
    changed((page) => (page.planets[2].up = false)),
    changed((page) => (page.planets[0].direction = "up")),
    changed((page) => (page.moon.phase = "blue")),
    changed((page) => (page.moon.lit = 1.2)),
    changed((page) => (page.moon.up = true)),
    changed((page) => (page.moon.rises = "soon")),
    changed((page) => (page.moon.secret = "x")),
    changed((page) => (page.credit = "")),
    changed((page) => (page.credit = "x".repeat(121))),
    changed((page) => (page.starsUp = 2)),
    changed((page) => (page.stars = Array.from({ length: 1001 }, () => [1, 1, 1, 1]))),
    null,
    [],
    "sky",
  ];
  for (const one of refused) assert.equal(isSkyPage(one), false, JSON.stringify(one)?.slice(0, 80));
});

test("the dome is drawn looking up: the zenith at the middle, north at the top, east on the left, the horizon on the rim", () => {
  const dome = { cx: 100, cy: 100, r: 90 };
  assert.deepEqual(project(0, 90, dome), { x: 100, y: 100 });
  assert.deepEqual(project(0, 0, dome), { x: 100, y: 10 });
  assert.deepEqual(project(90, 0, dome), { x: 10, y: 100 });
  assert.deepEqual(project(180, 0, dome), { x: 100, y: 190 });
  assert.deepEqual(project(270, 45, dome), { x: 145, y: 100 });
  assert.deepEqual(compassMarks({ dome, stars: [], lines: [], planets: [], moon: null }).map((mark) => mark.word), ["N", "E", "S", "W"]);
});

test("brighter stars are bigger and brighter, within limits", () => {
  assert.ok(starSize(-1.5) > starSize(1) && starSize(1) > starSize(4.5));
  assert.equal(starSize(4.5), 0.7);
  assert.equal(starAlpha(-1.5), 1);
  assert.equal(starAlpha(4.5), 0.42);
});

test("the plan draws every star and line, only the planets that are up, and no moon while it's below the horizon", () => {
  const plan = skyPlan(fromTheApi, pageDome);
  assert.equal(plan.stars.length, 6);
  assert.equal(plan.lines.length, 4);
  assert.deepEqual(plan.planets.map((planet) => planet.name), ["Mars", "Jupiter", "Saturn"]);
  assert.equal(plan.moon, null);
  const up = /** @type {import("./wall-sky.js").SkyPage} */ (changed((page) => Object.assign(page.moon, { alt: 30, up: true })));
  const moon = skyPlan(up, pageDome).moon;
  assert.ok(moon !== null && moon.waxing === false && moon.lit === 0.43);
  assert.ok(skyPlan(fromTheApi, backDome).stars[0].r > plan.stars[0].r, "the bedtime sky behind the wall is bigger");
});

test("the words say how dark it is, the moon's phase and when it rises, and which planets are up and where", () => {
  const view = skyView(fromTheApi);
  assert.equal(view.title, "The night sky");
  assert.equal(view.state, "Dark out \u00b7 22:30");
  assert.equal(view.moon, "Last quarter moon, 43% lit");
  assert.equal(view.moonWhen, "Below the horizon, rises 23:10");
  assert.deepEqual(view.planets, ["Mars, low in the east", "Jupiter, low in the east", "Saturn, in the west"]);
  assert.equal(view.stars, "453 bright stars above the horizon");
  assert.equal(view.light, false);
  const none = skyView(/** @type {import("./wall-sky.js").SkyPage} */ (changed((page) => page.planets.forEach((/** @type {{ up: boolean, alt: number }} */ one) => Object.assign(one, { up: false, alt: -5 })))));
  assert.deepEqual(none.planets, ["No planets up just now"]);
  const day = skyView(/** @type {import("./wall-sky.js").SkyPage} */ (changed((page) => Object.assign(page, { dark: "day", sunAlt: 10 }))));
  assert.equal(day.state, "Still light out \u00b7 22:30");
  assert.equal(day.light, true);
});

test("the sky behind the wall shows only with WALL_SKY, in the bedtime look, with no page open, while the wall is seen and awake", () => {
  const on = { sky: true, bedtime: true, opened: false, hidden: false, resting: false };
  assert.equal(backShown(on), true);
  for (const key of /** @type {const} */ (["sky", "bedtime"])) assert.equal(backShown({ ...on, [key]: false }), false, key);
  for (const key of /** @type {const} */ (["opened", "hidden", "resting"])) assert.equal(backShown({ ...on, [key]: true }), false, key);
});

test("drawing paints the lines in one stroke and each star once, and only clears first", () => {
  /** @type {string[]} */
  const calls = [];
  const paint = new Proxy(/** @type {any} */ ({}), {
    get: (_target, name) => (name === "fillStyle" || name === "strokeStyle" || name === "lineWidth" || name === "globalAlpha" ? 0 : (/** @type {unknown[]} */ ..._args) => calls.push(String(name))),
    set: () => true,
  });
  drawSky(paint, skyPlan(fromTheApi, pageDome), { width: 1280, height: 720, dim: 1, horizon: true });
  assert.equal(calls[0], "clearRect");
  assert.equal(calls.filter((name) => name === "clearRect").length, 1);
  assert.equal(calls.filter((name) => name === "stroke").length, 2);
  assert.equal(calls.filter((name) => name === "lineTo").length, 4);
  assert.equal(calls.filter((name) => name === "fill").length, 1 + 6 + 3);
});

test("drawing with the moon up paints its dark disc and then its lit side, after the planets and inside the dome's clip", () => {
  /** @type {{ name: string, args: unknown[], fill: unknown }[]} */
  const calls = [];
  /** @type {Record<string, unknown>} */
  const set = {};
  const paint = new Proxy(/** @type {any} */ ({}), {
    get: (_target, name) => (typeof name === "string" && ["fillStyle", "strokeStyle", "lineWidth", "globalAlpha"].includes(name) ? set[name] : (/** @type {unknown[]} */ ...args) => calls.push({ name: String(name), args, fill: set.fillStyle })),
    set: (_target, name, value) => ((set[String(name)] = value), true),
  });
  for (const [lit, waxing, phase, rx] of /** @type {const} */ ([[0.43, false, "last quarter", 0.14], [0.8, true, "waxing gibbous", 0.6]])) {
    calls.length = 0;
    const up = /** @type {import("./wall-sky.js").SkyPage} */ (changed((page) => Object.assign(page.moon, { alt: 30, up: true, lit, phase })));
    const plan = skyPlan(up, pageDome);
    assert.ok(plan.moon !== null && plan.moon.waxing === waxing);
    drawSky(paint, plan, { width: 1280, height: 720, dim: 1, horizon: true });
    const fills = calls.filter((call) => call.name === "fill");
    assert.equal(fills.length, 1 + 6 + 3 + 2, "the dome, six stars, three planets, then the moon's two");
    assert.deepEqual(fills.slice(-2).map((call) => call.fill), ["#2a3040", "#f4efd8"]);
    const ellipse = calls.find((call) => call.name === "ellipse");
    assert.ok(ellipse !== undefined);
    const [x, y, across, tall] = /** @type {number[]} */ (ellipse.args);
    assert.deepEqual([x, y, tall], [plan.moon.x, plan.moon.y, plan.moon.r]);
    assert.ok(Math.abs(across - plan.moon.r * rx) < 1e-9, "the terminator's width follows how much is lit");
    const names = calls.map((call) => call.name);
    assert.ok(names.indexOf("clip") < names.indexOf("ellipse") && names.lastIndexOf("restore") > names.indexOf("ellipse"));
  }
  calls.length = 0;
  drawSky(paint, skyPlan(/** @type {import("./wall-sky.js").SkyPage} */ (changed((page) => Object.assign(page.moon, { alt: 30, up: true, lit: 0, phase: "new" }))), pageDome), { width: 1280, height: 720, dim: 1, horizon: true });
  assert.equal(calls.filter((call) => call.name === "fill").length, 1 + 6 + 3 + 1, "a new moon is the dark disc only");
});

test("the sky is a page in the wall's lists, a full page that hides the main wall, and its CSS has its own ns- names", () => {
  assert.ok(pageGroups.some((group) => group.ids.includes("sky")));
  assert.ok(detailPages.includes("sky"));
  assert.match(readFileSync(new URL("./wall.js", import.meta.url), "utf8"), /^fullPages\.push\("ns-shown"\);$/m, "a full page, added on its own line so the list's other tests stay as they are");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<section id="sky" class="ns-page" aria-label="The night sky" hidden>/);
  assert.match(html, /<canvas id="wx-top" class="wx-top" width="1280" height="90" aria-hidden="true" hidden><\/canvas>\n\s*<canvas id="ns-back" class="ns-back" width="1280" height="720" aria-hidden="true" hidden><\/canvas>/);
  assert.match(html, /<link rel="stylesheet" href="wall.css">\n(?:\s*<link rel="stylesheet" href="wall-[a-z-]+\.css">\n)*\s*<link rel="stylesheet" href="wall-sky.css">/);
  const wallCss = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  assert.doesNotMatch(wallCss, /\.ns-|ns-shown/, "no ns- class is in wall.css");
  const css = readFileSync(new URL("./wall-sky.css", import.meta.url), "utf8");
  for (const name of css.match(/\.[a-z][a-z-]*/g) ?? []) assert.match(name, /^\.(?:ns-[a-z-]+|stage|system|jarvis|top|clock|middle|morning|quiet)$/, name);
  assert.doesNotMatch(css, /@keyframes|will-change|backdrop-filter|box-shadow|url\(|@import/, "nothing on the sky moves, glows or loads anything");
  const section = /<section id="sky"[\s\S]*?<span class="ns-time"[^\n]*\n\s*<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^ns-/, one);
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.equal((js.match(/getContext\(/g) ?? []).length, 1, "wall.js still makes only the top edge's context; the sky's are made in wall-sky.js");
  assert.match(js, /stage\.classList\.toggle\("ns-shown", shown\)/);
});

test("low-power mode quiets the sky page though wall-sky.css loads after it: the sheet's only motion is plain animation and transition, which the low-power rule beats with !important", () => {
  const css = readFileSync(new URL("./wall-sky.css", import.meta.url), "utf8");
  const low = readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.ok(html.indexOf('href="wall-low-power.css"') < html.indexOf('href="wall-sky.css"'), "the order this test is about");
  assert.doesNotMatch(css, /!important/);
  assert.doesNotMatch(css, /(^|[\s;{])(filter|backdrop-filter|box-shadow|text-shadow|will-change)\s*:/m);
  const moving = [...css.matchAll(/(^|[\s;{])(animation|transition)[a-z-]*\s*:/gm)].map((match) => match[2]);
  assert.deepEqual([...new Set(moving)].sort(), ["animation", "transition"]);
  assert.match(low, /body\.low-power \*,\s*body\.low-power \*::before,\s*body\.low-power \*::after \{[^}]*animation: none !important;[^}]*transition: none !important;/);
});

test("a planet's name moves below the moon when the planet sits within the moon's disc and 12 pixels, and stays by the planet otherwise", () => {
  const up = /** @type {import("./wall-sky.js").SkyPage} */ (changed((page) => {
    Object.assign(page.moon, { up: true });
    const jupiter = page.planets.find((/** @type {{ name: string }} */ one) => one.name === "Jupiter");
    Object.assign(page.moon, { az: jupiter.az, alt: jupiter.alt + 1 });
  }));
  const plan = skyPlan(up, pageDome);
  const moon = plan.moon;
  assert.ok(moon !== null);
  const spots = nameSpots(plan);
  assert.deepEqual(spots.map((spot) => spot.name), plan.planets.map((planet) => planet.name));
  for (const [i, planet] of plan.planets.entries()) {
    const near = Math.hypot(planet.x - moon.x, planet.y - moon.y) < moon.r + 12;
    const spot = spots[i];
    if (near) {
      assert.ok(spot.y + 8 >= moon.y + moon.r + 12, "the name's top is clear of the moon's rim");
      assert.equal(spot.x, planet.x);
    } else assert.deepEqual(spot, { name: planet.name, x: planet.x, y: planet.y });
  }
  assert.ok(plan.planets.some((planet) => planet.name === "Jupiter" && Math.hypot(planet.x - moon.x, planet.y - moon.y) < moon.r + 12), "the moon was put on Jupiter");
  const down = skyPlan(fromTheApi, pageDome);
  assert.deepEqual(nameSpots(down), down.planets.map(({ name, x, y }) => ({ name, x, y })));
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /nameSpots\(plan\)\.map\(\(spot\) => placed\("ns-name", spot\.name, spot\.x, spot\.y\)\)/, "the wall places the names where nameSpots says");
});

test("the bedtime sky is fetched as soon as the mode turns to bedtime, not after the next 30-second wait", () => {
  const off = { sky: true, bedtime: false };
  assert.equal(backWakes(off, { sky: true, bedtime: true }), true);
  assert.equal(backWakes({ sky: true, bedtime: true }, { sky: true, bedtime: true }), false, "only on the change");
  assert.equal(backWakes(off, { sky: false, bedtime: true }), false, "not without WALL_SKY");
  assert.equal(backWakes({ sky: false, bedtime: true }, { sky: true, bedtime: true }), true, "WALL_SKY turned on during bedtime");
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const follow = wall.slice(wall.indexOf("async function followSkyBack("), wall.indexOf("}\n}\n", wall.indexOf("async function followSkyBack(")));
  assert.doesNotMatch(follow, /await pause\(/, "every wait in followSkyBack can be woken");
  assert.match(follow, /await skyPause\(/);
  assert.match(wall, /if \(backWakes\(backBefore, \{ sky: picture\.sky === true, bedtime: bedtimeLook\(look\) \}\)\) nightBack\.wake\.abort\(\);/, "the picture loop wakes it");
});

/**
 * @param {string} css
 * @param {string} selector
 * @returns {number}
 */
function fontSizeOf(css, selector) {
  const at = css.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, selector);
  const rule = css.slice(at, css.indexOf("}", at));
  const size = /font-size:\s*([\d.]+)px/.exec(rule) ?? /font:[^;]*?([\d.]+)px/.exec(rule);
  assert.ok(size !== null, `${selector} sets its size`);
  return Number(size[1]);
}

test("the sky page's words are at least 14px, to be read from across the room", () => {
  const css = readFileSync(new URL("./wall-sky.css", import.meta.url), "utf8");
  for (const selector of [".ns-mark", ".ns-name", ".ns-kicker", ".ns-stars", ".ns-credit"]) assert.ok(fontSizeOf(css, selector) >= 14, `${selector} is at least 14px, to be read across a room`);
});
