// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { padShapes } from "./gadgets-card.js";
import { kindLine, rowPicture, stateOf } from "./gadgets-row.js";
import { picoDrawing } from "./gadgets-shapes.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */

const { "/api/gadgets": fromTheApi } = /** @type {any} */ (pageReplies());
const [pad] = fromTheApi.gadgets;
const at = "2026-12-14T08:05:00.000Z";
const now = Date.parse(at);
const version = "2d277845a096";
const quiet = { runs: version, heardAt: at, ready: false, allowed: 0, last: null, board: null };
const button = (/** @type {string} */ move) => ({ press: { move } });
const buttons = { up: button("menu-up"), down: button("menu-down"), left: button("previous-page"), a: button("home"), b: button("close") };
const sofa = { id: "controller-1", name: "Sofa controller", kind: "controller", parts: ["screen"], addedAt: "2026-12-13T19:00:00.000Z", tokenAt: "2026-12-13T19:10:00.000Z", heardAt: at, from: null, seen: [], changed: [], defaults: buttons, inMenu: {}, names: ["up", "down", "left", "right", "press", "a", "b", "x", "y"], buttons, labels: {}, version, update: quiet };
const kinds = { kinds: [{ id: "controller", name: "Controller", parts: ["screen"] }], parts: [{ id: "screen", name: "Screen", kinds: ["controller"] }], options: [], rootThere: true };
const css = readFileSync(new URL("./gadgets-page.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");

const opened = async (/** @type {any[]} */ gadgets = [pad, sofa], /** @type {Record<string, unknown>} */ around = {}) => {
  const page = await openPage({ replies: { ...pageReplies(), "/api/gadgets": { ...fromTheApi, gadgets }, "/api/gadgets/pico": kinds }, around });
  await page.open("gadgets");
  return page;
};
const row = (/** @type {Page} */ page, place = 0) => page.byId("gadgets-list").children[place];
const top = (/** @type {Page} */ page, place = 0) => row(page, place).querySelector(".gg-row");
const openRows = (/** @type {Page} */ page) => page.byId("gadgets-list").children.map((/** @type {any} */ one) => one.querySelector(".gg-row").getAttribute("aria-expanded") === "true");
const cell = (/** @type {any} */ inside, /** @type {string} */ name) => inside.querySelectorAll(".gg-cell").find((/** @type {any} */ one) => one.querySelector(".gg-cell-name").textContent === name);
const ruleOf = (/** @type {string} */ name) => css.slice(css.indexOf(`\n${name} {\n`)).split("}")[0];

test("every gadget is one shut row with its picture, name, kind and how it is; a tap opens it, a second shuts it, and only one is open", async () => {
  const page = await opened();
  const says = page.byId("gadgets-list").children.map((/** @type {any} */ one) => [".gg-name", ".gg-kind", ".gg-state"].map((part) => one.querySelector(part).textContent));
  assert.deepEqual(says, [["Game pad", "Example Controller", "Just used"], ["Sofa controller", "Controller", "On"]]);
  assert.deepEqual([page.text("gadgets-count"), page.shown("gadgets-add"), page.byId("gadgets-list").querySelectorAll(".gg-pic").length], ["2", true, 2]);
  assert.deepEqual([openRows(page), page.shown(row(page).querySelector(".gg-detail")), page.shown(row(page, 1).querySelector(".gg-detail"))], [[false, false], false, false]);
  await page.click(top(page));
  assert.deepEqual([openRows(page), page.shown(row(page).querySelector(".gp-pad"))], [[true, false], true]);
  assert.equal(page.page.scrolledInto, row(page));
  await page.click(top(page, 1));
  assert.deepEqual([openRows(page), page.shown(row(page).querySelector(".gg-detail")), page.shown(row(page, 1).querySelector(".gg-detail"))], [[false, true], false, true]);
  await page.click(top(page, 1));
  assert.deepEqual(openRows(page), [false, false]);
});

test("an open row stays open, with its three dots, when the list is drawn again, and one that's just been added opens by itself", async () => {
  const page = await opened([pad, sofa]);
  await page.click(top(page, 1));
  await page.click(row(page, 1).querySelector(".gg-dots"));
  const before = row(page, 1);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [pad, { ...sofa, name: "Desk controller" }] };
  await page.pass(6_000);
  assert.notEqual(row(page, 1), before);
  assert.deepEqual([openRows(page), page.shown(row(page, 1).querySelector(".gg-more"))], [[false, true], true]);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [pad, sofa, { ...sofa, id: "controller-2", name: "New one" }] };
  await page.pass(6_000);
  assert.deepEqual([openRows(page), page.text("gadgets-count")], [[false, false, true], "3"]);
});

