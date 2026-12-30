// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { deliveriesFirst } from "./deliveries-card.js";
import { pagesFound } from "./find-box.js";
import { modelsFirst } from "./modellib-card.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { partsFirst } from "./parts-card.js";
import { printFirst } from "./printlist-card.js";
import { topSaysIt } from "./train-rows.js";

const id = (/** @type {number} */ index) => (index + 16).toString(16).padStart(8, "0");
const many = (/** @type {number} */ count, /** @type {(index: number) => object} */ one) => Array.from({ length: count }, (_, index) => one(index));
const opened = (/** @type {Record<string, any>} */ more = {}) => openPage({ features: featuresOf("all"), replies: { ...pageReplies(), ...more } });
const inFold = (/** @type {any} */ one) => one.closest("details");

test("the Now card leaves the next train to the top only when the top has it: never one that's cancelled or a different train", () => {
  const leg = /** @type {any} */ ({ leaves: "08:31", arrives: "09:20", cancelled: false });
  const leave = (/** @type {object} */ more) => /** @type {any} */ ({ state: "waiting", train: "08:31", ...more });
  assert.equal(topSaysIt([leg], null), true);
  assert.equal(topSaysIt([leg], leave({})), true);
  assert.equal(topSaysIt([leg], leave({ train: "08:47" })), false, "the top is on about another train");
  assert.equal(topSaysIt([{ ...leg, cancelled: true }], null), false);
  assert.equal(topSaysIt([], null), false);
});

test("Travel's Now shows its train row again the moment the hub can't be read", async () => {
  const page = await opened();
  await page.open("travel");
  assert.equal(page.shown("train-next"), false);
  page.replies["/api/trains"] = offline;
  await page.pass(121_000);
  assert.equal(page.shown("train-next"), true);
  assert.equal(page.text("train-to"), "Couldn't reach the API.");
});

test("Plan is three folds, the first one open, and one he opens or shuts stays as he left it", async () => {
  const page = await opened();
  await page.open("travel/plan");
  const open = () => ["txc-fold", "jny-fold", "lpl-fold"].map((one) => page.byId(one).hasAttribute("open"));
  assert.deepEqual(open(), [true, false, false]);
  page.byId("txc-fold").removeAttribute("open");
  page.byId("lpl-fold").setAttribute("open", "");
  await page.pass(6 * 60_000, 60_000);
  assert.deepEqual(open(), [false, false, true]);
  assert.equal(page.text("lpl-says"), "From when you need to be there");
});

test("a leave plan that couldn't read his places says so on its fold, shut or not", async () => {
  const page = await opened({ "/api/leave-plan": offline });
  await page.open("travel/plan");
  assert.equal(page.text("lpl-says"), "Couldn't read your places");
});

test("the Nunchuk's moves and casting are each in a shut fold, with what the Nunchuk's doing outside it", async () => {
  const page = await opened();
  for (const [part, where] of [["nunchuk-does", "wall/trackpad"], ["cast-ways", "wall/screens"], ["cast-note", "wall/screens"]]) {
    await page.open(where);
    assert.equal(inFold(page.byId(part))?.hasAttribute("open"), false, part);
  }
  assert.equal(inFold(page.byId("nunchuk-said")), null);
});

test("long reminders fold after five a group, today's never do, and See all stays open while the list refreshes", async () => {
  const one = (/** @type {string} */ at) => (/** @type {number} */ index) => ({ id: at.slice(8, 10) + id(index).slice(2), text: `${at.slice(8, 10)} ${index}`, kind: "reminder", at, snoozedTo: null, firedAt: null });
  const page = await opened({ "/api/reminders": { reminders: [...many(8, one("2026-12-14T20:05:00.000Z")), ...many(9, one("2026-12-28T20:05:00.000Z"))] } });
  await page.open("lists/reminders");
  const rows = () => page.byId("reminders-list").querySelectorAll(".row").filter(page.shown).length;
  assert.equal(rows(), 8 + 5);
  const more = () => page.byId("reminders-list").querySelectorAll(".see-all");
  assert.deepEqual(more().map((button) => button.textContent), ["See all 9"]);
  await page.click(more()[0]);
  assert.deepEqual([rows(), more()[0].textContent, more()[0].getAttribute("aria-expanded")], [17, "Show fewer", "true"]);
  await page.pass(6 * 60_000, 60_000);
  assert.equal(rows(), 17);
});

test("the parts drawer shows its first few and every one that's missing, and See all has the rest", async () => {
  const [part] = pageReplies()["/api/parts"].parts;
  const parts = many(60, (index) => ({ ...part, id: id(index), name: `Part ${index}`, missing: index === 40, want: index === 40 ? 10 : null }));
  const page = await opened({ "/api/parts": { parts, kinds: 60, missing: 1, most: 500 } });
  await page.open("parts");
  const names = () => page.byId("parts-list").querySelectorAll(".parts-item").length;
  assert.equal(names(), partsFirst + 1);
  assert.ok(page.text("parts-list").includes("Part 40"));
  assert.equal(page.text("parts-all"), "See all 60");
  await page.click("parts-all");
  assert.equal(names(), 60);
});

