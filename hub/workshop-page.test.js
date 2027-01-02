// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rowOf } from "./doors.js";
import { PageDocument } from "./page-dom.js";
import { away, featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pictures, shortNames } from "./place-map.js";
import { printSays } from "./printer-card.js";
import { inside, pageOf } from "./sections.js";
import { createNunchukSlot } from "./workshop-page.js";

const hand = { pin: "auto", steer: "tilt", set: "menus", driving: false, heardMs: 40, usedMs: 40, does: [{ on: "Tap Z", does: "Pick" }], music: true, pointer: false, said: null, sightMs: null };
const six = ["circuits", "forge", "robots", "pc", "gadgetstudio", "explainer"];
const printer = pageReplies()["/api/printer"];
const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");

/** @param {{ features?: Record<string, unknown>, replies?: Record<string, unknown> }} [options] */
const opened = ({ features = {}, replies = {} } = {}) => openPage({ features: { ...featuresOf("all"), benchCamera: true, driveMode: true, ...features }, replies: { ...pageReplies(), "/api/drive/hand": hand, ...replies } });

/** @param {any} page @param {string} id @returns {string[]} */
const tiles = (page, id) => page.byId(id).querySelectorAll(".pic-tile").filter(page.shown).map((/** @type {any} */ one) => one.querySelector(".pic-name").textContent);

/** @param {any} page */
const slot = (page) => page.byId("make-tiles").querySelector('[data-page="nunchuk"]');

test("Make is one wide Studios tile with the six studios' own drawings in a row, then the other seven tiles", async () => {
  const page = await opened();
  await page.open("workshop");
  assert.deepEqual(tiles(page, "make-tiles"), ["Studios", "Projects", "Parts drawer", "Drive mode", "Build with Jarvis", "Bench light", "Flight tracker", "Nunchuk"]);
  const [wide, ...rest] = page.byId("make-tiles").querySelectorAll(".pic-tile");
  assert.deepEqual([wide.classList.contains("ws-wide"), rest.some((/** @type {any} */ one) => one.classList.contains("ws-wide"))], [true, false]);
  assert.deepEqual(wide.querySelectorAll("canvas").map((/** @type {any} */ one) => one.dataset.art), six.map((id) => pictures[id]));
  assert.ok(rest.every((/** @type {any} */ one) => one.querySelectorAll("canvas").length === 1));
  assert.equal(wide.querySelector(".pic-line").textContent, pageOf("studios")?.about);
});

test("only a page that's nothing but ways to other files is drawn as a row", () => {
  const studios = /** @type {import("./sections.js").Page} */ (pageOf("studios"));
  assert.deepEqual(rowOf(studios), six.map((id) => pictures[id]));
  for (const id of ["projects", "parts", "workshop", "security", "drive"]) assert.deepEqual(rowOf(/** @type {import("./sections.js").Page} */ (pageOf(id))), [], id);
});

test("the Studios page has the six by their short names, each opens as it always has, and Back is the Workshop", async () => {
  const page = await opened();
  await page.open("workshop");
  await page.click(page.byId("make-tiles").querySelector('[data-page="studios"]'));
  assert.deepEqual([page.shown("page-studios"), page.view.location.hash], [true, "#studios"]);
  assert.deepEqual(tiles(page, "page-studios"), ["Circuits", "Design", "Robots", "PCs", "Gadgets", "Explainers"]);
  assert.deepEqual([inside("studios").map((one) => one.id), Object.keys(shortNames)], [six, six]);
  for (const id of six) {
    await page.click(page.page.querySelector(`#page-studios [data-page="${id}"]`));
    assert.deepEqual(page.view.left.at(-1), { to: `${pageOf(id)?.file}?from=app`, instead: false, back: "/#studios" }, id);
  }
  await page.click(page.page.querySelector("#page-studios .page-back"));
  await page.pass(5);
  assert.equal(page.shown("view-workshop-make"), true);
});

