import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { byFitButton, calmPicture, dimClass, flatTransform, isProfile, overlayZoom, profileFor, screenClass, screenClasses, screenIdFrom, screenKey, stageScale, tvClass, usesCorners } from "./wall-screen.js";
import { letterbox, matrixFor } from "./wall-fit.js";

const fixture = JSON.parse('{"at":"2026-12-03T19:00:00.000Z","clock":"19:00","day":"Thursday evening","phase":"daytime","mode":null,"modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":null,"notes":null,"music":null,"items":[],"train":null,"timers":[],"playing":null,"morning":null,"screens":[{"id":"projector","kind":"projector","inches":100,"calm":"lively"},{"id":"front-room","kind":"tv","inches":55,"calm":"calm"},{"id":"den","kind":"tv","inches":43,"calm":"dim"}]}');
const css = readFileSync(new URL("./wall-screen.css", import.meta.url), "utf8");
const wallCss = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");

test("the screen comes from ?screen=, is kept for the next load, an empty one forgets it, and a bad one changes nothing", () => {
  assert.deepEqual(screenIdFrom("", null), { id: null, save: undefined });
  assert.deepEqual(screenIdFrom("?screen=front-room", null), { id: "front-room", save: "front-room" });
  assert.deepEqual(screenIdFrom("", "front-room"), { id: "front-room", save: undefined });
  assert.deepEqual(screenIdFrom("?screen=", "front-room"), { id: null, save: null });
  assert.deepEqual(screenIdFrom("?screen=Front%20Room", "den"), { id: "den", save: undefined });
  assert.deepEqual(screenIdFrom("?screen=%3Cb%3E", null), { id: null, save: undefined });
  assert.deepEqual(screenIdFrom("", "<b>"), { id: null, save: undefined });
  assert.deepEqual(screenIdFrom("?touch=1&screen=den", null), { id: "den", save: "den" });
  assert.equal(screenKey, "wall-screen");
});

test("a screen's profile is found in the API's real picture by id; no screens, no id or an unknown id is no profile", () => {
  assert.deepEqual(profileFor(fixture, "front-room"), { id: "front-room", kind: "tv", inches: 55, calm: "calm" });
  assert.equal(profileFor(fixture, null), null);
  assert.equal(profileFor(fixture, "attic"), null);
  const { screens, ...off } = fixture;
  assert.equal(screens.length, 3);
  assert.equal(profileFor(off, "front-room"), null);
  assert.equal(profileFor(null, "front-room"), null);
  assert.equal(profileFor({ screens: "front-room" }, "front-room"), null);
});

test("only a whole, well-formed profile counts, so a bad picture leaves the wall as it is", () => {
  const good = { id: "den", kind: "tv", inches: 43, calm: "dim" };
  assert.equal(isProfile(good), true);
  for (const bad of [null, [], "den", { ...good, kind: "monitor" }, { ...good, calm: "loud" }, { ...good, inches: 43.5 }, { ...good, inches: 0 }, { ...good, inches: "43" }, { ...good, id: "Den" }, { ...good, id: 4 }]) assert.equal(isProfile(bad), false, JSON.stringify(bad));
  assert.equal(profileFor({ screens: [{ ...good, kind: "monitor" }] }, "den"), null);
});

test("the corner fit is used with no profile and on a projector, never on a TV", () => {
  assert.equal(usesCorners(null), true);
  assert.equal(usesCorners(profileFor(fixture, "projector")), true);
  assert.equal(usesCorners(profileFor(fixture, "front-room")), false);
});

test("moving the mouse brings up the fit button only down in the bottom right corner, where the button is", () => {
  assert.equal(byFitButton(1800, 900, 1920, 1080), true);
  for (const [x, y] of [[960, 540], [1800, 500], [500, 1000], [0, 0]]) assert.equal(byFitButton(x, y, 1920, 1080), false, `${x}, ${y}`);
  assert.match(js, /window\.addEventListener\("pointermove", \(event\) => \{\n  if \(byFitButton\(event\.clientX, event\.clientY, window\.innerWidth, window\.innerHeight\)\) offerSetup\(\);\n\}\);/);
  assert.doesNotMatch(js, /"pointermove", offerSetup/);
});

test("calm and dim give that screen the low-power look; lively and no profile give back the very same picture", () => {
  assert.equal(calmPicture(fixture, null), fixture);
  assert.equal(calmPicture(fixture, profileFor(fixture, "projector")), fixture);
  const calm = calmPicture(fixture, profileFor(fixture, "front-room"));
  assert.notEqual(calm, fixture);
  assert.equal(calm.lowPower, true);
  assert.equal("lowPower" in fixture, false, "the picture read from the hub isn't changed");
  assert.equal(calmPicture(fixture, profileFor(fixture, "den")).lowPower, true);
});

