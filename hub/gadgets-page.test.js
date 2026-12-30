// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lightsSays, padShapes } from "./gadgets-card.js";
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
const quietOne = { ...sofa, names: [...sofa.names, "lb"], buttons: { a: button("home") } };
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
  assert.deepEqual(usual, ["Top button (A)", "Second button (B)", "Third button (X)", "Bottom button (Y)", "Joystick"]);
  await page.click(cell(row(page), "Second button (B)"));
  assert.deepEqual([list(), page.shown("gadgets-form"), page.text("gadgets-form-title")], [[...usual.slice(0, 2), "gadgets-form", ...usual.slice(2)], true, "Second button (B)"]);
  assert.deepEqual([cell(row(page), "Second button (B)").getAttribute("aria-expanded"), row(page).querySelectorAll(".gp-key.gg-picked").length, page.page.activeElement?.id, page.page.scrolledInto?.id], ["true", 1, "gadgets-press", "gadgets-form"]);
  assert.match(ruleOf(".gg-list"), /grid-auto-flow: row dense;/, "a form after the left button leaves the right one where it was");
  assert.match(ruleOf(".gg-edit"), /grid-column: 1 \/ -1;/);
  await page.click(cell(row(page), "Second button (B)"));
  assert.deepEqual([list(), page.shown("gadgets-form"), page.page.activeElement === cell(row(page), "Second button (B)")], [usual, false, true]);
  await page.click(cell(row(page), "Top button (A)"));
  await page.click("gadgets-form-shut");
  assert.deepEqual([list(), page.shown("gadgets-form"), row(page).querySelectorAll(".gg-picked").length], [usual, false, 0]);
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET" && !one.path.includes("bluetooth")), []);
});

test("a button that does nothing yet, tapped on the drawing, opens the fold it's in with the form there", async () => {
  const page = await opened([quietOne]);
  const key = row(page).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith("Third button (X):"));
  await page.click(key);
  const fold = row(page).querySelector(".gg-spare");
  assert.deepEqual([openRows(page), fold.open, fold.contains(page.byId("gadgets-form")), page.text("gadgets-form-title")], [[true], true, true, "Third button (X)"]);
});

test("the list isn't drawn again under a form he's in, catches up once it's shut, and a gadget that goes, guests or a lockdown shut it", async () => {
  const page = await opened([pad, sofa]);
  const edit = async () => page.click(cell(row(page, 1), "Top button (A)"));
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
  await locked.click(cell(row(locked), "Top button (A)"));
  locked.replies["/api/gadgets"] = () => new Response(JSON.stringify({ error: "locked" }), { status: 423 });
  await locked.pass(6_000);
  assert.deepEqual([locked.byId("gadgets-form").hidden, locked.shown("gadgets-head"), locked.byId("gadgets-list").children.length], [true, false, 0]);
});

const held = () => {
  /** @type {(value: Response) => void} */
  let answer = () => undefined;
  const reply = () => new Promise((done) => void (answer = done));
  return { reply, answer: (/** @type {number} */ status, /** @type {object} */ body) => answer(new Response(JSON.stringify(body), { status })) };
};

test("a save or a back to default that lands late leaves the form he's moved on to alone, and says how it went beside the list", async () => {
  const changed = { ...sofa, changed: ["a"], buttons: { ...buttons, a: button("close") } };
  const page = await opened([changed]);
  for (const [method, start, failed, went] of [["PUT", () => page.byId("gadgets-form").requestSubmit(), "Couldn't save it", /^Top button \(A\) on Sofa controller: /], ["DELETE", () => page.byId("gadgets-one-default").click(), "Couldn't put it back", /^Top button \(A\) on Sofa controller is back to its default/]]) {
    for (const status of [200, 500]) {
      const late = held();
      page.replies[`${method} /api/gadgets/controller-1/buttons/a`] = late.reply;
      await page.click(cell(row(page), "Top button (A)"));
      /** @type {() => void} */ (start)();
      await page.settle();
      await page.click(cell(row(page), "Second button (B)"));
      assert.equal(page.byId("gadgets-save").disabled, false, "he can save the new one meanwhile");
      page.byId("gadgets-press").value = "home";
      late.answer(status, status === 200 ? { buttons: {}, changed: [] } : { error: "made up" });
      await page.settle();
      assert.deepEqual([page.shown("gadgets-form"), page.text("gadgets-form-title"), page.byId("gadgets-press").value, page.text("gadgets-form-status")], [true, "Second button (B)", "home", ""], `${method} ${status}`);
      if (status === 200) assert.match(page.text("gadgets-status"), /** @type {RegExp} */ (went));
      else assert.equal(page.text("gadgets-status"), `Top button (A) on Sofa controller: ${failed}: made up.`);
      await page.click("gadgets-form-shut");
    }
  }
});

