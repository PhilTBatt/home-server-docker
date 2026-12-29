// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lookColours } from "./wall-look-pen.js";
import { isLookPage } from "./wall-look.js";
import { codeRoom, codeTop, gridOf, look, mostCells } from "./wall-look-settings.js";
import { quietZone, sizes } from "./wall-wifi.js";
import * as fixtures from "./wall-look-fixtures/settings.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";
import { frameOf } from "./wall-look-paper.js";

/** @param {any} page @param {string} tab @param {any} [more] */
function squares(page, tab, more = {}) {
  /** @type {{ c: string, box: number[], a: number }[]} */
  const filled = [];
  /** @type {string[]} */
  const other = [];
  /** @type {any} */
  const k = new Proxy({ globalAlpha: 1, fillStyle: "" }, {
    get: (kept, name) => (name === "fillRect" ? (/** @type {number[]} */ ...box) => filled.push({ c: kept.fillStyle, box, a: kept.globalAlpha }) : name in kept ? /** @type {any} */ (kept)[name] : () => other.push(String(name))),
  });
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  look.paint(/** @type {any} */ ({ k }), /** @type {any} */ ({ draw: body.draw, a: 1, t: 0, ...more }));
  return { filled, other };
}

test("every page of Settings is one the screen takes, and what it draws fits with no label on another", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("the Wi-Fi code is drawn square for square in black on white, with four clear squares all round, inside its room, and nothing else on it", () => {
  for (const page of [fixtures.guest, fixtures.biggest]) {
    const { size, rows } = /** @type {any} */ (page.tabs[0].body.draw);
    const { filled, other } = squares(page, "wifi");
    assert.deepEqual(other, []);
    const [paper, ...ink] = filled;
    assert.equal(paper.c, "#FFFFFF");
    assert.ok(ink.every((one) => one.c === "#000000" && one.a === 1));
    const step = paper.box[2] / (size + quietZone * 2);
    assert.ok(Number.isInteger(step) && step >= 10, String(step));
    assert.ok(paper.box[1] >= 180 && paper.box[1] + paper.box[3] <= 900);
    const seen = Array.from({ length: size + quietZone * 2 }, () => Array(size + quietZone * 2).fill("0"));
    for (const { box: [x, y, w] } of ink) for (let i = 0; i < w / step; i++) seen[(y - paper.box[1]) / step][(x - paper.box[0]) / step + i] = "1";
    assert.deepEqual(seen.slice(quietZone, -quietZone).map((row) => row.slice(quietZone, -quietZone).join("")), rows);
    assert.ok([...seen.slice(0, quietZone), ...seen.slice(-quietZone)].every((row) => !row.includes("1")));
  }
  for (const size of sizes) assert.ok(Math.floor(codeRoom / (size + quietZone * 2)) * (size + quietZone * 2) + codeTop <= 900);
});

test("the network's name is written by the frame, never the code as words", () => {
  assert.deepEqual(drawn(look, fixtures.guest, "wifi").words, []);
});

test("a list of any length keeps inside the drawing, and every one is drawn", () => {
  for (const n of [1, 9, 10, 11, 17, 18]) {
    const at = gridOf(n);
    assert.equal(at.length, n);
    assert.ok(at.every((one) => one.x >= 700 && one.x + one.w <= 1824 && one.y >= 180 && one.y + one.h <= 900), String(n));
  }
  assert.equal(gridOf(60).length, mostCells);
});

test("each page's name opens that page when it's touched, and only on Every page", () => {
  const { spots } = drawn(look, fixtures.full, "pages");
  assert.equal(spots.length, 18);
  assert.deepEqual(look.spots?.(/** @type {any} */ ({ ...frameOf(fixtures.full, "pages"), draw: null })), [], "a page with no drawing has nothing to tap and doesn't stop the wall");
  assert.deepEqual(spots.slice(0, 4).map((spot) => spot.open), ["home", "daymap", "calendar", "weather"]);
  spots.forEach((one, i) => spots.slice(i + 1).forEach((two) => assert.ok(one.box[2] <= two.box[0] || two.box[2] <= one.box[0] || one.box[3] <= two.box[1] || two.box[3] <= one.box[1], `${one.key} ${two.key}`)));
  assert.deepEqual(drawn(look, fixtures.full, "switches").spots, []);
});

test("Every page is drawn with as many pages as the hub's longest place has, each inside its card and none on another", () => {
  const listed = readFileSync(new URL("../api/src/modules/look/listed.ts", import.meta.url), "utf8");
  const drive = "drivePageId";
  const cells = [...listed.matchAll(/id: "\w+", name: "([^"]+)", tone: "(\w+)", ids: \[([^\]]*)\]/g)].map(([, name, tone, ids]) => ({ name, tone, pages: ids.split(",").filter((/** @type {string} */ id) => id.trim() !== "").map((/** @type {string} */ id) => ({ name: "While you slept", open: id.trim() === drive ? "drive" : id.trim().replaceAll('"', "") })) }));
  assert.equal(cells.length, 9);
  for (const groups of [cells, [{ ...cells[1], pages: ["one", "two", "three", "four", "five"].map((open) => ({ name: open, open })) }]]) {
    const draw = { kind: "pages", cells: groups };
    assert.equal(look.fits("pages", draw), true);
    const spots = look.spots?.(/** @type {any} */ ({ draw })) ?? [];
    assert.equal(spots.length, groups.flatMap((one) => one.pages).length);
    spots.forEach((one, i) => {
      assert.ok(one.box[3] <= 184 + 244 * Math.floor((one.box[1] - 184) / 244) + 226, one.key);
      spots.slice(i + 1).forEach((two) => assert.ok(one.box[2] <= two.box[0] || two.box[2] <= one.box[0] || one.box[3] <= two.box[1] || two.box[3] <= one.box[1], `${one.key} ${two.key}`));
    });
  }
  for (const { tone } of cells) assert.ok(tone in lookColours, `${tone} isn't a colour the drawings know`);
});

test("nothing moves once it's settled, and a drawing it can't read is turned down", () => {
  assert.equal(look.rests?.(/** @type {any} */ ({})), true);
  const code = /** @type {any} */ (fixtures.guest.tabs[0].body.draw);
  const links = /** @type {any} */ (fixtures.full.tabs[0].body.draw);
  const kinds = /** @type {any} */ (fixtures.full.tabs[1].body.draw);
  for (const bad of [{}, { ...code, size: 28 }, { ...code, rows: code.rows.slice(1) }, { ...code, rows: [...code.rows.slice(1), "x".repeat(29)] }, { ...links, cells: [] }, { ...links, cells: Array(19).fill(links.cells[0]) }, { ...links, cells: [{ ...links.cells[0], state: "constructor" }] }, { ...kinds, cells: [{ ...kinds.cells[0], share: 2 }] }, { kind: "pages", cells: [{ name: "x", tone: "next", pages: Array(6).fill({ name: "x", open: "x" }) }] }]) assert.equal(look.fits("settings", bad), false, JSON.stringify(bad).slice(0, 60));
  assert.deepEqual(drawn(look, fixtures.full, "settings", { a: -1 }).words, []);
});
