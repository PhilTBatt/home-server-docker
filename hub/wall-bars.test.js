// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { stillNow } from "./wall-low-power.js";
import { barScale, barShare, barsLive, barsLoud, barsRetryMs, createBars, isLoudness, loudestScale, quietestScale } from "./wall-bars.js";

const fromTheApi = [{ level: 64 }, { level: null }];

test("the API's real answers from GET /wall/loudness are taken, and anything else is refused", () => {
  for (const answer of fromTheApi) assert.equal(isLoudness(answer), true, JSON.stringify(answer));
  for (const bad of [null, [], 5, "x", {}, { level: 101 }, { level: -1 }, { level: 2.5 }, { level: "5" }, { level: 5, words: "hello" }, { loud: 5 }]) assert.equal(isLoudness(bad), false, JSON.stringify(bad));
});

test("the bars follow the room only with MUSIC_BARS, the music look up, ears said to be unmuted, motion allowed and the page in view", () => {
  const all = { on: true, musicOn: true, muted: /** @type {boolean | null} */ (false), still: false, hidden: false };
  assert.equal(barsLive(all), true);
  for (const change of [{ on: false }, { musicOn: false }, { muted: true }, { muted: null }, { still: true }, { hidden: true }]) assert.equal(barsLive({ ...all, ...change }), false, JSON.stringify(change));
});

test("each bar's share and scale stay between the old beat's smallest and largest", () => {
  for (let index = 0; index < 64; index++) {
    const share = barShare(index);
    assert.ok(share >= 0.55 && share <= 1, String(index));
    for (const loud of [0, 0.5, 1]) {
      const scale = barScale(loud, share);
      assert.ok(scale >= quietestScale && scale <= loudestScale, `${index} ${loud}`);
    }
  }
  assert.equal(barScale(0, 1), quietestScale);
  assert.equal(barScale(1, 1), loudestScale);
  assert.deepEqual([barsLoud(0), barsLoud(64), barsLoud(100), barsLoud(150)], [0, 0.64, 1, 1]);
});

test("while on, the bars read the level each time and set it, a null or bad answer gives back the old beat, and stopping gives it back too", async () => {
  /** @type {unknown[]} */
  const answers = [{ level: 50 }, { level: null }, { level: 7, words: "x" }, "off", { level: 100 }];
  /** @type {(number | null)[]} */
  const applied = [];
  /** @type {number[]} */
  const gaps = [];
  /** @type {() => void} */
  let finished = () => {};
  const over = new Promise((resolve) => (finished = () => resolve(undefined)));
  const bars = createBars({
    read: async () => answers.shift() ?? new Promise(() => {}),
    apply: (loud) => void applied.push(loud),
    pause: async (ms) => {
      gaps.push(ms);
      if (answers.length === 0) finished();
    },
  });
  bars.set(true);
  bars.set(true);
  await over;
  assert.deepEqual(applied, [0.5, null, null, null, 1]);
  assert.deepEqual(gaps, [250, 250, 250, barsRetryMs, 250]);
  assert.equal(bars.running(), true);
  bars.set(false);
  assert.equal(bars.running(), false);
  assert.equal(applied.at(-1), null);
});

test("the live bars' CSS is new, prefixed mb-, and the old beat and the reduced-motion rule are untouched", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  assert.equal(css.split(".visualiser.mb-live .beat {").length, 2);
  assert.match(css, /\.visualiser \.beat \{[^}]*animation: music-beat 1s ease-in-out infinite alternate;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\* \{\s*animation: none !important;\s*transition: none !important;/);
  const classes = new Set([...css.matchAll(/\.(mb-[a-z-]+)/g)].map((found) => found[1]));
  assert.deepEqual([...classes], ["mb-live"]);
});

test("low power stops the bars like reduced motion does: the wall asks stillNow with the picture", () => {
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const calls = js.split("\n").filter((line) => line.includes("barsLive(") && !line.includes("import"));
  assert.equal(calls.length, 1);
  assert.match(calls[0], /still: stillNow\(stillMotion\.matches, picture\)/);
  const live = { on: true, musicOn: true, muted: false, hidden: false };
  assert.equal(barsLive({ ...live, still: stillNow(false, { lowPower: true }) }), false);
  assert.equal(barsLive({ ...live, still: stillNow(false, {}) }), true);
});
