// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { handClock, standInCanvas } from "./wall-look-canvas-rig.js";
import { model } from "./wall-look-fixtures/bench.js";
import { createStage } from "./wall-look-stage.js";
import { isLookPage } from "./wall-look.js";

const here = new URL(".", import.meta.url).pathname;
const made = await build({ stdin: { contents: 'export * from "./src/bench/look.js";\nexport * from "./src/bench/picture.js";', resolveDir: here, loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], write: false });
/** @type {any} */
const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
const quiet = { apart: false, lit: { parts: [], joins: [] }, placed: { parts: [], joins: [] }, names: {}, ends: null, foot: [], listening: false, heard: null, steps: [], at: 0, key: 1 };

/** @param {string} id @param {boolean} film @param {boolean} [guest] @returns {any} */
function pageOf(id, film, guest = false) {
  const page = /** @type {any} */ (structuredClone(model));
  page.guest = guest;
  page.tabs = [{ id: "bench", name: "The workbench", body: { ...page.tabs[0].body, kick: film ? "A film" : "A picture", big: "Example desk tidy", sub: "Made with Blender.", draw: { ...quiet, thing: "picture", id: `picture ${id}`, film } } }];
  return page;
}

function onStage() {
  const { context, calls, texts } = standInCanvas();
  const clock = handClock();
  let seen = true;
  /** @type {any[]} */
  const fetched = [];
  const one = (/** @type {boolean} */ film) => {
    /** @type {Record<string, () => void>} */
    const on = {};
    /** @type {any} */
    const shown = { src: "", naturalWidth: 1280, naturalHeight: 960, videoWidth: 640, videoHeight: 640, paused: true, frames: [], addEventListener: (/** @type {string} */ name, /** @type {() => void} */ run) => void (on[name] = run), removeAttribute: () => void (shown.src = ""), on };
    if (film) Object.assign(shown, { play: async () => void (shown.paused = false), pause: () => void (shown.paused = true), load: () => void shown.loads.push(shown.src), loads: [], requestVideoFrameCallback: (/** @type {() => void} */ run) => void shown.frames.push(run) });
    fetched.push(shown);
    return shown;
  };
  lib.pictureSeams({ picture: () => one(false), film: () => one(true), later: clock.later, unlater: clock.unlater });
  const stage = createStage(context, { now: clock.now, ask: clock.ask, cancel: clock.cancel, makeCanvas: () => /** @type {any} */ ({ width: 1920, height: 1080, getContext: () => context }), visible: () => seen, later: clock.later, unlater: clock.unlater });
  const show = (/** @type {any} */ page, key = "bench") => stage.show({ key, page, tab: "bench", body: page.tabs[0].body, look: lib.look, flip: false, pick: null });
  return { stage, clock, calls, texts, fetched, show, hide: (/** @type {boolean} */ on) => void (seen = !on) };
}

test("only a picture's own id and whether it's a film are taken", () => {
  const page = pageOf("0000be11", false);
  assert.ok(isLookPage(page));
  const draw = page.tabs[0].body.draw;
  assert.equal(lib.look.fits("bench", draw), true);
  for (const bad of [{ id: "0000be11" }, { id: "picture ../../x" }, { id: "picture 0000BE11" }, { id: "picture 0000be11 " }, { film: undefined }, { film: "yes" }, { id: 5 }]) assert.equal(lib.look.fits("bench", { ...draw, ...bad }), false, JSON.stringify(bad));
});

test("a picture is asked for once, fades in as large as the drawing's room, then the page rests", () => {
  const rig = onStage();
  rig.show(pageOf("0000be11", false));
  rig.clock.pass(1_000);
  assert.deepEqual(rig.fetched.map((one) => one.src), ["/api/renders/0000be11/file"]);
  assert.ok(rig.texts.includes(lib.gettingWords.picture));
  rig.fetched[0].on.load();
  rig.clock.pass(2_000);
  const [before, words] = [rig.calls.clip, rig.texts.length];
  assert.ok(before > 1);
  rig.clock.pass(3_000);
  assert.deepEqual([rig.calls.clip, rig.texts.length, rig.fetched.length], [before, words, 1], "nothing is drawn again once it's there");
  const [x, y, X, Y] = lib.fitIn(1280, 960);
  assert.deepEqual([Math.round(y), Math.round(Y), (X - x) / (Y - y)].map((one) => Math.round(one * 1000) / 1000), [196, 884, 1.333]);
  assert.ok(x >= 716 && X <= 1808);
});

