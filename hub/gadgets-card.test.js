// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { backlogMs, buttonName, changeMostMs, controllersOf, drawings, eachItsOwnSays, goneFromWall, goneSays, guestSays, heardLine, helpLine, isAsking, isButtonSet, isGadget, isGadgetsReply, isLiveReply, isMovesReply, joinCommand, joinsAgain, kindsEveryMs, listedButtons, litForMs, spareButtons, spareSays, liveStartMs, nearestTo, nearTapPx, namesEveryMs, neverHeardSays, noGadgetsSays, notPressedSays, nothingSays, notToldSays, offered, tooSlowSays, padShapes, padsFullSays, pagesFrom, plainSays, quietSays, refFrom, refWords, sameSet, scenesFrom, setWords, tokenNote, underHeadings } from "./gadgets-card.js";
import { iconNames } from "./icons.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { cardRules, guestCards, pageOf, pages, sheets } from "./sections.js";

const defaults = {
  "dpad-left": { press: { move: "previous-page" } },
  "stick-left": { press: { move: "previous-page" } },
  "dpad-right": { press: { move: "next-page" } },
  "stick-right": { press: { move: "next-page" } },
  "dpad-up": { press: { move: "menu-up" } },
  "dpad-down": { press: { move: "menu-down" } },
  a: { press: { move: "pick" } },
  b: { press: { move: "close" } },
  y: { press: { move: "home" } },
  rt: { press: { move: "talk" }, hold: { move: "talk" } },
};

const names = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "xbox", "ls", "rs", "share", "dpad-up", "dpad-down", "dpad-left", "dpad-right", "stick-up", "stick-down", "stick-left", "stick-right", "rstick-up", "rstick-down", "rstick-left", "rstick-right"];

const fromTheApi = {
  gadgets: [
    { id: "pad-1", name: "Game pad", kind: "pad", addedAt: "2026-12-13T19:00:00.000Z", tokenAt: "2026-12-13T19:00:00.000Z", heardAt: "2026-12-14T08:04:30.000Z", from: "Example Controller", seen: ["a", "dpad-right", "key-13a"], buttons: { ...defaults, view: { press: { move: "open-page", with: "train" } }, x: {} }, changed: ["view", "x"], defaults, inMenu: { b: { press: { move: "menu-close" } } }, names },
  ],
  kinds: ["pad"],
  most: 16,
  asking: null,
};

const table = {
  moves: [
    { id: "next-page", name: "Next page", suits: ["press"], group: "wall", there: true },
    { id: "previous-page", name: "Previous page", suits: ["press"], group: "wall", there: true },
    { id: "close", name: "Back", suits: ["press", "hold"], group: "wall", there: true },
    { id: "home", name: "Home", suits: ["press", "hold"], group: "wall", there: true },
    { id: "open-page", name: "Open a page", suits: ["press", "hold"], takes: "page", group: "wall", there: true },
    { id: "pick", name: "Pick what's highlighted", suits: ["press"], group: "tv", there: false },
    { id: "menu-up", name: "Menu: up", suits: ["press"], group: "tv", there: false },
    { id: "menu-down", name: "Menu: down", suits: ["press"], group: "tv", there: false },
    { id: "menu-close", name: "Close the menu", suits: ["press"], group: "tv", there: false },
    { id: "scene", name: "Set a room scene", suits: ["press", "hold"], takes: "scene", group: "house", there: true },
    { id: "lights-off", name: "Lights off", suits: ["press", "hold"], group: "house", there: true },
    { id: "lights-dim", name: "Dim the lights to", suits: ["press", "hold", "dial"], takes: "percent", group: "house", there: true },
    { id: "timer", name: "Start a timer", suits: ["press", "hold"], takes: "minutes", group: "house", there: true },
    { id: "talk", name: "Hold to talk", suits: ["press", "hold"], group: "jarvis", there: true },
    { id: "louder", name: "Jarvis louder", suits: ["press", "dial"], group: "jarvis", there: true },
  ],
  never: ["door", "print", "unmute"],
};

const [pad] = fromTheApi.gadgets;
const narrowestDrawing = 258;
const desk = { ...pad, id: "shortcuts-1", name: "Desk keys", kind: "later", names: ["k1", "k2"], buttons: { k1: { press: { move: "home" } } }, defaults: {}, inMenu: {}, changed: ["k1"], seen: [] };
const asking = { ask: "abcdefghijklmnopqrstuv", code: "0482", kind: "pad", name: "Game pad", seconds: 97, allowed: false };
const token = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO_-";
const now = Date.parse("2026-12-14T08:05:00.000Z");
const choices = { pages: [{ id: "train", name: "Your trains" }], scenes: [{ id: "film", name: "film" }] };
const byCable = { id: "0a1b2c3d", name: "Example USB pad", connected: 1, heardAt: "2026-12-14T08:04:30.000Z", seen: ["a"], changed: ["view"], buttons: { ...defaults, view: { press: { move: "open-page", with: "train" } } } };
const byAir = { id: "4e5f6a7b", name: "Example Bluetooth pad", connected: 0, heardAt: "2026-12-13T21:05:00.000Z", seen: [], changed: [], buttons: defaults };
const several = { ...pad, heardAt: "2026-12-14T08:04:30.000Z", from: "Example USB pad", told: true, plugged: 1, plain: false, padsFull: false, pads: [byCable, byAir] };
const live = (/** @type {number} */ seq, /** @type {[string, string][]} */ presses, heardAt = "2026-12-14T08:05:01.000Z") => ({ seq, presses: presses.map(([button, action], at) => ({ seq: seq - presses.length + at + 1, button, action, at: heardAt })), heardAt });
const opened = async (/** @type {Record<string, unknown>} */ more = {}) => {
  const page = await openPage({ replies: { ...pageReplies(), ...more } });
  await page.open("gadgets");
  return page;
};
const row = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page, at = 0) => page.byId("gadgets-list").children[at];
const keyOf = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page, /** @type {string} */ name) => row(page).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith(`${buttonName("pad", name)}:`));
const listed = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page) => row(page).querySelector(".gg-list").querySelectorAll(".gg-cell").map((/** @type {any} */ one) => [one.querySelector(".gg-cell-name").textContent, one.querySelector(".gg-cell-does").textContent]);

test("the phone takes only a gadgets reply, a list of moves and a live answer of the hub's own shapes, and names nobody can read are refused", () => {
  assert.equal(isGadgetsReply(fromTheApi), true);
  assert.equal(isGadgetsReply({ ...fromTheApi, asking }), true);
  assert.equal(isGadgetsReply({ guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null }), true);
  assert.equal(isGadgetsReply({ ...fromTheApi, gadgets: [{ ...pad, kind: "shortcuts", screen: { lines: 2 } }] }), true, "a later kind of gadget, with more of its own, is still read");
  for (const odd of [null, [], {}, { ...fromTheApi, gadgets: "none" }, { ...fromTheApi, gadgets: [pad, pad] }, { ...fromTheApi, guest: false }, { ...fromTheApi, asking: { ...asking, code: "12345" } }, { ...fromTheApi, gadgets: Array.from({ length: 17 }, (_, at) => ({ ...pad, id: `pad-${at}` })) }]) assert.equal(isGadgetsReply(odd), false, JSON.stringify(odd)?.slice(0, 60));
  for (const bad of [{ ...pad, id: "Pad 1" }, { ...pad, name: "a\u202eb" }, { ...pad, name: "" }, { ...pad, name: "n".repeat(41) }, { ...pad, from: "f".repeat(61) }, { ...pad, from: "a\u0007b" }, { ...pad, heardAt: "today" }, { ...pad, seen: ["A"] }, { ...pad, buttons: { a: { press: { move: "<b>" } } } }, { ...pad, buttons: { a: { tap: { move: "home" } } } }, { ...pad, version: "newest" }, { ...pad, labels: { "tag-0123456789": "a\u202eb" } }, { ...pad, changed: "view" }, { ...pad, kind: "Pad!" }]) assert.equal(isGadget(bad), false, JSON.stringify(bad).slice(0, 80));
  for (const bad of [{ ...asking, ask: "short" }, { ...asking, code: "48 2" }, { ...asking, name: "a\u200bb" }, { ...asking, allowed: "yes" }]) assert.equal(isAsking(bad), false, JSON.stringify(bad));
  assert.deepEqual([isButtonSet({}), isButtonSet({ press: { move: "home" } }), isButtonSet({ hold: { move: "timer", with: 10 } }), isButtonSet({ press: { move: "home", extra: 1 } }), isButtonSet({ press: { move: "open-page", with: "a\u202eb" } })], [true, true, true, false, false]);
  assert.equal(isMovesReply(table), true);
  for (const odd of [null, { moves: [] }, { ...table, never: ["Door!"] }, { ...table, moves: [{ ...table.moves[0], name: "a\u202eb" }] }, { ...table, moves: [{ ...table.moves[0], suits: ["shake"] }] }, { ...table, moves: [{ ...table.moves[0], there: "yes" }] }, { ...table, moves: [{ ...table.moves[0], notFor: "test" }] }]) assert.equal(isMovesReply(odd), false, JSON.stringify(odd)?.slice(0, 60));
  assert.equal(isLiveReply(live(3, [["a", "down"]])), true);
  for (const odd of [null, { seq: -1, presses: [], heardAt: null }, { seq: 1, presses: [{ button: "<a>", action: "down" }], heardAt: null }, { seq: 1, presses: "none", heardAt: null }, { seq: 1, presses: [], heardAt: "now" }]) assert.equal(isLiveReply(odd), false, JSON.stringify(odd));
});

