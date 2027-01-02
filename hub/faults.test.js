// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { errorsForMs, errorsMost, faultLine, faultsSub, isFaultList, keepPageErrors } from "./faults.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { guestCards } from "./sections.js";

const list = /** @type {import("./faults.js").FaultList} */ (pageReplies()["/api/faults"]);
const [first, second] = list.faults;
const hostile = '<img src=x onerror="alert(1)">';
const saved = () => replied(201, { id: "0a1b2c3f", at: new Date().toISOString() });

/** @param {Record<string, any>} [more] @param {string} [hash] @param {Record<string, boolean>} [features] */
const healthPage = (more = {}, hash = "#health", features = { faultReports: true, talk: true }) => openPage({ hash, features, replies: { ...pageReplies(), "POST /api/faults": saved, ...more } });
/** @param {any} page */
const sent = (page) => page.asks.filter((/** @type {any} */ one) => one.path === "/api/faults" && one.method === "POST").map((/** @type {any} */ one) => one.body);
/** @param {any} page */
async function submit(page, words = "") {
  page.byId("faults-words").value = words;
  page.byId("faults-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
}

test("the hub's list is taken as it is, anything odd is refused whole, and each line says what was wrong and when", () => {
  assert.ok(isFaultList(list));
  assert.ok(isFaultList({ ...list, faults: [], guest: true }));
  for (const bad of [null, {}, { ...list, faults: {} }, { ...list, guest: "yes" }, { ...list, faults: [{ ...first, id: "../x" }] }, { ...list, faults: [{ ...first, at: "then" }] }, { ...list, faults: [{ ...first, from: "wall" }] }, { ...list, faults: [{ ...first, words: 4 }] }]) assert.equal(isFaultList(bad), false, JSON.stringify(bad)?.slice(0, 90));
  const now = Date.parse("2027-01-01T12:00:00Z");
  assert.deepEqual(faultLine({ ...first, at: "2027-01-01T11:00:00Z" }, now), { what: "the map's stuck", note: "11:00, from this app, with a picture of the wall" });
  assert.deepEqual(faultLine({ ...second, at: "2027-01-01T11:00:00Z" }, now), { what: "Something was wrong", note: "11:00, said in the room" });
  assert.deepEqual([list, { ...list, faults: [] }, { ...list, faults: [], guest: true }].map(faultsSub), ["2 saved for Claude", "Save what was going on, for Claude", "Hidden in guest mode"]);
});

test("the card is on Health, hidden in guest mode, and it and the popup's button are only there while the switch is on", async () => {
  assert.deepEqual(wiringProblems("faults-card", "faultReports", "faults.load"), []);
  assert.ok(guestCards.includes("faults-card"));
  const on = await healthPage();
  assert.deepEqual([on.byId("faults-card").hidden, on.byId("talk-wrong").hidden, on.text("faults-sub")], [false, false, "2 saved for Claude"]);
  const off = await healthPage({}, "#health", { faultReports: false, talk: true });
  assert.deepEqual([off.byId("faults-card").hidden, off.byId("talk-wrong").hidden, off.asked("/api/faults")], [true, true, 0]);
});

test("Save on Health sends his words with the page he was on before, empties the box and reads the list again", async () => {
  const page = await healthPage({}, "#travel");
  page.view.location.hash = "#health";
  await page.settle();
  const reads = page.asked("/api/faults");
  await submit(page, "  the map's stuck ");
  assert.deepEqual(sent(page), [{ words: "the map's stuck", from: "button", page: { page: "travel", view: sent(page)[0].page.view }, errors: [] }]);
  assert.equal(page.byId("faults-words").value, "");
  assert.match(page.text("faults-status"), /^Saved\. Tell Claude/);
  assert.ok(page.asked("/api/faults") > reads);
});

test("That's wrong in the popup sends what's typed there and the page that's up, and keeps the words when it couldn't be saved", async () => {
  const page = await healthPage({}, "#travel");
  page.byId("talk-type-text").value = "stuck";
  await page.click(page.byId("talk-wrong"));
  assert.deepEqual([sent(page)[0].words, sent(page)[0].page.page, page.byId("talk-type-text").value], ["stuck", "travel", ""]);
  assert.equal(page.text("talk-status"), "Saved what just happened, for Claude to look at.");
  for (const [reply, says] of [[() => replied(403, { error: "The hub's in guest mode" }), "Couldn't save it: The hub's in guest mode."], [offline, "Couldn't reach the API, so it wasn't saved."]]) {
    page.replies["POST /api/faults"] = reply;
    page.byId("talk-type-text").value = "again";
    await page.click(page.byId("talk-wrong"));
    assert.deepEqual([page.text("talk-status"), page.byId("talk-type-text").value, page.byId("talk-wrong").disabled], [says, "again", false]);
  }
});

test("words show as plain text, and Delete takes one off", async () => {
  const page = await healthPage({ "/api/faults": { ...list, faults: [{ ...first, words: hostile }] }, [`DELETE /api/faults/${first.id}`]: () => replied(200, { deleted: first.id }) });
  const row = page.byId("faults-list").querySelector("li");
  assert.deepEqual([row.querySelector(".door-name").textContent, row.querySelector(".door-name").children.length], [hostile, 0]);
  page.replies["/api/faults"] = { ...list, faults: [] };
  await page.click(row.querySelector("button"));
  assert.deepEqual([page.byId("faults-list").querySelectorAll("li").length, page.text("faults-status")], [0, "Deleted."]);
});

test("the last few errors of the page are kept by their words and file, never an address's question mark, for half an hour", () => {
  /** @type {Record<string, (event: any) => void>} */
  const on = {};
  const errors = keepPageErrors({ addEventListener: (type, run) => void (on[type] = run) });
  const now = Date.now();
  on.error({ message: "x is not a function", filename: "https://hub.home/app.js?v=secret#a", lineno: 12 });
  on.error({ message: "x is not a function", filename: "https://hub.home/app.js?v=secret#a", lineno: 12 });
  const broken = new Error("no map");
  broken.stack = "Error: no map\n    at draw (https://hub.home/travel-map.js?v=3:40:7)";
  on.unhandledrejection({ reason: broken });
  assert.deepEqual(errors.list(now).map(({ what, where }) => [what, where]), [["x is not a function", "app.js:12"], ["no map", "travel-map.js:40"]]);
  for (let at = 0; at < 20; at++) on.error({ message: `e${at}`, filename: "a.js", lineno: at });
  assert.deepEqual([errors.list(now).length, errors.list(Date.now() + errorsForMs + 1)], [errorsMost, []]);
});

test("the popup's button goes while guests are here, and comes back after", async () => {
  const mode = pageReplies()["/api/mode"];
  const page = await healthPage({}, "#home", featuresOf("all"));
  assert.equal(page.byId("talk-wrong").hidden, false);
  for (const [now, hidden] of [[{ .../** @type {any} */ (mode), mode: "guest" }, true], [mode, false]]) {
    page.replies["/api/mode"] = now;
    await page.pass(60_000, 5_000);
    assert.equal(page.byId("talk-wrong").hidden, hidden);
  }
});

test("two quick presses send one report", async () => {
  /** @type {(reply: unknown) => void} */
  let answer = () => {};
  const page = await healthPage({ "POST /api/faults": () => new Promise((resolve) => (answer = resolve)) });
  page.byId("faults-form").dispatchEvent(pageEvent("submit"));
  page.byId("faults-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent(page).length, page.byId("faults-save").disabled], [1, true]);
  answer(saved());
  await page.settle();
  assert.equal(page.byId("faults-save").disabled, false);
});
