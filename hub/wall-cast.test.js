// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { castAsked, castHeading, castNote, castOn, castShadeShown, castSteps, castVoiceReady, keepAwake, startCast } from "./wall-cast.js";

const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");

test("cast mode is asked for only by cast=1 in the address", () => {
  assert.equal(castAsked("?cast=1"), true);
  assert.equal(castAsked("?debug=1&cast=1"), true);
  for (const search of ["", "?cast", "?cast=0", "?cast=yes", "?cast=11", "?debug=1"]) assert.equal(castAsked(search), false, search);
});

test("the switch is read only from cast: true in the API's picture", () => {
  assert.equal(castOn({ cast: true }), true);
  for (const picture of [{}, { cast: "true" }, { cast: 1 }, { cast: false }, null, "cast"]) assert.equal(castOn(picture), false, JSON.stringify(picture));
});

test("the Start panel shows only when cast=1 is asked, WALL_CAST is on, the screen is paired and not yet full screen", () => {
  const all = { asked: true, on: true, paired: true, full: false };
  assert.equal(castShadeShown(all), true);
  assert.equal(castShadeShown({ ...all, asked: false }), false, "without cast=1 the wall is exactly as before");
  assert.equal(castShadeShown({ ...all, on: false }), false, "with WALL_CAST off, cast=1 changes nothing");
  assert.equal(castShadeShown({ ...all, paired: false }), false, "pairing comes first");
  assert.equal(castShadeShown({ ...all, full: true }), false, "once full screen, the panel steps away");
});

test("the panel's words say what Start does and how to cast", () => {
  assert.equal(castHeading, "Cast the wall");
  assert.equal(castSteps.length, 2);
  assert.match(castSteps[0], /Tap Start/);
  assert.match(castSteps[1], /tap Cast and pick the TV/);
});

test("the note says only what didn't work", () => {
  assert.equal(castNote(null, true), "");
  assert.equal(castNote({ full: true, sideways: true, awake: true }, true), "");
  assert.equal(castNote({ full: false, sideways: false, awake: true }, false), "The browser wouldn't fill the screen. Tap Start again.");
  assert.equal(castNote({ full: true, sideways: false, awake: true }, true), "Casting works, but turn it on its side yourself.");
  assert.equal(castNote({ full: true, sideways: false, awake: true }, false), "", "a screen already on its side needs no turning");
  assert.match(castNote({ full: true, sideways: true, awake: false }, false), /^Casting works, but set the screen to stay on longer/);
  assert.match(castNote({ full: true, sideways: false, awake: false }, true), /on its side yourself, and set the screen/);
});

test("Start asks for full screen, then landscape, then a screen wake lock, and copes with each being refused", async () => {
  /** @type {string[]} */
  const asked = [];
  const lock = { release: async () => {} };
  const page = { requestFullscreen: async () => void asked.push("full") };
  const turn = { lock: async (/** @type {string} */ way) => void asked.push(`turn ${way}`) };
  const awake = { request: async (/** @type {"screen"} */ type) => (asked.push(`awake ${type}`), lock) };
  const all = await startCast(page, turn, awake);
  assert.deepEqual(asked, ["full", "turn landscape", "awake screen"]);
  assert.deepEqual(all.started, { full: true, sideways: true, awake: true });
  assert.equal(all.lock, lock);
  const refused = async () => {
    throw new Error("no");
  };
  assert.deepEqual((await startCast({ requestFullscreen: refused }, turn, awake)).started, { full: false, sideways: false, awake: true }, "no landscape lock without full screen");
  assert.deepEqual((await startCast(page, { lock: refused }, { request: refused })).started, { full: true, sideways: false, awake: false });
  assert.deepEqual((await startCast({}, null, null)).started, { full: false, sideways: false, awake: false }, "a browser without the features");
  assert.equal(await keepAwake(null), null);
  assert.equal(await keepAwake({}), null);
});

