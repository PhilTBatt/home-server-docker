// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { builtCards, builtView, cardNames, cardTones, cardWords, frame, isBuiltPage, layouts, pageKeys, titleWords } from "./wall-built.js";
import { detailEvery, detailPages } from "./wall-cards.js";
import { pageGroups, pageMapView } from "./wall-pages.js";
import { openWall } from "./wall-rig.js";

/** @type {import("./wall-built.js").BuiltPage} */
const fromTheApi = { kind: "built", title: "Tomorrow", cards: ["train", "morning", "weather", "reminder"], kept: false, shelf: ["train", "weather", "reminder", "morning", "music", "deals", "server", "backup", "alerts", "notes"], hidden: [], weather: null };

/** @type {import("./wall-weather.js").WeatherPage} */
const weather = {
  kind: "weather",
  state: "ok",
  why: null,
  source: "openmeteo",
  credit: "Weather data by Open-Meteo.com",
  fetchedAt: "2026-11-30T07:15:00.000Z",
  stale: false,
  summary: null,
  now: { temp: 5, feels: 5, sky: "rain", windMph: 12, gustMph: null, rainChance: 80, day: true },
  hours: [
    { time: "08:00", temp: 5, sky: "rain", rainChance: 80, day: true },
    { time: "09:00", temp: 6, sky: "drizzle", rainChance: 60, day: true },
    { time: "10:00", temp: 7, sky: "cloudy", rainChance: 20, day: true },
    { time: "11:00", temp: 8, sky: "partly", rainChance: 10, day: true },
  ],
  days: [],
  sunrise: "07:45",
  sunset: "15:55",
};

/**
 * @param {Record<string, unknown>} fields
 * @returns {import("./wall-built.js").BuiltPage}
 */
function built(fields) {
  return /** @type {import("./wall-built.js").BuiltPage} */ (/** @type {unknown} */ ({ ...fromTheApi, ...fields }));
}

/** @type {import("./wall-logic.js").WallPicture} */
const picture = {
  at: "2026-11-29T21:00:00.000Z",
  clock: "21:00",
  day: "Sunday evening",
  phase: "daytime",
  mode: "normal",
  modeUntil: null,
  speaking: "wobble",
  items: [
    { key: "server", label: "Server", value: "13/13", note: "all good", colour: "mint", needs: false },
    { key: "train", label: "Next train", value: "07:14", note: "on time \u00b7 plat 2", colour: "accent", needs: false },
    { key: "backup", label: "Backup", value: "03:00", note: "last night", colour: "blue", needs: false },
    { key: "reminder", label: "Reminder", value: "none", note: "nothing coming up", colour: "grey", needs: false },
    { key: "alerts", label: "Alerts", value: "1", note: "disk is filling up", colour: "warm", needs: true },
  ],
  train: { leaves: "07:14", expected: "On time", platform: "2", to: "Fernhill", cancelled: false, late: false, inMinutes: 600 },
  timers: [],
  playing: null,
  morning: { phase: "before", at: "06:45", snoozedUntil: null },
  notes: { count: 3, days: [null, null, null] },
};

test("the API's real output is taken, and its keys are the ones the API pins", () => {
  assert.ok(isBuiltPage(fromTheApi));
  assert.deepEqual(Object.keys(fromTheApi).sort(), pageKeys);
  assert.ok(isBuiltPage({ ...fromTheApi, weather }));
  assert.ok(isBuiltPage({ kind: "built", title: null, cards: [], kept: false, shelf: ["backup", "alerts"], hidden: [], weather: null }), "nothing made yet");
  assert.ok(isBuiltPage({ ...fromTheApi, kept: true, hidden: ["weather"] }));
});

