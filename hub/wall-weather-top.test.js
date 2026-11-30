// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dropCounts, glowAt, layoutSettleMs, most, readWeatherTop, ripple, rippleFits, rippleSpot, settledLook, shownBy, strip, topAwake, topLook, topPlan, topShows, topSwitch } from "./wall-weather-top.js";

/**
 * @param {Partial<import("./wall-weather-top.js").WeatherTop>} [over]
 * @returns {import("./wall-weather-top.js").WeatherTop}
 */
function top(over = {}) {
  return { sky: "rain", intensity: 2, windMph: 8, day: true, ripples: false, ...over };
}

const header = { left: 56, top: 44, width: 200, height: 70 };
const clock = { left: 1130, top: 50, width: 100, height: 40 };

test("the top edge's answer is checked before it's drawn", () => {
  assert.deepEqual(readWeatherTop(top()), top());
  assert.deepEqual(readWeatherTop({ ...top(), windMph: null, day: null, extra: 1 }), top({ windMph: null, day: null }));
  for (const bad of [null, [], "rain", { ...top(), sky: "sunny" }, { ...top(), intensity: 4 }, { ...top(), intensity: 1.5 }, { ...top(), intensity: "1" }, { ...top(), windMph: -1 }, { ...top(), windMph: 301 }, { ...top(), windMph: 12.5 }, { ...top(), windMph: Number.NaN }, { ...top(), day: "yes" }, { ...top(), ripples: "on" }, { sky: "rain", intensity: 1, windMph: 3, day: true }]) assert.equal(readWeatherTop(bad), null, JSON.stringify(bad));
});

test("rain, snow, wind, sun and a clear night each get their own look", () => {
  const still = { still: false };
  assert.deepEqual([1, 2, 3].map((intensity) => topLook(top({ intensity: /** @type {1 | 2 | 3} */ (intensity) }), still).drops), [dropCounts[1], dropCounts[2], dropCounts[3]]);
  assert.equal(topLook(top({ intensity: 3 }), still).drops, most.drops);
  assert.equal(topLook(top({ intensity: 0 }), still).words, "nothing");
  assert.equal(topLook(top({ intensity: 0, sky: "showers" }), still).drops, 0);
  const snow = topLook(top({ sky: "snow", intensity: 2 }), still);
  assert.deepEqual([snow.drops, snow.flakes > 0, snow.words], [0, true, "snow"]);
  const sleet = topLook(top({ sky: "sleet", intensity: 2 }), still);
  assert.ok(sleet.drops > 0 && sleet.flakes > 0);
  assert.deepEqual([10, 15, 25, 35, 80].map((windMph) => topLook(top({ sky: "cloudy", intensity: 0, windMph }), still).streaks), [0, 2, 3, 4, 4]);
  assert.ok(topLook(top({ windMph: 40 }), still).slant > topLook(top({ windMph: 5 }), still).slant);
  const sun = topLook(top({ sky: "clear", intensity: 0, day: true }), still);
  assert.deepEqual([sun.glow, sun.moving, sun.words], [1, false, "sun"]);
  assert.equal(topLook(top({ sky: "partly", intensity: 0, day: true }), still).glow, 0.6);
  const night = topLook(top({ sky: "clear", intensity: 0, day: false }), still);
  assert.deepEqual([night.glow, night.stars, night.words], [0, most.stars, "stars"]);
  assert.equal(topLook(top({ sky: "cloudy", intensity: 0, day: false }), still).words, "nothing");
  assert.equal(topLook(null, still).words, "nothing");
});

test("ripples come only when switched on and it's raining, and never with reduced motion", () => {
  assert.equal(topLook(top({ ripples: true }), { still: false }).ripples, true);
  assert.equal(topLook(top({ ripples: false }), { still: false }).ripples, false);
  assert.equal(topLook(top({ ripples: true, sky: "snow" }), { still: false }).ripples, false);
  assert.equal(topLook(top({ ripples: true, intensity: 0 }), { still: false }).ripples, false);
  const still = topLook(top({ ripples: true }), { still: true });
  assert.deepEqual([still.ripples, still.moving], [false, false]);
});

