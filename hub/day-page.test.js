// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage } from "./page-rig.js";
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
