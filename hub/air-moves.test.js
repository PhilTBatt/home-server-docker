// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lookMs, shutMs, sureMs } from "./air-moves.js";
import { alikeWords, countWords, high, isAirView, leftFor, wiggles } from "./air-moves-draw.js";
import { airHub, airReplies, shapeOf } from "./air-moves-rig.js";
import { cardRules, pageOf } from "./sections.js";
import { pagesFound } from "./find-box.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const path = "/api/air-moves";
const four = [{ id: "m1", name: "Circle", move: "home" }, { id: "m2", name: "Slash", move: "close", turns: 0.5 }, { id: "m3", name: "Zig-zag", takes: 3, turns: 3 }, { id: "m4", name: "Hammer", takes: 0 }];

/** @param {{ kept?: Parameters<typeof airHub>[0], replies?: Record<string, unknown>, unfold?: boolean }} [options] */
async function opened({ kept = four, replies = {}, unfold = true } = {}) {
  const hub = airHub(kept);
  const given = pageReplies();
  delete given[path];
  const page = await openPage({ features: { trackpad: true, driveMode: true }, replies: { ...given, ...airReplies(hub.answer), ...replies } });
  Object.assign(page.page, { visibilityState: "visible", hasFocus: () => true });
  await page.open("wall/trackpad");
  await page.pass(1500, 100);
  if (unfold) {
    page.byId("air-moves").open = true;
    await page.pass(200, 100);
  }
  const rows = () => page.byId("air-list").children;
  const tap = (/** @type {number} */ at) => page.click(rows()[at].children[0]);
  const press = async (/** @type {string} */ id) => {
    await page.click(page.byId(id));
    await page.pass(100, 50);
  };
  const type = (/** @type {string} */ id, /** @type {string} */ value, kind = "input") => {
    page.byId(id).value = value;
    page.byId(id).dispatchEvent(pageEvent(kind));
  };
  const sent = () => page.asks.filter((one) => one.method !== "GET" && one.path.startsWith(path)).map((one) => [one.method, one.path.slice(path.length), one.body]);
  return { hub, page, rows, tap, press, type, sent };
}
/** @param {any} page */
const dots = (page) => page.byId("air-dots").children.map((/** @type {any} */ one) => one.dataset.on === "true");

test("each move is a row with its wiggle, its name, what it does and how many more it needs", async () => {
  const { page, rows } = await opened();
  assert.deepEqual(rows().map((/** @type {any} */ row) => row.querySelectorAll(".air-name, .row-sub, .pill").filter(page.shown).map((/** @type {any} */ one) => one.textContent)), [["Circle", "Home"], ["Slash", "Back"], ["Zig-zag", "Does nothing", "Needs 2 more"], ["Hammer", "Does nothing", "Needs 5 more"]]);
  assert.deepEqual(rows().map((/** @type {any} */ row) => row.querySelectorAll("path").length), [3, 3, 3, 0]);
  assert.equal(page.text("air-sub"), "2 ready, 2 still to teach");
});

test("it's asked about often only while it's open on the screen, now and then while it's shut, and never off the page or hidden", async () => {
  const { page } = await opened();
  const over = async (/** @type {number} */ ms) => {
    page.forget();
    await page.pass(ms, 100);
    return page.asked(path);
  };
  assert.equal(await over(lookMs * 10), 10);
  Object.assign(page.page, { hidden: true });
  assert.equal(await over(shutMs * 2), 0);
  Object.assign(page.page, { hidden: false });
  page.byId("air-moves").open = false;
  await page.pass(100);
  assert.equal(await over(shutMs * 2), 2);
  await page.open("home");
  assert.equal(await over(shutMs * 2), 0);
});

