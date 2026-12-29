// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { binsCardLines, binsNow, isBinsView, whenText } from "./bins-card.js";
import { wiringProblems } from "./card-wiring.js";
import { pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

/** @type {import("./bins-card.js").BinsView} */
const fromTheApi = { at: "2026-12-07T12:00:00.000Z", updated: "2026-12-07T12:00:00.000Z", stale: false, next: [{ date: "2026-12-08", weekday: "Tue", inDays: 1, bins: ["black bin", "green bin"] }, { date: "2026-12-15", weekday: "Tue", inDays: 8, bins: ["brown bin", "food bin"] }, { date: "2026-12-22", weekday: "Tue", inDays: 15, bins: ["black bin"] }], tomorrow: ["black bin", "green bin"], note: null, credit: "Bin days: Leeds City Council's household waste collections, Open Government Licence v3.0", tried: null, failed: null };

test("the API's own view, as api/src/modules/bins/collections.test.ts builds it, is accepted, and the guest view too; anything else is refused", () => {
  assert.ok(isBinsView(fromTheApi));
  assert.ok(isBinsView({ at: "t", guest: true, next: [], tomorrow: null, note: null, credit: "c" }));
  for (const odd of [null, [], {}, { ...fromTheApi, next: [{ date: "8/12/26", weekday: "Tue", inDays: 1, bins: [] }] }, { ...fromTheApi, tomorrow: "black" }, { ...fromTheApi, stale: "no" }, { ...fromTheApi, note: 5 }, { ...fromTheApi, credit: undefined }]) assert.equal(isBinsView(odd), false, JSON.stringify(odd));
});

test("the card says what goes out tonight, lists each coming day with today and tomorrow named, and says when the council's files were read", () => {
  const lines = binsCardLines(fromTheApi);
  assert.equal(lines.tonight, "Tonight: Black bin and Green bin out for tomorrow.");
  assert.deepEqual(lines.days, ["Tomorrow (Tue 8 Dec) \u00b7 Black bin and Green bin", "Tue 15 Dec \u00b7 Brown bin and Food bin", "Tue 22 Dec \u00b7 Black bin"]);
  assert.equal(lines.status, "From the council's files, read on 7 Dec.");
  assert.equal(whenText({ date: "2026-12-07", weekday: "Mon", inDays: 0, bins: [] }), "Today (Mon 7 Dec)");
  assert.equal(binsCardLines({ ...fromTheApi, tomorrow: null }).tonight, "");
});

test("the Christmas note, a stale file and a failed download are all said; guest mode says only that it's hidden", () => {
  const worried = binsCardLines({ ...fromTheApi, stale: true, note: "Christmas: check leeds.gov.uk.", failed: "Leeds City Council replied 503" });
  assert.equal(worried.note, "Christmas: check leeds.gov.uk.");
  assert.equal(worried.status, "The council's files were last read on 7 Dec, over two weeks ago. The last download failed: Leeds City Council replied 503.");
  assert.deepEqual(binsCardLines({ at: "t", guest: true, next: [], tomorrow: null, note: null, credit: "c" }), { tonight: "", days: [], note: "", status: "Hidden in guest mode.", credit: "c" });
});

test("the phone page has the card, hidden until the hub says bins are on, and the app shows and loads it behind features.bins", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["bins-card", "bins-tonight", "bins-list", "bins-note", "bins-status", "bins-credit"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /<section id="bins-card" class="card" aria-labelledby="bins-heading" hidden>/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(app.includes("showBins(features.bins === true);"));
  assert.deepEqual(wiringProblems("bins-card", "bins", "loadBins"), []);
});

test("bin days that couldn't be got say so once", async () => {
  for (const [error, says] of [["Couldn't get the bin days: The bin days haven't been downloaded yet", "Couldn't get the bin days: The bin days haven't been downloaded yet."], ["starting", "Couldn't load the bin days: starting."]]) {
    const page = await openPage({ features: { bins: true }, replies: { ...pageReplies(), "/api/bins": () => replied(502, { error }) } });
    await page.open("bins");
    assert.equal(page.text("bins-status"), says);
  }
});

test("a saved copy of the bin days is worked out again for today: yesterday's bins go, and tonight is about tomorrow", () => {
  const same = binsNow(fromTheApi, Date.parse("2026-12-07T21:00:00.000Z"));
  assert.deepEqual(same, fromTheApi);
  const next = binsCardLines(binsNow(fromTheApi, Date.parse("2026-12-08T09:00:00.000Z")));
  assert.deepEqual([next.tonight, next.days[0]], ["", "Today (Tue 8 Dec) \u00b7 Black bin and Green bin"]);
  const later = binsCardLines(binsNow(fromTheApi, Date.parse("2026-12-14T09:00:00.000Z")));
  assert.deepEqual([later.tonight, later.days.length, later.days[0]], ["Tonight: Brown bin and Food bin out for tomorrow.", 2, "Tomorrow (Tue 15 Dec) \u00b7 Brown bin and Food bin"]);
});
