// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { againAfterMs, againEveryMs, clearMm, createMenu, createPusher, menuOf, pushMostMs, setupAfter, spinOf, testShare, trimStep, trimWords, wheelOf } from "./drive-menu.js";
import { lookOf } from "./drive-rig.js";
import { limits, mix, wheelNames } from "./drive-shared.js";
import { PageDocument, PageTarget, pageEvent } from "./page-dom.js";

const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));
const setup = lookOf().setup;
/** @param {import("./drive-menu.js").Menu} menu */
const keys = (menu) => menu.groups.flatMap((group) => group.rows.map((row) => row.key));
/** @param {import("./drive-menu.js").Menu} menu @param {string} key */
const row = (menu, key) => menu.groups.flatMap((group) => group.rows).find((one) => one.key === key);

test("the menu holds what the page says it does and nothing else, with going back to driving first", () => {
  const menu = menuOf(lookOf(), "main");
  assert.deepEqual(keys(menu), ["drive", "view:robot", "view:room", "slower", "faster", "wheels", "pretend", "wander", "race", "wiring", "wires", "camera", "try", "leave"]);
  assert.deepEqual([row(menu, "view:robot")?.on, row(menu, "view:room")?.on, menu.groups[2].label], [true, false, "Top speed, now 60%"]);
  assert.deepEqual(keys(menuOf(lookOf({ want: "pretend", cameras: [], view: null }), "main")), ["drive", "slower", "faster", "wheels", "real", "wander", "race", "wiring", "wires", "camera", "try", "leave"]);
  assert.deepEqual(keys(menuOf(lookOf(), "race")), ["main", "race:start"]);
  const hand = /** @type {import("./nunchuk-guide.js").HandNow} */ ({ pin: "auto", steer: "tilt", set: "robot", driving: true, heardMs: 20, usedMs: 20, does: [], music: true, pointer: false, said: null, sightMs: null });
  assert.equal(row(menuOf(lookOf(), "main", null, null, hand), "nunchuk")?.words, "Steers by tilting");
  const inside = menuOf(lookOf(), "nunchuk", null, null, { ...hand, pin: "music", steer: "stick" });
  assert.deepEqual([inside.title, keys(inside), inside.groups.flatMap((one) => one.rows).filter((one) => one.on).map((one) => one.key)], ["Nunchuk", ["main", "steer:tilt", "steer:stick", "pin:auto", "pin:menus", "pin:music"], ["steer:stick", "pin:music"]]);
  assert.equal(row(inside, "pin:lights"), undefined);
  assert.equal(row(menuOf(lookOf(), "nunchuk", null, null, { ...hand, lights: true }), "pin:lights")?.words, "Lights", "only once there are some");
  assert.equal(menuOf(lookOf(), "nunchuk").title, "Menu", "with no Nunchuk there's nothing to go into");
  assert.deepEqual([row(menuOf(lookOf({ setup: { ...setup, top: 20 } }), "main"), "slower")?.off, row(menuOf(lookOf({ setup: { ...setup, top: 100 } }), "main"), "faster")?.off], [true, true]);
});

test("steering by tilting is only offered where there's something to tilt, and shows whether it's on", () => {
  assert.equal(row(menuOf(lookOf(), "main"), "tilt"), undefined);
  assert.deepEqual([row(menuOf(lookOf(), "main", false), "tilt")?.on, row(menuOf(lookOf(), "main", true), "tilt")?.on], [false, true]);
  assert.equal(row(menuOf(lookOf(), "wheels", true), "tilt"), undefined);
});

test("each wheel has its own page, for two wheels and for three, and one that isn't there goes back to the wheels", () => {
  assert.deepEqual(keys(menuOf(lookOf(), "wheels")), ["main", "two", "three", "wheel:0", "wheel:1"]);
  const three = lookOf({ setup: { wheels: "three", top: 60, trim: [0, -15, 100], flip: [false, true, false] } });
  assert.deepEqual(keys(menuOf(three, "wheels")), ["main", "two", "three", "wheel:0", "wheel:1", "wheel:2"]);
  const right = menuOf(three, "wheel:1");
  assert.deepEqual([right.title, keys(right), row(right, "flip:1")?.on], ["Front right wheel", ["wheels", "spin:1", "flip:1", "less:1", "more:1"], true]);
  assert.match(right.groups[2].label, /Now -15$/);
  assert.equal(row(menuOf(three, "wheel:2"), "more:2")?.off, true);
  assert.deepEqual(row(menuOf(three, "wheel:2"), "spin:2"), { key: "spin:2", words: "Hold to spin it", hold: true });
  assert.deepEqual([menuOf(lookOf(), "wheel:2").title, wheelOf("wheel:3"), wheelOf("wheels"), trimWords(5), trimWords(-5), trimWords(0)], ["Wheels", null, null, "+5", "-5", "0"]);
});

