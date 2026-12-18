// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { clockOf, dotsAround, handOverLine, isMumPage, mostDots, mumView, tourLeft } from "./wall-mum.js";

/**
 * @param {Partial<import("./wall-mum.js").MumPage>} fields
 * @returns {import("./wall-mum.js").MumPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "mum",
    stops: [
      { id: "hello", from: 0, to: 8, title: "Hello", line: "Hello! I'm Jarvis. I was built right here at home. Want to see what I can do?", big: null, small: null, dots: 0 },
      { id: "weather", from: 8, to: 18, title: "The weather", line: "5 degrees outside, and raining. Rain is likely from 11:00.", big: "5°", small: "outside now", dots: 0 },
      { id: "house", from: 18, to: 30, title: "The house", line: "Every light is a thing on the home network.", big: "23", small: "things on the network now", dots: 16 },
      { id: "server", from: 30, to: 42, title: "The server", line: "This is my home. 12 helpers orbit it.", big: "12", small: "helpers running", dots: 12 },
      { id: "music", from: 42, to: 52, title: "The music", line: "I can play music on the speakers here, any song you like.", big: null, small: null, dots: 0 },
      { id: "fact", from: 52, to: 60, title: "A fun fact", line: "This house blocked 1,284 ads and trackers in the last day.", big: "1,284", small: "ads and trackers blocked", dots: 0 },
    ],
    seconds: 60,
    say: ["show me the weather", "show me every device", "show me the server"],
    credit: "Weather data by Open-Meteo.com",
    ...fields,
  };
}

test("the tour opens by its words, waits for its details, and sits with Jarvis's pages on the map of maps", () => {
  assert.ok(detailPages.includes("mum"));
  assert.ok(pageGroups.find((group) => group.name === "Jarvis")?.ids.includes("mum"));
});

test("only a whole tour from the hub is drawn: stops back to back, known stops, short fixed words", () => {
  assert.equal(isMumPage(samplePage()), true);
  assert.equal(isMumPage(samplePage({ stops: [], seconds: 0, say: [], credit: null })), true);
  const stops = samplePage().stops;
  for (const bad of [
    null,
    {},
    { ...samplePage(), kind: "sky" },
    samplePage({ seconds: 61 }),
    samplePage({ stops: [{ ...stops[0], id: "brain" }, ...stops.slice(1)] }),
    samplePage({ stops: [stops[0], { ...stops[1], from: 9 }, ...stops.slice(2)] }),
    samplePage({ stops: [{ ...stops[0], line: "x\u0007y" }, ...stops.slice(1)] }),
    samplePage({ stops: [{ ...stops[0], line: "x".repeat(161) }, ...stops.slice(1)] }),
    samplePage({ stops: [{ ...stops[0], dots: mostDots + 1 }, ...stops.slice(1)] }),
    samplePage({ say: ["a", "b", "c", "d"] }),
    samplePage({ credit: 3 }),
    samplePage({ stops: [...stops, ...stops].map((one, i) => ({ ...one, from: i * 10, to: i * 10 + 10 })), seconds: 120 }),
  ]) assert.equal(isMumPage(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("the tour runs by the time since the page opened: the stop that's on is lit, the ones before are past", () => {
  const page = samplePage();
  const at = (/** @type {number} */ s) => mumView(page, s * 1000);
  assert.equal(at(0).index, 0);
  assert.equal(at(0).glance?.id, "hello");
  assert.equal(at(0).headline, page.stops[0].line);
  assert.deepEqual(at(20).chips.map((chip) => chip.state), ["past", "past", "now", "next", "next", "next"]);
  assert.equal(at(20).glance?.dots.length, 16);
  assert.equal(at(31).glance?.id, "server");
  assert.equal(at(59.9).glance?.id, "fact");
  assert.deepEqual(at(8).chips.map((chip) => chip.when).slice(0, 2), ["0:00 – 0:08", "0:08 – 0:18"]);
  assert.equal(at(8).total, "1:00");
});

test("after the last stop it hands over: no glance, every stop past, and the things they can say", () => {
  const done = mumView(samplePage(), 75_000);
  assert.equal(done.done, true);
  assert.equal(done.glance, null);
  assert.equal(done.headline, handOverLine);
  assert.ok(done.chips.every((chip) => chip.state === "past"));
  assert.deepEqual(done.say, ["show me the weather", "show me every device", "show me the server"]);
  assert.equal(mumView(samplePage({ stops: [], seconds: 0 }), 0).done, true, "an empty tour hands over straight away");
});

test("it redraws only when the stop changes or the hub sends something new", () => {
  const page = samplePage();
  assert.equal(mumView(page, 1000).key, mumView(page, 7000).key);
  assert.notEqual(mumView(page, 7000).key, mumView(page, 9000).key);
  assert.notEqual(mumView(page, 1000).key, mumView(samplePage({ say: [] }), 1000).key);
});