test("the Nunchuk tile opens the Wall's own card in a sheet, Back shuts it, and the card is on the Wall again after", async () => {
  const page = await opened();
  const card = page.byId("nunchuk-card");
  const home = card.parentElement;
  await page.open("workshop");
  await page.click(slot(page));
  await page.pass(2100, 100);
  assert.deepEqual([page.byId("nunchuk-sheet").open, card.closest("#nunchuk-sheet") !== null, page.shown("nunchuk-card")], [true, true, true]);
  assert.deepEqual([page.text("nunchuk-where"), page.text("nunchuk-does")], ["It works the wall's menus now.", "Tap ZPick"], "it's read while it's in the sheet");
  assert.equal(page.page.querySelectorAll("#nunchuk-card").length, 1, "there's one card, not a copy");
  await page.back();
  assert.deepEqual([page.byId("nunchuk-sheet").open, card.parentElement === home, page.shown("view-workshop-make")], [false, true, true]);
  await page.open("wall/trackpad");
  assert.equal(page.shown("nunchuk-card"), true);
});

test("with drive mode off there's no Nunchuk tile, as there's no card", async () => {
  const page = await opened({ features: { driveMode: false } });
  await page.open("workshop");
  assert.deepEqual([tiles(page, "make-tiles").includes("Nunchuk"), page.shown("nunchuk-card")], [false, false]);
});

test("drive mode going off while the sheet's open shuts it, and hides the tile", async (t) => {
  const was = Object.getOwnPropertyDescriptor(globalThis, "document");
  const page = /** @type {any} */ (new PageDocument('<div id="view"><section id="nunchuk-card"></section></div><div id="make-tiles"></div><dialog id="nunchuk-sheet"><div id="nunchuk-here"></div></dialog>'));
  Object.defineProperty(globalThis, "document", { value: page, configurable: true });
  t.after(() => (was === undefined ? Reflect.deleteProperty(globalThis, "document") : Object.defineProperty(globalThis, "document", was)));
  const [card, sheet] = ["nunchuk-card", "nunchuk-sheet"].map((id) => page.getElementById(id));
  const slotOf = createNunchukSlot({ open: (one) => one.showModal() });
  const tile = page.getElementById("make-tiles").children[0];
  assert.equal(tile.hidden, true, "it waits to be told the switch is on");
  slotOf.show(true);
  tile.click();
  assert.deepEqual([tile.hidden, sheet.open, card.parentElement.id], [false, true, "nunchuk-here"]);
  slotOf.show(false);
  await Promise.resolve();
  assert.deepEqual([tile.hidden, sheet.open, card.parentElement.id], [true, false, "view"]);
});

test("Print says in a line what's printing, or that nothing is, and nothing at all when it can't know", () => {
  const says = (/** @type {object} */ more) => printSays({ ...printer, printer: { ...printer.printer, name: "Cable clip", word: "Printing", state: "printing", percent: 42, minutesLeft: null, ...more } });
  assert.equal(says({}), "Printing: Cable clip, 42%");
  assert.match(says({ minutesLeft: 65 }), /^Printing: Cable clip, 42%, .+/);
  assert.equal(says({ word: "Paused", state: "paused", percent: null }), "Paused: Cable clip");
  for (const state of ["idle", "finished", "failed"]) assert.equal(says({ state }), "Nothing printing", state);
  assert.equal(says({ state: "unknown" }), "");
  assert.deepEqual([printSays({ ...printer, live: false }), printSays({ ...printer, guest: true }), printSays({ ...printer, printer: null })], ["", "", ""]);
});

test("the line about the print goes with guests, a lockdown and a hub that can't be reached", async () => {
  const page = await opened();
  await page.open("workshop/print");
  assert.deepEqual([page.shown("print-says"), page.text("print-says")], [true, printSays(printer)]);
  assert.notEqual(page.text("print-says"), "");
  for (const reply of [offline, () => replied(423, { error: "locked down" }), { ...printer, guest: true, live: false, printer: null }]) {
    page.replies["/api/printer"] = reply;
    await page.pass(40_000, 1000);
    assert.equal(page.shown("print-says"), false);
    page.replies["/api/printer"] = printer;
    await page.pass(40_000, 1000);
    assert.equal(page.shown("print-says"), true);
  }
  page.replies["/api/printer"] = () => new Promise(() => {});
  page.replies["/api/mode"] = { ...page.replies["/api/mode"], mode: "guest" };
  await page.pass(11_000);
  assert.equal(page.shown("print-says"), false, "before the hub has said another word");
});

