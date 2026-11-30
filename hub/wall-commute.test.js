// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { commuteShown, isCommutePage, journeyRow, minutesText } from "./wall-commute.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

const fromTheApi = JSON.parse("{\"kind\":\"commute\",\"at\":\"2026-12-17T20:00:00.000Z\",\"month\":\"2026-12\",\"lateFrom\":5,\"stats\":{\"month\":\"2026-12\",\"journeys\":10,\"known\":9,\"trains\":18,\"late\":3,\"cancelled\":1,\"lost\":35,\"changes\":{\"made\":8,\"missed\":1},\"reliable\":{\"way\":\"morning\",\"train\":\"07:14\",\"days\":9,\"onTime\":9,\"averageLate\":0}},\"months\":[{\"month\":\"2026-07\",\"journeys\":0,\"late\":0,\"lost\":0},{\"month\":\"2026-08\",\"journeys\":0,\"late\":0,\"lost\":0},{\"month\":\"2026-09\",\"journeys\":0,\"late\":0,\"lost\":0},{\"month\":\"2026-10\",\"journeys\":2,\"late\":1,\"lost\":15},{\"month\":\"2026-11\",\"journeys\":3,\"late\":2,\"lost\":39},{\"month\":\"2026-12\",\"journeys\":10,\"late\":3,\"lost\":35}],\"journeys\":[{\"day\":\"2026-12-17\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:14\",\"by\":\"usual\",\"late\":4,\"cancelled\":false,\"change\":{\"planned\":\"07:46\",\"caught\":\"07:46\",\"made\":true,\"late\":0},\"lost\":4,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-16\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:14\",\"by\":\"usual\",\"late\":0,\"cancelled\":false,\"change\":{\"planned\":\"07:46\",\"caught\":\"07:46\",\"made\":true,\"late\":0},\"lost\":0,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-15\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:14\",\"by\":\"usual\",\"late\":9,\"cancelled\":false,\"change\":{\"planned\":\"07:46\",\"caught\":\"07:46\",\"made\":true,\"late\":0},\"lost\":9,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-10\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:14\",\"by\":\"usual\",\"late\":0,\"cancelled\":false,\"change\":{\"planned\":\"07:46\",\"caught\":\"07:46\",\"made\":true,\"late\":0},\"lost\":0,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-09\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:44\",\"by\":\"tap\",\"late\":1,\"cancelled\":false,\"change\":{\"planned\":\"07:46\",\"caught\":\"07:46\",\"made\":true,\"late\":0},\"lost\":1,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-08\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":null,\"by\":null,\"late\":null,\"cancelled\":false,\"change\":{\"planned\":null,\"caught\":null,\"made\":null,\"late\":null},\"lost\":null,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-03\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:14\",\"by\":\"usual\",\"late\":0,\"cancelled\":false,\"change\":{\"planned\":\"07:46\",\"caught\":\"07:46\",\"made\":true,\"late\":0},\"lost\":0,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-02\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:44\",\"by\":\"usual\",\"late\":5,\"cancelled\":true,\"change\":{\"planned\":\"08:16\",\"caught\":\"08:16\",\"made\":true,\"late\":1},\"lost\":6,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-01\",\"way\":\"evening\",\"planned\":null,\"taken\":\"17:20\",\"by\":\"tap\",\"late\":3,\"cancelled\":false,\"change\":{\"planned\":\"17:50\",\"caught\":\"17:50\",\"made\":true,\"late\":1},\"lost\":3,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]},{\"day\":\"2026-12-01\",\"way\":\"morning\",\"planned\":\"07:14\",\"taken\":\"07:14\",\"by\":\"usual\",\"late\":7,\"cancelled\":false,\"change\":{\"planned\":\"07:46\",\"caught\":\"07:58\",\"made\":false,\"late\":2},\"lost\":12,\"tram\":null,\"trains\":[{\"due\":\"07:14\",\"late\":0,\"cancelled\":false},{\"due\":\"07:44\",\"late\":2,\"cancelled\":false},{\"due\":\"08:14\",\"late\":0,\"cancelled\":false}]}],\"today\":[],\"kept\":{\"journeys\":15,\"from\":\"2026-10-06\"},\"trams\":\"not counted\"}");