test("anything else is refused: unknown cards, too many or too few, long or marked-up titles, odd keys", () => {
  const bad = [
    { ...fromTheApi, cards: ["train", "calendar"] },
    { ...fromTheApi, cards: ["train"] },
    { ...fromTheApi, cards: ["train", "weather", "reminder", "morning", "music", "deals", "server"] },
    { ...fromTheApi, cards: ["train", "train"] },
    { ...fromTheApi, title: "x".repeat(41) },
    { ...fromTheApi, title: "<b>Tomorrow</b>" },
    { ...fromTheApi, title: "" },
    { ...fromTheApi, title: 3 },
    { ...fromTheApi, kind: "weather" },
    { ...fromTheApi, kept: "yes" },
    { ...fromTheApi, shelf: ["train", "nope"] },
    { ...fromTheApi, hidden: ["deals"] },
    { ...fromTheApi, weather: { kind: "weather" } },
    { ...fromTheApi, extra: 1 },
    { kind: "built", title: null, cards: ["train", "weather"], kept: false, shelf: [], hidden: [], weather: null },
    { kind: "built", title: null, cards: [], kept: true, shelf: [], hidden: [], weather: null },
    null,
    [],
    "built",
  ];
  for (const value of bad) assert.equal(isBuiltPage(value), false, JSON.stringify(value));
});

test("the grid is fixed by the count, as the board draws it, every card inside the dashed frame and none overlapping", () => {
  assert.deepEqual(Object.keys(layouts), ["2", "3", "4", "5", "6"]);
  assert.deepEqual(layouts[4], [
    [344, 112, 512, 160],
    [880, 112, 344, 160],
    [344, 296, 416, 264],
    [784, 296, 440, 264],
  ], "the board's four, at the wall's 1280 by 720");
  for (const [count, boxes] of Object.entries(layouts)) {
    assert.equal(boxes.length, Number(count));
    for (const [left, top, width, height] of boxes) {
      assert.ok(left >= frame.left + 24 && top >= frame.top + 24 && left + width <= frame.left + frame.width - 24 && top + height <= frame.top + frame.height - 24, `${count}: ${left},${top}`);
    }
    for (let i = 0; i < boxes.length; i++) for (let k = i + 1; k < boxes.length; k++) {
      const [a, b] = [boxes[i], boxes[k]];
      assert.ok(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1], `${count}: ${i} and ${k} overlap`);
    }
  }
});

test("each card is filled from what the wall already reads, and the weather card always carries the forecast's credit", () => {
  const page = built({ weather });
  assert.deepEqual(cardWords("train", page, picture, 0), { main: "07:14 to Fernhill", sub: "On time \u00b7 Platform 2 \u00b7 Leaves in 600 minutes", foot: "", warm: false });
  assert.deepEqual(cardWords("morning", page, picture, 0), { main: "06:45", sub: "The wall brightens from 06:30", foot: "", warm: false });
  assert.deepEqual(cardWords("reminder", page, picture, 0), { main: "Nothing coming up", sub: "", foot: "", warm: false });
  assert.deepEqual(cardWords("alerts", page, picture, 0), { main: "1", sub: "disk is filling up", foot: "", warm: true });
  assert.deepEqual(cardWords("notes", page, picture, 0), { main: "3 notes waiting", sub: "In the brain's inbox", foot: "", warm: false });
  const sky = cardWords("weather", page, picture, 0);
  assert.equal(sky?.foot, "Weather data by Open-Meteo.com");
  assert.match(sky?.main ?? "", /^5\u00b0, dry from 10:00$/);
  assert.match(sky?.sub ?? "", /^Take a coat \u00b7 /);
  assert.equal(cardWords("weather", fromTheApi, picture, 0), null, "no forecast, no weather card");
  assert.equal(cardWords("music", page, picture, 0), null, "nothing playing");
  assert.equal(cardWords("deals", page, picture, 0), null);
  assert.equal(cardWords("train", page, null, 0), null);
  assert.equal(cardWords("morning", page, { ...picture, morning: null }, 0), null);
});

