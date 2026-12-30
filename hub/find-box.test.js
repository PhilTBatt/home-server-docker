// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { findWords, hubFound, pagesFound, readAnswer, settingLink, whenSays, wordsOf } from "./find-box.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { openPage, replied } from "./page-rig.js";
import { pages } from "./sections.js";
import { findIn } from "./settings-view.js";

const all = /** @type {import("./sections.js").Flags} */ ({ ...featuresOf("all"), benchCamera: true });
const names = (/** @type {string} */ typed, on = all) => pagesFound(typed, on).map((one) => one.name);

test("typing a page's or a tab's name puts it first, whatever the case, and so does a view's", () => {
  for (const page of pages) assert.equal(names(page.name.toUpperCase())[0], page.name, page.id);
  for (const page of pages) for (const view of page.views) assert.ok(names(view.name).includes(view.name), `${page.id}/${view.id}`);
  assert.deepEqual(pagesFound("boards", all)[0], { name: "Boards", under: "In Travel", route: { page: "travel", view: "boards" }, link: null });
});

test("the start of a word is enough, every word has to be there, and everyday words find the page they're on", () => {
  assert.ok(names("dep").includes("Boards"));
  assert.ok(names("train").includes("Now"));
  assert.ok(names("undo").includes("Inbox"));
  assert.ok(names("backup").includes("Health"));
  assert.ok(names("scenes").includes("House"));
  for (const word of ["pico", "electronics", "wiring"]) assert.deepEqual(names(word), ["Circuit studio"], word);
  assert.deepEqual(pagesFound("carry on", all).map((one) => one.route), [{ page: "studios", view: null }]);
  assert.ok(!names("studio").includes("Make") && names("studio").includes("Studios"), "the studios are behind their own page");
  assert.deepEqual(pagesFound("nunchuk", all).map((one) => `${one.route.page}/${one.route.view}`).sort(), ["wall/trackpad", "workshop/make"]);
  assert.deepEqual(names("boards zebra"), []);
  assert.deepEqual(names("   "), []);
  assert.ok(names("e").length <= 6);
  assert.deepEqual(wordsOf("Where\u2019s  the-train?"), ["where's", "the", "train"]);
});

test("a page that's switched off or gone isn't found", () => {
  assert.deepEqual(names("bins", { ...all, bins: false }), []);
  assert.deepEqual(pagesFound("bins", all, new Set(["bins-card"])), []);
});

test("what the hub found says what it is and where it opens; a setting opens its own page and never says what it's set to; anything unknown or switched off here is left out", () => {
  const says = () => "Mon 08:00";
  assert.deepEqual(hubFound({ source: "reminders", id: "r1", title: "ring the dentist", when: "2026-12-21T08:00:00.000Z" }, all, says), { name: "Ring the dentist", under: "Reminder, Mon 08:00", route: { page: "lists", view: "reminders" }, link: null });
  assert.equal(hubFound({ source: "phrases", id: "p", title: "say the time", when: null }, all, says)?.under, "Something to say to Jarvis");
  assert.deepEqual(hubFound({ source: "settings", id: "PARTS_DEALS", title: "what things are worth", when: null }, all, says), { name: "What things are worth", under: "Switch", route: null, link: "switches.html#find=PARTS_DEALS" });
  assert.equal(hubFound({ source: "settings", id: "general:office-days", title: "Office days", when: null }, all, says)?.link, "settings.html#find=office-days");
  assert.equal(hubFound({ source: "constructor", id: "x", title: "x", when: null }, all, says), null);
  assert.equal(hubFound({ source: "deliveries", id: "x", title: "x", when: null }, { ...all, deliveries: false }, says), null);
  assert.equal(whenSays("2026-12-25", says), "Fri 25 Dec");
  assert.equal(whenSays("soon", says), "");
});

test("a link to one setting carries only its name, and anything else after find= is nothing", () => {
  for (const id of ["PARTS_DEALS", "office-days"]) assert.equal(findIn(new URL(settingLink(id), "http://hub.home/").hash), id);
  for (const bad of ["", "#find=", "#find=%", "#find=<b>", "#find=%3Cb%3E", `#find=${"A".repeat(41)}`, "#other=DEALS"]) assert.equal(findIn(bad), "", bad);
});

test("the hub's answer is taken only in its own shape", () => {
  const good = { query: "x", sources: { reminders: "ok", deliveries: "failed" }, results: [{ source: "reminders", id: "r", title: "x", when: null }], more: 2 };
  assert.deepEqual(readAnswer(good), { results: good.results, more: 2, failed: ["deliveries"] });
  for (const bad of [null, {}, { ...good, results: [{}] }, { ...good, results: [{ ...good.results[0], title: "" }] }, { ...good, more: "2" }, { ...good, sources: null }]) assert.equal(readAnswer(bad), null);
});

