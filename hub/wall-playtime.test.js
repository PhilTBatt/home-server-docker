// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { hoursText, isPlayTimePage, playTimeShown } from "./wall-playtime.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

const fromTheApi = JSON.parse('{"kind":"playtime","at":"2026-12-02T20:00:00.000Z","week":{"start":"2026-11-30","minutes":190,"games":[{"platform":"xbox","id":"1111111111","name":"Test Racer","minutes":105,"lastWeek":0},{"platform":"steam","id":"440","name":"Test Fortress","minutes":60,"lastWeek":90},{"platform":"steam","id":"620","name":"Puzzle Portals","minutes":25,"lastWeek":0},{"platform":"xbox","id":"2222222222","name":"Test Quest","minutes":0,"lastWeek":40}]},"lastWeek":{"start":"2026-11-23","minutes":130},"weeks":[{"start":"2026-10-12","minutes":0},{"start":"2026-10-19","minutes":0},{"start":"2026-10-26","minutes":0},{"start":"2026-11-02","minutes":145},{"start":"2026-11-09","minutes":0},{"start":"2026-11-16","minutes":180},{"start":"2026-11-23","minutes":130},{"start":"2026-11-30","minutes":190}],"playing":{"platform":"xbox","name":"Test Racer","since":"2026-12-02T18:00:00.000Z"},"check":[{"id":"440","name":"Test Fortress","ours":150,"steam":155},{"id":"620","name":"Puzzle Portals","ours":25,"steam":25}],"kept":{"sessions":7,"from":"2026-11-03T21:00:00.000Z"}}');

test("the API's play time page is accepted as it comes, and anything off-shape is refused", () => {
  assert.ok(isPlayTimePage(fromTheApi));
  const { kind, ...forTheApp } = fromTheApi;
  assert.ok(isPlayTimePage({ kind: "playtime", ...forTheApp }), "the app adds the kind to GET /playtime's reply");
  for (const bad of [null, [], { ...fromTheApi, kind: "x" }, { ...fromTheApi, weeks: fromTheApi.weeks.slice(1) }, { ...fromTheApi, week: { ...fromTheApi.week, minutes: -1 } }, { ...fromTheApi, week: { ...fromTheApi.week, games: [{ ...fromTheApi.week.games[0], platform: "psn" }] } }, { ...fromTheApi, playing: { name: "x" } }, { ...fromTheApi, at: "today" }, { ...fromTheApi, kept: null }]) assert.equal(isPlayTimePage(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("hours read as minutes, then hours and minutes", () => {
  assert.deepEqual([0, 25, 60, 105, 190, 600].map(hoursText), ["0 min", "25 min", "1 h", "1 h 45", "3 h 10", "10 h"]);
});

test("the page shows this week's total, last week's, a bar per game with last week faint behind it, eight weeks, what's playing and Steam's check", () => {
  const view = playTimeShown(fromTheApi);
  assert.equal(view.total, "3 h 10");
  assert.equal(view.lastTotal, "last week 2 h 10");
  assert.deepEqual(view.rows[0], { name: "Test Racer", platform: "Xbox", tone: "xbox", now: "1 h 45", last: "", nowPct: 100, lastPct: 0 });
  assert.deepEqual(view.rows[1], { name: "Test Fortress", platform: "Steam", tone: "steam", now: "1 h", last: "last week 1 h 30", nowPct: 57, lastPct: 86 });
  assert.equal(view.rows[3].now, "none yet");
  assert.equal(view.bars.length, 8);
  assert.deepEqual(view.bars[7], { label: "30 Nov", minutes: "3 h 10", pct: 100, now: true });
  assert.equal(view.bars[0].minutes, "");
  assert.match(view.playing, /^Playing Test Racer now, since \d\d:\d\d$/);
  assert.equal(view.check, "Steam's own two-week minutes agree.");
  assert.equal(playTimeShown({ ...fromTheApi, check: [{ id: "440", name: "Test Fortress", ours: 60, steam: 155 }] }).check, "Steam counts 2 h 35 of Test Fortress in two weeks; the hub saw 1 h.");
  assert.equal(playTimeShown({ ...fromTheApi, week: { ...fromTheApi.week, games: [] } }).empty, true);
});

test("the page is in the map of maps, has details, its parts are on the wall with new pt- classes, and the app has its card", () => {
  assert.ok(pageGroups.some((group) => group.ids.includes("playtime")));
  assert.ok(detailPages.includes("playtime"));
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  for (const id of ["playtime", "pt-by", "pt-total", "pt-last-total", "pt-playing", "pt-rows", "pt-bars", "pt-note", "pt-left"]) assert.ok(html.includes(`id="${id}"`), id);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const first = css.indexOf(".pt-page {");
  assert.ok(first > 0 && css.indexOf(".pt-page {", first + 1) === -1);
  const app = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["playtime-card", "playtime-total", "playtime-last", "playtime-list", "playtime-note"]) assert.ok(app.includes(`id="${id}"`), id);
});
