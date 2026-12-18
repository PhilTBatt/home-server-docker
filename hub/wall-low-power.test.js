import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as lowPowerModule from "./wall-low-power.js";
import { isLowPower, lowPowerClass, lowTopEveryMs, stillNow, topEvery } from "./wall-low-power.js";

const fixture = JSON.parse('{"at":"2026-11-30T19:23:18.000Z","clock":"19:23","day":"Monday evening","phase":"daytime","mode":null,"modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":null,"notes":null,"music":null,"items":[{"key":"backup","label":"Backup","value":"never","note":"not run yet","colour":"grey","needs":false},{"key":"alerts","label":"Alerts","value":"0","note":"nothing waiting","colour":"grey","needs":false}],"train":null,"timers":[],"playing":null,"morning":null,"lowPower":true}');
const css = readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8");
const wallCss = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");

test("the API's real picture with WALL_LOW_POWER=on is low power, and the same picture without the key is not", () => {
  assert.equal(isLowPower(fixture), true);
  const { lowPower, ...off } = fixture;
  assert.equal(lowPower, true);
  assert.equal(isLowPower(off), false);
});

test("anything but lowPower exactly true is refused, so a bad picture leaves the wall as it is", () => {
  for (const bad of [null, undefined, "lowPower", 1, true, [], [true], { lowPower: "true" }, { lowPower: 1 }, { lowPower: null }, { lowPower: {} }]) assert.equal(isLowPower(bad), false, JSON.stringify(bad));
});

test("low power reads the weather along the top every 15 minutes, never faster than before, and leaves the picture's 30 seconds alone, since timers, modes and standby come with it", () => {
  assert.equal("pictureEvery" in lowPowerModule, false);
  assert.equal("lowPictureEveryMs" in lowPowerModule, false);
  assert.match(js, /await wakeablePause\(pictureWait, state\.pictureFailures > 0 \? retryMs \* 2 : lockedDown\(state\.picture\) !== lockedDown\(state\.jarvis\) \? retryMs : pictureEveryMs, signal\);/);
  assert.match(js, /export const pictureEveryMs = 30_000;/);
  assert.equal(topEvery(fixture, 5 * 60_000), lowTopEveryMs);
  assert.equal(lowTopEveryMs, 15 * 60_000);
  assert.equal(topEvery(null, 5 * 60_000), 5 * 60_000);
});

test("the weather along the top is drawn still with reduced motion or low power", () => {
  assert.equal(stillNow(false, null), false);
  assert.equal(stillNow(true, null), true);
  assert.equal(stillNow(false, fixture), true);
  assert.equal(stillNow(true, fixture), true);
});

test("every rule in wall-low-power.css is under body.low-power, and wall.css never used the class", () => {
  assert.equal(lowPowerClass, "low-power");
  assert.doesNotMatch(wallCss, /low-power/);
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((match) => match[1].split(",").map((one) => one.trim()));
  assert.ok(selectors.length > 0);
  for (const one of selectors) assert.match(one, /^body\.low-power /, one);
  assert.doesNotMatch(css, /@keyframes|(?:animation|transition):(?! none)/);
});

test("low power stops every animation, transition and glow, pseudo-elements too, and keeps the two shadows that are drawn lines", () => {
  for (const line of ["animation: none !important;", "transition: none !important;", "box-shadow: none !important;", "text-shadow: none !important;", "backdrop-filter: none !important;"]) assert.ok(css.includes(line), line);
  assert.match(css, /body\.low-power \*,\s*body\.low-power \*::before,\s*body\.low-power \*::after \{/);
  const glows = [...wallCss.matchAll(/\n(\.[\w-]+) \{[^}]*filter: drop-shadow/g)].map((match) => match[1]);
  assert.deepEqual(glows, [".tl-line", ".td-line"]);
  for (const name of glows) assert.ok(css.includes(`body.low-power ${name}`), name);
  assert.ok(css.includes("body.low-power .cd-cell.today {\n  box-shadow: 0 0 0 1.5px var(--text) !important;"));
  assert.ok(css.includes("body.low-power .md-glyph-series {"));
});

test("what reduced motion shows instead of an animation, low power shows too", () => {
  const extras = [...wallCss.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].flatMap((match) => [...match[1].matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((rule) => !/^\s*(animation|transition): none( !important)?;\s*(\s*(animation|transition): none( !important)?;\s*)*$/.test(rule[2])).map((rule) => rule[1].split(",").map((one) => one.trim())));
  assert.ok(extras.length > 0);
  for (const selectors of extras) for (const one of selectors) assert.ok(css.includes(`body.low-power ${one}`), one);
});

test("wall.html loads the low-power sheet right after wall.css, and wall.js wires the class, the cadence and the still sky", () => {
  assert.match(html, /<link rel="stylesheet" href="wall\.css">\n\s*<link rel="stylesheet" href="wall-low-power\.css">/);
  assert.match(js, /document\.body\.classList\.toggle\(lowPowerClass, isLowPower\(state\.picture\)\)/);
  assert.match(js, /if \(isLowPower\(picture\) !== lowBefore\) lowPowerChanged\(\);/);
  assert.match(js, /topEvery\(state\.picture, topEveryMs\)/);
  assert.doesNotMatch(js, /still: stillMotion\.matches/);
  assert.doesNotMatch(js, /if \(stillMotion\.matches\)/);
  assert.match(js, /setInterval\(render, tickMs\);/);
});
