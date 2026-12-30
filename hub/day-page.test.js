// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";
import { todayFirst } from "./today.js";

test("Your day has a view for each of its cards that's on, and with only the events on it's the timeline with no control", async () => {
  for (const [features, names, card] of /** @type {[Record<string, boolean>, string[], string][]} */ ([
    [{ events: true }, [], "today-card"],
    [{ playTime: true }, [], "playtime-card"],
    [{ dayMap: true, events: true }, ["Map", "Timeline"], "daymap-card"],
    [{ dayMap: true, events: true, playTime: true, wrapped: true }, ["Map", "Timeline", "Play time", "Year"], "daymap-card"],
  ])) {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open(names.length === 0 ? "day" : "day/map");
    assert.deepEqual(page.shown("segments-day") ? page.byId("segments-day").children.map((/** @type {any} */ one) => one.textContent) : [], names);
    assert.equal(page.shown(card), true);
  }
});

test("the day map's Today and Yesterday are a dropdown that asks for that day, and a refresh keeps the one he chose", async () => {
  const page = await openPage({ features: { dayMap: true }, replies: pageReplies() });
  await page.open("day");
  assert.equal(page.text("daymap-day"), "Today");
  await page.click("daymap-day");
  const options = page.byId("pick-options").children;
  assert.deepEqual(options.map((/** @type {any} */ one) => one.textContent), ["Today", "Yesterday"]);
  await page.click(options[1]);
  assert.equal(page.text("daymap-day"), "Yesterday");
  page.forget();
  await page.pass(10 * 60_000, 30_000);
  const days = page.asks.filter((one) => one.path.startsWith("/api/daymap")).map((one) => one.path);
  assert.ok(days.length > 0);
  assert.ok(days.every((path) => path === "/api/daymap?day=yesterday"), days.join(" "));
});