test("coming out of guest mode opens nothing by itself", async () => {
  const page = await opened([pad, sofa]);
  page.replies["/api/gadgets"] = { guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null };
  await page.pass(6_000);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [pad, sofa] };
  await page.pass(6_000);
  assert.deepEqual(openRows(page), [false, false]);
});

test("something done to a gadget with a button's form open shuts the form and shows, and one that fails, or that ends after he's opened another, leaves the form", async () => {
  const ready = { ...sofa, changed: ["a"], buttons: { ...buttons, a: button("close") }, update: { ...quiet, runs: "0123456789ab", ready: true } };
  const acts = /** @type {const} */ ([["All buttons back to default", "DELETE /api/gadgets/controller-1/buttons", { buttons: {}, changed: [] }, { ...ready, changed: [], buttons }], ["Update now", "POST /api/gadgets/controller-1/update", { gadget: ready }, { ...ready, update: { ...ready.update, allowed: 600 } }]]);
  for (const [name, route, reply, after] of acts) {
    const page = await opened([ready]);
    const tap = async () => page.click(row(page).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === name));
    await page.click(cell(row(page), "Second button (B)"));
    page.replies[route] = () => new Response(JSON.stringify({ error: "made up" }), { status: 500 });
    await tap();
    assert.equal(page.shown("gadgets-form"), true, `${name} that fails`);
    const late = held();
    page.replies[route] = late.reply;
    await tap();
    await page.click(cell(row(page), "Top button (A)"));
    late.answer(200, reply);
    await page.settle();
    assert.deepEqual([page.shown("gadgets-form"), page.text("gadgets-form-title")], [true, "Top button (A)"], `${name} that's late`);
    page.replies[route] = reply;
    page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [after] };
    const before = row(page);
    await tap();
    assert.equal(page.shown("gadgets-form"), false, name);
    assert.notEqual(row(page), before, `${name} shows`);
  }
});

test("shutting the fold a form is in shuts the form, so the list goes on being drawn", async () => {
  const page = await opened([quietOne]);
  await page.click(row(page).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith("Third button (X):")));
  await page.click(row(page).querySelector(".gg-spare > summary"));
  assert.equal(page.byId("gadgets-form").hidden, true);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [{ ...quietOne, name: "Desk controller" }] };
  await page.pass(6_000);
  assert.equal(row(page).querySelector(".gg-name").textContent, "Desk controller");
});

test("leaving the page shuts a form, the phone's screen going off doesn't, and a gadget added while one is open opens once it's shut", async () => {
  const page = await opened([sofa]);
  await page.click(cell(row(page), "Top button (A)"));
  page.byId("gadgets-press").value = "home";
  page.page.hidden = true;
  page.page.dispatchEvent(pageEvent("visibilitychange"));
  page.page.hidden = false;
  page.page.dispatchEvent(pageEvent("visibilitychange"));
  await page.settle();
  assert.deepEqual([page.shown("gadgets-form"), page.byId("gadgets-press").value], [true, "home"]);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [sofa, { ...sofa, id: "controller-2", name: "New one" }] };
  await page.pass(6_000);
  assert.equal(page.byId("gadgets-list").children.length, 1);
  await page.click("gadgets-form-shut");
  assert.deepEqual(openRows(page), [false, true]);
  await page.click(cell(row(page, 1), "Top button (A)"));
  await page.open("home");
  await page.open("gadgets");
  assert.deepEqual([page.byId("gadgets-form").hidden, openRows(page)], [true, [false, true]]);
});

test("a connected controller with nothing behind three dots still says that a press lights it up", async () => {
  const one = { id: "0a1b2c3d", name: "Example USB pad", connected: 1, heardAt: at, seen: ["a"], changed: [], buttons: pad.buttons };
  const page = await opened([{ ...pad, from: one.name, told: true, plugged: 1, plain: false, padsFull: false, pads: [one] }]);
  await page.click(top(page, 1));
  const line = row(page, 1).querySelectorAll("p").find((/** @type {any} */ part) => part.textContent === lightsSays);
  assert.deepEqual([row(page, 1).querySelector(".gg-dots"), page.shown(line)], [null, true]);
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
  await page.click(cell(page.byId("gadgets-side"), "Top button (A)"));
  assert.equal(page.byId("gadgets-side").contains(page.byId("gadgets-form")), true);
  await page.click("gadgets-form-shut");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [pad, { ...sofa, name: "Desk controller" }] };
  await page.pass(6_000);
  assert.deepEqual(side(), ["Desk controller"], "drawn again, the old one doesn't stay beside it");
  wide = false;
  window.dispatchEvent(pageEvent("resize"));
  assert.deepEqual([side(), openRows(page), page.shown(row(page, 1).querySelector(".gg-detail"))], [[], [false, true], true]);
});