test("the drawing has every button the pad service names, each once and each named in plain words, and nothing it doesn't", () => {
  const service = readFileSync(new URL("../api/src/modules/gadgets/defaults.ts", import.meta.url), "utf8");
  const sent = JSON.parse(/export const padButtons = (\[[^\]]+\])/.exec(service)?.[1] ?? "[]");
  assert.ok(sent.length >= 26);
  assert.deepEqual(padShapes.map((shape) => shape.button).sort(), [...sent].sort());
  assert.deepEqual([...names].sort(), [...sent].sort(), "the fixture is the service's list too");
  assert.equal(drawings.pad, padShapes);
  const plain = sent.map((/** @type {string} */ one) => buttonName("pad", one));
  assert.equal(new Set(plain).size, sent.length);
  for (const name of plain) assert.doesNotMatch(name, /^Button /, name);
  assert.deepEqual([buttonName("pad", "xbox"), buttonName("pad", "ls"), buttonName("pad", "rstick-left"), buttonName("pad", "menu"), buttonName("pad", "key-13a"), buttonName("shortcuts", "a")], ["Middle button", "Left stick, pressed in", "Right stick left", "Menu button (three lines)", "Button key-13a", "Button a"]);
  const card = ["./gadgets-card.js", "./gadgets-shapes.js"].map((name) => readFileSync(new URL(name, import.meta.url), "utf8")).join("");
  assert.doesNotMatch(card, /xbox\.com|microsoft|<image|href/i, "the drawing is the page's own shapes, with nobody's artwork or logo");
});

test("a tap just beside a button on the picture is that button's, the nearest one's between two, and one well away from them all is nobody's", async () => {
  const boxes = [{ left: 100, right: 115, top: 50, bottom: 65 }, { left: 140, right: 155, top: 50, bottom: 65 }];
  assert.deepEqual([nearestTo(boxes, 108, 57), nearestTo(boxes, 122, 57), nearestTo(boxes, 134, 57), nearestTo(boxes, 108, 65 + nearTapPx), nearestTo(boxes, 108, 66 + nearTapPx), nearestTo(boxes, 60, 20), nearestTo([], 1, 1)], [0, 0, 1, 0, -1, -1, -1]);
  const page = await opened();
  const svg = row(page).querySelector(".gp-pad");
  svg.querySelectorAll(".gp-key").forEach((/** @type {any} */ one, /** @type {number} */ i) => Object.assign(one.box, { left: i * 40, top: 100, width: 15, height: 15 }));
  const tap = async (/** @type {any} */ on, /** @type {number} */ x, /** @type {number} */ y) => {
    on.dispatchEvent(pageEvent("click", { clientX: x, clientY: y }));
    await page.settle();
    const words = page.shown("gadgets-form") ? page.text("gadgets-form-title") : null;
    if (words !== null) await page.click("gadgets-form-shut");
    return words;
  };
  const third = padShapes[2].button;
  assert.equal(await tap(svg, 100, 107), buttonName("pad", third));
  assert.equal(await tap(svg, 100, 300), null);
  assert.equal(await tap(keyOf(page, third), 7, 107), buttonName("pad", third), "a tap on a button itself is that one's, whatever else is near");
});

test("what a button does is said in plain words, with the page's own name, and a button set to something that's gone says so", () => {
  assert.equal(setWords(undefined, table.moves, choices), nothingSays);
  assert.equal(setWords({}, table.moves, choices), nothingSays);
  assert.equal(setWords({ press: { move: "next-page" } }, table.moves, choices), "Next page");
  assert.equal(setWords({ press: { move: "talk" }, hold: { move: "talk" } }, table.moves, choices), "Hold to talk");
  assert.equal(setWords({ press: { move: "home" }, hold: { move: "lights-off" } }, table.moves, choices), "Press: Home \u00b7 Hold: Lights off");
  assert.equal(setWords({ hold: { move: "timer", with: 10 } }, table.moves, choices), "Hold: Start a timer: 10 minutes");
  assert.equal(refWords({ move: "timer", with: 1 }, table.moves, choices), "Start a timer: 1 minute");
  assert.equal(refWords({ move: "open-page", with: "train" }, table.moves, choices), "Open a page: Your trains");
  assert.equal(refWords({ move: "open-page", with: "sky" }, table.moves, choices), `Open a page: sky (${goneFromWall})`);
  assert.equal(refWords({ move: "open-page", with: "sky" }, table.moves, { pages: [], scenes: [] }), "Open a page: sky", "with no list of pages to hand nothing is called gone");
  assert.equal(refWords({ move: "scene", with: "film" }, table.moves, choices), "Set a room scene: film");
  assert.equal(refWords({ move: "lights-dim", with: 40 }, table.moves, choices), "Dim the lights to 40%");
  assert.equal(refWords({ move: "open-the-door" }, table.moves, choices), goneSays);
  assert.deepEqual([sameSet({ press: { move: "home" } }, { press: { move: "home" } }), sameSet({}, undefined), sameSet({ press: { move: "timer", with: 5 } }, { press: { move: "timer", with: 6 } }), sameSet({ press: { move: "home" } }, { hold: { move: "home" } })], [true, true, false, false]);
  assert.equal(heardLine(pad, now), "Heard just now, as Example Controller");
  assert.equal(heardLine({ ...pad, from: null, heardAt: "2026-12-14T07:30:00.000Z" }, now), "Last heard 07:30");
  assert.equal(heardLine({ ...pad, heardAt: "2026-12-13T21:05:00.000Z" }, now), "Last heard 13 Dec, 21:05, as Example Controller");
  assert.equal(heardLine({ ...pad, heardAt: null }, now), neverHeardSays);
});

