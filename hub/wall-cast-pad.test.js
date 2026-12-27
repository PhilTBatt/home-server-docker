// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { padHere, restingPush, sticksOf } from "./pad-sticks.js";
import { againFirstMs, againMs, createPadHand, heldNow, holdMs, padSays, screenDos, standardButtons, talkHoldMs, createDriving, wayOf, whileDriven } from "./wall-cast-pad.js";
import { createHeardTwice, twiceMs } from "./wall-controls.js";

const moves = readFileSync(new URL("../api/src/modules/gadgets/moves.ts", import.meta.url), "utf8");
const setup = readFileSync(new URL("../api/src/modules/controls/setup.ts", import.meta.url), "utf8");
const service = readFileSync(new URL("../host/pad.py", import.meta.url), "utf8");
const handJs = readFileSync(new URL("./wall-cast-pad.js", import.meta.url), "utf8") + readFileSync(new URL("./pad-sticks.js", import.meta.url), "utf8");

/** @param {string[]} [down] @param {number[]} [axes] @param {any} [more] @returns {any} */
function pad(down = [], axes = [0, 0, 0, 0], more = {}) {
  return { id: "Example pad (STANDARD GAMEPAD)", mapping: "standard", connected: true, timestamp: 1, axes, buttons: standardButtons.map((name) => ({ pressed: down.includes(name), value: down.includes(name) ? 1 : 0 })), ...more };
}

const usual = { a: { press: { move: "pick" } }, b: { press: { move: "close" }, hold: { move: "home" } }, x: { press: { move: "tell-me-more" } }, y: { press: { move: "music-next" }, hold: { move: "scene", with: "film" } }, rt: { hold: { move: "talk" } }, rb: { press: { move: "next-tab" } }, "dpad-down": { press: { move: "menu-down" } }, "stick-right": { press: { move: "menu-right" } }, "rstick-right": { press: { move: "next-page" } } };

function hand(buttons = /** @type {any} */ (usual), tabs = true) {
  let now = 1_000;
  /** @type {string[]} */
  const did = [];
  const one = createPadHand({ buttons: () => buttons, now: () => now, step: (what) => void did.push(what), tab: (way) => tabs && did.push(`tab ${way}`) > 0, run: (ref) => void did.push(`hub ${ref.move}${ref.with === undefined ? "" : ` ${ref.with}`}`), talk: { down: () => void did.push("talk"), up: () => void did.push("sent"), drop: () => void did.push("dropped") }, nothing: (button) => void did.push(`nothing on ${button}`) });
  one.see(pad());
  return { did, one, pass: (/** @type {number} */ ms) => void (now += ms), see: (/** @type {string[]} */ down = [], /** @type {number[] | undefined} */ axes = undefined, ms = 16) => { now += ms; return one.see(pad(down, axes)); } };
}

test("the sticks read as how far each is pushed, still when they're resting, and nothing at all from a pad the browser can't tell apart", () => {
  assert.deepEqual(sticksOf(pad([], [0.1, -0.08, 0, 0])), { left: { x: 0, y: 0 }, right: { x: 0, y: 0 }, lt: 0, rt: 0 });
  const full = sticksOf(pad(["rt"], [1, 0, 0, -1]));
  assert.deepEqual([full.left.x, full.left.y, full.right.x, full.right.y, full.lt, full.rt], [1, 0, 0, -1, 0, 1]);
  const half = sticksOf(pad([], [0.57, 0, 0, 0])).left.x;
  assert.ok(half > 0.45 && half < 0.55, "half way is half, with no jump where it leaves rest");
  assert.ok(sticksOf(pad([], [restingPush + 0.01, 0, 0, 0])).left.x < 0.02);
  const corner = sticksOf(pad([], [0.9, 0.9, 0, 0])).left;
  assert.ok(Math.hypot(corner.x, corner.y) <= 1.0001, "a corner is never more than all the way");
  for (const odd of [null, undefined, pad([], [1, 1, 1, 1], { mapping: "" }), pad([], /** @type {any} */ (["x", NaN, Infinity]))]) assert.deepEqual(sticksOf(odd).left, { x: 0, y: 0 });
});

test("the pad that's used is one that's connected, one with known buttons first, and a browser with no way to read one has none", () => {
  const known = pad([], undefined, { timestamp: 5 });
  assert.equal(padHere(/** @type {any} */ ({ getGamepads: () => [null, pad([], undefined, { mapping: "", timestamp: 9 }), known, pad([], undefined, { connected: false, timestamp: 99 })] })), known);
  assert.equal(padHere(/** @type {any} */ ({ getGamepads: () => [null, null] })), null);
  assert.equal(padHere(/** @type {any} */ ({})), null);
});

