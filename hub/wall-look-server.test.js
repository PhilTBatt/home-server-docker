// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import * as server from "./wall-look-fixtures/server.js";
import { frame, labelsFit, pretend } from "./wall-rig-look.js";
import { labelRoom, laid, look, plots, seatsOf, slotsOf } from "./wall-look-server.js";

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