test("only moves that suit a press are offered for a press and only ones that suit a hold for a hold, never one on the never-list or one whose extra choice the page can't ask for", () => {
  const more = [...table.moves, { id: "open-door", name: "Open the door", suits: ["press", "hold"], group: "house", there: true }, { id: "unmute", name: "Unmute", suits: ["press"], group: "jarvis", there: true }, { id: "paint", name: "Paint the lights", suits: ["press"], takes: "colour", group: "house", there: true }];
  const press = offered(more, table.never, "press").map((move) => move.id);
  const hold = offered(more, table.never, "hold").map((move) => move.id);
  assert.deepEqual(press, table.moves.map((move) => move.id));
  assert.deepEqual(hold, ["close", "home", "open-page", "scene", "lights-off", "lights-dim", "timer", "talk"]);
  assert.equal(offered(more, [], "press").some((move) => move.id === "open-door"), true, "it's the hub's never-list that takes it out");
  assert.deepEqual(refFrom("", "", "", table.moves), null);
  assert.deepEqual(refFrom("home", "train", "7", table.moves), { move: "home" });
  assert.deepEqual(refFrom("open-page", "train", "", table.moves), { move: "open-page", with: "train" });
  assert.deepEqual(refFrom("scene", "film", "", table.moves), { move: "scene", with: "film" });
  assert.deepEqual(refFrom("timer", "", " 25 ", table.moves), { move: "timer", with: 25 });
  assert.deepEqual(refFrom("lights-dim", "", "0", table.moves), { move: "lights-dim", with: 0 });
  for (const [move, choice, number] of [["open-page", "", ""], ["open-page", "Not A Page", ""], ["scene", "", ""], ["timer", "", "0"], ["timer", "", "181"], ["timer", "", "ten"], ["lights-dim", "", "101"], ["lights-dim", "", "-5"], ["unmute", "", ""]]) assert.equal(typeof refFrom(move, choice, number, table.moves), "string", `${move}|${choice}|${number}`);
  assert.deepEqual(pagesFrom(pageReplies()["/api/wall/pages"]).map((one) => one.id), ["train", "weather", "mail"]);
  assert.deepEqual(pagesFrom({ pages: [{ id: "train", title: "Your trains", listed: false }, { id: "Bad Id", title: "x" }, { id: "sky", title: "a\u202eb" }, { id: "sky", title: "The sky" }] }), [{ id: "sky", name: "The sky" }]);
  assert.deepEqual(scenesFrom({ scenes: [{ id: "film", name: "film" }, { id: "Not One", name: "x" }, { id: "reading", name: "" }] }), [{ id: "film", name: "film" }]);
  assert.deepEqual([pagesFrom(null), scenesFrom({ scenes: "none" })], [[], []]);
});

test("a long list of moves is easy to look down: what you do on the wall first, with Back and Home there, then pages, the room and Jarvis, and a kind from a newer hub still shows, last", () => {
  const more = [...table.moves, ...["up", "down", "left", "right"].map((way) => ({ id: `menu-${way}`, name: `Move the highlight ${way}`, suits: ["press"], group: "tv", there: true })), { id: "all-of-it", name: "Everything you can do with it", suits: ["press", "hold"], group: "tv", there: true }, { id: "what-buttons-do", name: "What every button does here", suits: ["press", "hold"], group: "tv", there: true }];
  const under = underHeadings([{ id: "later", name: "Later", suits: ["press"], group: "garden", there: true }, ...more.filter((move) => !table.moves.slice(5, 8).includes(/** @type {any} */ (move)))]).map(([heading, list]) => [heading, list.map((move) => move.name)]);
  assert.deepEqual(under, [
    ["On the wall", ["Back", "Home", "Close the menu", "Move the highlight up", "Move the highlight down", "Move the highlight left", "Move the highlight right", "Everything you can do with it", "What every button does here"]],
    ["Pages and tabs", ["Next page", "Previous page", "Open a page"]],
    ["Rooms and music", ["Set a room scene", "Lights off", "Dim the lights to", "Start a timer"]],
    ["Jarvis", ["Hold to talk", "Jarvis louder"]],
    ["garden", ["Later"]],
  ]);
  assert.deepEqual(underHeadings([]), []);
});

test("the Game pad says which button shows what every button does, only while that's true of every controller that's in", async () => {
  const shows = { ...defaults, view: { press: { move: "what-buttons-do" } } };
  const line = "Press the View button (two squares) on the pad and the wall shows what every button does.";
  assert.equal(helpLine({ ...pad, buttons: shows }), line);
  assert.equal(helpLine({ ...pad, buttons: { y: { press: { move: "what-buttons-do" } } } }), "Press Y on the pad and the wall shows what every button does.");
  assert.equal(helpLine(pad), "", "an older hub, or one where he's given View something else to do");
  assert.equal(helpLine({ ...desk, buttons: { k1: { press: { move: "what-buttons-do" } } } }), "");
  const [cable, air] = [{ ...byCable, buttons: shows }, { ...byAir, buttons: shows }];
  assert.equal(helpLine({ ...several, pads: [cable, air] }), line);
  assert.equal(helpLine({ ...several, pads: [cable, byAir] }), line, "one that's unplugged doesn't count");
  assert.equal(helpLine({ ...several, pads: [cable, { ...byAir, connected: 1 }] }), "");
  assert.equal(helpLine({ ...several, pads: [cable], plain: true }), "", "nor when a nameless one would do something else");
  assert.equal(helpLine({ ...several, pads: [{ ...byCable, connected: 0, buttons: shows }] }), line);
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...several, pads: [cable, air] }] } });
  assert.equal(row(page).querySelector(".gg-detail").querySelectorAll("p")[2].textContent, line);
  assert.equal([row(page, 1), row(page, 2)].some((one) => one.textContent.includes(line)), false, "said once, not on every card");
});

test("the list under the drawing has the buttons that do something, the ones he's changed, and any the pad has sent that the drawing hasn't got; a gadget with no drawing lists them all", () => {
  assert.deepEqual(listedButtons(pad), ["a", "b", "x", "y", "rt", "view", "dpad-up", "dpad-down", "dpad-left", "dpad-right", "stick-left", "stick-right", "key-13a"]);
  assert.deepEqual(listedButtons({ ...pad, kind: "shortcuts", names: ["k1", "k2"], buttons: {}, changed: [], seen: ["k2", "dial-1"] }), ["k1", "k2", "dial-1"]);
  assert.deepEqual(spareButtons(pad), ["lb", "rb", "lt", "menu", "xbox", "ls", "rs", "share", "stick-up", "stick-down", "rstick-up", "rstick-down", "rstick-left", "rstick-right"]);
  assert.deepEqual([...listedButtons(pad), ...spareButtons(pad)].filter((one) => one !== "key-13a").sort(), [...names].sort(), "every button of the pad's is in one list or the other, so each has a row big enough to tap");
  assert.deepEqual(spareButtons({ ...pad, kind: "shortcuts", names: ["k1", "k2"], buttons: {}, changed: [], seen: [] }), []);
});

test("Gadgets is a page under House, always there, with a picture that's been drawn; it's on no tile, and the card empties for guests", async () => {
  const mine = pageOf("gadgets");
  assert.deepEqual([mine?.tab, mine?.place, mine?.name, mine?.views.map((view) => view.cards)], ["room", "room", "Gadgets", [["gadgets-card"]]]);
  assert.ok(iconNames.includes(mine?.icon ?? ""));
  assert.equal(pages.filter((one) => one.place === "home" || one.place === "tab").some((one) => one.views.some((view) => view.cards.includes("gadgets-card"))), false);
  assert.equal(cardRules["gadgets-card"]({}), true);
  assert.ok(guestCards.includes("gadgets-card") && sheets.includes("gadgets-sheet"));
  const page = await openPage({ replies: pageReplies() });
  assert.equal(page.asked("/api/gadgets"), 0, "nothing's asked until the page is open");
  await page.open("gadgets");
  assert.deepEqual([page.shown("page-gadgets"), page.shown("gadgets-card"), page.asked("/api/gadgets"), page.asked("/api/gadgets/moves")], [true, true, 1, 1]);
});