const steering = { up: button("menu-up"), down: button("menu-down"), left: button("menu-left"), right: button("menu-right") };
const partsOf = (/** @type {any} */ one) => [".gg-cell-name", ".gg-cell-does", ".gg-cell-held"].map((part) => one.querySelector(part)?.textContent ?? null);

test("a joystick is one cell; its box picks each way and the press in by a button of its own, saves only that one, and a tap on the drawing opens it at that way", async () => {
  const page = await opened([{ ...sofa, buttons: { ...buttons, ...steering, press: button("home") } }]);
  const stick = () => cell(row(page), "Joystick");
  assert.deepEqual([partsOf(stick()), stick().getAttribute("aria-label")], [["Joystick", "Move the highlight", "Pressed in: Home"], "Joystick: Move the highlight. Pressed in: Home"]);
  await page.click(stick());
  const ways = () => page.byId("gadgets-ways").children.map((/** @type {any} */ one) => [one.textContent, one.getAttribute("aria-label"), one.getAttribute("aria-pressed")].join(" / "));
  assert.deepEqual([page.shown("gadgets-ways"), page.text("gadgets-form-title"), ways()], [true, "Joystick up", ["Up / Joystick up / true", "Down / Joystick down / false", "Left / Joystick left / false", "Right / Joystick right / false", "Press in / Joystick, pressed in / false"]]);
  const way = (/** @type {number} */ at) => page.byId("gadgets-ways").children[at];
  await page.click(way(4));
  assert.deepEqual([page.text("gadgets-form-title"), page.byId("gadgets-press").value, page.page.activeElement === way(4), stick().getAttribute("aria-expanded"), stick().nextElementSibling === page.byId("gadgets-form")], ["Joystick, pressed in", "home", true, "true", true]);
  await page.click(way(4));
  assert.equal(page.shown("gadgets-form"), true, "the one that's picked doesn't shut the box");
  await page.click(stick());
  assert.equal(page.shown("gadgets-form"), false, "the cell does, whichever way is up");
  const key = (/** @type {string} */ name) => row(page).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith(`${name}:`));
  await page.click(key("Joystick left"));
  assert.deepEqual([page.text("gadgets-form-title"), stick().classList.contains("gg-picked"), row(page).querySelectorAll(".gp-key.gg-picked").length], ["Joystick left", true, 1]);
  page.replies["PUT /api/gadgets/controller-1/buttons/left"] = { button: "left", set: {}, changed: true };
  page.byId("gadgets-press").value = "home";
  page.byId("gadgets-form").requestSubmit();
  await page.settle();
  assert.deepEqual(page.asks.filter((one) => one.method === "PUT").map((one) => [one.path, one.body]), [["/api/gadgets/controller-1/buttons/left", { press: { move: "home" } }]]);
  await page.click(cell(row(page), "Top button (A)"));
  assert.equal(page.shown("gadgets-ways"), false, "a button on its own has no ways to pick");
});

test("a joystick set to mixed things says how many, a button's cap stands in for its name with the whole name still there to be read out, and a hold is on a line of its own", async () => {
  const page = await opened([{ ...sofa, buttons: { ...buttons, ...steering, left: button("home"), a: { press: { move: "home" }, hold: { move: "close" } } } }]);
  assert.deepEqual(partsOf(cell(row(page), "Joystick")), ["Joystick", "4 things", null]);
  const a = cell(row(page), "Top button (A)");
  assert.deepEqual([a.querySelector(".gg-cap").textContent, a.querySelector(".gg-cell-name").classList.contains("gg-unseen"), a.getAttribute("aria-label"), partsOf(a)], ["A", true, "Top button (A): Home. Held: Back", ["Top button (A)", "Home", "Held: Back"]]);
  assert.deepEqual([row(page).querySelector(".gg-spare"), cell(row(page), "Third button (X)").classList.contains("gg-idle"), a.classList.contains("gg-idle")], [null, true, false], "one or two that do nothing stay in their places, dim");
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
  for (const [rule, side] of [[".gg-set > summary", 52], [".gg-row", 68], [".gg-cell", 44], [".gg-way", 44], [".gg-spare > summary", 48], [".gg-field select,\n.gg-field input", 44], [".gg-edit-foot > button", 44]]) assert.ok(ruleOf(String(rule)).includes(`min-height: ${side}px;`), String(rule));
  for (const rule of [".gg-dots", ".gg-add"]) assert.match(ruleOf(rule), /width: 44px;\n  height: 44px;/, rule);
  for (const name of [".gg-detail", ".gg-more", ".gg-edit", ".gg-field", ".gg-head", ".gg-add", ".gg-extra"]) assert.ok(new RegExp(`\\${name}\\[hidden\\][^{]*\\{\\n  display: none;`).test(css), `${name} hides`);
});