test("the rarer things wait behind the row's three dots, but Set it up and Update now never do", async () => {
  const page = await opened([{ ...sofa, tokenAt: sofa.addedAt, heardAt: null, update: undefined }, { ...sofa, id: "controller-2", update: { ...quiet, runs: "0123456789ab", ready: true } }]);
  const named = (/** @type {number} */ place, /** @type {string} */ words) => row(page, place).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === words);
  assert.deepEqual([0, 1].map((one) => row(page, one).querySelector(".gg-state").textContent), ["Not set up", "Update ready"]);
  await page.click(top(page));
  assert.deepEqual([page.shown(named(0, "Set it up")), page.shown(named(0, "Remove"))], [true, false]);
  await page.click(row(page).querySelector(".gg-dots"));
  assert.equal(page.shown(named(0, "Remove")), true);
  await page.click(top(page, 1));
  assert.deepEqual([page.shown(named(1, "Update now")), page.shown(named(1, "Set it up again")), page.shown(named(1, "New token"))], [true, false, false]);
  await page.click(row(page, 1).querySelector(".gg-dots"));
  assert.deepEqual(["Set it up again", "New token", "Remove"].map((words) => page.shown(named(1, words))), [true, true, true]);
});

test("a button's form opens straight after it and full width, so no other button moves; the button again, or its cross, shuts it with nothing sent", async () => {
  const page = await opened([sofa]);
  await page.click(top(page));
  const list = () => row(page).querySelector(".gg-list").children.map((/** @type {any} */ one) => one.id || one.querySelector(".gg-cell-name").textContent);
  const usual = list();
  assert.equal(usual.length, 5);
  await page.click(cell(row(page), "Joystick down"));
  assert.deepEqual([list(), page.shown("gadgets-form"), page.text("gadgets-form-title")], [[...usual.slice(0, 2), "gadgets-form", ...usual.slice(2)], true, "Joystick down"]);
  assert.deepEqual([cell(row(page), "Joystick down").getAttribute("aria-expanded"), row(page).querySelectorAll(".gp-key.gg-picked").length, page.page.activeElement?.id, page.page.scrolledInto?.id], ["true", 1, "gadgets-press", "gadgets-form"]);
  assert.match(ruleOf(".gg-list"), /grid-auto-flow: row dense;/, "a form after the left button leaves the right one where it was");
  assert.match(ruleOf(".gg-edit"), /grid-column: 1 \/ -1;/);
  await page.click(cell(row(page), "Joystick down"));
  assert.deepEqual([list(), page.shown("gadgets-form"), page.page.activeElement === cell(row(page), "Joystick down")], [usual, false, true]);
  await page.click(cell(row(page), "Joystick up"));
  await page.click("gadgets-form-shut");
  assert.deepEqual([list(), page.shown("gadgets-form"), row(page).querySelectorAll(".gg-picked").length], [usual, false, 0]);
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET" && !one.path.includes("bluetooth")), []);
});

test("a button that does nothing yet, tapped on the drawing, opens the fold it's in with the form there", async () => {
  const page = await opened([sofa]);
  const key = row(page).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith("Third button (X):"));
  await page.click(key);
  const fold = row(page).querySelector(".gg-spare");
  assert.deepEqual([openRows(page), fold.open, fold.contains(page.byId("gadgets-form")), page.text("gadgets-form-title")], [[true], true, true, "Third button (X)"]);
});