test("a gadget is shown with its name, when it was last heard, the drawing with every button, and what each button does", async () => {
  const page = await opened();
  assert.equal(row(page).querySelector(".gg-name").textContent, "Game pad");
  assert.equal(row(page).querySelector(".gg-heard").textContent, "Heard just now, as Example Controller");
  assert.equal(row(page).querySelectorAll(".gp-key").length, 26);
  assert.equal(row(page).querySelectorAll(".gp-pad").length, 1);
  assert.equal(keyOf(page, "a").getAttribute("aria-label"), "A: Pick what's highlighted");
  assert.equal(keyOf(page, "lt").getAttribute("aria-label"), `Left trigger: ${nothingSays}`);
  assert.equal(keyOf(page, "view").getAttribute("aria-label"), "View button (two squares): Open a page: Your trains");
  assert.deepEqual(row(page).querySelectorAll(".gp-changed").length, 2);
  assert.deepEqual(listed(page), [
    ["A", "Pick what's highlighted"], ["B", "Back"], ["X", `${nothingSays} \u00b7 changed`], ["Y", "Home"], ["Right trigger", "Hold to talk"],
    ["Left stick", "Turn the page"], ["D-pad", "4 things"], ["View", "Open a page: Your trains \u00b7 changed"], ["Button key-13a", nothingSays],
  ]);
  const spare = row(page).querySelector(".gg-spare");
  assert.deepEqual([spare.querySelector(".gg-spare-name").textContent, spare.querySelector(".gg-spare-sub").textContent, spare.querySelectorAll(".gg-cell").length, spare.open], [spareSays, "7", 7, false]);
  assert.deepEqual(spare.querySelectorAll(".gg-cell").slice(0, 3).map((/** @type {any} */ one) => [one.querySelector(".gg-cell-name").textContent, one.querySelector(".gg-cell-does").textContent]), [["Left bumper", nothingSays], ["Right bumper", nothingSays], ["Left trigger", nothingSays]]);
  assert.deepEqual(row(page).querySelectorAll(".gg-cell").flatMap((/** @type {any} */ one) => (one.querySelector(".gg-cell-name").textContent === "Left stick" ? [one.getAttribute("aria-label")] : [])), ["Left stick: Turn the page"]);
  assert.deepEqual(row(page).querySelectorAll(".gp-acts button").map((/** @type {any} */ one) => [one.textContent, one.getAttribute("aria-label")]), [["All buttons back to default", "Put every button on Game pad back to its default"], ["Remove", "Remove Game pad"]]);
  assert.deepEqual(joinsAgain, ["pad"], "the pad service keeps its token in a file of its own, so a new one is Remove and joining again");
  assert.deepEqual([page.shown("gadgets-empty"), page.shown("gadgets-guest"), page.shown("gadgets-asking")], [false, false, false]);
  const plain = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...pad, buttons: defaults, changed: [] }] } });
  assert.deepEqual(row(plain).querySelectorAll(".gp-acts button").map((/** @type {any} */ one) => one.textContent), ["Remove"], "with nothing changed there's nothing to put back");
  const other = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [desk] } });
  assert.deepEqual([row(other).querySelectorAll(".gp-pad").length, listed(other), row(other).querySelector(".gg-spare")], [0, [["Button k1", "Home \u00b7 changed"], ["Button k2", nothingSays]], null], "a kind with no drawing yet still lists its buttons");
  assert.deepEqual(row(other).querySelectorAll(".gp-acts button").map((/** @type {any} */ one) => one.textContent), ["All buttons back to default", "New token", "Remove"], "a gadget that keeps its own token can be given a new one");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const letter = Number(/\n\.gp-letter \{[^}]*?font-size: ([\d.]+)px;/.exec(css)?.[1]);
  const wide = Number(/viewBox: "0 0 (\d+) \d+"/.exec(readFileSync(new URL("./gadgets-card.js", import.meta.url), "utf8"))?.[1]);
  assert.ok((letter * narrowestDrawing) / wide >= 12, `the drawing's letters come out at ${(letter * narrowestDrawing) / wide}px on a phone 320 px wide`);
});

test("a real press lights its button in the drawing and in the list until it's let go, what was pressed before the page opened lights nothing, and a button never seen before joins the list", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  /** @type {string[]} */
  const asked = [];
  const page = await opened({ "/api/gadgets/pad-1/live": (/** @type {{ path: string }} */ ask) => new Promise((done) => {
    asked.push(ask.path);
    waiting.push(done);
  }) });
  assert.equal(asked.length, 0);
  await page.pass(liveStartMs);
  assert.deepEqual(asked, ["/api/gadgets/pad-1/live"]);
  /** @type {(reply: unknown) => Promise<void>} */
  const answer = async (reply) => {
    /** @type {(reply: unknown) => void} */ (waiting.shift())(replied(200, reply));
    await page.settle();
    await page.pass(200);
  };
  await answer(live(7, [["b", "down"], ["b", "up"], ["y", "down"]]));
  assert.equal(row(page).querySelectorAll(".gp-lit").length, 0, "an answer that came at once is what was pressed earlier");
  assert.equal(asked.at(-1), "/api/gadgets/pad-1/live?after=7");
  await answer(live(8, [["a", "down"]]));
  assert.equal(keyOf(page, "a").classList.contains("gp-lit"), true);
  assert.deepEqual(row(page).querySelectorAll(".gg-list .gp-lit").map((/** @type {any} */ one) => one.querySelector(".gg-cell-name").textContent), ["A"]);
  assert.equal(row(page).querySelectorAll(".gp-lit").length, 2);
  await answer(live(10, [["a", "up"], ["lt", "down"]]));
  assert.deepEqual([keyOf(page, "a").classList.contains("gp-lit"), keyOf(page, "lt").classList.contains("gp-lit")], [false, true]);
  await page.pass(litForMs);
  assert.equal(row(page).querySelectorAll(".gp-lit").length, 0, "a let-go that never arrived doesn't leave it lit");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [{ ...pad, seen: [...pad.seen, "axis-7-plus"] }] };
  const before = page.asked("/api/gadgets");
  await answer(live(12, [["y", "down"], ["axis-7-plus", "down"]]));
  assert.equal(page.asked("/api/gadgets"), before + 1, "the list is read again for a button it hadn't got");
  assert.deepEqual(listed(page).at(-1), ["Button axis-7-plus", nothingSays]);
  assert.equal(keyOf(page, "y").classList.contains("gp-lit"), true, "what's held stays lit when the list is drawn again");
  assert.deepEqual(row(page).querySelectorAll(".gg-list .gp-lit").map((/** @type {any} */ one) => one.querySelector(".gg-cell-name").textContent), ["Y", "Button axis-7-plus"]);
  assert.equal(backlogMs > 0 && backlogMs < 25_000, true);
});

