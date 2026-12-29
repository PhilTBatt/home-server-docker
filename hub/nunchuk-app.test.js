// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { appMoves } from "./nunchuk-app.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

const path = "/api/drive/hand";

async function opened(hash = "home") {
  const pad = { id: "Home Hub Nunchuk", index: 0, connected: true, mapping: "", axes: [0, 0, 0, 41 / 127], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  /** @type {string[][]} */
  const waiting = [];
  const state = { set: "app" };
  /** @type {any[]} */
  const pads = [null];
  const page = await openPage({ features: { trackpad: true, driveMode: true }, replies: { ...pageReplies(), [`POST ${path}`]: () => ({ v: 1, set: state.set, ...(waiting.length > 0 ? { app: waiting.shift() } : {}) }) }, around: { performance: { now: () => Date.now() }, navigator: { vibrate: () => true, getGamepads: () => pads } } });
  Object.assign(page.page, { visibilityState: "visible", hasFocus: () => true });
  /** @type {number[]} */
  const scrolled = [];
  Object.assign(page.view, { innerHeight: 800, scrollBy: (/** @type {number} */ _x, /** @type {number} */ by) => scrolled.push(by) });
  await page.open(hash);
  pads[0] = pad;
  page.view.dispatchEvent(pageEvent("gamepadconnected"));
  const beat = async (/** @type {number} */ ms) => {
    for (let i = 0; i < ms / 40; i += 1) {
      pad.axes[3] = -(pad.axes[3] ?? 0);
      await page.pass(40, 40);
    }
  };
  const place = (/** @type {any} */ one, /** @type {number} */ left, /** @type {number} */ top) => Object.assign(one.box, { left, top, width: 100, height: 40 });
  const does = async (/** @type {string[]} */ ...moves) => {
    waiting.push(moves);
    await beat(1200);
  };
  const lit = () => page.page.querySelectorAll(".nunchuk-lit").map((/** @type {any} */ one) => one.id || one.textContent);
  await beat(800);
  pad.axes[3] = 56 / 127;
  await beat(200);
  pad.axes[3] = 41 / 127;
  await beat(400);
  return { page, does, lit, place, beat, state, scrolled };
}

/** @param {any} it @param {string} where */
function three(it, where) {
  const box = it.page.byId(where);
  /** @type {string[]} */
  const pressed = [];
  const made = ["one", "two", "three"].map((id, at) => {
    const button = it.page.page.createElement("button");
    button.id = id;
    button.textContent = id;
    button.addEventListener("click", () => pressed.push(id));
    box.append(button);
    it.place(button, at === 2 ? 200 : 0, at === 1 ? 160 : 100);
    return button;
  });
  return { box, made, pressed };
}

test("the stick moves a highlight over what can be pressed, Z presses it, and a finger on the screen puts it away", async () => {
  const it = await opened();
  const { pressed } = three(it, "page-home");
  await it.does("down");
  assert.deepEqual(it.lit(), ["one"]);
  await it.does("down");
  assert.deepEqual(it.lit(), ["two"]);
  await it.does("up", "right");
  assert.deepEqual([it.lit(), pressed], [["three"], []]);
  await it.does("choose");
  assert.deepEqual(pressed, ["three"]);
  it.page.page.dispatchEvent(pageEvent("pointerdown"));
  assert.deepEqual(it.lit(), []);
  await it.does("choose");
  assert.deepEqual(pressed, ["three"], "nothing's lit, so Z presses nothing");
});

test("Jarvis's talk button and his yes are only ever for a finger", async () => {
  const it = await opened();
  assert.deepEqual(["talk", "talk-yes", "talk-no", "talk-taps"].map((id) => it.page.byId(id).closest("[data-finger]") !== null), [true, true, true, true]);
  const { made, pressed } = three(it, "page-home");
  made[1].setAttribute("data-finger", "");
  await it.does("down");
  await it.does("down");
  assert.deepEqual([it.lit(), pressed], [["one"], []]);
});

test("Z held and leaned goes round the tabs, holding C opens the Menu and shuts it again, and C goes back up", async () => {
  const it = await opened();
  const at = () => it.page.view.location.hash;
  await it.does("next");
  assert.match(at(), /^#day/);
  await it.does("previous");
  await it.does("previous");
  assert.match(at(), /^#settings/);
  await it.does("next");
  await it.does("more");
  assert.equal(it.page.byId("menu-sheet").open, true);
  await it.does("more");
  assert.equal(it.page.byId("menu-sheet").open, false);
  await it.page.open("gadgets");
  await it.does("back");
  assert.match(at(), /^#room/);
});

test("it tells the hub which part of the app is in front, and lets go of the highlight when it's given something else to work", async () => {
  const it = await opened();
  const said = () => /** @type {any} */ (it.page.asks.findLast((one) => one.method === "POST" && one.path === path)?.body).at;
  assert.equal(said(), "app");
  three(it, "page-home");
  await it.does("down");
  assert.equal(it.lit().length, 1);
  it.state.set = "robot";
  await it.beat(1200);
  assert.deepEqual(it.lit(), []);
  await it.page.open("wall/trackpad");
  await it.beat(1200);
  assert.equal(said(), "app-wall");
});

test("a highlight that's been scrolled out of sight is brought back before Z presses it, and a long gap scrolls whatever's in front", async () => {
  const it = await opened();
  const { scrolled } = it;
  const { made, pressed } = three(it, "page-home");
  await it.does("down");
  assert.deepEqual(it.lit(), ["one"]);
  it.place(made[1], 0, 2400);
  it.place(made[2], 0, 3000);
  await it.does("down");
  assert.deepEqual([it.lit(), scrolled], [["one"], [400]]);
  it.place(made[0], 0, -300);
  await it.does("down");
  assert.deepEqual([it.lit(), scrolled], [["one"], [400, 400]], "nothing's in view yet, so it goes on down and not back to the top");
  await it.does("choose");
  assert.deepEqual([it.lit(), pressed], [["one"], []]);
  it.place(made[0], 0, 100);
  await it.does("choose");
  assert.deepEqual(pressed, ["one"]);
});

test("every move the hub can send is one the page knows", () => {
  const list = /export const appMoves = (\[.*\]) as const;/.exec(readFileSync(new URL("../api/src/modules/nunchuk/hand.ts", import.meta.url), "utf8"));
  assert.deepEqual([...appMoves], JSON.parse(list?.[1] ?? "[]"));
});
