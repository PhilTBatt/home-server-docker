// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readExplorerPage } from "./wall-explorer.js";
import { blipAt, blipsShown, canWords, rowRoom, rowsShown, sweepCentre, sweepTurns, sweepView, tagRoom, tagSide, tagUses } from "./wall-explorer-sweep.js";
import { wideOf } from "./wall-wrap.js";

const now = Date.parse("2026-11-30T19:40:00.000Z");

/**
 * @param {number} i
 * @param {Partial<import("./wall-explorer.js").HeardDevice>} extra
 * @returns {import("./wall-explorer.js").HeardDevice}
 */
function heard(i, extra) {
  return { deviceId: `aaaaaaaaaa${String(i).padStart(2, "0")}`, name: `Device ${i}`, named: true, kind: "tv", ip: `192.168.1.${20 + i}`, uses: ["cast", "tv"], note: "Could cast to it. Could open apps on it.", services: [{ from: "mdns", type: "_googlecast._tcp", what: "Cast", use: "cast", name: "", detail: "" }], ...extra };
}

/**
 * @param {import("./wall-explorer.js").HeardDevice[]} devices
 * @returns {import("./wall-explorer.js").ExplorerPage}
 */
function page(devices) {
  const look = { state: /** @type {"ok"} */ ("ok"), why: null, at: "2026-11-30T19:00:00.000Z", asked: 6, heard: devices.length, cut: false };
  return { kind: "explorer", guest: false, everyMinutes: 60, lastLooked: "2026-11-30T19:00:00.000Z", looks: { mdns: look, ssdp: { ...look, heard: 0 } }, counts: { devices: devices.length, services: devices.length, couldUse: devices.filter((one) => one.uses.some((use) => use !== "other")).length }, devices, more: 0 };
}

const seven = [heard(1, { name: "Living room TV" }), heard(2, { name: "Kitchen speaker", kind: "speaker", uses: ["speaker", "spotify"] }), heard(3, { name: "Printer", kind: "printer", uses: ["printer"] }), heard(4, { name: "Xbox", kind: "console", uses: ["xbox"] }), heard(5, { name: "Smart plug", kind: "smart-home", uses: ["other"] }), heard(6, { name: "Fire stick", uses: ["cast", "tv"] }), heard(7, { name: "Bedroom speaker", kind: "speaker", uses: ["speaker"] })];

test("the fixture is a page the wall takes as it is", () => {
  const read = readExplorerPage(page(seven));
  assert.ok(read !== null);
  assert.equal(read.dropped, 0);
});

test("the sweep: each device pings back where the beam passes it, and the report after it lists what each could be used for", () => {
  const view = sweepView(page(seven), { now });
  assert.deepEqual([view.found, view.status, view.heading], ["7", "Swept · 7 answered", "Found 7 things that answer"]);
  assert.deepEqual(view.rows.map((row) => [row.name, row.can, row.couldUse]), [
    ["Living room TV", "Cast · TV launcher", true],
    ["Kitchen speaker", "Speaker · Spotify Connect", true],
    ["Printer", "Printer", true],
    ["Xbox", "Xbox", true],
    ["Smart plug", "answers, nothing the hub uses yet", false],
    ["Fire stick", "Cast · TV launcher", true],
    ["Bedroom speaker", "Speaker", true],
  ]);
  assert.equal(view.blips.length, 7);
  for (const blip of view.blips) {
    assert.ok(Math.hypot(blip.x - sweepCentre.x, blip.y - sweepCentre.y) <= sweepCentre.r, "inside the radar");
    assert.equal(blip.side.endsWith("left"), blip.x < sweepCentre.x, "its tag sits away from the middle");
    assert.ok(blip.delay <= 0 && blip.delay > -16, "in step with the beam");
  }
  assert.deepEqual(view.rings, [65, 126, 185]);
});

test("the beam turns four times and stops; at most eight blips move; low power or reduced motion moves nothing", () => {
  const many = Array.from({ length: 20 }, (_, i) => heard(i, {}));
  const view = sweepView(page(many), { now });
  assert.equal(view.blips.length, blipsShown);
  assert.equal(view.rows.length, rowsShown);
  assert.equal(view.more, "and 8 more in the hub app");
  assert.deepEqual([view.turns, view.moving], [sweepTurns, 1 + blipsShown]);
  const still = sweepView(page(many), { now, still: true });
  assert.deepEqual([still.turns, still.moving, still.still], [0, 0, true]);
});

test("blips spread round the circle the same way every time", () => {
  assert.deepEqual(blipAt(0, 4), blipAt(0, 4));
  assert.deepEqual([0, 1, 2, 3].map((i) => blipAt(i, 4).bearing), [20, 110, 200, 290]);
  assert.deepEqual([10, 90, 170, 190, 270, 350].map(tagSide), ["up-right", "right", "down-right", "down-left", "left", "up-left"]);
});

