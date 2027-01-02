// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import * as server from "./wall-look-fixtures/server.js";
import { frame, labelsFit, pretend } from "./wall-rig-look.js";
import { labelRoom, laid, look, plots, seatsOf, slotsOf } from "./wall-look-server.js";
import { orbAt } from "./wall-look-seats.js";
import { orbReach } from "./wall-look-stage.js";

test("every made-up page is one the wall takes", () => {
  for (const [name, page] of Object.entries(server)) assert.ok(isLookPage(page), name);
});

test("no two labels sit on top of each other, none leaves the drawing's box and none is too small, whatever the names", () => {
  labelsFit(look, Object.entries(server));
});

test("every app the hub knows has its own plot, none on another's", () => {
  const nodes = readFileSync(new URL("../api/src/modules/wall/server-map.ts", import.meta.url), "utf8");
  const apps = [...nodes.matchAll(/\{ id: "([^"]+)",[^\n]*container: "/g)].map((match) => match[1]);
  assert.equal(apps.length, 21);
  assert.deepEqual(Object.keys(plots).sort(), [...apps].sort());
  const places = Object.values(plots);
  places.forEach(([x, y, w, d], i) => {
    assert.ok(x >= -6 && y >= -6 && x + w <= 6 && y + d <= 6);
    for (const [X, Y, W, D] of places.slice(i + 1)) assert.ok(x + w <= X || X + W <= x || y + d <= Y || Y + D <= y);
  });
  assert.equal(laid([{ id: "something new", district: "media" }]).length, 1, "one it's never heard of still gets a plot");
});

test("only a stopped or ill app is red, and one that wasn't checked is never drawn in its colour", () => {
  const only = (/** @type {string} */ state) => {
    const { pen, strokes } = pretend();
    look.paint(pen, frame(server.full, "server", { draw: { kind: "city", buildings: [{ id: "jellyfin", district: "media", state, tall: 0.5, lit: 0.5, name: null }] } }));
    return new Set(strokes);
  };
  const orange = pretend().pen.shade("#FF9E4A", 1.12);
  const bad = pretend().pen.shade("#FF6A55", 1.12);
  assert.ok(only("down").has(bad) && only("unwell").has(bad));
  for (const state of ["up", "off", "unknown"]) assert.ok(!only(state).has(bad), state);
  assert.ok(only("up").has(orange) && !only("unknown").has(orange));
});

test("the city goes up a stage at a time while it's up, then rests, and starts again the next time", () => {
  const { pen } = pretend();
  const names = [];
  for (let t = 100; t < 110; t += 0.5) {
    const shown = pretend();
    look.paint(shown.pen, frame(server.full, "growth", { t, still: false }));
    names.push(shown.said.at(-1)?.words);
    if (t < 105) assert.equal(look.rests?.(frame(server.full, "growth", { still: false })), false);
  }
  assert.deepEqual([...new Set(names)], ["The first plot", "The media district", "The gate", "The civic centre", "The voice quarter", "Today’s city"]);
  assert.equal(look.rests?.(frame(server.full, "growth", { still: false })), true);
  look.paint(pen, frame(server.full, "server"));
  assert.equal(look.rests?.(frame(server.full, "growth", { still: false })), false);
  const still = pretend();
  look.paint(still.pen, frame(server.full, "growth", { still: true }));
  assert.equal(still.said.at(-1)?.words, "Today’s city");
});

test("the other side of Network is the split, and a split that can't be drawn isn't", () => {
  const front = pretend(), back = pretend();
  look.paint(front.pen, frame(server.full, "network"));
  look.paint(back.pen, frame(server.full, "network", { flip: true }));
  assert.ok(front.said.some((one) => one.words === "Server") && !front.said.some((one) => one.words === "Blocked"));
  assert.ok(back.said.some((one) => one.words === "Blocked") && !back.said.some((one) => one.words === "Server"));
  assert.equal(look.fits("network", { ...server.full.tabs[3].body.draw, split: { head: "1", under: "", bands: [{ name: "x", says: "1", share: 3, tone: "bad" }] } }), false);
  assert.equal(look.fits("server", { kind: "castle" }), false);
  assert.equal(look.fits("health", {}), false);
});

test("bands keep room for their names and never run past the box", () => {
  for (const shares of [[1], [0, 0, 0, 0, 0, 1], [0.2, 0.2, 0.2, 0.2, 0.1, 0.1], [0.9, 0.02, 0.02, 0.02, 0.02, 0.02]]) {
    const slots = slotsOf(shares.map((share) => ({ name: "", says: "", share, tone: "bad" })));
    assert.ok(slots.reduce((sum, slot) => sum + slot, 0) <= 700.01);
    assert.ok(Math.min(...slots) >= 80);
  }
});

