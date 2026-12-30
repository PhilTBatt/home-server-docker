// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, test } from "node:test";
import { pageEvent } from "./page-dom.js";
import * as how from "./wall-look-fixtures/how.js";
import { openWall } from "./wall-rig.js";
import { tinyAddress, tinyFrameRules, tinyOnClass, tinyUp } from "./wall-tiny.js";

/** @typedef {Awaited<ReturnType<typeof openWall>>} Wall */

const second = 1_000;
const read = (/** @type {string} */ name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const homePage = { kind: "look", id: "home", title: "Home", under: "", bar: "tabs", at: "", opens: "next", guest: false, tabs: [{ id: "next", name: "Next", body: { kick: "Next", big: "Nothing", sub: "", rows: [], state: "ok", tone: "next", draw: null } }] };
const home = { kind: "home", home: homePage, notes: [], morning: null, leave: null, night: null };
const sky = { ...homePage, id: "sky", opens: "sky", tabs: [{ ...homePage.tabs[0], id: "sky" }] };
const newLook = { look: "new", remote: true };

/** @type {Wall[]} */
const opened = [];
afterEach(() => {
  for (const wall of opened.splice(0)) assert.deepEqual(wall.troubles, []);
});

/** @param {Parameters<typeof openWall>[0]} [more] */
async function wallWith(more = {}) {
  /** @type {Wall | null} */
  let made = null;
  const replies = { "POST /api/controls/do": (/** @type {any} */ ask) => (ask.body.back === true ? (made?.hub.back(), { ok: true, page: "home", said: "Home" }) : { ok: true }) };
  const wall = await openWall({ picture: newLook, looks: { home, sky, how: how.full }, replies, ...more });
  made = wall;
  opened.push(wall);
  await wall.pass(second);
  return wall;
}

/** @param {Wall} wall @param {string} [tab] @param {Record<string, unknown>} [more] */
async function openHow(wall, tab = "tiny", more = {}) {
  await wall.see(() => wall.hub.open("how", "How Jarvis works", { tab, ...more }));
  await wall.pass(second);
}

const frames = (/** @type {Wall} */ wall) => wall.page.querySelectorAll("iframe.wt-frame");
const up = (/** @type {Wall} */ wall) => [wall.shown("look"), frames(wall).length, wall.byId("look").classList.contains(tinyOnClass)];
const step = (/** @type {Wall} */ wall) => wall.drawn.findLast((one) => one.name === "drawFrame")?.given[1].tab.id;

test("only the tiny AI's step of How Jarvis works is the tiny AI", () => {
  assert.equal(tinyUp({ page: "how", tab: "tiny" }), true);
  for (const other of [null, { page: "how", tab: "how" }, { page: "how", tab: "brain" }, { page: "home", tab: "tiny" }]) assert.equal(tinyUp(other), false);
});

test("its frame has the phone page's own rules, word for word, only its address saying where it's from, and is never given more", () => {
  const holder = Object.fromEntries([.../(?:<iframe\b)([^>]*)><\/iframe>/.exec(read("tiny.html"))?.[1].matchAll(/\s([a-z-]+)="([^"]*)"/g) ?? []].map((one) => [one[1], one[2]]));
  /** @type {Record<string, string>} */
  const wall = Object.fromEntries(tinyFrameRules);
  assert.equal(wall.sandbox, "allow-scripts", "with no allow-same-origin, the page in it has an origin of its own, so the hub's cookies, storage, pages and API replies aren't its to read");
  assert.deepEqual(wall, { ...holder, class: "wt-frame", inert: "", src: "tiny/index.html?from=wall" });
  assert.equal(tinyFrameRules.at(-1)?.[0], "src", "the address is set last, once the sandbox is on");
  for (const name of ["wall-tiny.js", "wall-tiny.css", "tiny.html"]) assert.doesNotMatch(read(name), /allow-(?:same-origin|top-navigation|popups|forms|modals|downloads)|srcdoc|allowfullscreen/, name);
});

test("no page of the wall has a frame until the tiny AI's step is up; then there's one, over the drawing and under his words, and nothing to point at behind it", async () => {
  const wall = await wallWith();
  assert.deepEqual(up(wall), [true, 0, false]);
  await openHow(wall, "how");
  assert.deepEqual(up(wall), [true, 0, false]);
  await openHow(wall);
  assert.deepEqual(up(wall), [true, 1, true]);
  assert.equal(step(wall), "tiny");
  const [frame] = frames(wall);
  assert.deepEqual([...frame.attributes.entries()], tinyFrameRules.map(([name, value]) => [name, value]));
  assert.deepEqual(wall.byId("look").children.map((/** @type {{ id: string }} */ one) => one.id), ["look-canvas", "", "look-frame"]);
  await wall.pass(65 * second);
  assert.equal(frames(wall)[0], frame, "read again every half minute, it's never loaded a second time");
});

test("Back, on the remote or said, another step, another page and its time running out each take the frame off the page, not just out of sight", async () => {
  /** @type {[string, (wall: Wall) => Promise<void>][]} */
  const ways = [
    ["the remote's Back", (wall) => wall.key("Escape")],
    ["back, said", (wall) => wall.see(() => wall.hub.back())],
    ["the step before", (wall) => wall.key("ArrowLeft")],
    ["How Jarvis works", (wall) => openHow(wall, "how")],
    ["another page", (wall) => wall.see(() => wall.hub.open("sky", "Night sky"))],
    ["its time", (wall) => wall.pass(300 * second)],
  ];
  for (const [name, away] of ways) {
    const wall = await wallWith();
    await openHow(wall, "tiny", { shownMs: 300_000 });
    const [frame] = frames(wall);
    assert.ok(frame.isConnected, name);
    await away(wall);
    await wall.pass(second);
    assert.deepEqual([...up(wall), frame.isConnected, wall.page.querySelectorAll("iframe[src]").length], [true, 0, false, false, 0], name);
    await openHow(wall);
    assert.equal(frames(wall).length, 1, `asked for again after ${name}, it starts afresh`);
    assert.notEqual(frames(wall)[0], frame);
  }
});

test("a lockdown takes it away at once, and so does the hub no longer giving that step, as when guests come who mayn't see it", async () => {
  const locked = await wallWith();
  await openHow(locked);
  await locked.see(() => locked.hub.lock(true));
  await locked.pass(second);
  assert.deepEqual(up(locked), [false, 0, false]);
  const guests = await wallWith();
  await openHow(guests);
  await guests.see(() => {
    guests.hub.picture = { ...guests.hub.picture, mode: "guest" };
    guests.hub.back();
  });
  await guests.pass(5 * second);
  assert.deepEqual(up(guests), [true, 0, false]);
  guests.hub.looks.how = { ...how.guest, tabs: how.guest.tabs.filter((/** @type {{ id: string }} */ tab) => tab.id !== "tiny") };
  await openHow(guests);
  assert.deepEqual(up(guests), [true, 0, false], "a hub that doesn't list the step shows no frame, whatever the page says");
  guests.hub.looks.how = how.guest;
  await openHow(guests);
  await guests.pass(31 * second);
  assert.deepEqual(up(guests), [true, 1, true], "and guests who may see How Jarvis works see it");
});

test("it never keeps the keyboard: whatever in it takes the focus, the wall has it back in a moment, and stops watching once it's gone", async () => {
  const wall = await wallWith();
  const watching = () => wall.view.listening.get("blur")?.length ?? 0;
  const before = watching();
  await openHow(wall);
  assert.equal(watching(), before + 1);
  const [frame] = frames(wall);
  frame.focus();
  assert.equal(wall.page.activeElement, frame);
  wall.view.dispatchEvent(pageEvent("blur"));
  await wall.pass(100);
  assert.notEqual(wall.page.activeElement, frame);
  await wall.key("Escape");
  await wall.pass(2 * second);
  assert.equal(watching(), before);
});

test("the wall's own drawing rests behind it, and starts again when it goes", async () => {
  const wall = await wallWith();
  const ask = globalThis.requestAnimationFrame;
  let asked = 0;
  globalThis.requestAnimationFrame = (run) => {
    asked += 1;
    return ask(run);
  };
  const askedIn = async (/** @type {number} */ ms) => {
    asked = 0;
    await wall.pass(ms, 40);
    return asked;
  };
  await openHow(wall, "thinks");
  assert.ok((await askedIn(5 * second)) > 20, "his balls of grains never stop moving");
  await openHow(wall);
  assert.equal(await askedIn(5 * second), 0, "nothing's drawn that nobody can see");
  await openHow(wall, "thinks");
  assert.ok((await askedIn(5 * second)) > 20);
});

test("nothing behind the frame can be pointed at or pressed", async () => {
  const wall = await wallWith();
  /** @type {number[]} */
  const looked = [];
  const holder = wall.byId("look-frame");
  const find = holder.querySelectorAll.bind(holder);
  holder.querySelectorAll = (/** @type {string} */ selector) => {
    if (selector === "[data-lk]") looked.push(1);
    return find(selector);
  };
  await openHow(wall, "thinks");
  assert.ok(looked.length > 0, "the steps and Tell me more are there to point at on any other step");
  await openHow(wall);
  looked.length = 0;
  await wall.key("ArrowDown");
  await wall.pass(5 * second);
  assert.equal(looked.length, 0);
});

test("the old look shows it too, over the new look's page, and goes back to its own How Jarvis works", async () => {
  const wall = await wallWith({ picture: { remote: true }, details: {} });
  assert.equal(wall.shown("look"), false);
  await openHow(wall);
  assert.deepEqual(up(wall), [true, 1, true]);
  await openHow(wall, "how");
  assert.deepEqual([wall.shown("look"), frames(wall).length], [false, 0]);
});

test("the style sheet: the frame fills the stage, everything of the page's but his words is put out of sight under it, it dims with the wall, and no other sheet uses its classes", () => {
  const css = read("wall-tiny.css");
  assert.match(read("wall.html"), /<link rel="stylesheet" href="wall-tiny\.css">/);
  assert.match(css, /\.wt-frame \{[^}]*left: 0;[^}]*top: 0;[^}]*width: 1280px;[^}]*height: 720px;/s);
  assert.match(css, /\.wt-on \{\n {2}cursor: pointer;\n\}/, "the mouse shows that a click does something");
  assert.match(css, /\.wt-on > \.lk-canvas,\n\.wt-on \.lk-frame > :not\(\.lk-caption\) \{\n {2}visibility: hidden;\n\}/);
  assert.match(css, /\.wt-on:has\(\.lk-dim\) > \.wt-frame \{\n {2}opacity: 0\.6;\n\}/);
  assert.doesNotMatch(css, /pointer-events|animation|transition/, "it's inert, so it takes no touch: a swipe on the phone's copy is the wall's");
  for (const name of readdirSync(new URL(".", import.meta.url)).filter((one) => one.endsWith(".css") && one !== "wall-tiny.css")) assert.doesNotMatch(read(name), /\.wt-/, name);
  assert.equal(tinyAddress, "tiny/index.html?from=wall", "the hub's own file, by a relative address, so it works under either of the hub's names");
});