test("each pick gives a whole set-up the hub takes, one step on, and one that changes nothing gives none", () => {
  assert.deepEqual(setupAfter(setup, "faster"), { ...setup, top: 80 });
  assert.deepEqual(setupAfter(setup, "slower"), { ...setup, top: 40 });
  assert.deepEqual([setupAfter({ ...setup, top: 100 }, "faster"), setupAfter({ ...setup, top: 20 }, "slower"), setupAfter(setup, "two"), setupAfter(setup, "leave")], [null, null, null, null]);
  assert.deepEqual(setupAfter(setup, "three"), { ...setup, wheels: "three" });
  assert.deepEqual(setupAfter(setup, "more:2")?.trim, [0, 0, trimStep]);
  assert.deepEqual(setupAfter(setup, "less:0")?.trim, [-trimStep, 0, 0]);
  assert.equal(setupAfter({ ...setup, trim: [100, 0, 0] }, "more:0"), null);
  assert.deepEqual(setupAfter({ ...setup, trim: [98, 0, 0] }, "more:0")?.trim, [100, 0, 0]);
  assert.deepEqual(setupAfter({ ...setup, flip: [false, true, false] }, "flip:1")?.flip, [false, false, false]);
  const keysOf = (/** @type {object} */ one) => Object.keys(one).sort().join();
  assert.equal(keysOf(/** @type {object} */ (setupAfter(setup, "flip:0"))), keysOf(examples.setup[0].body));
  assert.deepEqual([setup.trim, setup.flip], [[0, 0, 0], [false, false, false]], "what the hub sent is never changed in place");
});

test("testing a wheel turns that one forwards and no other, slowly, whatever the top speed and however many there are", () => {
  for (const wheels of /** @type {const} */ (["two", "three"])) {
    for (let wheel = 0; wheel < wheelNames[wheels].length; wheel++) {
      for (let top = limits.topLeast; top <= limits.topMost; top += limits.topStep) {
        const { drive, slide, spin } = spinOf(wheels, wheel, top);
        const real = mix(wheels, drive, slide, spin).map((one) => (one * top) / 100);
        real.forEach((one, index) => {
          if (index === wheel) assert.ok(one > 0.15 && one <= testShare / 100 + 0.005, `${wheels} ${wheel} at ${top}: ${one}`);
          else assert.ok(Math.abs(one) < 0.005, `${wheels} ${index} while testing ${wheel} at ${top}: ${one}`);
        });
      }
    }
  }
});

test("how close is too close to try a wheel is where the robot starts to hold back", () => {
  const sweep = readFileSync(new URL("./circuits/boards/part_sweep.py", import.meta.url), "utf8");
  assert.equal(clearMm, Number(/^SLOW_MM = (\d+)$/m.exec(sweep)?.[1]));
});

test("pushing past half moves one row, held it goes on after half a second, and only a fresh press picks", () => {
  const pusher = createPusher();
  const held = (/** @type {number} */ drive, go = false) => ({ drive, go });
  assert.deepEqual(pusher.read(held(0.4, true), 0), { move: 0, pick: false }, "what's held as the menu opens isn't a press");
  assert.deepEqual(pusher.read(held(0.6), 10), { move: -1, pick: false }, "forwards is up");
  assert.deepEqual(pusher.read(held(0.9), 400), { move: 0, pick: false });
  assert.deepEqual(pusher.read(held(0.9), 10 + againAfterMs), { move: -1, pick: false });
  assert.deepEqual(pusher.read(held(0.9), 10 + againAfterMs + againEveryMs - 1), { move: 0, pick: false });
  assert.deepEqual(pusher.read(held(0.9), 10 + againAfterMs + againEveryMs), { move: -1, pick: false });
  assert.deepEqual(pusher.read(held(-0.51), 900), { move: 1, pick: false });
  assert.deepEqual(pusher.read(held(0, true), 950), { move: 0, pick: true });
  assert.deepEqual(pusher.read(held(0, true), 1000), { move: 0, pick: false });
  assert.deepEqual(pusher.read(null, 1050), { move: 0, pick: false });
  pusher.reset();
  assert.deepEqual(pusher.read(held(0, true), 1100), { move: 0, pick: false });
});

test("a push that never comes back isn't a hand: after three seconds the highlight stops, and a new push moves it again", () => {
  const pusher = createPusher();
  let moves = 0;
  let last = 0;
  for (let at = 0; at < 20_000; at += 16) {
    if (pusher.read({ drive: -1, go: false }, at).move === 0) continue;
    moves++;
    last = at;
  }
  assert.ok(moves >= 10 && moves <= 14 && last < pushMostMs, `${moves} rows, the last at ${last}`);
  assert.equal(pusher.read({ drive: 0, go: false }, 20_016).move, 0);
  assert.equal(pusher.read({ drive: -1, go: false }, 20_032).move, 1);
  assert.equal(pusher.read({ drive: -1, go: false }, 20_032 + againAfterMs).move, 1);
});