test("the view flies each card in from its shelf row, lights the picked rows, and offers keep this page", () => {
  const view = builtView(built({ weather }), picture, [], 0);
  assert.equal(view.kicker, "Jarvis made a page");
  assert.equal(view.title, "Tomorrow");
  assert.equal(view.label, "Made by Jarvis \u00b7 Tomorrow");
  assert.deepEqual(view.shelf.filter((row) => row.picked).map((row) => row.name), ["Trains", "Weather", "Reminders", "Wake-up"]);
  assert.deepEqual(view.cards.map((card) => [card.kicker, card.box.left, card.box.top, card.size]), [["Trains", 344, 112, "l"], ["Wake-up", 880, 112, "m"], ["Weather", 344, 296, "m"], ["Reminders", 784, 296, "m"]]);
  assert.deepEqual(view.cards.map((card) => card.delay), [0.4, 0.68, 0.96, 1.24]);
  const wake = view.cards[1];
  assert.equal(wake.box.left + wake.box.width / 2 + wake.fx, 152, "it starts at its shelf row");
  assert.equal(wake.box.top + wake.box.height / 2 + wake.fy, 128 + 3 * 41);
  assert.deepEqual(view.cards.map((card) => card.tone), ["yellow", "orange", "blue", "purple"]);
  assert.deepEqual(view.hints, [{ text: "\u201cKeep this page\u201d", tone: "mint" }, { text: "\u201cSwap the reminders for music\u201d", tone: "plain" }]);
  const kept = builtView(built({ kept: true }), picture, [], 0);
  assert.equal(kept.label, "Kept \u00b7 Tomorrow");
  assert.deepEqual(kept.hints.map((hint) => hint.text), ["\u201cShow me the tomorrow page\u201d", "\u201cSwap the reminders for music\u201d", "\u201cForget the tomorrow page\u201d"]);
});

test("the same page opened again later has its words on it, and never says it was made just now", async () => {
  const wall = await openWall({ details: { built: built({ cards: ["notes", "morning"] }) } });
  const words = () => wall.byId("bp-cards").querySelectorAll(".bp-card-main").map((/** @type {any} */ one) => one.textContent);
  await wall.see(() => wall.hub.open("built", "The page Jarvis made"));
  const first = words();
  assert.equal(first.length, 2);
  assert.ok(first.every((/** @type {string} */ one) => one !== ""), JSON.stringify(first));
  await wall.see(() => wall.hub.back());
  await wall.pass(60 * 60_000);
  await wall.see(() => wall.hub.open("built", "The page Jarvis made"));
  assert.deepEqual(words(), first);
  assert.doesNotMatch(wall.byId("built").textContent, /just now/);
});

test("in guest mode a private card is blanked, never filled", () => {
  const view = builtView(built({ cards: ["deals", "train"] }), picture, ["deals"], 0);
  assert.deepEqual([view.cards[0].main, view.cards[0].sub, view.cards[0].empty], ["Hidden while guests are here", "", true]);
  const told = builtView(built({ cards: ["train", "alerts"], hidden: ["alerts"] }), picture, [], 0);
  assert.equal(told.cards[1].main, "Hidden while guests are here");
  assert.ok(!builtView(built({ cards: ["deals", "train"] }), picture, ["music"], 0).hints.some((hint) => hint.text.includes("music")), "a private card isn't offered as a swap");
  assert.deepEqual(builtView(built({ kept: true }), { ...picture, mode: "guest" }, [], 0).hints.map((hint) => hint.text), ["\u201cSwap the reminders for music\u201d"], "keeping and forgetting aren't offered in guest mode, when Jarvis refuses them");
});

test("nothing made yet says how to make one, with no frame", () => {
  const view = builtView(built({ title: null, cards: [], shelf: ["backup", "alerts"] }), picture, [], 0);
  assert.equal(view.label, "");
  assert.deepEqual(view.cards, []);
  assert.deepEqual(view.hints, []);
  assert.match(view.empty, /get me ready for tomorrow/);
});

test("its words match the API's, so the hint is what opens and forgets it", () => {
  assert.equal(titleWords("Tomorrow"), "tomorrow");
  assert.equal(titleWords("The Weekend Page"), "weekend");
  assert.equal(titleWords("Trains & weather!"), "trains and weather");
  assert.equal(titleWords("Day 2"), "day");
});

test("every card has a name and a tone, the page asks for its details, and its kept pages have a group on the map of maps", () => {
  for (const id of builtCards) assert.ok(cardNames[id] !== undefined && cardTones[id] !== undefined, id);
  assert.ok(detailPages.includes("built"));
  const group = pageGroups.find((one) => one.name === "Pages Jarvis made");
  assert.deepEqual(group?.ids, ["built", "kepta", "keptb", "keptc", "keptd", "kepte", "keptf", "keptg", "kepth", "kepti", "keptj", "keptk", "keptl"]);
});