test("a film plays round and round without sound, drawn again only when it has a new frame, and holds still with less motion", () => {
  const rig = onStage();
  rig.show(pageOf("0000be12", true));
  rig.clock.pass(100);
  const film = rig.fetched[0];
  assert.deepEqual([film.muted, film.loop, film.playsInline, film.paused], [true, true, true, true]);
  film.on.loadeddata();
  rig.clock.pass(2_000);
  assert.deepEqual([film.paused, film.frames.length], [false, 1], "one frame is waited for at a time");
  const before = rig.calls.clip;
  rig.clock.pass(1_000);
  assert.equal(rig.calls.clip, before);
  film.frames.shift()();
  rig.clock.pass(100);
  assert.deepEqual([rig.calls.clip, film.frames.length], [before + 1, 1]);
  rig.hide(true);
  film.frames.shift()();
  rig.clock.pass(100);
  assert.deepEqual([rig.calls.clip, film.frames.length], [before + 1, 1], "a wall nobody can see isn't drawn, but it goes on after");
  rig.hide(false);
  rig.stage.feel({ still: true, dim: false, awake: true });
  rig.clock.pass(100);
  assert.equal(film.paused, true);
});

test("a browser with no word of a film's new frames still has it moving", () => {
  const rig = onStage();
  rig.show(pageOf("0000be18", true));
  rig.clock.pass(100);
  delete rig.fetched[0].requestVideoFrameCallback;
  rig.fetched[0].on.loadeddata();
  rig.clock.pass(1_000);
  const before = rig.calls.clip;
  rig.clock.pass(1_000);
  assert.ok(rig.calls.clip - before >= 8, `${rig.calls.clip - before} in a second`);
});

test("one that can't be loaded says so and is asked for again, further and further apart", () => {
  const rig = onStage();
  rig.show(pageOf("0000be13", true));
  rig.clock.pass(100);
  rig.fetched[0].on.error();
  rig.clock.pass(500);
  assert.ok(rig.texts.includes(lib.cantWords.film));
  assert.equal(rig.fetched.length, 1);
  rig.clock.pass(600);
  assert.equal(rig.fetched.length, 2);
  rig.fetched[1].on.error();
  rig.clock.pass(1_500);
  assert.equal(rig.fetched.length, 2);
  rig.clock.pass(600);
  assert.equal(rig.fetched.length, 3);
  rig.fetched[0].on.error();
  rig.clock.pass(5_000);
  assert.equal(rig.fetched.length, 3, "an old one's trouble is nobody's");
});

test("it's let go when something else is on the bench, when the page shuts and for guests", () => {
  const rig = onStage();
  rig.show(pageOf("0000be14", true));
  rig.clock.pass(100);
  rig.fetched[0].on.loadeddata();
  rig.clock.pass(1_000);
  rig.show(pageOf("0000be15", false));
  rig.clock.pass(200);
  assert.deepEqual([rig.fetched[0].paused, rig.fetched[0].loads, rig.fetched[0].src, rig.fetched[1].src], [true, [""], "", "/api/renders/0000be15/file"]);
  rig.show(model);
  rig.clock.pass(200);
  assert.equal(rig.fetched[1].src, "");
  rig.show(pageOf("0000be16", false));
  rig.clock.pass(200);
  assert.equal(rig.fetched[2].src, "/api/renders/0000be16/file");
  rig.stage.blank();
  rig.clock.pass(lib.goneMs + 100);
  assert.equal(rig.fetched[2].src, "", "not straight away, since a page that's leaving is still being drawn");
  rig.show(pageOf("0000be17", false, true));
  rig.clock.pass(500);
  assert.equal(rig.fetched.length, 3, "a guest's page never asks for one");
});