test("a TV's stage is a flat scale centred on the screen, the same box the corner fit's letterbox gives", () => {
  for (const [w, h] of [[1280, 720], [1920, 1080], [960, 540], [3840, 2160], [1024, 768], [2560, 1080]]) {
    const scale = stageScale(w, h);
    const [[left, top], , [right, bottom]] = letterbox(w, h, 1280, 720);
    assert.equal(flatTransform(w, h), `translate(${Number(left.toFixed(4))}px, ${Number(top.toFixed(4))}px) scale(${Number(scale.toFixed(4))})`);
    assert.ok(Math.abs(right - left - 1280 * scale) < 1e-6 && Math.abs(bottom - top - 720 * scale) < 1e-6);
    assert.ok(matrixFor(letterbox(w, h, 1280, 720), 1280, 720) !== null);
  }
  assert.equal(flatTransform(3840, 2160), "translate(0px, 0px) scale(3)");
  assert.equal(flatTransform(960, 540), "translate(0px, 0px) scale(0.75)");
  assert.equal(flatTransform(1024, 768), "translate(0px, 96px) scale(0.8)");
  assert.equal(stageScale(0, 0), 1);
});

test("the panels outside the stage grow with the screen like the stage does, within bounds", () => {
  assert.equal(overlayZoom(1280, 720), 1);
  assert.equal(overlayZoom(1920, 1080), 1.5);
  assert.equal(overlayZoom(3840, 2160), 3);
  assert.equal(overlayZoom(960, 540), 0.75);
  assert.equal(overlayZoom(320, 180), 0.5);
  assert.equal(overlayZoom(7680, 4320), 4);
});

test("the page's classes: the screen class with an id, the TV class on a TV, the dim class only when dim", () => {
  assert.deepEqual(screenClasses(null, null), { [screenClass]: false, [tvClass]: false, [dimClass]: false });
  assert.deepEqual(screenClasses("attic", null), { [screenClass]: true, [tvClass]: false, [dimClass]: false });
  assert.deepEqual(screenClasses("front-room", profileFor(fixture, "front-room")), { [screenClass]: true, [tvClass]: true, [dimClass]: false });
  assert.deepEqual(screenClasses("den", profileFor(fixture, "den")), { [screenClass]: true, [tvClass]: true, [dimClass]: true });
});

test("every class is prefixed sp- and none clashes with the main wall's styles; the stylesheet is linked and its rules sit under body.sp-", () => {
  for (const name of [screenClass, tvClass, dimClass]) {
    assert.match(name, /^sp-/);
    assert.ok(!wallCss.includes(`.${name}`), name);
  }
  assert.ok(!/\.sp-/.test(wallCss));
  assert.match(html, /<link rel="stylesheet" href="wall-screen\.css">/);
  for (const selector of css.split("}").map((rule) => rule.split("{")[0].trim()).filter((one) => one !== "")) for (const part of selector.split(",")) assert.match(part.trim(), /^body\.sp-(screen|dim) /, part);
  assert.ok(!css.includes("animation"), "nothing new moves");
});

test("the wall uses the profile in exactly its places: the picture, the fit, set-up, the fit chip and the extra surfaces", () => {
  assert.match(js, /const picture = calmPicture\(sent, profileFor\(sent, screenId\)\);/);
  assert.match(js, /if \(usesCorners\(profileNow\(\)\)\) showFit\(cornersNow\(\)\);\n  else stage\.style\.transform = flatTransform\(window\.innerWidth, window\.innerHeight\);/);
  assert.match(js, /function openSetup\(\) \{\n  if \(touching\) return;\n  if \(!usesCorners\(profileNow\(\)\)\) return;/);
  assert.match(js, /function offerSetup\(\) \{\n  if \(touching \|\| !setup\.hidden \|\| !login\.hidden\) return;\n  if \(!usesCorners\(profileNow\(\)\)\) return;/);
  assert.match(js, /fitChipBox\.hidden = !showing \|\| state\.picture\?\.remote !== true \|\| !usesCorners\(profileNow\(\)\);/);
  assert.match(js, /!surfacesOn\(picture\) \|\| !usesCorners\(profileNow\(\)\)\) return dropSurfaces\(\);/);
  assert.match(js, /const screenId = touching \? null : keptScreen\(\);/, "the phone's touch view never takes a screen's profile");
});