test("the page stops listening when it's left, when the phone's screen goes off, in guest mode, and when the hub refuses, and starts again when it's back", async () => {
  /** @type {AbortSignal[]} */
  const signals = [];
  const hanging = (/** @type {unknown} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, failed) => {
    signals.push(signal);
    signal.addEventListener("abort", () => failed(new DOMException("stopped", "AbortError")));
  });
  const page = await opened({ "/api/gadgets/pad-1/live": hanging });
  await page.pass(liveStartMs);
  assert.deepEqual([signals.length, signals[0].aborted], [1, false]);
  await page.back();
  assert.equal(signals[0].aborted, true, "leaving the page ends the wait");
  await page.pass(30_000);
  assert.equal(signals.length, 1, "and nothing's asked while it's away");
  await page.open("gadgets");
  await page.pass(6_000);
  assert.equal(signals.length, 2);
  await page.hide(true);
  assert.equal(signals[1].aborted, true, "the screen going off ends it too");
  await page.pass(30_000);
  assert.equal(signals.length, 2);
  await page.hide(false);
  await page.pass(6_000);
  assert.equal(signals.length, 3);
  page.replies["/api/gadgets"] = { guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null };
  await page.pass(6_000);
  assert.equal(signals[2].aborted, true, "guests arriving ends it");
  assert.deepEqual([page.shown("gadgets-guest"), page.text("gadgets-guest"), page.byId("gadgets-list").children.length], [true, guestSays, 0]);
  const refused = await opened({ "/api/gadgets/pad-1/live": () => replied(423, { error: "locked" }) });
  await refused.pass(liveStartMs);
  assert.equal(refused.asked("/api/gadgets/pad-1/live"), 1);
  await refused.pass(4_000);
  assert.equal(refused.asked("/api/gadgets/pad-1/live"), 1, "a refusal isn't asked again and again");
});

test("coming straight back after the screen went off starts the listening and the re-reads again, even inside the app's own five seconds", async () => {
  let waits = 0;
  const page = await opened({ "/api/gadgets/pad-1/live": (/** @type {unknown} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, failed) => {
    waits += 1;
    signal.addEventListener("abort", () => failed(new DOMException("stopped", "AbortError")));
  }) });
  await page.pass(liveStartMs);
  assert.equal(waits, 1);
  const reads = page.asked("/api/gadgets");
  await page.hide(true);
  await page.hide(false);
  await page.pass(liveStartMs);
  assert.equal(waits, 2, "a press lights again at once");
  await page.pass(12_000);
  assert.ok(page.asked("/api/gadgets") >= reads + 2, "and the list is read every few seconds again");
  assert.equal(waits, 2, "with one wait per gadget, never two");
  await page.back();
  await page.hide(true);
  await page.hide(false);
  const away = page.asked("/api/gadgets");
  await page.pass(12_000);
  assert.deepEqual([waits, page.asked("/api/gadgets")], [2, away], "on another page the screen coming on starts nothing");
});

test("a list drawn again keeps the fold of spare buttons open and the button he was on, and a saved page the wall hasn't got is named as gone with the wall's pages to pick from", async () => {
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...pad, buttons: { ...pad.buttons, view: { press: { move: "open-page", with: "pong" } } } }] }, "/api/scenes": { scenes: [{ id: "gaming", name: "gaming" }] } });
  const spare = () => row(page).querySelector(".gg-spare");
  const first = spare();
  await page.click(first.querySelector("summary"));
  assert.equal(first.open, true);
  const lt = first.querySelectorAll(".gg-cell")[2];
  await page.click(lt);
  assert.equal(page.text("gadgets-form-title"), "Left trigger");
  assert.deepEqual([page.shown("gadgets-form"), spare() === first], [true, true], "the list isn't drawn again under a form he's in");
  await page.click("gadgets-form-shut");
  assert.equal(spare() === first, false, "the form fetched the scenes, so the list was drawn again");
  assert.equal(spare().open, true, "and the fold he opened is still open");
  assert.equal(page.view.document.activeElement === spare().querySelectorAll(".gg-cell")[2], true, "with the button he was on still the one in hand");
  assert.deepEqual(listed(page)[7], ["View", `Open a page: pong (${goneFromWall}) \u00b7 changed`]);
  await page.click(row(page).querySelectorAll(".gg-list .gg-cell")[7]);
  const choice = page.byId("gadgets-press-choice");
  assert.deepEqual(choice.querySelectorAll("option").map((/** @type {any} */ one) => [one.value, one.textContent]), [["pong", `pong (${goneFromWall})`], ["train", "Your trains"], ["weather", "The weather"], ["mail", "Your email"]]);
  assert.equal(choice.value, "pong");
});

test("a shape in the drawing opens its form on Enter and on Space, and no other key", async () => {
  for (const [key, opens] of /** @type {[string, boolean][]} */ ([["Enter", true], [" ", true], ["a", false], ["Tab", false]])) {
    const page = await opened();
    const event = Object.assign(pageEvent("keydown"), { key });
    keyOf(page, "lt").dispatchEvent(event);
    await page.settle();
    assert.deepEqual([page.shown("gadgets-form"), event.defaultPrevented], [opens, opens], JSON.stringify(key));
  }
});

test("tapping a button opens a form in place with what a press does and what a hold does, each from the moves that suit it, and saving sends that one button", async () => {
  const page = await opened({ "/api/scenes": { scenes: [{ id: "film", name: "film" }, { id: "gaming", name: "gaming" }] }, "PUT /api/gadgets/pad-1/buttons/lt": { button: "lt", set: {}, changed: true } });
  await page.click(keyOf(page, "lt"));
  assert.deepEqual([page.byId("gadgets-sheet").open, page.shown("gadgets-form"), page.shown("gadgets-token"), page.text("gadgets-form-title")], [false, true, false, "Left trigger"]);
  assert.equal(page.text("gadgets-usual"), `Default: ${nothingSays}.`);
  assert.equal(page.shown("gadgets-one-default"), false);
  const options = (/** @type {string} */ id) => page.byId(id).querySelectorAll("option").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual(options("gadgets-press"), [nothingSays, "Back", "Home", "Pick what's highlighted (isn't here yet)", "Menu: up (isn't here yet)", "Menu: down (isn't here yet)", "Close the menu (isn't here yet)", "Next page", "Previous page", "Open a page", "Set a room scene", "Lights off", "Dim the lights to", "Start a timer", "Hold to talk", "Jarvis louder"]);
  assert.deepEqual(options("gadgets-hold"), ["Nothing more", "Back", "Home", "Open a page", "Set a room scene", "Lights off", "Dim the lights to", "Start a timer", "Hold to talk"]);
  assert.deepEqual(page.byId("gadgets-press").querySelectorAll("optgroup").map((/** @type {any} */ one) => one.label), ["On the wall", "Pages and tabs", "Rooms and music", "Jarvis"]);
  assert.deepEqual([page.byId("gadgets-press").value, page.byId("gadgets-hold").value, page.shown("gadgets-press-with"), page.shown("gadgets-hold-with")], ["", "", false, false]);
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(style, /\ninput,\nselect,\ntextarea \{\n  display: block;/, "a form's boxes set their own display, which beats the hidden attribute");
  assert.match(style, /\n\.gp-with > \[hidden\] \{\n  display: none;\n\}/);
  for (const how of ["press", "hold"]) assert.equal(page.byId(`gadgets-${how}-choice`).parentElement.classList.contains("gp-with") && page.byId(`gadgets-${how}-number`).parentElement.classList.contains("gp-with"), true, how);
  const pick = async (/** @type {string} */ id, /** @type {string} */ value) => {
    page.byId(id).value = value;
    page.byId(id).dispatchEvent(pageEvent("change"));
    await page.settle();
  };
  const save = async () => {
    page.byId("gadgets-form").requestSubmit();
    await page.settle();
  };
  await pick("gadgets-press", "open-page");
  assert.deepEqual([page.shown("gadgets-press-choice"), page.shown("gadgets-press-number"), page.text("gadgets-press-choice-label"), options("gadgets-press-choice")], [true, false, "Which page", ["Your trains", "The weather", "Your email"]]);
  await pick("gadgets-press-choice", "weather");
  await pick("gadgets-hold", "timer");
  assert.deepEqual([page.shown("gadgets-hold-choice"), page.shown("gadgets-hold-number"), page.text("gadgets-hold-number-label"), page.byId("gadgets-hold-number").value], [false, true, "How many minutes (1 to 180)", "10"]);
  page.byId("gadgets-hold-number").value = "999";
  await save();
  assert.equal(page.text("gadgets-form-status"), "Minutes are a whole number from 1 to 180.");
  assert.equal(page.asks.some((one) => one.method === "PUT"), false);
  page.byId("gadgets-hold-number").value = "25";
  page.replies["PUT /api/gadgets/pad-1/buttons/lt"] = () => replied(409, { error: "The hub's in guest mode, so gadgets wait until that's off" });
  await save();
  assert.deepEqual([page.text("gadgets-form-status"), page.shown("gadgets-form")], ["Couldn't save it: The hub's in guest mode, so gadgets wait until that's off.", true]);
  page.replies["PUT /api/gadgets/pad-1/buttons/lt"] = { button: "lt", set: {}, changed: true };
  await save();
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]).at(-1), ["PUT", "/api/gadgets/pad-1/buttons/lt", { press: { move: "open-page", with: "weather" }, hold: { move: "timer", with: 25 } }]);
  assert.deepEqual([page.shown("gadgets-form"), page.text("gadgets-status")], [false, "Left trigger on Game pad: Press: Open a page: The weather \u00b7 Hold: Start a timer: 25 minutes."]);
  await page.click(row(page).querySelector(".gg-spare").querySelectorAll(".gg-cell")[2]);
  assert.equal(page.text("gadgets-form-title"), "Left trigger", "a button that does nothing yet has a row of its own to tap, under the fold");
  await pick("gadgets-press", "scene");
  assert.deepEqual([page.text("gadgets-press-choice-label"), options("gadgets-press-choice")], ["Which scene", ["film", "gaming"]]);
  await pick("gadgets-press", "lights-dim");
  assert.deepEqual([page.text("gadgets-press-number-label"), page.byId("gadgets-press-number").value], ["What percent (0 to 100)", "50"]);
  await pick("gadgets-press", "");
  await save();
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]).at(-1), ["DELETE", "/api/gadgets/pad-1/buttons/lt", null], "set to what it does anyway, it's put back rather than kept as a change");
});