test("the plan stays inside the strip and within the limits", () => {
  const look = topLook(top({ intensity: 3, windMph: 40, ripples: true }), { still: false });
  for (let t = 0; t < 20_000; t += 97) {
    const plan = topPlan(look, t, [header, clock]);
    assert.ok(plan.drops.length <= most.drops && plan.streaks.length <= most.streaks && plan.ripples.length <= most.ripples);
    for (const drop of plan.drops) assert.ok(drop.y >= -drop.dy && drop.y <= strip.height && drop.alpha >= 0 && drop.alpha <= 0.7, JSON.stringify(drop));
    for (const one of plan.ripples) {
      assert.ok(one.y - one.ry >= 0 && one.y + one.ry <= strip.height, JSON.stringify(one));
      assert.ok(one.alpha >= 0 && one.alpha <= 0.45);
      for (const box of [header, clock]) assert.ok(one.x + ripple.rx <= box.left || one.x - ripple.rx >= box.left + box.width || one.y + ripple.ry <= box.top || one.y - ripple.ry >= box.top + box.height, `a ripple at ${one.x},${one.y} lands on words`);
    }
  }
  const snow = topPlan(topLook(top({ sky: "snow", intensity: 3 }), { still: false }), 1234, []);
  assert.ok(snow.flakes.length <= most.flakes && snow.flakes.every((flake) => flake.y <= strip.height && flake.alpha <= 0.8));
});

test("a ripple lasts under 1.5 seconds and there are never more than 2 at once", () => {
  assert.ok(ripple.ms < 1500);
  const look = topLook(top({ ripples: true }), { still: false });
  let seen = 0;
  for (let t = 0; t < 30_000; t += 50) {
    const count = topPlan(look, t, []).ripples.length;
    assert.ok(count <= 2);
    seen = Math.max(seen, count);
  }
  assert.ok(seen >= 1);
  assert.deepEqual(topPlan(topLook(top(), { still: false }), 500, []).ripples, []);
});

test("ripples skip a spot covered by words or a card, and there may be none", () => {
  assert.equal(rippleFits(640, 45, []), true);
  assert.equal(rippleFits(640, 45, [{ left: 600, top: 30, width: 20, height: 20 }]), false);
  assert.equal(rippleFits(20, 45, []), false);
  assert.equal(rippleSpot(3, [{ left: 0, top: 0, width: strip.width, height: strip.height }]), null);
  const spot = rippleSpot(3, [header, clock]);
  assert.ok(spot !== null && rippleFits(spot.x, spot.y, [header, clock]));
});

test("sun glows in a corner, and stars stay off the words", () => {
  const sun = topPlan(topLook(top({ sky: "clear", intensity: 0 }), { still: false }), 0, []);
  assert.ok(sun.glow !== null && sun.glow.x > strip.width / 2 && sun.glow.alpha > 0 && sun.glow.alpha <= 0.45);
  for (let t = 0; t < 120_000; t += 1000) {
    const glow = glowAt(1, t);
    assert.ok(glow.y + glow.r * glow.squash <= strip.height, "the glow fades out inside the strip");
    for (const ray of glow.rays) assert.ok(ray.y2 <= strip.height && ray.y1 <= strip.height && ray.x2 >= 0, JSON.stringify(ray));
  }
  assert.deepEqual([sun.drops.length, sun.flakes.length, sun.streaks.length, sun.ripples.length], [0, 0, 0, 0]);
  const night = topPlan(topLook(top({ sky: "clear", intensity: 0, day: false }), { still: false }), 0, [header, clock]);
  assert.equal(night.stars.length, most.stars);
  for (const star of night.stars) assert.ok(!(star.x >= header.left && star.x <= header.left + header.width && star.y >= header.top) && star.alpha < 0.4);
});