test("a new move goes from a name and what it does straight into its lesson, fills five dots, then says what the next one was taken for", async () => {
  const { hub, page, press, type, sent } = await opened({ kept: [] });
  assert.match(page.text("air-empty"), /^Squeeze C and Z together.+\. Draw a new shape 5 times and the hub knows it\.$/);
  await press("air-add");
  await press("air-save");
  assert.equal(page.text("air-form-said"), "Give it a name first.");
  const chips = page.byId("air-names").children;
  assert.deepEqual(chips.map((/** @type {any} */ one) => one.textContent), ["Circle", "Slash", "Zig-zag", "Flick up", "Hammer"]);
  await page.click(chips[0]);
  type("air-does", "home", "change");
  await press("air-save");
  assert.deepEqual(sent(), [["POST", "", { name: "Circle", does: { move: "home" } }], ["POST", "/m1/lesson", { on: true }]]);
  assert.deepEqual([page.shown("air-lesson"), page.shown("air-main"), page.text("air-lesson-do"), page.page.activeElement?.id], [true, false, "Squeeze C and Z together, draw it, let go.", "air-lesson-name"]);
  assert.deepEqual(dots(page), [false, false, false, false, false]);
  for (let i = 0; i < 2; i += 1) {
    hub.draw();
    await page.pass(lookMs, 100);
  }
  assert.deepEqual([dots(page), page.text("air-lesson-said"), page.byId("air-dots").getAttribute("aria-label")], [[true, true, false, false, false], "Got it. 3 more", "2 of 5 drawn"]);
  assert.equal(page.byId("air-lesson-shape").querySelectorAll("path").length, 3);
  await press("air-lesson-last");
  assert.equal(dots(page).filter(Boolean).length, 1);
  for (let i = 0; i < 4; i += 1) {
    hub.draw();
    await page.pass(lookMs, 100);
  }
  await page.pass(200, 100);
  assert.deepEqual(sent().at(-1), ["POST", "/m1/lesson", { on: false }], "five is enough, so the lesson stops by itself");
  assert.deepEqual([page.text("air-lesson-name"), page.text("air-lesson-more"), page.text("air-lesson-said")], ["Try Circle", "It does it for real now: Home.", "Waiting for you to draw"]);
  hub.draw({ said: "Circle: Home" });
  await page.pass(lookMs, 100);
  assert.deepEqual([page.text("air-lesson-said"), page.byId("air-lesson-said").dataset.tone], ["Circle: Home", "good"]);
  hub.draw({ did: "unsure", ok: false, said: "That didn't look like any of your moves", move: null });
  await page.pass(lookMs, 100);
  assert.deepEqual([page.text("air-lesson-said"), page.byId("air-lesson-said").dataset.tone], ["That didn't look like any of your moves", "bad"]);
  await press("air-done");
  assert.deepEqual([page.shown("air-lesson"), page.shown("air-list"), page.text("air-last-said")], [false, true, "That didn't look like any of your moves"]);
});

test("a lesson that ran out says so and can carry on, and leaving the page or shutting the fold stops one", async () => {
  const { hub, page, tap, press, sent } = await opened();
  await tap(2);
  await press("air-teach");
  hub.view.lesson = null;
  await page.pass(lookMs, 100);
  assert.equal(page.text("air-lesson-do"), "The lesson stopped");
  await press("air-teach-more");
  assert.equal(page.text("air-lesson-do"), "Squeeze C and Z together, draw it, let go.");
  await page.open("home");
  await page.pass(lookMs * 2, 100);
  assert.deepEqual([sent().at(-1), hub.view.lesson], [["POST", "/m3/lesson", { on: false }], null]);
  await page.open("wall/trackpad");
  await page.pass(lookMs * 2, 100);
  await tap(2);
  await press("air-teach");
  page.byId("air-moves").open = false;
  await page.pass(200, 100);
  assert.equal(hub.view.lesson, null);
});