test("the forecast's credit shows only while the tour has its weather stop", () => {
  assert.equal(mumView(samplePage(), 0).credit, "Weather data by Open-Meteo.com");
  assert.equal(mumView(samplePage({ stops: samplePage().stops.filter((one) => one.id === "hello").map((one) => one), seconds: 8 }), 0).credit, null);
});

test("the clock, the dots and the tour's bar", () => {
  assert.deepEqual([clockOf(0), clockOf(8), clockOf(60), clockOf(70.9)], ["0:00", "0:08", "1:00", "1:10"]);
  assert.equal(dotsAround(40).length, mostDots);
  assert.equal(dotsAround(0).length, 0);
  for (const dot of dotsAround(16)) assert.ok(dot.x >= 0 && dot.x <= 260 && dot.y >= 0 && dot.y <= 180, JSON.stringify(dot));
  assert.equal(tourLeft(samplePage(), 0), 1);
  assert.equal(tourLeft(samplePage(), 30_000), 0.5);
  assert.equal(tourLeft(samplePage(), 90_000), 0);
  assert.equal(tourLeft(samplePage({ stops: [], seconds: 0 }), 0), 0);
});

test("the page is light: three moving layers at most, all stopped in low power and for reduced motion", () => {
  const css = readFileSync(new URL("./wall-mum.css", import.meta.url), "utf8");
  const animated = [...css.matchAll(/^\.([a-z0-9-]+(?:\.[a-z0-9-]+)?) \{[^}]*?animation: sm-/gm)].map((match) => match[1]);
  assert.deepEqual(animated.sort(), ["sm-breathe", "sm-chip.sm-now", "sm-spin", "sm-spin-slow", "sm-twinkle"], "the lit stop, and the one glance on show: Jarvis breathing, the record, the server's ring or the house's lights");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n {2}\.sm-page,\n {2}\.sm-page \* \{\n {4}animation: none !important;/);
  const lowPower = readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8");
  assert.match(lowPower, /^body\.low-power \*,\nbody\.low-power \*::before,\nbody\.low-power \*::after \{\n {2}animation: none !important;/);
});

test("the page's classes are its own, and none clashes with the wall's other styles", () => {
  const css = readFileSync(new URL("./wall-mum.css", import.meta.url), "utf8");
  const ours = new Set([...css.matchAll(/\.(sm-[a-z0-9-]+)/g)].map((match) => match[1]));
  assert.ok(ours.size > 30);
  const others = ["wall.css", "wall-sky.css", "wall-low-power.css", "wall-pong.css", "style.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of ours) assert.ok(!new RegExp(`\\.${name}(?![a-z0-9-])`).test(others), name);
  const plainClasses = [...css.matchAll(/^\.([a-z][a-z0-9-]*)/gm)].map((match) => match[1]).filter((name) => !name.startsWith("sm-") && name !== "stage");
  assert.deepEqual(plainClasses, [], "every rule starts from an sm- class, or the stage while the page shows");
});

test("every word on the page is at least 14px", () => {
  const css = readFileSync(new URL("./wall-mum.css", import.meta.url), "utf8");
  for (const match of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(match[1]) >= 14, match[0]);
});

test("the wall shows the tour full screen, so nothing behind it can be pointed at, and its words stay clear of Jarvis's caption", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /fullPages\.push\("sm-shown"\);/);
  const body = wall.slice(wall.indexOf("function showMum("), wall.indexOf("function showLook("));
  assert.match(body, /const views = page === null && off === null \? null : preactPages\.viewsFor\(state\.picture, "wall-mum-view"\);/);
  assert.match(body, /const shown = open !== null && \(page !== null \|\| off !== null\) && drawer !== null;/);
  assert.match(body, /drawer\.drawMum\(byId\("sm-scene"\), view\);/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-mum\.css">/);
  assert.match(html, /<section id="mum" class="sm-page" aria-label="Show mum" hidden>/);
  const css = readFileSync(new URL("./wall-mum.css", import.meta.url), "utf8");
  const block = (/** @type {string} */ name) => css.slice(css.indexOf(`.${name} {`), css.indexOf("}", css.indexOf(`.${name} {`)));
  assert.match(block("sm-say"), /left: 32px;\n {2}top: 486px;\n {2}width: 330px;/, "the things to say end before the caption starts at 390px");
  assert.match(block("sm-foot"), /right: 32px;\n {2}top: 486px;\n {2}width: 330px;/, "and the foot starts after it ends at 890px");
  assert.match(block("sm-chips"), /top: 380px;/, "the stops sit above the caption's 543px");
});