test("a press does its move the moment it goes down, once, and a button nobody has set does nothing", () => {
  const it = hand();
  it.see(["a"]);
  it.see(["a"]);
  it.see([]);
  it.see(["x", "ls"]);
  assert.deepEqual(it.did, ["choose", "more", "nothing on ls"], "and it's said, so he isn't left wondering");
});

test("a button already held when the wall comes to the front does nothing until it's let go and pressed again", () => {
  const it = hand();
  it.one.drop();
  it.see(["a"]);
  it.see(["a"]);
  assert.deepEqual(it.did, []);
  it.see([]);
  it.see(["a"]);
  assert.deepEqual(it.did, ["choose"]);
});

test("Back goes back at once and holding it goes Home; any other button with two moves waits to see which it is", () => {
  const it = hand();
  it.see(["b"]);
  assert.deepEqual(it.did, ["back"]);
  it.see(["b"], undefined, holdMs);
  it.see(["b"], undefined, holdMs);
  it.see([]);
  assert.deepEqual(it.did, ["back", "hub home"]);
  it.see(["y"]);
  assert.equal(it.did.length, 2);
  it.see([]);
  it.see(["y"]);
  it.see(["y"], undefined, holdMs);
  it.see([]);
  assert.deepEqual(it.did.slice(2), ["hub music-next", "hub scene film"]);
});

test("a direction held down goes on moving at the pace the server's pad does, by the D-pad or the stick", () => {
  const it = hand();
  it.see(["dpad-down"]);
  it.see(["dpad-down"], undefined, againFirstMs - 1);
  assert.deepEqual(it.did, ["down"]);
  it.see(["dpad-down"], undefined, 1);
  it.see(["dpad-down"], undefined, againMs);
  assert.deepEqual(it.did, ["down", "down", "down"]);
  it.see([]);
  it.see([], [0.95, 0.1, 0, 0]);
  it.see([], [0.45, 0.1, 0, 0]);
  it.see([], [0, 0, 0, 0]);
  it.see([], [0.4, 0, 0, 0]);
  assert.deepEqual(it.did.slice(3), ["right"], "half let go isn't a second push, and a nudge isn't one at all");
  const numbers = (/** @type {string} */ name) => Number(new RegExp(`export const ${name} = ([\\d_]+);`).exec(moves)?.[1].replace(/_/g, ""));
  assert.deepEqual([numbers("menuAgainMs"), numbers("holdAfterMs"), numbers("talkAfterMs")], [againMs, holdMs, talkHoldMs]);
  assert.match(service, /STICK_ON = 0\.60\nSTICK_OFF = 0\.35/);
});

test("a stick at a corner keeps the way it was going instead of flickering between two", () => {
  assert.equal(wayOf({ x: 0.75, y: 0.7 }, "down"), "down");
  assert.equal(wayOf({ x: 0.75, y: 0.7 }, null), "right");
  assert.equal(wayOf({ x: 0.9, y: 0.2 }, "down"), "right");
  assert.equal(wayOf({ x: -0.2, y: -0.7 }, null), "up");
  assert.equal(wayOf({ x: 0.3, y: 0 }, "right"), null);
});

test("the triggers count when they're nearly half in, and let go lower down", () => {
  const at = (/** @type {number} */ value, /** @type {string[]} */ was) => [...heldNow({ ...pad(), buttons: standardButtons.map((name) => ({ pressed: name === "rt" && value > 0, value: name === "rt" ? value : 0 })) }, { down: new Set(was), left: null, right: null }).down];
  assert.deepEqual([at(0.3, []), at(0.45, []), at(0.3, ["rt"]), at(0.2, ["rt"])], [[], ["rt"], ["rt"], []]);
});

test("the trigger talks while it's held and sends when it's let go; the pad going quiet or the page being left sends nothing", () => {
  const it = hand();
  it.see(["rt"]);
  assert.deepEqual(it.did, ["talk"], "at once, since that trigger does nothing else");
  it.see(["rt"], undefined, 2_000);
  it.see([]);
  assert.deepEqual(it.did, ["talk", "sent"]);
  it.see(["rt"]);
  it.one.see(null);
  it.see(["rt"]);
  it.see([]);
  assert.deepEqual(it.did.slice(2), ["talk", "dropped"]);
  const both = hand({ rt: { press: { move: "music-next" }, hold: { move: "talk" } } });
  both.see(["rt"]);
  both.see(["rt"], undefined, talkHoldMs);
  both.see([]);
  assert.deepEqual(both.did, ["talk", "sent"]);
});