test("a changed button opens with what it's set to, says its default and what it does while the TV's menu is up, and Does nothing and Back to default are each one tap", async () => {
  const page = await opened({ "PUT /api/gadgets/pad-1/buttons/b": { button: "b", set: {}, changed: true }, "DELETE /api/gadgets/pad-1/buttons/view": { button: "view", set: null, changed: false } });
  const viewRow = row(page).querySelectorAll(".gg-list .gg-cell")[7];
  await page.click(viewRow);
  assert.deepEqual([page.text("gadgets-form-title"), page.byId("gadgets-press").value, page.byId("gadgets-press-choice").value, page.byId("gadgets-hold").value], ["View button (two squares)", "open-page", "train", ""]);
  assert.equal(page.text("gadgets-usual"), `You've changed this one. Its default: ${nothingSays}.`);
  assert.equal(page.shown("gadgets-one-default"), true);
  assert.equal(page.text("gadgets-one-default"), "Back to default");
  await page.click("gadgets-one-default");
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => `${one.method} ${one.path}`), ["DELETE /api/gadgets/pad-1/buttons/view"]);
  assert.deepEqual([page.shown("gadgets-form"), page.text("gadgets-status")], [false, `View button (two squares) on Game pad is back to its default: ${nothingSays}.`]);
  await page.click(keyOf(page, "b"));
  assert.equal(page.text("gadgets-usual"), "Default: Back. While the menu is up on the TV: Close the menu.");
  assert.deepEqual([page.byId("gadgets-press").value, page.shown("gadgets-one-default")], ["close", false]);
  page.byId("gadgets-press").value = "";
  page.byId("gadgets-form").requestSubmit();
  await page.settle();
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]).at(-1), ["PUT", "/api/gadgets/pad-1/buttons/b", {}], "Does nothing is kept as a change of its own");
  assert.equal(page.text("gadgets-status"), `B on Game pad: ${nothingSays}.`);
  await page.click(keyOf(page, "rt"));
  assert.deepEqual([page.byId("gadgets-press").value, page.byId("gadgets-hold").value], ["talk", "talk"]);
});

test("All buttons back to default, a new token and Remove each ask first, say what's lost, and send one small ask; a no sends nothing", async () => {
  /** @type {string[]} */
  const copied = [];
  const page = await openPage({ replies: { ...pageReplies(), "/api/gadgets": { ...fromTheApi, gadgets: [desk] }, "DELETE /api/gadgets/shortcuts-1/buttons": { buttons: {}, changed: [] }, "POST /api/gadgets/shortcuts-1/token": { gadget: desk, token }, "DELETE /api/gadgets/shortcuts-1": { removed: "shortcuts-1" } }, around: { navigator: { vibrate: () => true, clipboard: { writeText: async (/** @type {string} */ text) => void copied.push(text) } } } });
  await page.open("gadgets");
  const acts = () => row(page).querySelectorAll(".gp-acts button");
  await page.click(acts()[0]);
  assert.equal(page.view.confirmed[0], "Put every button on Desk keys back to its default? The one you changed is forgotten.");
  assert.equal(page.text("gadgets-status"), "Every button on Desk keys is back to its default.");
  await page.click(acts()[1]);
  assert.match(page.view.confirmed[1], /^Give Desk keys a new token\? Its old one stops working at once/);
  assert.deepEqual([page.byId("gadgets-sheet").open, page.shown("gadgets-token"), page.shown("gadgets-form"), page.byId("gadgets-lines").value, page.text("gadgets-sheet-title")], [true, true, false, token, "Desk keys's token"]);
  assert.equal(page.text("gadgets-where"), tokenNote);
  await page.click("gadgets-copy");
  assert.deepEqual([copied, page.text("gadgets-copied")], [[token], "Copied."]);
  page.byId("gadgets-sheet").close();
  await page.settle();
  assert.deepEqual([page.byId("gadgets-lines").value, page.byId("gadgets-token").hidden, page.byId("gadgets-form").hidden], ["", true, true]);
  assert.equal(page.byId("page-gadgets").textContent.includes(token), false, "the token is nowhere on the page once the sheet is shut");
  await page.click(acts()[2]);
  assert.equal(page.view.confirmed[2], "Remove Desk keys? Its token stops working at once and its button changes are forgotten.");
  assert.equal(page.text("gadgets-status"), "Removed Desk keys.");
  page.view.confirms = false;
  for (const one of acts()) await page.click(one);
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => `${one.method} ${one.path}`), ["DELETE /api/gadgets/shortcuts-1/buttons", "POST /api/gadgets/shortcuts-1/token", "DELETE /api/gadgets/shortcuts-1"]);
  const odd = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [desk] }, "POST /api/gadgets/shortcuts-1/token": { gadget: desk, token: "<b>not a token</b>" } });
  await odd.click(row(odd).querySelectorAll(".gp-acts button")[1]);
  assert.deepEqual([odd.text("gadgets-status"), odd.byId("gadgets-sheet").open], ["Couldn't do that: the hub's reply wasn't a token.", false]);
});

test("something asking to join shows its code and an Allow button, the tap sends only the ask, and once allowed the button goes", async () => {
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [], asking }, "POST /api/gadgets/pair/allow": { allowed: true } });
  assert.deepEqual([page.shown("gadgets-asking"), page.text("gadgets-code"), page.text("gadgets-asking-name"), page.shown("gadgets-allow"), page.text("gadgets-allow")], [true, "0482", "Game pad, a game pad, is asking to join.", true, "Allow"]);
  assert.match(page.text("gadgets-asking-how"), /^Check this is the code in the terminal on the server\. If it is, tap Allow\./);
  assert.equal(page.shown("gadgets-empty"), true, "how one is added stays up beside the ask");
  assert.equal(page.view.confirmed.length, 0);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [], asking: { ...asking, allowed: true } };
  await page.click("gadgets-allow");
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]), [["POST", "/api/gadgets/pair/allow", { ask: asking.ask, code: asking.code, kind: asking.kind, name: asking.name }]]);
  assert.deepEqual([page.shown("gadgets-allow"), page.text("gadgets-asking-how")], [false, "Allowed. The terminal on the server says Joined in a moment."]);
  assert.match(page.text("gadgets-status"), /^Allowed\./);
  page.replies["/api/gadgets"] = fromTheApi;
  await page.pass(6_000);
  assert.deepEqual([page.shown("gadgets-asking"), page.byId("gadgets-list").children.length], [false, 1]);
  const refused = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [], asking }, "POST /api/gadgets/pair/allow": () => replied(404, { error: "Nothing is waiting to join under that ask" }) });
  await refused.click("gadgets-allow");
  assert.equal(refused.text("gadgets-status"), "Couldn't allow it: Nothing is waiting to join under that ask.");
  const unknown = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [], asking: { ...asking, kind: "roombox" } } });
  assert.equal(unknown.text("gadgets-asking-name"), "Game pad, a gadget, is asking to join.");
});