test("a part just added is there at once, though its name puts it past the first few and the search was for something else", async () => {
  const drawer = pageReplies()["/api/parts"];
  const [part] = drawer.parts;
  const parts = many(20, (index) => ({ ...part, id: id(index), name: `Part ${index}`, missing: false, want: null }));
  const added = { ...parts[0], id: id(99), name: "Zener diode" };
  const page = await opened({ "/api/parts": { ...drawer, parts, kinds: 20, missing: 0 }, "POST /api/parts": replied(201, { part: added, view: { ...drawer, parts: [...parts, added], kinds: 21, missing: 0 } }) });
  await page.open("parts");
  page.byId("parts-filter").value = "part 3";
  await page.click("parts-new");
  page.byId("parts-name").value = "Zener diode";
  await page.click("parts-save");
  assert.deepEqual([page.byId("parts-list").querySelectorAll(".parts-item").length, page.text("parts-all"), page.byId("parts-filter").value], [partsFirst + 1, "See all 21", ""]);
  assert.match(page.text("parts-list"), /Zener diode/);
});

test("a thing just added to print is there at once, past the first few", async () => {
  const print = pageReplies()["/api/print-list"];
  let items = many(7, (index) => ({ ...print.items[0], id: id(index), text: `Thing ${index}` }));
  const page = await opened({ "/api/print-list": () => replied(200, { ...print, items }), "POST /api/print-list": (/** @type {any} */ ask) => {
    const item = { ...print.items[0], id: id(50 + items.length), text: ask.body.text };
    items = [...items, item];
    return replied(201, { item, items: items.length, again: false });
  } });
  await page.open("workshop/print");
  const add = async (/** @type {string} */ words) => {
    page.byId("printlist-text").value = words;
    page.byId("printlist-form").requestSubmit();
    await page.settle();
    return [page.byId("printlist-rows").children.length, page.byId("printlist-rows").children.at(-1).querySelector(".printlist-what").textContent, page.text("printlist-all")];
  };
  assert.deepEqual(await add("a vase"), [printFirst + 1, "a vase", "See all 8"]);
  items = items.slice(3);
  assert.equal((await add("a peg"))[1], "a peg");
  assert.deepEqual([page.byId("printlist-rows").children.length, page.shown("printlist-all")], [6, false], "nothing's behind it, so there's no See all");
});

test("deliveries fold after a few, and one coming today is there wherever it falls", async () => {
  const reply = pageReplies()["/api/deliveries"];
  const quiet = { ...reply.deliveries[1], today: false };
  const deliveries = many(10, (index) => ({ ...quiet, id: id(index), shop: `Shop ${index}`, today: index === 8 }));
  const page = await opened({ "/api/deliveries": { ...reply, count: 10, todayCount: 1, deliveries } });
  await page.open("deliveries");
  const rows = () => page.byId("deliveries-list").children.length;
  assert.equal(rows(), deliveriesFirst + 1);
  assert.ok(page.text("deliveries-list").includes("Shop 8"));
  await page.click("deliveries-all");
  assert.equal(rows(), 10);
});

test("the print list and his own models show the first few with See all, and none with only a few", async () => {
  const print = pageReplies()["/api/print-list"];
  const library = pageReplies()["/api/model-library"];
  const page = await opened({ "/api/print-list": { ...print, items: many(12, (index) => ({ ...print.items[0], id: id(index) })) }, "/api/model-library": { ...library, models: many(9, (index) => ({ ...library.models[1], id: id(index) })) } });
  await page.open("workshop/print");
  assert.deepEqual([page.byId("printlist-rows").children.length, page.text("printlist-all")], [printFirst, "See all 12"]);
  await page.click("printlist-all");
  assert.equal(page.byId("printlist-rows").children.length, 12);
  await page.open("workshop/models");
  assert.deepEqual([page.byId("modellib-rows").children.length, page.text("modellib-all")], [modelsFirst, "See all 9"]);
  await page.click("modellib-all");
  assert.equal(page.byId("modellib-rows").children.length, 9);
  const few = await opened();
  await few.open("workshop/print");
  assert.equal(few.shown("printlist-all"), false);
});

test("what the printer takes is in a fold, and why it won't pause is never in one", async () => {
  const page = await opened();
  await page.open("workshop/print");
  assert.equal(page.shown("printer-takes"), true);
  assert.equal(page.byId("printer-takes").hasAttribute("open"), false);
  assert.equal(inFold(page.byId("printer-can")), page.byId("printer-takes"));
  const said = page.page.querySelectorAll("#printer-card p").filter((one) => page.shown(one) && one.textContent.includes("LAN Only with Developer Mode"));
  assert.ok(said.length > 0 && said.every((one) => inFold(one) === null));
});

test("the log's What works best is a fold, there while it has anything to say", async () => {
  const page = await opened();
  await page.open("workshop/log");
  assert.equal(page.shown("worklog-best-head"), true);
  assert.equal(page.byId("worklog-best-head").hasAttribute("open"), false);
  for (const one of ["worklog-best", "worklog-unmarked"]) assert.equal(inFold(page.byId(one)), page.byId("worklog-best-head"));
});

test("the tiny AI is nowhere in the app for now: no link on any page, and search finds nothing by its name", async () => {
  const page = await opened();
  for (const one of ["workshop/make", "workshop/print", "studios"]) {
    await page.open(one);
    assert.deepEqual(page.page.querySelectorAll("a").filter((link) => (link.getAttribute("href") ?? "").includes("tiny")), [], one);
  }
  assert.doesNotMatch(page.page.querySelector("#dashboard").textContent, /tiny ai/i);
  for (const typed of ["tiny", "tiny ai", "tiny AI trainer"]) assert.deepEqual(pagesFound(typed, featuresOf("all"), new Set()), [], typed);
});
