// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { finishedSeams } from "./finished.js";
import { isLookPage } from "./wall-look.js";
import { look as inbox } from "./wall-look-inbox.js";
import { look as room } from "./wall-look-room.js";
import * as fixtures from "./wall-look-fixtures/house.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

test("every inbox and room page in the fixtures is one the screen takes, and no words sit on others or outside the drawing", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    const look = page.id === "inbox" ? inbox : room;
    for (const tab of page.tabs) {
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("a row in the inbox that has a page opens it, and one that hasn't can't be chosen", () => {
  const { spots, words } = drawn(inbox, fixtures.inbox, "inbox");
  assert.deepEqual(spots.map((spot) => [spot.key, spot.open]), [["inbox-0", "server"], ["inbox-2", "reminder"]]);
  assert.ok(words.includes("The server") && words.includes("Reminders") && !words.some((word) => /restart/i.test(word)));
  assert.deepEqual(drawn(inbox, fixtures.inboxempty, "inbox").spots, []);
});

test("a list too long, a row without words and a light brighter than full are turned down", () => {
  assert.equal(inbox.fits("inbox", { kind: "inbox", rows: Array.from({ length: 7 }, () => fixtures.inbox.tabs[0].body.draw.rows[0]) }), false);
  assert.equal(inbox.fits("inbox", { kind: "inbox", rows: [{ tone: "bad" }] }), false);
  assert.equal(room.fits("myroom", { ...fixtures.myroom.tabs[0].body.draw, lamp: 4 }), false);
  assert.equal(room.fits("myroom", { ...fixtures.myroom.tabs[0].body.draw, cards: [["Lamp"]] }), false);
  for (const picked of [{}, { lamp: 9, big: null }, "lamp"]) assert.equal(room.fits("myroom", { ...fixtures.myroom.tabs[0].body.draw, picked }), false);
});

test("the room at rest draws nothing again while its pictures are on their way or up, and the whole screen for the drawn room that sways", () => {
  const frame = { t: 6, tab: "myroom", from: "myroom", e: 1, a: 1, draw: fixtures.myroom.tabs[0].body.draw, draws: {}, body: fixtures.myroom.tabs[0].body, page: fixtures.myroom, flip: false, pick: null, still: false, spin: 0, look: null };
  /** @type {any[]} */
  const shots = [];
  try {
    finishedSeams({ shot: () => null });
    assert.equal(room.moves?.(/** @type {any} */ (frame)), null);
    finishedSeams({ shot: () => (shots.push({ naturalWidth: 1600, naturalHeight: 900, src: "", onload: null, onerror: null }), shots[shots.length - 1]), later: () => undefined });
    assert.deepEqual(room.moves?.(/** @type {any} */ (frame)), [0, 0, 0, 0]);
    assert.equal(room.rests?.(/** @type {any} */ (frame)), false);
    for (const shot of shots) shot.onload();
    assert.deepEqual(room.moves?.(/** @type {any} */ (frame)), [0, 0, 0, 0]);
    assert.equal(room.rests?.(/** @type {any} */ (frame)), true);
    finishedSeams({ shot: () => (shots.push({ naturalWidth: 1600, naturalHeight: 900, src: "", onload: null, onerror: null }), shots[shots.length - 1]), later: () => undefined });
    assert.deepEqual(room.moves?.(/** @type {any} */ (frame)), [0, 0, 0, 0]);
    for (const shot of shots) shot.onerror?.();
    assert.equal(room.moves?.(/** @type {any} */ (frame)), null);
  } finally {
    finishedSeams();
  }
});