test("with no gadget it says how one is added; guests see nothing; locked down or out of reach it says why and can be tried again", async () => {
  const none = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [] } });
  assert.deepEqual([none.shown("gadgets-empty"), none.shown("gadgets-guest"), none.shown("gadgets-asking"), none.byId("gadgets-list").children.length], [true, false, false, 0]);
  assert.ok(none.text("gadgets-empty").startsWith(noGadgetsSays));
  assert.ok(none.text("gadgets-empty").includes(`on the server run ${joinCommand}.`));
  assert.equal(none.asked("/api/gadgets/pad-1/live"), 0);
  const guest = await opened({ "/api/gadgets": { guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null } });
  assert.deepEqual([guest.shown("gadgets-guest"), guest.text("gadgets-guest"), guest.shown("gadgets-empty"), guest.byId("gadgets-list").children.length, guest.byId("gadgets-card").querySelector(".try-again") === null], [true, guestSays, false, 0, true]);
  const locked = await opened({ "/api/gadgets": () => replied(423, { error: "The hub is locked down, so gadgets wait until that's undone" }) });
  assert.equal(locked.text("gadgets-load"), "Couldn't load the gadgets: The hub is locked down, so gadgets wait until that's undone.");
  assert.notEqual(locked.byId("gadgets-card").querySelector(".try-again"), null);
  const away = await opened({ "/api/gadgets/moves": offline });
  assert.equal(away.text("gadgets-load"), "Couldn't reach the API.");
  assert.notEqual(away.byId("gadgets-card").querySelector(".try-again"), null);
  away.replies["/api/gadgets/moves"] = table;
  await away.click(away.byId("gadgets-card").querySelector(".try-again"));
  assert.deepEqual([away.text("gadgets-load"), away.byId("gadgets-card").querySelector(".try-again") === null, away.byId("gadgets-list").children.length], ["", true, 1]);
  const odd = await opened({ "/api/gadgets": { gadgets: [{ id: "pad-1", token }] } });
  assert.equal(odd.text("gadgets-load"), "Couldn't read the API's reply.");
});

test("everything from the hub and from a pad is drawn as text, and a token never goes into the address, storage or a log", async () => {
  const card = ["./gadgets-card.js", "./gadgets-pico.js", "./gadgets-shapes.js"].map((name) => readFileSync(new URL(name, import.meta.url), "utf8")).join("");
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML|document\.write|localStorage|sessionStorage|console\.|location\.(?:hash|search|href)/);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["gadgets-card", "gadgets-asking", "gadgets-code", "gadgets-allow", "gadgets-empty", "gadgets-guest", "gadgets-list", "gadgets-status", "gadgets-load", "gadgets-sheet", "gadgets-form", "gadgets-usual", "gadgets-save", "gadgets-one-default", "gadgets-token", "gadgets-lines", "gadgets-copy", "gadgets-copied", "gadgets-where"]) assert.ok(html.includes(`id="${id}"`) && (card.includes(`part("${id}")`) || card.includes(`showPane("${id}"`)), id);
  const sly = "<img src=x onerror=alert(1)>";
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...pad, name: sly, from: sly }], asking: { ...asking, name: sly } } });
  assert.equal(row(page).querySelector(".gg-name").textContent, sly);
  assert.equal(page.byId("page-gadgets").querySelectorAll("img").length, 0);
  assert.equal(page.text("gadgets-asking-name"), `${sly}, a game pad, is asking to join.`);
});

test("each controller has a card of its own: whether it's connected, when it was last heard, its own drawing and its own buttons, under one Game pad that says how many are in", async () => {
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [several] } });
  const names = page.byId("gadgets-list").children.map((/** @type {any} */ one) => [one.querySelector(".gg-name").textContent, one.querySelector(".gg-heard").textContent, one.querySelectorAll(".gp-pad").length]);
  assert.deepEqual(names, [["Game pad", "1 controller connected now.", 0], ["Example USB pad", "Connected. Heard just now.", 1], ["Example Bluetooth pad", "Not connected. Last heard 13 Dec, 21:05.", 1]]);
  const said = row(page).querySelector(".gg-detail").querySelectorAll("p").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual(said.slice(2), [eachItsOwnSays, "A new one starts with the 2 buttons you changed before each had its own."]);
  const acts = (/** @type {number} */ at) => row(page, at).querySelectorAll(".gp-acts button").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual([acts(0), acts(1), acts(2)], [["Start new ones from default", "Remove"], ["All buttons back to default"], ["Forget"]], "only one that's unplugged can be forgotten");
  assert.deepEqual([row(page, 1).querySelectorAll(".gp-changed").length, row(page, 2).querySelectorAll(".gp-changed").length], [1, 0]);
  assert.deepEqual([row(page, 1).querySelector(".gp-pad").getAttribute("aria-label"), row(page, 2).querySelector(".gp-pad").getAttribute("aria-label")], ["Example USB pad's buttons", "Example Bluetooth pad's buttons"]);
  const [cable, air] = controllersOf(several);
  assert.deepEqual([cable.id, cable.pad, cable.pads], ["pad-1", byCable.id, undefined]);
  assert.equal(heardLine({ ...cable, connected: 2 }, now), "Connected, 2 of them. Heard just now.");
  assert.equal(heardLine({ ...air, heardAt: null }, now), `Not connected. ${notPressedSays}`);
  assert.equal(heardLine({ ...cable, told: null, connected: 0 }, now), "Heard just now", "with nothing said by the service the page claims neither");
  assert.deepEqual([heardLine({ ...several, plugged: 0 }, now), heardLine({ ...several, plugged: 2 }, now), heardLine({ ...several, told: false }, now), heardLine({ ...several, told: null }, now)], ["No controller is connected now.", "2 controllers connected now.", quietSays, notToldSays]);
  assert.deepEqual([heardLine({ ...several, pads: [], plugged: 0 }, now), heardLine({ ...several, pads: [], plugged: 1 }, now), heardLine({ ...several, pads: [], told: null }, now)], ["Not connected. Heard just now.", "Connected. Heard just now.", "Heard just now, as Example USB pad"]);
  const named = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...several, buttons: defaults, changed: [] }] } });
  assert.ok(row(named, 1).textContent.includes("Open a page: Your trains \u00b7 changed"), "a page set on one controller alone is asked for by name");
  const full = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...several, padsFull: true, changed: [] }] } });
  assert.ok(row(full).textContent.includes(padsFullSays));
  assert.deepEqual(row(full).querySelectorAll(".gp-acts button").map((/** @type {any} */ one) => one.textContent), ["Remove"]);
  const plain = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...several, plugged: 2, plain: true }] } });
  assert.deepEqual([row(plain).querySelectorAll(".gp-pad").length, row(plain).querySelector(".gg-heard").textContent, row(plain).textContent.includes(plainSays)], [1, "2 controllers connected now.", true], "a controller with no name keeps the Game pad's own drawing and buttons");
  assert.deepEqual(row(plain).querySelectorAll(".gp-acts button").map((/** @type {any} */ one) => one.textContent), ["All buttons back to default", "Remove"]);
});

test("a controller's press lights its own card and no other's, and unplugging it changes its line within one read", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [several] }, "/api/gadgets/pad-1/live": () => new Promise((done) => void waiting.push(done)) });
  await page.pass(liveStartMs);
  const answer = async (/** @type {unknown} */ reply) => {
    /** @type {(reply: unknown) => void} */ (waiting.shift())(replied(200, reply));
    await page.settle();
    await page.pass(200);
  };
  const from = (/** @type {number} */ seq, /** @type {[string, string, string?][]} */ presses) => ({ seq, heardAt: "2026-12-14T08:05:01.000Z", presses: presses.map(([button, action, one], at) => ({ seq: seq - presses.length + at + 1, button, action, at: "2026-12-14T08:05:01.000Z", ...(one === undefined ? {} : { pad: one }) })) });
  await answer(from(1, []));
  const lit = () => [0, 1, 2].map((at) => row(page, at).querySelectorAll(".gp-lit").length);
  await answer(from(2, [["a", "down", byAir.id]]));
  assert.deepEqual(lit(), [0, 0, 2]);
  assert.equal(row(page, 2).querySelector(".gg-heard").textContent, "Not connected. Heard just now.");
  await answer(from(4, [["a", "up", byAir.id], ["b", "down", byCable.id]]));
  assert.deepEqual(lit(), [0, 2, 0]);
  const reads = page.asked("/api/gadgets");
  await answer(from(6, [["a", "down", "99999999"]]));
  assert.equal(page.asked("/api/gadgets"), reads + 1, "one nobody has seen before is read in");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [{ ...several, plugged: 0, pads: [{ ...byCable, connected: 0 }, byAir] }] };
  await page.pass(6_000);
  assert.deepEqual([row(page).querySelector(".gg-heard").textContent, row(page, 1).querySelector(".gg-heard").textContent.startsWith("Not connected.")], ["No controller is connected now.", true]);
});