test("a lesson that starts just as the fold is shut is stopped, and a stop that didn't land is sent again", async () => {
  const { hub, page, tap, press, sent } = await opened();
  await tap(2);
  page.replies[`POST ${path}/m3/lesson`] = (/** @type {any} */ ask) => {
    page.byId("air-moves").open = false;
    page.replies[`POST ${path}/m3/lesson`] = hub.answer;
    return hub.answer(ask);
  };
  await press("air-teach");
  await page.pass(lookMs, 100);
  assert.deepEqual([sent().at(-1), hub.view.lesson], [["POST", "/m3/lesson", { on: false }], null]);
  page.byId("air-moves").open = true;
  await page.pass(200, 100);
  await tap(2);
  await press("air-teach");
  assert.equal(hub.view.lesson?.id, "m3");
  page.replies[`POST ${path}/m3/lesson`] = offline;
  await page.open("home");
  await page.pass(200, 100);
  assert.equal(hub.view.lesson?.id, "m3");
  page.replies[`POST ${path}/m3/lesson`] = hub.answer;
  await page.pass(lookMs * 2, 100);
  assert.equal(hub.view.lesson, null);
});

test("what went wrong in a lesson is said for a few seconds, then the lesson goes on by itself", async () => {
  const { hub, page, tap, press } = await opened();
  await tap(2);
  await press("air-teach");
  page.replies[`POST ${path}/m3/lesson`] = offline;
  hub.draw();
  hub.draw();
  await page.pass(lookMs * 2, 100);
  assert.deepEqual([page.text("air-lesson-more"), page.text("air-lesson-name")], ["The hub isn't answering. Nothing may have changed.", "Zig-zag"]);
  page.replies[`POST ${path}/m3/lesson`] = hub.answer;
  await page.pass(7000, 100);
  assert.deepEqual([page.text("air-lesson-name"), page.text("air-lesson-more").includes("answering")], ["Try Zig-zag", false]);
});