test("one to eight devices sit round the server with room for a name each", () => {
  for (let count = 1; count <= 8; count++) {
    const seats = seatsOf(count).map((g) => [1180 + Math.cos(g) * 226, 540 + Math.sin(g) * 226]);
    assert.equal(seats.length, count);
    assert.ok(Math.min(...labelRoom(seats)) >= 150, `${count}: ${labelRoom(seats)}`);
  }
  assert.deepEqual(seatsOf(0), []);
});

test("what couldn't be read draws as a bare outline on every tab", () => {
  for (const tab of ["server", "health", "memory", "network", "blocked", "growth", "code"]) {
    const { pen, strokes, said } = pretend();
    pen.bare = true;
    look.bare?.(pen, { ...frame(server.full, tab), draw: null });
    assert.ok(strokes.length > 0, tab);
    assert.deepEqual(said, []);
  }
});

test("the names of what's stopped keep their order while the city sways, so none swaps places with another", () => {
  const stopped = ["homepage", "qbittorrent", "kuma", "beszel-agent"].map((id) => ({ id, district: "civic", state: "down", tall: 0.4, lit: null, name: id }));
  const orders = new Set();
  for (let t = 0; t < 24; t += 0.5) {
    const { pen, said } = pretend();
    look.paint(pen, frame(server.full, "server", { t, still: false, draw: { kind: "city", buildings: stopped } }));
    orders.add(said.map((one) => one.words).filter((words) => stopped.some((one) => one.id === words)).join(" "));
  }
  assert.equal(orders.size, 1, [...orders].join(" / "));
});

test("it says which part of each tab moves while the page rests: the city, the heartbeat, the bands or the ring, and nothing it can say for the city going up, the code or a tab with no drawing", () => {
  const city = [850, 150, 1700, 850], beat = [680, 455, 1840, 650], bands = [870, 180, 1490, 900], ring = [720, 80, 1640, 1000];
  /** @type {Record<string, number[] | null>} */
  const due = { none: null, city, health: beat, split: bands, ring, "ring flipped": bands, "ring with no other side": ring, growth: null, code: null };
  /** @type {Record<string, number>} */
  const seen = {};
  for (const [name, page] of Object.entries(server)) {
    for (const tab of page.tabs) {
      const draw = tab.body.draw;
      for (const flip of [false, true]) {
        const box = look.moves?.(frame(page, tab.id, { flip, still: false }));
        const kind = draw === null ? "none" : draw.kind === "ring" && flip && draw.split !== undefined ? "ring flipped" : draw.kind === "ring" && flip ? "ring with no other side" : draw.kind;
        assert.ok(Object.hasOwn(due, kind), `${name} ${tab.id}: ${kind}`);
        assert.deepEqual(box, due[kind], `${name} ${tab.id} ${flip ? "flipped" : ""}: ${kind}`);
        assert.deepEqual(look.moves?.(frame(page, tab.id, { flip, still: false, t: 80_000 })), due[kind], "whatever the time");
        seen[kind] = (seen[kind] ?? 0) + 1;
      }
    }
  }
  assert.deepEqual(Object.keys(seen).sort(), Object.keys(due).sort());
  assert.deepEqual(look.moves?.(frame(server.full, "health", { still: false, draw: { ...server.full.tabs[1].body.draw, pulse: null } })), beat);
  assert.equal(look.moves?.(frame(server.full, "server", { still: false, draw: { kind: "castle" } })), null);
  const [x, y] = orbAt;
  for (const [x0, y0, x1, y1] of [city, beat, bands, ring]) {
    assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 1920 && y1 <= 1080 && x1 > x0 && y1 > y0);
    assert.ok(x0 >= x + orbReach || y0 >= y + orbReach, "clear of Jarvis's ring, or it would be drawn whole every time");
  }
});

test("everything in the city that sways stays inside the part it says moves, however tall the buildings", () => {
  const box = /** @type {[number, number, number, number]} */ (look.moves?.(frame(server.full, "server", { still: false })));
  const { pen } = pretend();
  const halo = 3 * 3.4;
  for (let sway = -0.06; sway <= 0.0601; sway += 0.004) {
    pen.camera(0.76 + sway, 0.6, 47, 1275, 585);
    const slab = pen.around(-6, -6, -0.55, 12, 12, 0.55, 0);
    assert.ok(slab[0] - slab[2] / 2 - 8 >= box[0] && slab[0] + slab[2] / 2 + 8 <= box[2] && slab[1] + slab[3] / 2 + 8 <= box[3], `the ground at ${sway}`);
    for (const [id, [px, py, w, d, base]] of Object.entries(plots)) {
      const [cx, cy, wide, tall] = pen.around(px, py, 0, w, d, Math.max(base, 0.55 + 4.65));
      assert.ok(cx - wide / 2 - halo - 8 >= box[0] && cy - tall / 2 - halo - 8 >= box[1] && cx + wide / 2 + halo + 8 <= box[2] && cy + tall / 2 + halo + 8 <= box[3], `${id} at ${sway}`);
    }
  }
});
