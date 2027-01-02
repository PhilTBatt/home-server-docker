// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { layBrain, look } from "./wall-look-how.js";
import * as fixtures from "./wall-look-fixtures/how.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

test("every page of How Jarvis works is one the screen takes, and what it draws fits with no label on another", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      for (const more of [{}, { still: false, t: 3 }, { still: false, t: 21 }]) {
        const { written } = drawn(look, page, tab.id, more);
        assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
      }
    }
  }
});

test("a step with no time shows no time, and one that's off says so", () => {
  assert.deepEqual(drawn(look, fixtures.untold, "listens").words, ["Mic", "His name", "Whisper", "Claude", "Kokoro", "Speaker"]);
  const { words } = drawn(look, fixtures.silent, "answers");
  assert.equal(words.filter((one) => one === "off").length, 2);
  assert.ok(!words.includes("0.4\u00a0s"));
});

test("the notes are drawn as many dots as the hub said, near their own folder, and laid out the same each time", () => {
  const draw = /** @type {any} */ (fixtures.full.tabs[4].body.draw);
  const { dots, middles } = layBrain(draw);
  assert.equal(dots.length, draw.folders.reduce((/** @type {number} */ sum, /** @type {any} */ one) => sum + one.dots, 0));
  assert.equal(middles.length, 5);
  assert.equal(layBrain(draw), layBrain(structuredClone(draw)));
  assert.deepEqual(layBrain({ kind: "brain", folders: [{ name: "Ideas", tone: "next", count: 0, dots: 0 }], links: [] }).dots, []);
});

test("a drawing it can't read is turned down, and the grey outline says nothing", () => {
  const wire = /** @type {any} */ (fixtures.full.tabs[0].body.draw);
  const brain = /** @type {any} */ (fixtures.full.tabs[4].body.draw);
  for (const bad of [{}, { ...wire, balls: wire.balls.slice(1) }, { ...wire, lit: [] }, { ...wire, lit: [6] }, { ...wire, waves: "up" }, { ...wire, built: undefined }, { ...brain, folders: [] }, { ...brain, links: [{ a: 0, b: 9, strands: 1 }] }, { ...brain, links: [{ a: 0, b: 1, strands: 0.5 }] }, { ...brain, folders: [{ ...brain.folders[0], dots: 5000 }] }]) assert.equal(look.fits("how", bad), false, JSON.stringify(bad).slice(0, 80));
  assert.deepEqual(drawn(look, fixtures.full, "how", { a: -1 }).words, []);
});

test("a voice with a long name stays between its neighbours", () => {
  const page = structuredClone(fixtures.full);
  for (const tab of page.tabs) if (tab.body?.draw?.kind === "wire") tab.body.draw.balls[4].name = "ElevenLabs";
  const { written } = drawn(look, page, "answers");
  assert.deepEqual([onTop(written), outsideArea(written)], [[], []]);
  const name = written.find((/** @type {{ words: string }} */ one) => one.words === "ElevenLabs");
  assert.ok(name !== undefined && name.box[2] - name.box[0] < 210, JSON.stringify(name));
});

test("at rest the wire draws again only its row of balls with their waves, and the brain a box that holds every dot and label as it sways", () => {
  const f = (/** @type {any} */ draw, /** @type {any} */ more = {}) => /** @type {any} */ ({ t: 6, tab: "how", from: "how", e: 1, a: 1, draw, spin: 0, flip: false, pick: null, still: false, look: null, ...more });
  const boxOf = (/** @type {any} */ page, /** @type {string} */ id) => look.moves?.(f(page.tabs.find((/** @type {any} */ tab) => tab.id === id).body.draw));
  assert.deepEqual(boxOf(fixtures.full, "how"), [676, 362, 1860, 724]);
  assert.deepEqual(boxOf(fixtures.full, "listens"), [712, 362, 1860, 724]);
  assert.deepEqual(boxOf(fixtures.full, "answers"), [712, 362, 1918, 724]);
  assert.deepEqual(boxOf(fixtures.silent, "answers"), [712, 362, 1860, 724]);
  assert.equal(look.moves?.(f(null)), null);
  assert.equal(look.moves?.(f({ kind: "castle" })), null);
  for (const [name, page] of Object.entries(fixtures)) {
    const draw = page.tabs.find((tab) => tab.id === "brain")?.body.draw ?? null;
    if (draw === null) continue;
    for (const spin of [0, 1.1]) {
      const [x0, y0, x1, y1] = /** @type {number[]} */ (look.moves?.(f(draw, { spin })));
      assert.equal(look.moves?.(f(draw, { spin })), look.moves?.(f(draw, { spin })), "worked out once for the same drawing");
      assert.ok(x0 >= 289 && x0 <= 696 && y0 <= 178 && x1 >= 1828 && x1 <= 1920 && y1 >= 900 && y1 <= 1080, `${name} ${[x0, y0, x1, y1]}`);
      const { dots } = layBrain(/** @type {any} */ (draw));
      for (let t = 0; t < 30; t += 0.9) {
        const turn = 0.32 * Math.sin(t * 0.22) + spin;
        for (const dot of dots) {
          const x = 1250 + (dot.x * Math.cos(turn) - dot.y * Math.sin(turn)) * 366, y = 540 - (dot.z * 0.92 - (dot.x * Math.sin(turn) + dot.y * Math.cos(turn)) * 0.2) * 300;
          assert.ok(x - 45 >= x0 && x + 45 <= x1 && y - 45 >= y0 && y + 45 <= y1, `${name} a dot at ${[x, y]}`);
        }
        for (const one of drawn(look, page, "brain", { t, spin, still: false }).written) assert.ok(one.box[0] >= x0 + 8 && one.box[1] >= y0 + 8 && one.box[2] <= x1 - 8 && one.box[3] <= y1 - 8, `${name} ${one.words}`);
      }
    }
  }
});