test("no tag reaches the report on the right or Jarvis's caption at the bottom middle, and none overlap", () => {
  for (let count = 1; count <= blipsShown; count++) {
    const boxes = Array.from({ length: count }, (_, i) => {
      const at = blipAt(i, count);
      const wide = tagRoom.room + 22;
      const tall = (at.side.includes("-") ? 3 : 4) * 17 + 10;
      const left = at.side === "left" ? at.x - 14 - wide : at.side.endsWith("left") ? at.x + 12 - wide : at.side === "right" ? at.x + 14 : at.x - 12;
      const top = at.side === "left" || at.side === "right" ? at.y - tall / 2 : at.side.startsWith("up") ? at.y - 12 - tall : at.y + 12;
      return { left, top, right: left + wide, bottom: top + tall };
    });
    for (const box of boxes) {
      assert.ok(box.left >= 0 && box.right <= 690 && box.top >= 70, JSON.stringify(box));
      assert.equal(box.right > 390 && box.left < 890 && box.bottom > 543, false, `${count}: ${JSON.stringify(box)} clear of the caption`);
    }
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      const one = boxes[a];
      const other = boxes[b];
      assert.equal(one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom, false, `${count}: ${a} and ${b} overlap`);
    }
  }
});

test("guest mode strips addresses from every name, and the uses stay", () => {
  const withAddress = [heard(1, { name: "Speaker 192.168.1.9" }), heard(2, { name: "Living room TV" })];
  for (const view of [sweepView({ ...page(withAddress), guest: true }, { now }), sweepView(page(withAddress), { now, guestNow: true })]) {
    assert.deepEqual(view.rows.map((row) => row.name), ["Speaker", "Living room TV"]);
    assert.deepEqual(view.blips.map((blip) => blip.name), ["Speaker", "Living room TV"]);
    assert.doesNotMatch(JSON.stringify([view.rows, view.blips]), /192\.168/);
    assert.equal(view.guest, "Guest mode: names and uses only.");
  }
});

test("nothing heard yet says so, and a failed look is marked", () => {
  const empty = sweepView({ ...page([]), lastLooked: null }, { now });
  assert.deepEqual([empty.status, empty.heading, empty.empty], ["Not swept yet", "Nothing has answered yet", "Nothing heard yet: the explorer asks once an hour."]);
  const failed = page(seven);
  failed.looks.ssdp = { ...failed.looks.ssdp, state: "failed", why: "SSDP couldn't be asked" };
  assert.equal(sweepView(failed, { now }).lookState, "failed");
  const both = (/** @type {"stale" | "failed"} */ state, /** @type {string | null} */ lastLooked) => ({ ...page([]), lastLooked, looks: { mdns: { ...page([]).looks.mdns, state, why: "x" }, ssdp: { ...page([]).looks.ssdp, state, why: "x" } } });
  const said = (/** @type {import("./wall-explorer.js").ExplorerPage} */ one) => { const view = sweepView(one, { now }); return [view.status, view.heading, view.empty]; };
  assert.deepEqual(said(page([])), ["Swept \u00b7 0 answered", "Nothing answered", "Nothing answered the explorer's questions."]);
  for (const one of [both("failed", "2026-11-30T19:00:00.000Z"), both("stale", "2026-11-29T19:00:00.000Z"), both("failed", null)]) assert.doesNotMatch(said(one).join(" "), /answered/, "a sweep that didn't work never says nothing answered");
  assert.deepEqual(said(both("stale", "2026-11-29T19:00:00.000Z")), ["Not swept lately", "Nothing fresh to show", "What it heard before is too old to show."]);
  assert.equal(canWords(heard(1, { uses: ["other"] })), "answers, nothing the hub uses yet");
});

test("no label is cut short: names take two lines, uses are kept whole or counted, and the report lists what fits and counts the rest", () => {
  const all = /** @type {import("./wall-explorer.js").Use[]} */ (["cast", "speaker", "printer", "spotify", "media", "tv", "xbox"]);
  const names = ["Printer in the workshop", "The big speaker by the kitchen window", "NoSpacesAtAllInThisDeviceNameWhichGoesOnForSixtyLetters0001", "NoSpacesAtAllInThisDeviceNameWhichGoesOnForSixtyLetters0002", "Caf\u00e9-\u00dcber na\u00efve \u{1f600} device", ...Array.from({ length: 15 }, (_, i) => `A very long name for a device in the corner of the living room ${i}`)];
  const devices = names.map((name, i) => heard(i, { name, uses: i % 3 === 0 ? all : i % 3 === 1 ? ["speaker", "spotify"] : ["other"] }));
  const view = sweepView(page(devices), { now });
  assert.deepEqual(view.blips[0].nameLines, ["Printer in the", "workshop"]);
  for (const blip of view.blips) {
    assert.ok(blip.nameLines.length <= 2 && blip.canLines.length <= 2, blip.name);
    if (blip.side.includes("-")) assert.ok(blip.nameLines.length + blip.canLines.length <= 3, "a label above or below the ring keeps clear of the heading and Jarvis's caption");
    for (const line of [...blip.nameLines, ...blip.canLines]) assert.ok(wideOf(line, tagRoom.px) <= tagRoom.room, line);
  }
  assert.equal(new Set(view.blips.map((blip) => blip.nameLines.join(""))).size, view.blips.length, "each one can be told from the rest");
  for (const row of view.rows) for (const line of row.nameLines) assert.ok(wideOf(line, rowRoom.px) <= rowRoom.room, line);
  assert.ok(view.rows.length >= 4 && view.rows.length < rowsShown);
  assert.equal(view.more, `and ${devices.length - view.rows.length} more in the hub app`);
  assert.deepEqual([tagUses(heard(1, { uses: ["speaker", "spotify"] })), tagUses(heard(1, { uses: all })), tagUses(heard(1, { uses: ["other"] }))], [["Speaker", "Spotify Connect"], ["Cast \u00b7 Speaker", "Printer +4"], ["no use yet"]]);
  assert.equal(sweepView(page(seven), { now }).rows.length, 7, "a houseful of ordinary names is listed whole");
});