test("saving, one back to default and all back to default name the controller they're for, Forget asks first, and Start new ones from default leaves the ones here alone", async () => {
  const at = "/api/gadgets/pad-1/buttons";
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [several] }, [`PUT ${at}/lt`]: {}, [`DELETE ${at}/view`]: {}, [`DELETE ${at}`]: {}, [`DELETE /api/gadgets/pad-1/pads/${byAir.id}`]: {}, [`PUT ${at}/lt?pad=${byAir.id}`]: {}, [`DELETE ${at}/view?pad=${byCable.id}`]: {}, [`DELETE ${at}?pad=${byCable.id}`]: {} });
  const key = (/** @type {number} */ card, /** @type {string} */ name) => row(page, card).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith(`${buttonName("pad", name)}:`));
  await page.click(key(2, "lt"));
  assert.deepEqual([page.text("gadgets-usual"), row(page, 2).querySelector("#gadgets-form") !== null, page.shown("gadgets-form")], [`Default: ${nothingSays}.`, true, true], "the form is in that controller's own row");
  page.byId("gadgets-press").value = "home";
  page.byId("gadgets-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("gadgets-status"), "Left trigger on Example Bluetooth pad: Home.");
  await page.click(key(1, "view"));
  await page.click("gadgets-one-default");
  await page.click(row(page, 1).querySelector(".gp-acts button"));
  assert.match(page.view.confirmed[0], /^Put every button on Example USB pad back to its default\?/);
  await page.click(row(page, 2).querySelector(".gp-acts button"));
  assert.equal(page.view.confirmed[1], "Forget Example Bluetooth pad? Its button changes go, and it starts afresh if it's plugged in again.");
  assert.equal(page.text("gadgets-status"), "Forgot Example Bluetooth pad.");
  await page.click(row(page).querySelectorAll(".gp-acts button")[0]);
  assert.equal(page.view.confirmed[2], "Start new controllers from the default buttons? The ones already here keep theirs.");
  page.view.confirms = false;
  await page.click(row(page, 2).querySelector(".gp-acts button"));
  await page.click(row(page).querySelectorAll(".gp-acts button")[1]);
  assert.match(page.view.confirmed[4], /every controller's button changes are forgotten\.$/);
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => `${one.method} ${one.path}`), [`PUT ${at}/lt?pad=${byAir.id}`, `DELETE ${at}/view?pad=${byCable.id}`, `DELETE ${at}?pad=${byCable.id}`, `DELETE /api/gadgets/pad-1/pads/${byAir.id}`, `DELETE ${at}`]);
});

test("a controller's name is drawn as text, and a list of controllers of the wrong shape is refused whole", async () => {
  const sly = "<img src=x onerror=alert(1)>";
  const page = await opened({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...several, pads: [{ ...byCable, name: sly }] }] } });
  assert.equal(row(page, 1).querySelector(".gg-name").textContent, sly);
  assert.equal(page.byId("page-gadgets").querySelectorAll("img").length, 0);
  assert.equal(isGadget(several), true);
  for (const bad of [{ pads: "none" }, { pads: [byCable, byCable] }, { pads: [{ ...byCable, id: "pad-1" }] }, { pads: [{ ...byCable, name: "a\u202eb" }] }, { pads: [{ ...byCable, name: "n".repeat(61) }] }, { pads: [{ ...byCable, connected: -1 }] }, { pads: [{ ...byCable, heardAt: "today" }] }, { told: "yes" }, { plugged: 1.5 }, { plain: 1 }, { padsFull: undefined }]) assert.equal(isGadget({ ...several, ...bad }), false, JSON.stringify(bad).slice(0, 80));
  assert.equal(isLiveReply({ seq: 1, heardAt: null, presses: [{ button: "a", action: "down", pad: "not an id" }] }), false);
});

test("with no signal a gadget heard just now stops being heard just now, and the card says when it's from", async () => {
  const page = await opened({});
  const heard = () => page.byId("gadgets-list").querySelector(".gg-heard").textContent;
  assert.match(heard(), /^Heard just now/);
  for (const path of Object.keys(page.replies)) if (path.startsWith("/api/gadgets")) page.replies[path] = offline;
  await page.pass(5 * 60_000, 5_000);
  assert.match(heard(), /^Last heard/);
  assert.match(page.text("gadgets-load"), /^Couldn't reach the API\. This is how they were at 08:0\d\.$/);
});

test("a hub that never answers can't leave a gadget's Save, the wall's menu, Bluetooth or a new board stuck: each comes to an end and works again", async () => {
  const hangs = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));
  const page = await opened({ "/api/controls/order": { order: ["favourites", "pages", "music", "lights", "scenes", "timer", "jarvis"], off: [] }, "PUT /api/controls/order": hangs });
  await page.click(page.byId("gadgets-list").querySelector(".gg-cell"));
  page.byId("gadgets-press").value = "home";
  page.byId("gadgets-press").dispatchEvent(pageEvent("change"));
  for (const path of Object.keys(page.replies)) if (/^(PUT|DELETE) .api.gadgets/.test(path)) page.replies[path] = hangs;
  Object.assign(page.replies, { "PUT /api/gadgets/pad-1/buttons/a": hangs, "DELETE /api/gadgets/pad-1/buttons/a": hangs });
  page.byId("gadgets-form").dispatchEvent(pageEvent("submit"));
  const box = page.byId("gadgets-menu-list").children[2].querySelector("input");
  box.checked = false;
  box.dispatchEvent(pageEvent("change"));
  await page.settle();
  assert.equal(page.byId("gadgets-save").disabled, true);
  await page.pass(changeMostMs + 1_000, 1_000);
  assert.deepEqual([page.byId("gadgets-save").disabled, page.text("gadgets-form-status"), page.text("gadgets-menu-status")], [false, tooSlowSays, "Couldn't reach the API."]);
  assert.equal(page.byId("gadgets-menu-list").children[2].querySelector("input").checked, true, "the menu goes back to what the hub has");
  for (const [file, name] of [["./gadgets-bluetooth.js", "sendMostMs"], ["./room-sensors.js", "addMostMs"]]) assert.ok(readFileSync(new URL(file, import.meta.url), "utf8").includes(`signal: within(${name})`), file);
});

test("a button's room scene is named without opening its form, and names that couldn't be read, or that are new, are asked for again but not every few seconds", async () => {
  const set = (/** @type {object} */ press) => ({ "/api/gadgets": { ...fromTheApi, gadgets: [{ ...pad, buttons: { ...pad.buttons, view: { press } } }] } });
  const says = (/** @type {any} */ page) => listed(page)[7][1].replace(" \u00b7 changed", "");
  const scenes = { scenes: [{ id: "film-night", name: "Film night" }] };
  const scene = await opened({ ...set({ move: "scene", with: "film-night" }), "/api/scenes": scenes });
  assert.equal(says(scene), "Set a room scene: Film night");
  const away = await opened({ ...set({ move: "scene", with: "film-night" }), "/api/scenes": offline });
  assert.equal(says(away), "Set a room scene: film-night");
  away.replies["/api/scenes"] = scenes;
  await away.pass(kindsEveryMs - 10_000, 5_000);
  assert.equal(away.asked("/api/scenes"), 1);
  await away.pass(20_000, 5_000);
  assert.deepEqual([away.asked("/api/scenes"), says(away)], [2, "Set a room scene: Film night"]);
  await away.pass(namesEveryMs * 2, 30_000);
  assert.equal(away.asked("/api/scenes"), 2, "once every name is known it isn't asked for again");
  const page = await opened(set({ move: "open-page", with: "pong" }));
  assert.equal(says(page), `Open a page: pong (${goneFromWall})`);
  const asked = page.asked("/api/wall/pages");
  await page.pass(namesEveryMs - 30_000, 30_000);
  assert.equal(page.asked("/api/wall/pages"), asked);
  const pages = structuredClone(/** @type {any} */ (pageReplies()["/api/wall/pages"]));
  pages.pages.push({ ...pages.pages[0], id: "pong", title: "Pong" });
  page.replies["/api/wall/pages"] = pages;
  await page.pass(90_000, 5_000);
  assert.equal(says(page), "Open a page: Pong");
});