test("a hub that can't read its saved moves says so, and offers no new one", async () => {
  const { page } = await opened({ kept: [], replies: { [`GET ${path}`]: { ...airHub([]).view, damaged: true } } });
  assert.match(page.text("air-empty"), /can't read the moves it saved/);
  assert.equal(page.shown("air-add"), false);
});

test("a lesson another screen started shows here, and leaving this page doesn't stop it", async () => {
  const { hub, page } = await opened();
  hub.answer({ method: "POST", path: `${path}/m3/lesson`, body: { on: true } });
  await page.pass(lookMs, 100);
  assert.deepEqual([page.shown("air-lesson"), page.text("air-lesson-name")], [true, "Zig-zag"]);
  await page.open("home");
  await page.pass(lookMs * 3, 100);
  assert.equal(hub.view.lesson?.id, "m3");
});

test("a row opens to rename it or change what it does, sends only what changed, and keeps what's typed while the list is read again", async () => {
  const { page, rows, tap, press, type, sent } = await opened();
  await tap(0);
  await page.pass(200, 50);
  assert.deepEqual([rows()[0].children[0].getAttribute("aria-expanded"), page.byId("air-form").parentElement === rows()[0], page.byId("air-name").value, page.byId("air-does").value, page.shown("air-save")], ["true", true, "Circle", "home", false]);
  type("air-name", "Loop");
  await page.pass(lookMs * 3, 100);
  assert.deepEqual([page.byId("air-name").value, page.shown("air-save")], ["Loop", true]);
  await press("air-save");
  assert.deepEqual([sent().at(-1), page.text("air-form-said"), page.shown("air-save")], [["PUT", "/m1", { name: "Loop" }], "Saved.", false]);
  type("air-does", "open-page", "change");
  assert.equal(page.shown("air-does-choice"), true);
  type("air-does-choice", "weather", "change");
  await press("air-save");
  assert.deepEqual(sent().at(-1), ["PUT", "/m1", { does: { move: "open-page", with: "weather" } }]);
  type("air-does", "", "change");
  await press("air-save");
  assert.deepEqual(sent().at(-1), ["PUT", "/m1", { does: null }]);
  await tap(0);
  assert.equal(page.shown("air-form"), false);
});

test("what it can do is the Gadgets page's own list, without hold to talk", async () => {
  const { page, tap } = await opened();
  await tap(0);
  await page.pass(200, 50);
  const offers = page.byId("air-does").querySelectorAll("option").map((/** @type {any} */ one) => one.value);
  assert.ok(offers.includes("open-page") && offers.includes("scene") && offers.includes("music-playlist") === (/** @type {any} */ (pageReplies()["/api/gadgets/moves"]).moves.some((/** @type {any} */ one) => one.id === "music-playlist")));
  assert.equal(offers.includes("talk"), false);
  assert.ok(/** @type {any} */ (pageReplies()["/api/gadgets/moves"]).moves.some((/** @type {any} */ one) => one.id === "talk"));
});

test("the last recording goes with a tap, and starting again or deleting takes a second tap that wears off", async () => {
  const { page, rows, tap, press, sent } = await opened();
  await tap(0);
  await press("air-forget");
  assert.deepEqual([sent(), page.text("air-form-said"), rows()[0].querySelector(".pill").textContent], [[["POST", "/m1/forget", { what: "last" }]], "Forgot the last one you drew.", "Needs 1 more"]);
  await press("air-delete");
  assert.equal(page.text("air-delete"), "Tap again to delete it");
  await page.pass(sureMs + lookMs, 100);
  assert.equal(page.text("air-delete"), "Delete it");
  await press("air-again");
  assert.equal(page.text("air-again"), "Tap again to forget all 4");
  assert.equal(sent().length, 1);
  await press("air-again");
  assert.deepEqual(sent().slice(1), [["POST", "/m1/forget", { what: "all" }], ["POST", "/m1/lesson", { on: true }]]);
  await press("air-done");
  await tap(1);
  await press("air-delete");
  await press("air-delete");
  assert.deepEqual([sent().at(-1), rows().length, page.shown("air-form"), page.page.activeElement?.id], [["DELETE", "/m2", null], 3, false, "air-add"]);
});

test("two that are too alike say so on both rows, and a full list says to delete one", async () => {
  const { hub, page, rows } = await opened();
  hub.view.alike = [["m1", "m3"]];
  hub.view.mostMoves = 4;
  await page.pass(lookMs, 100);
  assert.deepEqual(rows().map((/** @type {any} */ row) => row.querySelector(".air-alike").textContent), ["Too like Zig-zag. Draw one differently.", "", "Too like Circle. Draw one differently.", ""]);
  assert.deepEqual([page.shown("air-add"), page.text("air-full")], [false, "That's all 4. Delete one to add another."]);
});

test("a hub from before moves hides them, one that refuses says why and shows nothing, and one that stops answering keeps the list", async () => {
  const old = await opened({ replies: { [`GET ${path}`]: () => replied(404, { error: "Not found" }) } });
  await old.page.pass(1000, 100);
  assert.deepEqual([old.page.shown("air-moves"), old.page.shown("nunchuk-pins")], [false, true]);
  const { page, rows, hub } = await opened();
  page.replies[`GET ${path}`] = offline;
  await page.pass(lookMs * 2, 100);
  assert.deepEqual([page.text("air-load"), rows().length], ["The hub isn't answering. This is how they were.", 4]);
  page.replies[`GET ${path}`] = hub.answer;
  await page.pass(3000, 100);
  assert.equal(page.shown("air-load"), false);
  for (const [status, error] of /** @type {const} */ ([[409, "Not while guests are here"], [423, "The hub is locked down"]])) {
    page.replies[`GET ${path}`] = () => replied(status, { error });
    await page.pass(3000, 100);
    assert.deepEqual([page.text("air-load"), page.shown("air-main"), rows().length], [error, false, 0]);
  }
});

test("a change the hub won't make says why and leaves the form as it was, and one that never lands doesn't claim it did", async () => {
  const { page, press, type } = await opened();
  await press("air-add");
  type("air-name", "Circle");
  await press("air-save");
  assert.deepEqual([page.text("air-form-said"), page.byId("air-name").value, page.shown("air-form")], ["There's already a move called that.", "Circle", true]);
  page.replies[`POST ${path}`] = offline;
  await press("air-save");
  assert.equal(page.text("air-form-said"), "The hub isn't answering. Nothing may have changed.");
});

test("a move drawn with the Nunchuk plugged in is shown at once, even with the fold shut", async () => {
  const card = readFileSync(new URL("./nunchuk-card.js", import.meta.url), "utf8");
  assert.match(card, /passNunchuk\(\{\s*drew: air\.drew,/);
  const { hub, page } = await opened({ unfold: false });
  hub.draw();
  const { createAirMoves } = await import("./air-moves.js");
  createAirMoves(() => true).drew();
  await page.pass(50, 50);
  assert.equal(page.text("air-sub"), "Circle: Lights off");
});

test("only a whole answer is read, and a name is shown as words", async () => {
  const good = airHub(four).answer({ method: "GET", path, body: null });
  assert.equal(isAirView(good), true);
  for (const odd of [null, {}, { ...good, needs: "5" }, { ...good, moves: [{ ...good.moves[0], does: "home" }] }, { ...good, moves: [good.moves[0], good.moves[0]] }, { ...good, moves: [{ ...good.moves[0], shape: [[1, 2]] }] }, { ...good, alike: [["m1"]] }, { ...good, lesson: {} }, { ...good, last: { said: "x" } }]) assert.equal(isAirView(odd), false);
  const { page, rows } = await opened({ kept: [{ id: "m1", name: "<img src=x>" }] });
  assert.deepEqual([rows()[0].querySelector(".air-name").textContent, page.byId("air-moves").querySelectorAll("img").length], ["<img src=x>", 0]);
});

test("the wiggle is three lines that stay in their box, whatever the size of the numbers", () => {
  for (const size of [0, 0.5, 127]) for (const line of wiggles(shapeOf(2, size))) for (const [, y] of line.matchAll(/ (-?[\d.]+)/g)) assert.ok(Number(y) >= 0 && Number(y) <= high, line);
  const view = /** @type {any} */ (airHub(four).answer({ method: "GET", path, body: null }));
  assert.deepEqual(view.moves.map((/** @type {any} */ one) => leftFor(one, 5)), [0, 0, 2, 5]);
  assert.deepEqual([alikeWords(view.moves[0], view), countWords({ ...view, moves: [] })], ["", "Draw a shape with it and the hub does something"]);
});

test("search finds the moves by what he might call them, on the page the Nunchuk's card is on", () => {
  const on = featuresOf("all");
  assert.ok("nunchuk-card" in cardRules && pageOf("wall") !== undefined);
  for (const word of ["moves", "gestures", "spells"]) assert.deepEqual(pagesFound(word, { ...on, driveMode: true }).map((one) => `${one.route?.page}/${one.route?.view}`).sort(), ["wall/trackpad", "workshop/make"], word);
});

test("on a very narrow phone how many more a move needs goes under its words, so they aren't squeezed to a letter or two a line", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /@media \(max-width: 345px\) \{[^@]*\.air-move > \.air-row \{\s*flex-wrap: wrap;[^@]*\.air-row > \.row-words \{\s*flex-basis: 8rem;/);
});

test("a drawing's three lines each have a colour of their own, in Workshop too", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const tones = ["side", "ahead", "up"].map((way) => [new RegExp(`\\.air-${way} \\{\\s*stroke: var\\((--\\w+)\\)`).exec(css)?.[1], new RegExp(`\\.air-key-${way} \\{\\s*color: var\\((--\\w+)\\)`).exec(css)?.[1]]);
  assert.deepEqual(tones, [["--accent", "--accent"], ["--blue", "--blue"], ["--mint", "--mint"]]);
});
