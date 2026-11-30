import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceLine, devicesSummary, kindChoices, nameBody } from "./home-devices.js";

const now = Date.parse("2026-11-29T12:00:30.000Z");
const device = { id: "aaaaaaaaaaa2", name: "Xbox", named: true, kind: "console", online: true, firstSeen: "2026-11-28T08:00:00.000Z", lastSeen: "2026-11-29T12:00:00.000Z", today: "000000001000100000000000", days: [], ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", random: false };
const page = { kind: "devices", guest: false, scout: { state: "ok", why: null, at: "2026-11-29T12:00:00.000Z", ping: "off", pingWhy: null, answered: null, others: [] }, counts: { known: 3, online: 2, newToday: 1, named: 1 }, devices: [device] };

test("a device's line says whether it's here, its address, its MAC and when it was first seen", () => {
  assert.equal(deviceLine(device, now), "Here now · 192.168.50.40 · 00:1a:2b:00:11:33 · first seen yesterday");
  assert.equal(deviceLine({ ...device, online: false, lastSeen: "2026-11-29T09:00:00.000Z", random: true, mac: "da:a1:19:00:11:22" }, now), "Away, last seen 3 h ago · 192.168.50.40 · da:a1:19:00:11:22 (made-up MAC) · first seen yesterday");
  assert.equal(deviceLine({ ...device, online: null, ip: null, mac: null, firstSeen: null, lastSeen: null }, now), "Not known right now");
});

test("the summary counts, says when the scout looked and what the ping sweep is doing", () => {
  assert.equal(devicesSummary(page, now), "2 here now, 3 known, 1 new today. Looked just now. Ping sweep off, so quiet devices show as away.");
  assert.equal(devicesSummary({ ...page, scout: { ...page.scout, ping: "ok", answered: 4 } }, now), "2 here now, 3 known, 1 new today. Looked just now.");
  assert.equal(devicesSummary({ ...page, scout: { ...page.scout, state: "failed", why: "The scout hasn't run yet: see home-hub-scout@<user>.timer" } }, now), "The scout hasn't run yet: see home-hub-scout@<user>.timer Ping sweep off, so quiet devices show as away.");
  assert.match(devicesSummary({ ...page, guest: true }, now), /Guest mode: no addresses\.$/);
});

test("a name is trimmed, up to 32 characters, with a kind from the list; an empty name clears it", () => {
  assert.deepEqual(nameBody("  Xbox ", "console"), { name: "Xbox", kind: "console" });
  assert.deepEqual(nameBody("", "other"), { name: "", kind: "other" });
  assert.equal(nameBody("x".repeat(33), "tv"), null);
  assert.equal(nameBody("Xbox", "toaster"), null);
  assert.deepEqual(kindChoices.map((choice) => choice.value).slice(0, 3), ["phone", "computer", "tablet"]);
  assert.ok(kindChoices.every((choice) => choice.label !== ""));
});
