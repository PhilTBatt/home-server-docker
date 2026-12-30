import { test } from "node:test";
import assert from "node:assert/strict";
import { houseLine, kindChoices, nameBody } from "./home-devices.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const device = { id: "aaaaaaaaaaa2", name: "Xbox", named: true, kind: "console", online: true, firstSeen: "2026-11-28T08:00:00.000Z", lastSeen: "2026-11-29T12:00:00.000Z", today: "000000001000100000000000", days: [], ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", random: false };
const page = { kind: "devices", guest: false, scout: { state: "ok", why: null, at: "2026-11-29T12:00:00.000Z", ping: "off", pingWhy: null, answered: null, others: [] }, counts: { known: 3, online: 2, newToday: 1, named: 1 }, devices: [device] };

test("the house's line counts who's here and who's new today", () => {
  assert.equal(houseLine(page).text, "2 devices here \u00b7 1 new today");
});

test("when the scout hasn't looked, or not for a while, the line on More never says nobody's here", () => {
  for (const state of ["failed", "stale"]) assert.equal(houseLine({ ...page, scout: { ...page.scout, state }, counts: { known: 1, online: 0, newToday: 0, named: 0 } }).text, "1 device known \u00b7 here now not known");
  assert.equal(houseLine({ ...page, scout: { ...page.scout, state: "stale" } }).text, "3 devices known \u00b7 here now not known");
});

test("a saved name leaves its form even when the devices can't be read again after it, and the button isn't left dead", async () => {
  const phone = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/devices/aaaaaaaaaaa2/name": {} }, hash: "#house" });
  const part = (/** @type {string} */ found) => phone.byId("home-devices-app").querySelector(found);
  part(".dva-row").click();
  part(".dva-wide").click();
  phone.byId("dva-name").value = "The big console";
  phone.replies["/api/devices"] = () => replied(500, { error: "Pretend trouble" });
  part("form").requestSubmit();
  await phone.settle();
  assert.deepEqual([part("form") === null, part(".dva-title").textContent, phone.text("home-devices-status")], [true, "The big console", "Saved."]);
  part(".dva-wide").click();
  phone.byId("dva-name").value = "";
  phone.byId("dva-kind").value = "phone";
  part("form").requestSubmit();
  await phone.settle();
  assert.deepEqual([part(".dva-title").textContent, part(".dva-wide").textContent, part(".dva-icon").className], ["The big console", "Name it", "dva-icon dva-k-phone"], "a cleared one has no name of its own to show until the hub's read again, and is never blank");
});

test("Out there doesn't count what answered before it's looked at all", async () => {
  const good = pageReplies();
  const phone = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/explorer": { ...good["/api/explorer"], lastLooked: null, devices: [], counts: { devices: 0, services: 0, couldUse: 0 } } }, hash: "#house/explorer" });
  assert.match(phone.text("home-explorer-summary"), /^Not looked yet\. /);
  phone.replies["/api/explorer"] = good["/api/explorer"];
  await phone.pass(310_000);
  assert.match(phone.text("home-explorer-summary"), /^\d+ devices answered, \d+ the hub could use\. Looked /);
});

test("away devices past four wait behind Show more on the phone, and stay out once shown", async () => {
  const good = pageReplies();
  const away = Array.from({ length: 9 }, (_, at) => ({ ...device, id: `aaaaaaaaaab${at}`, name: `Old ${at}`, online: false }));
  const phone = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/devices": { ...page, devices: [device, ...away] } }, hash: "#house/devices" });
  const rows = () => phone.byId("home-devices-app").querySelectorAll(".dva-off").length;
  assert.equal(rows(), 4);
  phone.byId("home-devices-app").querySelector(".dva-more").click();
  assert.equal(rows(), 9);
  await phone.pass(310_000);
  assert.equal(rows(), 9);
});

test("Out there shows six with See all, folds how it looks away, and says any trouble looking at the top", async () => {
  const good = pageReplies();
  const base = good["/api/explorer"];
  const heard = Array.from({ length: 18 }, (_, at) => ({ ...base.devices[0], id: `heard-${at}`, name: `Thing ${at}` }));
  const looks = { mdns: { ...base.looks.mdns, state: "ok", why: null }, ssdp: { ...base.looks.ssdp, state: "ok", why: null } };
  const full = { ...base, looks, devices: heard, counts: { devices: 18, services: 18, couldUse: 12 } };
  const phone = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/explorer": full }, hash: "#house/explorer" });
  const rows = () => phone.byId("home-explorer-list").children.length;
  assert.deepEqual([rows(), phone.text("home-explorer-all"), phone.byId("home-explorer-how").open], [6, "See all 18", false]);
  assert.match(phone.text("home-explorer-summary"), /^18 devices answered, 12 the hub could use\. Looked [^.]+\.$/);
  assert.match(phone.text("home-explorer-looks"), /^mDNS: .*SSDP: .*It asks once/);
  await phone.click("home-explorer-all");
  assert.equal(rows(), 18);
  phone.replies["/api/explorer"] = { ...full, looks: { ...looks, ssdp: { ...looks.ssdp, state: "failed", why: "The look for SSDP didn't finish" } } };
  await phone.pass(310_000);
  assert.deepEqual([rows(), phone.text("home-explorer-looks")], [18, ""]);
  assert.match(phone.text("home-explorer-summary"), /SSDP: The look for SSDP didn't finish/);
  phone.replies["/api/explorer"] = () => replied(500, { error: "Pretend trouble" });
  await phone.pass(310_000);
  assert.deepEqual([rows(), phone.shown("home-explorer-all")], [0, false]);
  assert.match(phone.text("home-explorer-summary"), /Pretend trouble/);
});

test("a name is trimmed, up to 32 characters, with a kind from the list; an empty name clears it", () => {
  assert.deepEqual(nameBody("  Xbox ", "console"), { name: "Xbox", kind: "console" });
  assert.deepEqual(nameBody("", "other"), { name: "", kind: "other" });
  assert.equal(nameBody("x".repeat(33), "tv"), null);
  assert.equal(nameBody("Xbox", "toaster"), null);
  assert.deepEqual(kindChoices.map((choice) => choice.value).slice(0, 3), ["phone", "computer", "tablet"]);
  assert.ok(kindChoices.every((choice) => choice.label !== ""));
});