test("Add a note is the first thing in the Log, and isn't there for guests", async () => {
  const page = await opened();
  await page.open("workshop/log");
  const inCard = page.byId("worklog-card").querySelectorAll("button, input, select").filter(page.shown);
  assert.equal(inCard[0].id, "notebook-new");
  assert.equal(inCard[0].getAttribute("aria-label"), "Add a note");
  const guests = await opened({ replies: { "/api/workshop-log/all": () => replied(423, { error: "locked down" }) } });
  await guests.open("workshop/log");
  assert.equal(guests.shown("notebook-new"), false);
  const log = pageReplies()["/api/workshop-log/all"];
  const hidden = await opened({ replies: { "/api/workshop-log/all": { ...log, guest: true, count: 0, rows: [] } } });
  await hidden.open("workshop/log");
  assert.deepEqual([hidden.shown("worklog-guest"), hidden.shown("notebook-new")], [true, false]);
});

test("models are picture tiles three across, and the shared classes are left as they were", () => {
  const css = read("./workshop-page.css");
  assert.match(read("./index.html"), /<ul id="modellib-rows" class="models-results ws-models">/);
  assert.match(css, /\n\.ws-models \{\n  display: grid;\n  grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  assert.match(css, /\n\.ws-tiles \{\n  display: grid;\n  grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  for (const name of ["card", "fold", "rows", "segments", "sheet", "primary"]) assert.doesNotMatch(css, new RegExp(`(?:^|\\n)\\.${name}\\b`), name);
});

test("a model's tile says who made it under its name and its licence on its picture, and nothing hides either", async () => {
  const library = pageReplies()["/api/model-library"];
  const page = await opened({ replies: { "/api/model-library": { ...library, models: [{ ...library.models[0], author: "maker_one", licence: "CC BY-NC" }] } } });
  await page.open("workshop/models");
  const credit = page.byId("modellib-rows").querySelector(".ws-credit");
  assert.deepEqual(credit.children.map((/** @type {any} */ one) => [one.className, one.textContent]), [["models-by", "By maker_one"], ["models-licence", "CC BY-NC"]]);
  const css = read("./workshop-page.css");
  for (const [, names] of css.matchAll(/([^{}]+)\{[^{}]*display: none;[^{}]*\}/g)) assert.doesNotMatch(names, /models-by|models-licence|ws-credit/);
  assert.match(css, /\n\.ws-credit > \.models-by \{[^}]*white-space: nowrap;/);
  assert.match(css, /\n\.ws-credit > \.models-licence \{\n  position: absolute;\n  top: 5px;/, "over the picture, so the two aren't squeezed onto one line");
});

test("the ways to a studio that the pages give are by its tile: Workshop, Studios, then its short name", () => {
  assert.match(read("./src/circuits/ui/practice.tsx"), new RegExp(`then Workshop, Studios, ${shortNames.circuits}\\.`));
  const card = read("./making-card.js");
  for (const id of ["forge", "robots", "circuits", "pc"]) assert.ok(card.includes(`Make one in Workshop, Studios, then ${shortNames[id]}."`), id);
});

test("the thing to carry on with is on the Studios page only, and never while guests are here", async () => {
  const last = { kind: "circuit", id: "0a1b2c3d", name: "Night light", changed: away(-3_600_000) };
  const page = await opened({ replies: { "/api/projects/last": { guest: false, last } } });
  await page.open("workshop");
  assert.equal(page.shown("make-carry"), false);
  await page.open("studios");
  assert.equal(page.shown("make-carry"), true);
  const guests = await opened({ replies: { "/api/projects/last": { guest: true, last: null } } });
  await guests.open("studios");
  assert.equal(guests.shown("make-carry"), false);
});