test("the bumpers go along the tabs here, and where there are none the hub turns the page", () => {
  const it = hand();
  it.see(["rb"]);
  const none = hand(usual, false);
  none.see(["rb"]);
  assert.deepEqual([it.did, none.did], [["tab 1"], ["hub next-tab"]]);
});

test("what's drawn on the screen is the same list here as on the hub, so a button means one thing on both", () => {
  const listed = /export const screenDos[^{]*\{([^}]*)\}/.exec(setup)?.[1] ?? "";
  assert.deepEqual(Object.fromEntries([...listed.matchAll(/"?([a-z-]+)"?: "([a-z]+)"/g)].map((one) => [one[1], one[2]])), screenDos);
});

test("it says when the controller's first heard, goes quiet or comes back, and when the browser can't tell its buttons apart", () => {
  assert.match(padSays({ supported: true, pad: pad(), before: false }) ?? "", /while the wall's in front/);
  assert.match(padSays({ supported: true, pad: null, before: true }) ?? "", /gone quiet/);
  assert.match(padSays({ supported: true, pad: pad(), before: true }) ?? "", /back/);
  assert.match(padSays({ supported: true, pad: pad([], undefined, { mapping: "" }), before: false }) ?? "", /can't tell/);
  assert.deepEqual([padSays({ supported: true, pad: null, before: false }), padSays({ supported: false, pad: null, before: false })], [null, null]);
});

test("one press heard here and by the hub is done once, whichever comes first, and so is one Android also sends as a key", () => {
  let now = 0;
  const twice = createHeardTwice(() => now);
  assert.equal(twice("pad", "right"), false);
  now += 60;
  assert.equal(twice("hub", "right"), true);
  assert.equal(twice("hub", "right"), false, "the next one from the hub is another press");
  now += 60;
  assert.equal(twice("pad", "right"), true);
  assert.deepEqual([twice("pad", "down"), twice("pad", "down")], [false, false], "two quick ones on the pad are two");
  now += 10;
  assert.equal(twice("remote", "down"), true);
  now += twiceMs + 1;
  assert.equal(twice("hub", "down"), false);
  assert.equal(twice("remote", "down"), false, "the remote and the hub's pad are two different hands");
});

test("nothing here shakes a pad or asks anything of the network by itself", () => {
  assert.doesNotMatch(handJs, /vibrat|playEffect|fetch\(|localStorage/);
});

test("while a robot's driven the sticks, the triggers and A are the robot's alone, B and Y leave, and everything else is as it was", () => {
  const it = hand({ ...usual, rt: { hold: { move: "talk" } }, "stick-right": { press: { move: "menu-right" } }, "rstick-right": { press: { move: "next-page" } }, menu: { press: { move: "menu" } }, "dpad-up": { press: { move: "menu-up" } } });
  /** @type {any} */
  const see = (/** @type {string[]} */ down = [], /** @type {number[] | undefined} */ axes = undefined) => it.one.see(whileDriven(pad(down, axes)));
  for (const down of [["a"], ["rt"], ["lt"], []]) see(down, [1, 0, 1, 0]);
  assert.deepEqual(it.did, []);
  for (const down of [["dpad-up"], [], ["menu"], [], ["b"], [], ["y"], []]) see(down);
  assert.deepEqual(it.did, ["up", "menu", "back", "back"]);
});

test("what's still held as a drive ends, or as the menu comes over one, isn't a press of the wall's: a trigger never opens the microphone and Y never opens a page behind", () => {
  const it = hand({ ...usual, rt: { hold: { move: "talk" } } });
  let driven = true;
  const driving = createDriving({ driven: () => driven, drop: () => it.one.drop() });
  const see = (/** @type {string[]} */ down = [], /** @type {number[] | undefined} */ axes = undefined, ms = 16) => {
    it.pass(ms);
    return it.one.see(driving(pad(down, axes)));
  };
  see([]);
  see(["rt", "y"], [1, 0, 0, 0]);
  driven = false;
  for (let times = 0; times < 5; times += 1) see(["rt", "y"], [1, 0, 0, 0], talkHoldMs);
  assert.deepEqual(it.did, ["back"], "Y left the drive, and that's all it did");
  see([]);
  see(["y"]);
  see([]);
  assert.deepEqual(it.did, ["back", "hub music-next"], "let go and pressed again, it's its usual self");
  see(["y"]);
  driven = true;
  for (let times = 0; times < 3; times += 1) see(["y"]);
  assert.deepEqual(it.did, ["back", "hub music-next"], "and the Y that shut a page over a drive doesn't leave the drive as well");
});