test("a day map that can't be read is only its reason, with nothing dead to press, and yesterday's name never sits over today's map", async () => {
  const good = pageReplies()["/api/daymap"];
  const bare = (/** @type {any} */ page) => [page.byId("daymap-card").classList.contains("daymap-guest"), page.text("daymap-stats"), page.byId("daymap-stops").children.length];
  for (const [reply, says] of /** @type {[unknown, string][]} */ ([[() => replied(500, { error: "no" }), "Couldn't read the day map."], [offline, "Couldn't reach the API."]])) {
    const page = await openPage({ features: { dayMap: true }, replies: { ...pageReplies(), "/api/daymap": reply } });
    await page.open("day");
    assert.deepEqual(bare(page), [true, says, 0]);
    page.replies["/api/daymap"] = good;
    await page.pass(61_000, 10_000);
    assert.equal(page.byId("daymap-card").classList.contains("daymap-guest"), false);
    page.replies["/api/daymap"] = offline;
    await page.pass(61_000, 10_000);
    assert.match(page.text("daymap-stats"), /^Couldn't reach the API\. Monday 14 Dec/, "what it last had is still there, and it says so");
    await page.click("daymap-day");
    await page.click(page.byId("pick-options").children[1]);
    assert.deepEqual([page.text("daymap-day"), ...bare(page)], ["Yesterday", true, "Couldn't reach the API.", 0]);
  }
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const slow = await openPage({ features: { dayMap: true, wrapped: true }, replies: { ...pageReplies(), "/api/daymap": () => new Promise((done) => waiting.push(done)), "/api/wrapped": silent } });
  await slow.open("day/map");
  assert.deepEqual([slow.shown("daymap-card"), ...bare(slow)], [true, true, "Loading...", 0], "a slow hub isn't an empty page");
  await slow.click("daymap-day");
  await slow.click(slow.byId("pick-options").children[1]);
  waiting[0](good);
  await slow.settle();
  assert.deepEqual(bare(slow), [true, "Loading...", 0], "today's, landing late, isn't shown as yesterday's");
  await slow.open("day/year");
  assert.deepEqual([slow.shown("wrapped-card"), slow.text("wrapped-note")], [true, "Loading..."]);
});

test("play time says how many more games there were than it has room for", async () => {
  const played = pageReplies()["/api/playtime"];
  const page = await openPage({ features: { playTime: true }, replies: { ...pageReplies(), "/api/playtime": { ...played, week: { ...played.week, games: Array.from({ length: 11 }, (_, at) => ({ ...played.week.games[0], id: String(at), name: `Game ${at}` })) } } } });
  await page.open("day");
  assert.match(page.text("playtime-list"), /Game 7.*and 3 more$/);
});

test("the timeline shows the last few and See all, says how many there have been, and leaves nothing old when it can't ask", async () => {
  const events = Array.from({ length: 9 }, (_, at) => ({ at: `2026-12-14T0${Math.min(at, 7)}:0${at}:00.000Z`, title: `Thing ${at}`, kind: "mode.switched", seq: at }));
  const page = await openPage({ features: { events: true }, replies: { ...pageReplies(), "/api/events/today": { events, more: 4 } } });
  await page.open("day");
  const rows = () => page.byId("today-list").children;
  assert.deepEqual([rows().length, page.text("today-all"), page.text("today-status")], [todayFirst, "See all 9", "13 things so far today, the last 9 here."]);
  assert.equal(rows()[0].textContent, "07:08Thing 8");
  await page.click("today-all");
  assert.equal(rows().length, 9);
  page.replies["/api/events/today"] = offline;
  await page.pass(31_000);
  assert.deepEqual([rows().length, page.shown("today-all"), page.text("today-status")], [0, false, "Couldn't reach the API."]);
});

test("Football and Party mode are gone from the app: with both on at the hub, no page asks for them", async () => {
  const page = await openPage({ features: { ...featuresOf("most"), football: true, party: true }, replies: pageReplies() });
  await page.tour(() => {});
  assert.deepEqual(page.asks.filter((one) => /football|party/.test(one.path)), []);
});

test("the year in numbers stays on the page while it's read again, and a day's map that's lost after you've picked the other day says nothing about it", async () => {
  const page = await openPage({ features: { dayMap: true, wrapped: true }, replies: pageReplies() });
  await page.open("day/year");
  const note = page.text("wrapped-note");
  page.replies["/api/wrapped"] = silent;
  await page.click("tab-button-home");
  await page.pass(70 * 60_000, 60_000);
  await page.open("day/year");
  assert.deepEqual([page.text("wrapped-note"), page.byId("wrapped-tiles").children.length > 0], [note, true]);
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const map = await openPage({ features: { dayMap: true }, replies: { ...pageReplies(), "/api/daymap": () => new Promise((done) => waiting.push(done)) } });
  await map.open("day");
  await map.click("daymap-day");
  await map.click(map.byId("pick-options").children[1]);
  assert.equal(waiting.length, 2);
  waiting[0](offline);
  await map.settle();
  assert.equal(map.text("daymap-stats"), "Loading...");
});

test("the year with nothing to add up yet, or with a source that can't be read, is a card that says so in each tile", async () => {
  const year = pageReplies()["/api/wrapped"];
  const off = { state: "off" };
  const page = await openPage({ features: { wrapped: true }, replies: { ...pageReplies(), "/api/wrapped": { ...year, play: off, places: { state: "failed" }, commits: off } } });
  await page.open("day");
  assert.equal(page.shown("wrapped-card"), true);
  const tiles = page.byId("wrapped-tiles").children.map((/** @type {any} */ one) => one.textContent);
  assert.equal(tiles.length, 4);
  assert.equal(tiles.filter((/** @type {string} */ one) => /^-.*: switched off$/.test(one)).length, 2, tiles.join(" | "));
  assert.equal(tiles.filter((/** @type {string} */ one) => /^-.*: couldn't be read just now$/.test(one)).length, 2, tiles.join(" | "));
  assert.equal(page.byId("wrapped-tops").children.length, 0);
  const broken = await openPage({ features: { wrapped: true }, replies: { ...pageReplies(), "/api/wrapped": () => replied(500, { error: "no" }) } });
  await broken.open("day");
  assert.equal(broken.text("wrapped-note"), "Couldn't load this card.");
});
