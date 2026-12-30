// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { cardEveryMs, cardNames, dayMapAddress, playingWord } from "./daymap-card.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

test("the phone's day map asks GET /daymap for today or yesterday, at most once a minute, and lights the speed that's playing", () => {
  assert.equal(dayMapAddress("today"), "/api/daymap?day=today");
  assert.equal(dayMapAddress("yesterday"), "/api/daymap?day=yesterday");
  assert.equal(cardEveryMs, 60_000);
  assert.equal(playingWord(null), "");
  assert.equal(playingWord({ t: 0, speed: 8, playing: true, at: 0 }), "8");
  assert.equal(playingWord({ t: 0, speed: 1, playing: false, at: 0 }), "");
});

test("the card's controls are 44px targets, the card starts hidden, and its classes are its own", () => {
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const card = /<section id="daymap-card"[^]*?<\/section>/.exec(index)?.[0] ?? "";
  assert.match(card, /^<section id="daymap-card" class="card" aria-labelledby="daymap-heading" hidden>/);
  for (const play of ["rewind", "1", "8", "60"]) assert.match(card, new RegExp(`data-play="${play}"`));
  assert.doesNotMatch(card, /style=/);
  assert.match(style, /\.daymap-play \{[^}]*min-height: 44px;/);
  assert.match(style, /\.daymap-scrub \{[^}]*min-height: 44px;/);
  const classes = [...card.matchAll(/class="([^"]+)"/g)].flatMap((match) => match[1].split(" ")).filter((name) => name !== "card" && name !== "card-label" && name !== "small" && name !== "pick" && name !== "unseen" && name !== "round");
  for (const name of classes) assert.match(name, /^daymap-/, name);
});

test("the map's speeds and their small print stay behind one button, and it says whether they're showing", async () => {
  const page = await openPage({ features: { dayMap: true }, replies: pageReplies() });
  await page.open("day");
  assert.deepEqual([page.shown("daymap-speeds"), page.byId("daymap-replay").getAttribute("aria-expanded")], [false, "false"]);
  await page.click("daymap-replay");
  assert.deepEqual([page.shown("daymap-speeds"), page.byId("daymap-replay").getAttribute("aria-expanded")], [true, "true"]);
  await page.click(page.page.querySelector('[data-play="8"]'));
  await page.pass(61_000, 1_000);
  assert.equal(page.shown("daymap-speeds"), true, "a refresh leaves them as he left them");
  await page.click("daymap-replay");
  assert.equal(page.shown("daymap-speeds"), false);
});

test("a name already written close by is left out on the phone's map, and one far off or with another name isn't", () => {
  const stop = (/** @type {string} */ name, /** @type {number | null} */ x, /** @type {number | null} */ y) => ({ name, home: name === "Home", from: 0, to: null, x, y });
  assert.deepEqual(cardNames([stop("Home", 290, 480), stop("Office", 730, 50), stop("Home", 270, 505)]), ["above", "below", null]);
  assert.deepEqual(cardNames([stop("Home", 290, 480), stop("Shop", 270, 505)]), ["above", "below"]);
  assert.deepEqual(cardNames([stop("Shop", 200, 400), stop("Shop", 800, 400), stop("Shop", null, null)]), ["above", "above", null]);
});

test("the phone's map draws a house for each time at home but writes Home once", async () => {
  const good = pageReplies()["/api/daymap"];
  const home = { name: "Home", home: true, from: 0, to: 60, x: 290, y: 480 };
  const page = await openPage({ features: { dayMap: true }, replies: { ...pageReplies(), "/api/daymap": { ...good, stops: [home, { ...home, from: 120, to: null, x: 270, y: 500 }] } } });
  await page.open("day");
  assert.deepEqual(page.byId("daymap-stops").children.map((/** @type {any} */ one) => one.children.length), [2, 1]);
});