test("the same time gives the same frame", () => {
  const look = topLook(top({ ripples: true }), { still: false });
  assert.deepEqual(topPlan(look, 4321, [header]), topPlan(look, 4321, [header]));
});

test("the top edge only moves while the wall is seen, awake and showing its main page", () => {
  const awake = { hidden: false, resting: false, fullPage: false, paired: true };
  assert.equal(topAwake(awake), true);
  for (const key of ["hidden", "resting", "fullPage"]) assert.equal(topAwake({ ...awake, [key]: true }), false, key);
  assert.equal(topAwake({ ...awake, paired: false }), false);
});

const wallJs = readFileSync(new URL("./wall.js", import.meta.url), "utf8");

/**
 * @param {string} name
 * @returns {string}
 */
function body(name) {
  const from = wallJs.indexOf(`function ${name}(`);
  assert.ok(from >= 0, name);
  return wallJs.slice(from, wallJs.indexOf("\n}\n", from) + 2);
}

test("the top edge's switch comes from the wall's picture, off unless it says calm or on", () => {
  for (const value of ["calm", "on", "off"]) assert.equal(topSwitch({ weatherTop: value }), value);
  for (const bad of [null, undefined, [], "on", {}, { weatherTop: true }, { weatherTop: "On" }, { weatherTop: "ripples" }]) assert.equal(topSwitch(bad), "off", JSON.stringify(bad));
});

