// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { againAfterMs, isUsual, moved, orderFrom, orderPath, outOfReachSays, savedSays, sectionNames, switched, usualOrder, usualSays } from "./gadgets-menu.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const usual = { order: usualOrder, off: [] };
const his = { order: ["music", "favourites", "pages", "lights", "scenes", "timer", "nunchuk", "jarvis"], off: ["timer"] };

/**
 * @param {Record<string, unknown>} [replies]
 */
async function opened(replies = {}) {
  const page = await openPage({ replies: { ...pageReplies(), [`PUT ${orderPath}`]: (/** @type {{ body: unknown }} */ ask) => ask.body, ...replies } });
  await page.open("gadgets");
  const rows = () => page.byId("gadgets-menu-list").children.map((/** @type {any} */ one) => [one.querySelector("label").textContent, one.querySelector("input").checked]);
  const mover = (/** @type {string} */ id, /** @type {string} */ way) => page.byId("gadgets-menu-list").querySelector(`[data-moves="${id} ${way}"]`);
  const tick = async (/** @type {number} */ at, /** @type {boolean} */ on) => {
    const box = page.byId("gadgets-menu-list").children[at].querySelector("input");
    box.checked = on;
    box.dispatchEvent(pageEvent("change"));
    await page.settle();
  };
  return { page, rows, mover, tick, sent: () => page.asks.filter((one) => one.method === "PUT").map((one) => one.body) };
}

test("the hub's order is taken only if it's of sections the page knows, one left out goes last, and moving and switching change only what was asked", () => {
  assert.deepEqual(usualOrder, ["favourites", "pages", "music", "lights", "scenes", "timer", "nunchuk", "jarvis"]);
  assert.deepEqual(orderFrom(his), his);
  assert.deepEqual(orderFrom({ order: ["jarvis"], off: [] })?.order, ["jarvis", "favourites", "pages", "music", "lights", "scenes", "timer", "nunchuk"]);
  for (const odd of [null, [], {}, { order: usualOrder }, { order: ["toString"], off: [] }, { order: ["music", "music"], off: [] }, { order: usualOrder, off: ["door"] }, { order: "music", off: [] }]) assert.equal(orderFrom(odd), null, JSON.stringify(odd));
  assert.deepEqual(moved(usual, "music", -1).order.slice(0, 3), ["favourites", "music", "pages"]);
  assert.deepEqual(moved(usual, "music", 1).order.slice(2, 4), ["lights", "music"]);
  assert.deepEqual([moved(usual, "favourites", -1), moved(usual, "jarvis", 1), moved(usual, "door", 1)], [usual, usual, usual]);
  assert.deepEqual([switched(usual, "timer", false).off, switched(his, "timer", true).off, switched(his, "timer", false).off], [["timer"], [], ["timer"]]);
  assert.deepEqual([isUsual(usual), isUsual(his), isUsual({ ...usual, off: ["pages"] })], [true, false, false]);
});

test("The menu on the wall is a shut dropdown at the top of Gadgets: his order with Up, Down and a tick for each, and each change is saved whole as it's made", async () => {
  const { page, rows, mover, tick, sent } = await opened({ [orderPath]: his });
  assert.deepEqual([page.shown("gadgets-menu"), page.byId("gadgets-menu").hasAttribute("open")], [true, false]);
  assert.deepEqual(rows(), his.order.map((id) => [sectionNames[id], id !== "timer"]));
  assert.deepEqual([mover("music", "up").disabled, mover("music", "down").disabled, mover("jarvis", "up").disabled, mover("jarvis", "down").disabled], [true, false, false, true]);
  assert.deepEqual([mover("lights", "up"), mover("lights", "down")].map((one) => [one.querySelector("path").getAttribute("d"), one.getAttribute("aria-label")]), [["m6 15 6-6 6 6", "Move Lights up"], ["m6 9 6 6 6-6", "Move Lights down"]]);
  await page.click(mover("favourites", "up"));
  assert.deepEqual(sent(), [{ order: usualOrder.filter((one) => one !== "music").toSpliced(1, 0, "music"), off: ["timer"] }]);
  assert.deepEqual([rows()[0][0], page.text("gadgets-menu-status")], ["Favourite pages", savedSays]);
  assert.equal(page.page.activeElement, mover("favourites", "down"), "at the top Up has gone quiet, so Down has the focus");
  await page.click(mover("jarvis", "up"));
  assert.equal(page.page.activeElement, mover("jarvis", "up"));
  await tick(5, true);
  assert.deepEqual(/** @type {{ off: string[] }} */ (sent().at(-1)).off, []);
  assert.equal(page.text("gadgets-menu-sub"), "8 shown");
  assert.equal(page.shown("gadgets-menu-usual"), true);
  await page.click("gadgets-menu-usual");
  assert.deepEqual([sent().at(-1), page.text("gadgets-menu-status"), page.shown("gadgets-menu-usual")], [usual, usualSays, false]);
  for (let at = 0; at < usualOrder.length; at++) await tick(at, false);
  assert.equal(page.shown("gadgets-menu-none"), true);
  assert.equal(page.text("gadgets-menu-sub"), "None shown");
  assert.equal(page.text("gadgets-menu-none"), "Everything's off, so the menu opens empty.");
});