test("the highlight goes round, stays where it was when the menu's drawn again, and a tap picks what's tapped", () => {
  const page = new PageDocument("<!doctype html><html><body><section id=\"menu\" hidden></section></body></html>", /** @type {any} */ (new PageTarget()));
  Object.defineProperty(globalThis, "document", { value: page, configurable: true, writable: true });
  const box = /** @type {any} */ (page.getElementById("menu"));
  /** @type {string[]} */
  const picked = [];
  /** @type {string[]} */
  const held = [];
  const menu = createMenu({ box, pick: (key) => picked.push(key), hold: (key) => held.push(key) });
  menu.show(menuOf(lookOf(), "main"));
  const lit = () => box.querySelectorAll(".drv-lit").map((/** @type {any} */ one) => one.dataset.key);
  assert.deepEqual([box.hidden, lit(), menu.at()], [false, ["drive"], "drive"]);
  menu.move(-1);
  assert.deepEqual(lit(), ["leave"]);
  menu.move(1);
  menu.move(1);
  menu.move(1);
  assert.deepEqual(lit(), ["view:room"]);
  const before = box.querySelector("[data-key=\"slower\"]");
  menu.show(menuOf(lookOf({ n: 9 }), "main"));
  assert.equal(box.querySelector("[data-key=\"slower\"]"), before, "a look that changes nothing in it doesn't draw it again");
  menu.show(menuOf(lookOf({ setup: { ...setup, top: 80 } }), "main"));
  assert.deepEqual(lit(), ["view:room"]);
  menu.show(menuOf(lookOf({ cameras: lookOf().cameras.slice(0, 1) }), "main"));
  assert.deepEqual(lit(), ["drive"], "and if what it was on has gone, it's back at the top");
  box.querySelector("[data-key=\"faster\"]").click();
  assert.deepEqual([picked, lit()], [["faster"], ["faster"]]);
  menu.show(menuOf(lookOf(), "wheel:0"), "spin:0");
  assert.deepEqual(lit(), ["spin:0"]);
  const spin = box.querySelector("[data-key=\"spin:0\"]");
  spin.click();
  assert.deepEqual([picked.length, held], [1, []], "a tap isn't holding it");
  spin.dispatchEvent(pageEvent("pointerdown"));
  assert.deepEqual([picked.length, held], [1, ["spin:0"]]);
  const flip = box.querySelector("[data-key=\"flip:0\"]");
  flip.dispatchEvent(pageEvent("focusin"));
  assert.deepEqual(lit(), ["flip:0"], "getting to one with Tab lights it, so Enter picks the one he's on");
  menu.hide();
  assert.deepEqual([box.hidden, box.children.length, menu.open()], [true, 0, false]);
});

test("the wiring's row shows whether it's on, and the wire check says to lift it, has one row to hold, and shows its results without drawing that row again", () => {
  assert.deepEqual([row(menuOf(lookOf(), "main"), "wiring")?.on, row(menuOf(/** @type {any} */ ({ ...lookOf(), wiring: true }), "main"), "wiring")?.on], [false, true]);
  const told = (/** @type {string} */ says) => ({ head: "Finished", parts: [{ title: "Left wheel", is: /** @type {const} */ ("odd"), says: [says, "Second"] }] });
  const check = menuOf(lookOf(), "wires");
  assert.deepEqual([keys(check), row(check, "check")], [["main", "check"], { key: "check", words: "Hold to check", hold: true }]);
  assert.match(check.groups[1].label, /^Lift the wheels off the ground first/);
  const page = new PageDocument("<!doctype html><html><body><section id=\"menu\" hidden></section></body></html>", /** @type {any} */ (new PageTarget()));
  Object.defineProperty(globalThis, "document", { value: page, configurable: true, writable: true });
  const box = /** @type {any} */ (page.getElementById("menu"));
  const menu = createMenu({ box, pick: () => undefined, hold: () => undefined });
  menu.show(check);
  const held = box.querySelector("[data-key=\"check\"]");
  assert.equal(box.querySelector(".drv-told").children.length, 0);
  menu.show(menuOf(lookOf(), "wires", null, null, null, told("One <b>")));
  assert.equal(box.querySelector("[data-key=\"check\"]"), held, "the finger's still on it");
  assert.deepEqual([box.querySelector(".drv-told").getAttribute("role"), box.querySelector(".drv-told-head").textContent, box.querySelectorAll(".drv-told-odd .drv-told-says").map((/** @type {any} */ one) => one.textContent)], ["status", "Finished", ["One <b>", "Second"]]);
  menu.show(menuOf(lookOf(), "main"));
  assert.equal(box.querySelector(".drv-told"), null);
});