test("the API's commute page is accepted as it comes, and anything off-shape is refused", () => {
  assert.ok(isCommutePage(fromTheApi));
  const { kind, ...forTheApp } = fromTheApi;
  assert.ok(isCommutePage({ kind: "commute", ...forTheApp }), "the app adds the kind to GET /commute's reply");
  const first = fromTheApi.journeys[0];
  for (const bad of [null, [], { ...fromTheApi, kind: "x" }, { ...fromTheApi, lateFrom: 3 }, { ...fromTheApi, trams: "counted" }, { ...fromTheApi, stats: { ...fromTheApi.stats, late: -1 } }, { ...fromTheApi, journeys: [{ ...first, tram: { leaves: "08:00" } }] }, { ...fromTheApi, journeys: [{ ...first, taken: "Example Town" }] }, { ...fromTheApi, journeys: [{ ...first, way: "noon" }] }, { ...fromTheApi, months: "none" }, { ...fromTheApi, kept: null }]) assert.equal(isCommutePage(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("minutes read as minutes, then hours and minutes", () => {
  assert.deepEqual([0, 35, 60, 75].map(minutesText), ["0 min", "35 min", "1 h", "1 h 15"]);
});

test("the page shows trains late, minutes lost, changes missed, cancellations, the most reliable train, the month's journeys and six months of minutes lost", () => {
  const view = commuteShown(fromTheApi);
  assert.deepEqual([view.month, view.late, view.lateOf, view.lost, view.changes, view.changesOf, view.cancelled], ["December 2026", "3", "of 18 trains taken were late", "35 min", "1", "of 9 changes missed", "1 usual train cancelled"]);
  assert.equal(view.reliable, "Most reliable: the 07:14 in the morning, on time 9 of 9 days.");
  assert.equal(view.rows.length, 8);
  assert.equal(view.more, "and 2 more journeys this month");
  assert.deepEqual([view.bars.length, view.bars[0].label, view.bars[0].lost], [6, "Jul", ""]);
  assert.deepEqual(view.bars.at(-1), { label: "Dec", lost: "35 min", pct: 90, now: true });
  assert.equal(view.note, "Late means 5 minutes or more. Trams aren't counted. 1 journey with the train not known.");
  assert.equal(commuteShown({ ...fromTheApi, journeys: [] }).empty, true);
  assert.equal(commuteShown({ ...fromTheApi, stats: { ...fromTheApi.stats, changes: null, reliable: null } }).changes, "", "no change on the journey, no changes figure");
});

test("each journey row says the day, the way, the train taken against the usual, how late, the change and the minutes lost, in words that never name a station", () => {
  const base = fromTheApi.journeys.find((/** @type {{ day: string, way: string }} */ one) => one.day === "2026-12-01" && one.way === "morning");
  assert.deepEqual(journeyRow(base, 5), { day: "Tue 1", way: "Morning", trains: "the 07:14", late: "7 min late", tone: "late", change: "change missed, took the 07:58", lost: "12 min lost" });
  assert.deepEqual(journeyRow({ ...base, taken: "07:44", cancelled: true, late: 0, change: null, lost: 0 }, 5), { day: "Tue 1", way: "Morning", trains: "the 07:44, not the 07:14, usual cancelled", late: "on time", tone: "cancelled", change: "", lost: "" });
  assert.equal(journeyRow({ ...base, taken: null, by: null, late: null, lost: null, change: null }, 5).tone, "unknown");
  assert.equal(journeyRow({ ...base, late: 4, change: null }, 5).tone, "ok", "4 minutes isn't late");
});

test("the page is in the map of maps, has details, its parts are on the wall with new cm- classes, and the app has its card", () => {
  assert.ok(pageGroups.some((group) => group.ids.includes("commute")));
  assert.ok(detailPages.includes("commute"));
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const section = html.slice(html.indexOf('<section id="commute"'), html.indexOf("</section>", html.indexOf('id="cm-left"')));
  for (const id of ["cm-by", "cm-month", "cm-late", "cm-late-of", "cm-lost", "cm-changes", "cm-changes-of", "cm-change-stat", "cm-cancelled", "cm-rows", "cm-bars", "cm-reliable", "cm-note", "cm-left"]) assert.ok(section.includes(`id="${id}"`), id);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^cm-/, one);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const first = css.indexOf(".cm-page {");
  assert.ok(first > 0 && css.indexOf(".cm-page {", first + 1) === -1);
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"cm-shown"/);
  assert.match(js, /stage\.classList\.toggle\("cm-shown", on\)/);
  const app = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["commute-card", "commute-late", "commute-summary", "commute-list", "commute-note"]) assert.ok(app.includes(`id="${id}"`), id);
});