test("taps quicker than the hub are never lost or out of order: one save at a time, and the last is what he chose", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const { page, rows, mover, sent } = await opened({ [`PUT ${orderPath}`]: () => new Promise((done) => waiting.push(done)) });
  page.byId("gadgets-menu").setAttribute("open", "");
  for (let i = 0; i < 4; i += 1) await page.click(mover("jarvis", "up"));
  assert.equal(sent().length, 1);
  waiting.shift()?.(sent()[0]);
  await page.settle();
  const last = { order: ["favourites", "pages", "music", "jarvis", "lights", "scenes", "timer", "nunchuk"], off: [] };
  assert.deepEqual([sent().length, sent()[1]], [2, last]);
  page.replies[orderPath] = usual;
  await page.pass(againAfterMs + 6000, 5000);
  assert.equal(rows()[3][0], "Jarvis", "a read made while a save is out doesn't put the old order back");
  waiting.shift()?.(last);
  await page.settle();
  assert.deepEqual([rows()[3][0], page.text("gadgets-menu-status"), sent().length], ["Jarvis", savedSays, 2]);
});

test("a read that was already on its way when he tapped doesn't put the old order back over his", async () => {
  const { page, rows, mover } = await opened();
  /** @type {((reply: unknown) => void) | null} */
  let give = null;
  page.replies[orderPath] = () => new Promise((done) => (give = done));
  await page.pass(againAfterMs + 6000, 5000);
  assert.ok(give !== null, "it's read again about once a minute");
  await page.click(mover("pages", "up"));
  /** @type {(reply: unknown) => void} */ (/** @type {unknown} */ (give))(usual);
  await page.settle();
  assert.equal(rows()[0][0], "Every page");
});

test("a save the hub refuses, or that never got there, goes back to what the hub has and says why", async () => {
  const { page, rows, mover } = await opened({ [orderPath]: his, [`PUT ${orderPath}`]: () => replied(423, { error: "The hub is locked down" }) });
  await page.click(mover("music", "down"));
  assert.deepEqual([rows()[0][0], page.text("gadgets-menu-status")], ["Music", "Couldn't save it: The hub is locked down."]);
  page.replies[`PUT ${orderPath}`] = offline;
  await page.click("gadgets-menu-usual");
  assert.deepEqual([rows()[0][0], page.text("gadgets-menu-status"), page.shown("gadgets-menu-usual")], ["Music", outOfReachSays, true]);
});

test("it isn't there for guests, in a lockdown or with a hub too old to have it; when it can't be read it says so and is asked for again", async () => {
  const shown = async (/** @type {Record<string, unknown>} */ replies) => (await opened(replies)).page.shown("gadgets-menu");
  assert.equal(await shown({ "/api/gadgets": { guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null } }), false);
  assert.equal(await shown({ [orderPath]: undefined }), false);
  assert.equal(await shown({ "/api/gadgets": { gadgets: [], kinds: ["pad"], most: 16, asking: null } }), true, "it's for the TV's remote and the trackpad too, so it needs no gadget");
  const { page, rows } = await opened({ [orderPath]: () => replied(500, { error: "starting" }) });
  assert.deepEqual([page.shown("gadgets-menu"), page.text("gadgets-menu-status"), rows()], [true, "Couldn't load it: starting.", []]);
  page.replies[orderPath] = { order: "music" };
  await page.pass(5100);
  assert.equal(page.text("gadgets-menu-status"), "Couldn't read the API's reply.");
  page.replies[orderPath] = his;
  await page.pass(5100);
  assert.deepEqual([page.text("gadgets-menu-status"), rows().length], ["", 8]);
  page.forget();
  await page.pass(20_000);
  assert.equal(page.asked(orderPath), 0, "once it's read it isn't asked for every five seconds");
  page.replies["/api/gadgets"] = () => replied(423, { error: "The hub is locked down" });
  await page.pass(5100);
  assert.equal(page.shown("gadgets-menu"), false);
});

test("the fold says what shows and where favourites are picked, its rows are easy to tap, and it draws with text only", () => {
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const script = readFileSync(new URL("./gadgets-menu.js", import.meta.url), "utf8");
  assert.match(index, /<details id="gadgets-menu" class="gg-set" hidden>/);
  assert.match(index, /Only what's set up shows on the wall\. Star your favourite pages in <a href="#wall\/wand">Wall, Wand<\/a>, under Send to the wall\./);
  assert.match(index, /<span class="fold-name">Send to the wall<\/span>/, "that fold is still called that");
  assert.match(css, /\n\.gm-row > \.rl-button \{\n  margin: 0;/, "a fold's own list buttons are pushed down six pixels, which would leave these off their row's line");
  for (const name of ["min-width", "min-height"]) assert.match(css, new RegExp(`\\n\\.rl-button \\{[^}]*${name}: 44px;`));
  assert.match(css, /\n\.gp-tick \{[^}]*min-height: 44px;/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|vibrate/);
});