test("the list isn't drawn again under a form he's in, catches up once it's shut, and a gadget that goes, guests or a lockdown shut it", async () => {
  const page = await opened([pad, sofa]);
  const edit = async () => page.click(cell(row(page, 1), "Joystick up"));
  await edit();
  page.byId("gadgets-press").value = "home";
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [pad, { ...sofa, name: "Desk controller" }] };
  await page.pass(6_000);
  assert.deepEqual([page.shown("gadgets-form"), page.byId("gadgets-press").value, row(page, 1).querySelector(".gg-name").textContent], [true, "home", "Sofa controller"]);
  await page.click("gadgets-form-shut");
  assert.equal(row(page, 1).querySelector(".gg-name").textContent, "Desk controller");
  await edit();
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [pad] };
  await page.pass(6_000);
  assert.deepEqual([page.byId("gadgets-form").hidden, page.byId("gadgets-list").children.length], [true, 1]);
  await page.click(cell(row(page), "A"));
  page.replies["/api/gadgets"] = { guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null };
  await page.pass(6_000);
  assert.deepEqual([page.byId("gadgets-form").hidden, page.shown("gadgets-head"), page.byId("gadgets-list").children.length], [true, false, 0]);
  const locked = await opened([sofa]);
  await locked.click(cell(row(locked), "Joystick up"));
  locked.replies["/api/gadgets"] = () => new Response(JSON.stringify({ error: "locked" }), { status: 423 });
  await locked.pass(6_000);
  assert.deepEqual([locked.byId("gadgets-form").hidden, locked.shown("gadgets-head"), locked.byId("gadgets-list").children.length], [true, false, 0]);
});

test("on a wide window the open gadget sits beside the list, one is always open, and a narrow one puts it back in its row", async () => {
  let wide = true;
  const page = await opened([pad, sofa], { matchMedia: (/** @type {string} */ asked) => ({ matches: asked === "(min-width: 1000px)" && wide }) });
  const side = () => page.byId("gadgets-side").children.map((/** @type {any} */ one) => one.querySelector(".gg-detail-name").textContent);
  assert.deepEqual([side(), openRows(page), row(page).querySelector(".gg-detail")], [["Game pad"], [true, false], null]);
  await page.click(top(page, 1));
  assert.deepEqual([side(), openRows(page), row(page).querySelector(".gg-detail") !== null], [["Sofa controller"], [false, true], true]);
  await page.click(top(page, 1));
  assert.deepEqual(side(), ["Sofa controller"]);
  await page.click(cell(page.byId("gadgets-side"), "Joystick up"));
  assert.equal(page.byId("gadgets-side").contains(page.byId("gadgets-form")), true);
  await page.click("gadgets-form-shut");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [pad, { ...sofa, name: "Desk controller" }] };
  await page.pass(6_000);
  assert.deepEqual(side(), ["Desk controller"], "drawn again, the old one doesn't stay beside it");
  wide = false;
  window.dispatchEvent(pageEvent("resize"));
  assert.deepEqual([side(), openRows(page), page.shown(row(page, 1).querySelector(".gg-detail"))], [[], [false, true], true]);
});

test("on a wide window a lockdown takes away the open gadget beside the list too", async () => {
  const page = await opened([sofa], { matchMedia: (/** @type {string} */ asked) => ({ matches: asked === "(min-width: 1000px)" }) });
  assert.equal(page.byId("gadgets-side").children.length, 1);
  page.replies["/api/gadgets"] = () => new Response(JSON.stringify({ error: "locked" }), { status: 423 });
  await page.pass(6_000);
  assert.deepEqual([page.byId("gadgets-side").children.length, page.byId("gadgets-list").children.length], [0, 0]);
});