test("the remote's Left steps back along How Jarvis works from the tiny AI, since there's nothing on it to choose, and Up and Down leave it up", async () => {
  for (const [key, to] of /** @type {[string, string | undefined][]} */ ([["ArrowLeft", "thinks"], ["ArrowUp", "tiny"], ["ArrowDown", "tiny"]])) {
    const wall = await wallWith();
    await openHow(wall);
    const before = step(wall);
    assert.equal(before, "tiny");
    await wall.key(key);
    await wall.pass(second);
    assert.equal(frames(wall).length, to === "tiny" ? 1 : 0, key);
  }
});

test("with only a mouse, a click anywhere on it goes to the step before, as the remote's Left does; the second half of a double click doesn't, nor a touch on the phone's copy, nor a click on any other step", async (t) => {
  Object.assign(globalThis, { DOMMatrix: class { inverse() { return this; } transformPoint(/** @type {{ x: number, y: number }} */ point) { return point; } } });
  t.after(() => Reflect.deleteProperty(globalThis, "DOMMatrix"));
  let stopped = 0;
  const click = async (/** @type {Wall} */ wall, /** @type {number} */ detail) => {
    wall.byId("look").dispatchEvent(pageEvent("click", { detail, clientX: 640, clientY: 360, stopPropagation() { stopped += 1; this.stopped = true; } }));
    await wall.pass(second);
  };
  const byKey = await wallWith();
  await openHow(byKey);
  await byKey.key("ArrowLeft");
  await byKey.pass(second);
  const wall = await wallWith();
  await openHow(wall, "thinks");
  wall.page.querySelector('[data-lk="tab:tiny"]')?.dispatchEvent(pageEvent("click", { detail: 1 }));
  await wall.pass(second);
  assert.deepEqual([step(wall), frames(wall).length], ["tiny", 1], "the click that opens it doesn't close it too");
  assert.deepEqual(wall.byId("look").listening?.get("click")?.map((/** @type {{ first: boolean }} */ one) => one.first), [true, false], "it's asked before the tab's own button: a real browser carries on up to it once the button has put the tiny AI up, and that same click would close it");
  await click(wall, 2);
  assert.deepEqual([step(wall), frames(wall).length], ["tiny", 1], "nor does the second click of a double one");
  await click(wall, 1);
  assert.deepEqual([step(wall), ...up(wall)], [step(byKey), true, 0, false]);
  assert.notEqual(step(wall), "tiny");
  assert.equal(stopped, 2, "and what's drawn under it is never chosen by the same click");
  const left = step(wall);
  await click(wall, 1);
  assert.deepEqual([step(wall), stopped], [left, 2]);
  const phone = await wallWith({ search: "?touch=1" });
  await openHow(phone);
  assert.equal(frames(phone).length, 1);
  await click(phone, 1);
  assert.equal(frames(phone).length, 1);
});

test("it takes away its own frame and nobody else's: the robots' stays whatever the wall draws, before the tiny AI, with it up and after it", async () => {
  const wall = await wallWith();
  const robots = wall.page.createElement("iframe");
  wall.byId("look-frame").before(robots);
  const there = async () => {
    await wall.pass(2 * second);
    return robots.isConnected;
  };
  assert.equal(await there(), true, "with the tiny AI nowhere");
  await openHow(wall);
  assert.deepEqual([await there(), frames(wall).length], [true, 1]);
  await wall.see(() => wall.hub.open("sky", "Night sky"));
  assert.deepEqual([await there(), frames(wall).length], [true, 0]);
});