test("with the switch off the wall never asks for the weather and never makes a canvas context", () => {
  const follow = body("followWeatherTop");
  assert.ok(follow.indexOf('topSwitch(state.picture) === "off"') >= 0 && follow.indexOf('topSwitch(state.picture) === "off"') < follow.indexOf("fetch("), "the switch is checked before each ask");
  assert.match(follow, /=== "off"\) \{\n\s+if \(sky\.top !== null\) showTop\(null\);\n\s+await pause\(retryMs, signal\);\n\s+continue;/);
  assert.equal((wallJs.match(/getContext\(/g) ?? []).length, 1);
  assert.match(body("topPenNow"), /if \(topPen === null\) topPen = topCanvas\.getContext\("2d"\);/, "the 2D context is made only when the top edge first draws");
  assert.match(wallJs, /^let topPen = null;$/m);
  assert.match(body("topTick"), /topSwitch\(state\.picture\) === "off" \? null : sky\.top/, "switched off mid-way, it stops drawing straight away");
});

test("after a network error or a refused answer the last weather is dropped, so old rain doesn't keep falling", () => {
  const follow = body("followWeatherTop");
  const tried = follow.slice(follow.indexOf("let top = null;"), follow.indexOf("await pause(topEveryMs"));
  assert.match(tried, /^let top = null;\n\s+try \{/);
  assert.match(tried, /\} catch \{\n\s+if \(signal\.aborted\) return;\n\s+\}\n\s+showTop\(top\);/);
  assert.doesNotMatch(tried, /sky\.top =/);
});

test("the top edge's tick draws only while the wall is awake, through one pure check", () => {
  const wall = { hidden: false, resting: false, fullPage: false, paired: true };
  const rain = top();
  const look = topLook(rain, { still: false });
  assert.equal(topShows(wall, rain, look), true);
  for (const asleep of [{ hidden: true }, { resting: true }, { fullPage: true }, { paired: false }]) {
    assert.equal(topShows({ ...wall, ...asleep }, rain, look), false, JSON.stringify(asleep));
    assert.equal(topShows({ ...wall, ...asleep }, rain, look), topAwake({ ...wall, ...asleep }));
  }
  assert.equal(topShows(wall, null, look), false, "nothing to draw before an answer");
  assert.equal(topShows(wall, top({ intensity: 0, sky: "cloudy", windMph: 3 }), topLook(top({ intensity: 0, sky: "cloudy", windMph: 3 }), { still: false })), false, "a still grey sky draws nothing");
  const tick = body("topTick");
  assert.match(tick, /const showing = topShows\(\{ hidden: document\.hidden, resting: state\.resting, fullPage: fullPages\.some\(\(name\) => stage\.classList\.contains\(name\)\) \|\| document\.body\.classList\.contains\("ln-on"\), paired: login\.hidden === true \}/);
  assert.ok(tick.indexOf("const showing = topShows(") < tick.indexOf("requestAnimationFrame"));
});

test("for a second after the layout changes, as a card opens, no ripple lands, and its keep-out boxes are read again after", () => {
  const look = topLook(top({ ripples: true }), { still: false });
  assert.equal(look.ripples, true);
  assert.equal(settledLook(look, 10_000, 10_000 - layoutSettleMs + 1).ripples, false);
  assert.equal(settledLook(look, 10_000, 10_000 - layoutSettleMs), look);
  assert.equal(settledLook(look, 10_000, -Infinity), look);
  assert.equal(layoutSettleMs, 1000);
  assert.equal(topPlan(settledLook(look, 2_000, 1_900), 2_000, []).ripples.length, 0);
  const draw = body("drawTop");
  assert.match(draw, /topPlan\(settledLook\(sky\.look, at, sky\.layoutAt\), at, sky\.keepOut\)/);
  assert.match(draw, /if \(!settling && \(at - sky\.keptAt >= keepOutMs \|\| sky\.keptAt < sky\.layoutAt \+ layoutSettleMs\)\)/);
  assert.match(body("topTick"), /if \(layout !== sky\.layout\) \{\n\s+sky\.layout = layout;\n\s+sky\.layoutAt = performance\.now\(\);/);
});

test("the top edge's gradients are made once and kept, not every frame", () => {
  const draw = body("drawTop");
  const made = draw.match(/create(?:Radial|Linear)Gradient/g) ?? [];
  assert.equal(made.length, 3);
  for (const at of [...draw.matchAll(/create(?:Radial|Linear)Gradient/g)]) assert.match(draw.slice(Math.max(0, (at.index ?? 0) - 120), at.index), /topShade\(`[a-z]+ \$\{[a-z]+(?:\.r)?\}`, \(\) => \{\n\s+const [a-z]+ = pen\.$/);
  assert.doesNotMatch(draw, /addColorStop\([^)]*\$\{/, "no stop carries a changing alpha");
});

test("whether a word is on screen is read with checkVisibility where there is one, and from its styles on an older WebView", () => {
  /** @type {Map<object, { opacity: string, visibility: string }>} */
  const styles = new Map();
  const styleOf = (/** @type {object} */ node) => styles.get(node) ?? { opacity: "1", visibility: "visible" };
  const stageNode = { parentElement: null };
  const parent = { parentElement: stageNode };
  const child = { parentElement: parent };
  assert.equal(shownBy(child, null, styleOf), true);
  styles.set(parent, { opacity: "0", visibility: "visible" });
  assert.equal(shownBy(child, null, styleOf), false, "a see-through parent hides it");
  styles.clear();
  styles.set(child, { opacity: "1", visibility: "hidden" });
  assert.equal(shownBy(child, null, styleOf), false);
  styles.clear();
  /** @type {unknown[]} */
  const asked = [];
  const modern = { parentElement: null, checkVisibility(/** @type {unknown} */ options) { asked.push(options); return false; } };
  assert.equal(shownBy(modern, null, () => { throw new Error("styles aren't read when checkVisibility is there"); }), false);
  assert.deepEqual(asked, [{ opacityProperty: true, visibilityProperty: true }]);
  assert.doesNotMatch(wallJs, /\.checkVisibility\(/, "the wall never calls checkVisibility itself");
  assert.match(body("keepOutNow"), /seenOnStage\(one\)/);
});