test("Bluetooth and the wall's menu are two half-width dropdowns above the gadgets, one open at a time, and nothing here sticks as the page scrolls", async () => {
  const page = await opened();
  const ids = page.byId("gadgets-card").querySelectorAll("[id]").map((/** @type {any} */ one) => one.id);
  const order = ["gadgets-bluetooth", "gadgets-menu", "gadgets-head", "gadgets-list", "gadgets-boards"].map((id) => ids.indexOf(id));
  assert.deepEqual(order, [...order].sort((one, other) => one - other));
  const [bluetooth, menu] = [page.byId("gadgets-bluetooth"), page.byId("gadgets-menu")];
  assert.deepEqual([bluetooth, menu].map((one) => [one.open, one.querySelector("summary").querySelectorAll(".gg-icon").length]), [[false, 1], [false, 1]]);
  await page.click(bluetooth.querySelector("summary"));
  await page.click(menu.querySelector("summary"));
  assert.deepEqual([bluetooth.open, menu.open], [false, true]);
  await page.click(bluetooth.querySelector("summary"));
  assert.deepEqual([bluetooth.open, menu.open], [true, false]);
  assert.match(ruleOf(".gg-sets"), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(css, /position:\s*(?:sticky|fixed)/);
  assert.match(html, /<link rel="stylesheet" href="app-look\.css">\n\s*<link rel="stylesheet" href="gadgets-page\.css">/);
});

test("how a gadget is fits in a word or two, and never says off of one that may only be asleep", () => {
  const says = (/** @type {object} */ more, off = false, when = now) => {
    const { words, on } = stateOf({ ...sofa, ...more }, when, off);
    return [words, on];
  };
  assert.deepEqual([says({}), says({}, false, now + 90_000), says({}, true)], [["On", true], ["Not on", false], ["Switched off", false]]);
  assert.deepEqual([says({ stuck: ["a"] }), says({ stuck: ["key-1"] }), says({ update: { ...quiet, ready: true, allowed: 90 } })], [["Key stuck", true], ["On", true], ["Updating", true]]);
  const pads = (/** @type {object} */ more) => {
    const { words, on } = stateOf({ ...pad, ...more }, now);
    return [words, on];
  };
  const one = { id: "0a1b2c3d", name: "Example USB pad", connected: 1, heardAt: null, seen: [], changed: [], buttons: {} };
  assert.deepEqual([pads({ told: true, plugged: 2, pads: [one] }), pads({ told: true, plugged: 0, pads: [one] }), pads({ told: false, plugged: 0, pads: [one] })], [["2 on", true], ["None on", false], ["Not known", false]]);
  assert.deepEqual([pads({ pad: one.id, told: true, connected: 1 }), pads({ pad: one.id, told: true, connected: 0 }), pads({ heardAt: at }), pads({ heardAt: null })], [["On", true], ["Not on", false], ["Just used", true], ["Not lately", false]]);
  assert.deepEqual([kindLine({ ...pad, pads: [one] }, kinds), kindLine({ ...pad, pad: one.id }, kinds), kindLine({ ...pad, from: null }, kinds), kindLine({ ...sofa, name: "Controller" }, kinds), kindLine(sofa, null)], ["Every controller", "Game pad", "Joined through the server", "Screen", "A gadget"]);
});

test("the row says it's gone quiet without the list being drawn again", async () => {
  const page = await opened([sofa]);
  const before = row(page);
  assert.deepEqual([before.querySelector(".gg-state").textContent, before.classList.contains("is-on")], ["On", true]);
  await page.pass(100_000, 5_000);
  assert.deepEqual([row(page) === before, before.querySelector(".gg-state").textContent, before.classList.contains("is-on")], [true, "Not on", false]);
});

test("a row's picture is the gadget's own drawing made small: every button, no letters, nothing to tap, and only its case where the drawing is wider", async () => {
  await opened();
  const small = /** @type {any} */ (rowPicture({ viewBox: "0 0 320 216", body: "M0 0", marks: "", still: [], shapes: padShapes, full: false }));
  assert.deepEqual([small.querySelectorAll(".gg-pic-key").length, small.querySelectorAll("text").length, small.querySelectorAll("[role]").length, small.getAttribute("aria-hidden"), small.getAttribute("viewBox")], [padShapes.length, 0, 0, "true", "0 0 320 216"]);
  const phone = picoDrawing({ kind: "oldphone", name: "Old phone" });
  assert.equal(/** @type {any} */ (rowPicture(phone)).getAttribute("viewBox"), "76 0 168 300");
  const board = picoDrawing({ kind: "later", name: "Later", parts: ["one", "two"] });
  assert.deepEqual([board.tight, board.viewBox.split(" ")[3] > "128"], ["2 8 304 112", true]);
});

test("every new thing to tap is at least 44px, and what's hidden stays hidden", () => {
  for (const [rule, side] of [[".gg-set > summary", 52], [".gg-row", 68], [".gg-cell", 48], [".gg-spare > summary", 48], [".gg-field select,\n.gg-field input", 44], [".gg-edit-foot > button", 44]]) assert.ok(ruleOf(String(rule)).includes(`min-height: ${side}px;`), String(rule));
  for (const rule of [".gg-dots", ".gg-add"]) assert.match(ruleOf(rule), /width: 44px;\n  height: 44px;/, rule);
  for (const name of [".gg-detail", ".gg-more", ".gg-edit", ".gg-field", ".gg-head", ".gg-add", ".gg-extra"]) assert.ok(new RegExp(`\\${name}\\[hidden\\][^{]*\\{\\n  display: none;`).test(css), `${name} hides`);
});
