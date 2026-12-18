import { test } from "node:test";
import assert from "node:assert/strict";
import { houseLine, kindChoices, nameBody } from "./home-devices.js";

const device = { id: "aaaaaaaaaaa2", name: "Xbox", named: true, kind: "console", online: true, firstSeen: "2026-11-28T08:00:00.000Z", lastSeen: "2026-11-29T12:00:00.000Z", today: "000000001000100000000000", days: [], ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", random: false };
const page = { kind: "devices", guest: false, scout: { state: "ok", why: null, at: "2026-11-29T12:00:00.000Z", ping: "off", pingWhy: null, answered: null, others: [] }, counts: { known: 3, online: 2, newToday: 1, named: 1 }, devices: [device] };

test("the house's line counts who's here and who's new today", () => {
  assert.equal(houseLine(page).text, "2 devices here \u00b7 1 new today");
});

test("a name is trimmed, up to 32 characters, with a kind from the list; an empty name clears it", () => {
  assert.deepEqual(nameBody("  Xbox ", "console"), { name: "Xbox", kind: "console" });
  assert.deepEqual(nameBody("", "other"), { name: "", kind: "other" });
  assert.equal(nameBody("x".repeat(33), "tv"), null);
  assert.equal(nameBody("Xbox", "toaster"), null);
  assert.deepEqual(kindChoices.map((choice) => choice.value).slice(0, 3), ["phone", "computer", "tablet"]);
  assert.ok(kindChoices.every((choice) => choice.label !== ""));
});