test("the line under the box says nothing found, what couldn't be looked in, that there's more, and that guest mode hides the rest", () => {
  const answer = { results: [], more: 0, failed: /** @type {string[]} */ ([]) };
  assert.equal(findWords({ typed: "", pages: 0, hub: "off" }), "");
  assert.equal(findWords({ typed: "x", pages: 0, hub: "waiting" }), "Looking...");
  assert.equal(findWords({ typed: "x", pages: 0, hub: answer }), "Nothing found.");
  assert.equal(findWords({ typed: "x", pages: 3, hub: { ...answer, more: 4, failed: ["deliveries"] } }), "And 4 more: add a word to narrow it. Couldn't look in deliveries.");
  assert.equal(findWords({ typed: "x", pages: 1, hub: "guest" }), "Reminders and the rest are hidden while the hub's in guest mode.");
  assert.equal(findWords({ typed: "x", pages: 1, hub: "failed", why: "Couldn't reach the API" }), "Couldn't search the rest: Couldn't reach the API.");
  assert.equal(findWords({ typed: "x", pages: 0, hub: "off" }), "No page called that.");
});

/**
 * @param {any} page
 * @param {string} words
 */
async function type(page, words) {
  const box = page.byId("find-words");
  box.value = words;
  box.dispatchEvent(pageEvent("input"));
  await page.pass(400);
}
const rows = (/** @type {any} */ page) => page.byId("find-list").querySelectorAll("button").map((/** @type {any} */ one) => one.textContent);
const found = { query: "bin", sources: { reminders: "ok", settings: "ok" }, results: [{ source: "reminders", id: "r1", title: "bins out", when: null }, { source: "settings", id: "BINS", title: "which bins to put out", when: null }], more: 0 };

test("the box is on Home; typing shows pages at once and the hub's things after a moment, and going opens the first", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/search": found } });
  await page.click("open-find");
  assert.equal(page.byId("find-sheet").open, true);
  const box = page.byId("find-words");
  box.value = "bins";
  box.dispatchEvent(pageEvent("input"));
  assert.deepEqual([rows(page)[0], page.asked("/api/search")], ["BinsWhich bins, and when", 0], "no waiting for the hub");
  await page.pass(400);
  assert.deepEqual(rows(page).slice(-2), ["Bins outReminder", "Which bins to put outSwitch"]);
  assert.equal(page.asked("/api/search"), 1);
  page.byId("find-form").dispatchEvent(pageEvent("submit"));
  await page.pass(50);
  assert.deepEqual([page.byId("find-sheet").open, page.view.location.hash, page.shown("bins-card")], [false, "#bins", true]);
  await page.back();
  assert.equal(page.shown("page-home"), true, "and back is Home, not the box");
});

test("the box is the first thing in the Menu too, from any page, and Back from it is the Menu again", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/search": found } });
  await page.click("tab-button-travel");
  await page.click("bar-menu");
  assert.deepEqual(page.byId("menu-sheet").children.map((/** @type {any} */ one) => one.id).slice(1, 3), ["menu-find", "menu-places"]);
  await page.click("menu-find");
  assert.equal(page.byId("find-sheet").open, true);
  await page.back();
  assert.deepEqual([page.byId("find-sheet").open, page.byId("menu-sheet").open], [false, true]);
  await page.click("menu-find");
  await type(page, "weather");
  page.byId("find-form").dispatchEvent(pageEvent("submit"));
  await page.pass(50);
  assert.deepEqual([page.byId("find-sheet").open, page.byId("menu-sheet").open, page.view.location.hash], [false, false, "#weather"]);
});

test("a page inside a tab opens on that view, one letter never asks the hub, and an answer to older words is dropped", async () => {
  /** @type {(() => void)[]} */
  const waiting = [];
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/search": () => new Promise((done) => waiting.push(() => done(found))) } });
  await page.click("open-find");
  await type(page, "b");
  assert.equal(page.asked("/api/search"), 0);
  await type(page, "bin");
  await type(page, "downloads");
  waiting[0]();
  await page.settle();
  assert.ok(!rows(page).some((/** @type {string} */ one) => one.includes("Reminder")), "the older answer isn't shown");
  await page.click(page.byId("find-list").querySelector("button"));
  await page.pass(50);
  assert.deepEqual([page.view.location.hash, page.shown("downloads-card")], ["#media/downloads", true]);
});

test("in guest mode only pages are found, and with SEARCH off the hub isn't asked at all", async () => {
  const guest = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/search": () => replied(403, { error: "guest" }) } });
  await guest.click("open-find");
  await type(guest, "weather");
  assert.match(guest.text("find-status"), /hidden while the hub's in guest mode/);
  const off = await openPage({ features: { ...featuresOf("all"), search: false }, replies: pageReplies() });
  await off.click("open-find");
  await type(off, "weather");
  assert.deepEqual([off.asked("/api/search"), rows(off)[0]], [0, "WeatherWhere you are"]);
});