test("the wall shows the panel from the picture each frame, takes everything off targets() while it's up, and lets the phone sleep again when full screen ends", () => {
  assert.match(wall, /const casting = \{ asked: castAsked\(location\.search\), started: false, lock: null, noteTimer: undefined \};/);
  assert.match(wall, /function targets\(\) \{\n  \/\*\* @type \{Target\[\]\} \*\/\n  const list = \[\];\n  if \(!castShade\.hidden\) return list;\n/);
  assert.match(wall, /  showExtraSurfaces\(picture, look, now, clockNow\);\n  showCastShade\(picture\);\n/);
  assert.match(wall, /castShadeShown\(\{ asked: casting\.asked, on: castOn\(picture\), paired: login\.hidden === true, full: document\.fullscreenElement !== null \}\)/);
  assert.match(wall, /document\.addEventListener\("fullscreenchange", \(\) => \{\n  if \(document\.fullscreenElement === null\) void stopCast\(\);\n\}\);/);
  assert.match(wall, /async function stopCast\(\) \{\n  casting\.started = false;\n  const lock = casting\.lock;\n  casting\.lock = null;\n  if \(lock !== null\) await lock\.release\(\)/);
  assert.match(wall, /async function castAwakeAgain\(\) \{\n  if \(!casting\.started \|\| document\.hidden \|\| document\.fullscreenElement === null\) return;/);
  assert.match(wall, /byId\("wcast-start"\)\.addEventListener\("click", \(\) => void beginCast\(\)\);/);
});

test("the panel's markup starts hidden, its classes are prefixed and clash with nothing, and its words are at least 14px", () => {
  assert.match(html, /<section id="wcast" class="wcast" aria-labelledby="wcast-heading" hidden>/);
  assert.match(html, /<p id="wcast-note" class="wcast-note" aria-live="polite" hidden><\/p>/);
  assert.match(css, /\.wcast\[hidden\],\n\.wcast-note\[hidden\] \{\n  display: none;\n\}/);
  const classes = [...html.matchAll(/class="([^"]+)"/g)].flatMap((match) => match[1].split(" ")).filter((name) => name.startsWith("wcast"));
  assert.deepEqual([...new Set(classes)].sort(), ["wcast", "wcast-heading", "wcast-note", "wcast-start", "wcast-steps"]);
  for (const file of ["wall-low-power.css", "wall-pong.css", "wall-sky.css"]) assert.doesNotMatch(readFileSync(new URL(`./${file}`, import.meta.url), "utf8"), /\.wcast/, file);
  const sizes = [...css.matchAll(/\n\.wcast[^{]*\{([^}]*)\}/g)].flatMap((match) => [...match[1].matchAll(/font(?:-size)?: (?:600 )?(\d+)px/g)].map((size) => Number(size[1])));
  assert.ok(sizes.length >= 4);
  for (const size of sizes) assert.ok(size >= 14, `${size}px`);
  assert.doesNotMatch(html, /<section id="wcast"[^>]*style=/);
});

test("a cast page follows Jarvis's voice only once Start has been tapped, since the browser plays no sound before a tap; every other wall follows it as before", () => {
  assert.equal(castVoiceReady({ asked: true, on: true, tapped: false }), false, "before the tap it isn't a wall that's listening, so he speaks on the server");
  assert.equal(castVoiceReady({ asked: true, on: true, tapped: true }), true);
  assert.equal(castVoiceReady({ asked: false, on: true, tapped: false }), true, "a wall opened without cast=1 is as before");
  assert.equal(castVoiceReady({ asked: true, on: false, tapped: false }), true, "and so is cast=1 with WALL_CAST off, which has no Start to tap");
  assert.match(wall, /on: \(\) => voiceOn\(state\.picture\) && castVoiceReady\(\{ asked: casting\.asked, on: castOn\(state\.picture\), tapped: castTap\.tapped \}\),/);
  assert.match(wall, /byId\("wcast-start"\)\.addEventListener\("click", \(\) => void \(castTap\.tapped = true\)\);/);
  assert.equal(wall.match(/castTap\.tapped = /g)?.length, 1, "only the Start tap sets it");
});