test("the built page is wired into the wall with its own class names, paused unless shown, and still with reduced motion", () => {
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(js, /stage\.classList\.toggle\("built-shown", shown\)/);
  assert.match(js, /"built-shown", (?:"[a-z-]+", )*"gh-shown", /);
  const section = /<section id="built"[\s\S]*?\n      <\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^bp-/, one);
  const madeIn = js.slice(js.indexOf("function showBuilt"), js.indexOf("function weatherIcon"));
  assert.ok(madeIn.length > 0);
  for (const name of madeIn.match(/(?:made|line)\("?[a-z]*"?,? ?`?"?[a-z- ]+/g) ?? []) for (const one of name.replace(/^(?:made|line)\(("[a-z]+", )?[`"]?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^bp-/, one);
  assert.doesNotMatch(madeIn, /innerHTML|srcdoc|https?:|setAttribute\("style"/);
  const before = css.slice(0, css.indexOf(".bp-page {"));
  assert.doesNotMatch(before, /\.bp-|built-shown/, "no bp- class was in wall.css before");
  const ours = css.slice(css.indexOf(".bp-page {"));
  for (const block of ours.split("}").filter((one) => /animation:\s*bp-/.test(one) && !/@media/.test(one))) assert.match(block, /animation-play-state: paused/, block);
  assert.match(ours, /\.stage\.built-shown \.bp-card,/);
  assert.match(ours, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(ours, /url\(|@import|font-face/);
  assert.equal((css.match(/\.built-shown\b/g) ?? []).length, (css.match(/\.stage\.built-shown\b/g) ?? []).length, "the stage word is used only on the stage");
});

test("the page's details are read every 3 seconds while it's open, so keep this page shows straight away", () => {
  assert.equal(detailEvery("built"), 3_000);
});

test("on the map of maps, twelve kept pages and the made page fit in one wide panel above the key", () => {
  const ids = ["train", "weather", "reminder", "music", "server", "health", "switches", "security", "code", "github", "memory", "backup", "alerts", "how", "brain", "timeline", "today", "pages", "phone", "network", "media", "deals"];
  const kept = ["kepta", "keptb", "keptc", "keptd", "kepte", "keptf", "keptg", "kepth", "kepti", "keptj", "keptk", "keptl"];
  const pages = [...ids, "built", ...kept].map((id) => ({ id, title: `Page ${id}`, say: `show me ${id}`, full: true, private: false }));
  const view = pageMapView({ kind: "pages", pages, guest: false, hidden: 0 });
  const made = view.panels.find((panel) => panel.name === "Pages Jarvis made");
  assert.equal(made?.wide, true);
  assert.equal(made?.x, 32);
  assert.equal(made?.tiles.length, 13);
  assert.ok((made?.y ?? 0) + (made?.height ?? 0) <= 645, `ends at ${(made?.y ?? 0) + (made?.height ?? 0)}, above the key`);
  assert.ok(view.panels.filter((panel) => panel !== made).every((panel) => !panel.wide), "every other panel is as before");
});

test("while Jarvis's words are up the page fades out above them, and keeps the shelf beside them", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const top = Number(/\n\.caption \{[^}]*top: (\d+)px;/.exec(css)?.[1]);
  const left = Number(/\n\.caption \{[^}]*left: (\d+)px;/.exec(css)?.[1]);
  const rule = /body\.captioned \.bp-page \{\n([^}]*)\}/.exec(css)?.[1] ?? "";
  for (const name of ["  -webkit-mask-image", "  mask-image"]) {
    const [, gone, kept] = new RegExp(`${name}: linear-gradient\\(#000 0 \\d+px, transparent (\\d+)px\\), linear-gradient\\(90deg, #000 0 (\\d+)px`).exec(rule) ?? [];
    assert.ok(Number(gone) <= top, `${name}: gone by ${gone}, where his words start at ${top}`);
    assert.ok(Number(kept) >= 272 && Number(kept) < left, `${name}: the shelf is kept as far as ${kept}`);
  }
});
