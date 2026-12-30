// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { houseLine } from "./home-devices.js";
import { deviceDetail, devicesAppView, hereShown, nameSuggestions, noneFoundWords, noneSeenWords, offersNote, onSince } from "./home-devices-app.js";

const now = Date.parse("2026-11-30T19:40:00.000Z");
const hours = (/** @type {number[]} */ lit) => Array.from({ length: 24 }, (_, hour) => (lit.includes(hour) ? "1" : "0")).join("");

/**
 * @param {string} id
 * @param {Partial<import("./wall-devices.js").Device>} extra
 * @returns {import("./wall-devices.js").Device}
 */
function device(id, extra) {
  const today = extra.today ?? hours([18, 19]);
  return { id, name: "Unnamed device", named: false, kind: "other", online: true, firstSeen: "2026-11-01T08:00:00.000Z", lastSeen: "2026-11-30T19:35:00.000Z", today, days: [{ date: "2026-11-29", hours: hours([17, 18, 19, 20, 21, 22]) }, { date: "2026-11-30", hours: today }], ip: "192.168.1.20", mac: "00:1a:2b:00:11:33", random: false, ...extra };
}

/**
 * @param {import("./wall-devices.js").Device[]} devices
 * @returns {import("./wall-devices.js").DevicesPage}
 */
function page(devices) {
  const online = devices.filter((one) => one.online === true).length;
  return { kind: "devices", guest: false, scout: { state: "ok", why: null, at: "2026-11-30T19:38:00.000Z", ping: "ok", pingWhy: null, answered: 4, others: [] }, counts: { known: devices.length, online, newToday: 1, named: 2 }, devices };
}

const tv = device("aaaaaaaaaaa2", { name: "Living room TV", named: true, kind: "tv" });
const fresh = device("aaaaaaaaaaa4", { kind: "speaker", firstSeen: "2026-11-30T19:02:00.000Z", today: hours([19]) });
const printer = device("aaaaaaaaaaa3", { name: "Printer", named: true, kind: "printer", online: false, lastSeen: "2026-11-27T19:40:00.000Z", today: hours([]) });
/** @type {import("./wall-explorer.js").HeardDevice[]} */
const heard = [
  { deviceId: "aaaaaaaaaaa2", name: "Living room TV", named: true, kind: "tv", ip: "192.168.1.20", uses: ["cast", "tv"], note: "Could cast to it.", services: [{ from: "mdns", type: "_googlecast._tcp", what: "Cast", use: "cast", name: "", detail: "" }] },
  { deviceId: "aaaaaaaaaaa4", name: "Kitchen-Speaker", named: false, kind: "speaker", ip: "192.168.1.21", uses: ["speaker", "spotify"], note: "Could play music on it.", services: [{ from: "mdns", type: "_spotify-connect._tcp", what: "Spotify Connect", use: "spotify", name: "", detail: "" }] },
];

test("the list: a new device first, warm, to name now or later; then here now and away, each with when it was last seen", () => {
  const view = devicesAppView(page([tv, fresh, printer]), { now });
  assert.equal(view.counts, "2 here now · 1 away");
  assert.deepEqual(view.fresh, [{ id: "aaaaaaaaaaa4", name: "Unnamed device", line: "First seen 19:02 · not named yet · here now", spans: [{ l: 79.2, w: 2.7 }], nowPct: 81.9, dayLabel: "Seen today 19:00 to now" }]);
  assert.deepEqual(view.here, [{ id: "aaaaaaaaaaa2", name: "Living room TV", seen: "now", online: "on" }]);
  assert.deepEqual(view.away, [{ id: "aaaaaaaaaaa3", name: "Printer", seen: "3 days ago", online: "off" }]);
  const later = devicesAppView(page([tv, fresh, printer]), { now, later: new Set(["aaaaaaaaaaa4"]) });
  assert.deepEqual([later.fresh, later.here.map((row) => row.name)], [[], ["Living room TV", "Unnamed device"]], "later moves it into here now");
});

test("when the scout has stopped it says it can't tell, never that anything's away", () => {
  const stopped = { ...page([tv, printer].map((one) => ({ ...one, online: null }))), scout: { state: /** @type {const} */ ("stale"), why: "The scout hasn't looked for a while", at: "2026-11-30T12:00:00.000Z", ping: /** @type {const} */ ("ok"), pingWhy: null, answered: 4, others: [] } };
  const view = devicesAppView(stopped, { now });
  assert.deepEqual([view.here, view.away, view.counts], [[], [], "2 known \u00b7 here now not known"]);
  assert.deepEqual(view.unknown.map((row) => [row.name, row.seen, row.online]), [["Living room TV", "not known", "unknown"], ["Printer", "not known", "unknown"]]);
  assert.match(houseLine(stopped).text, /^\d+ devices? known \u00b7 here now not known$/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /view\.unknown\.length > 0\) parts\.push\(group\("Can't tell if they're here", "muted", view\.unknown\)\);/);
  assert.deepEqual(devicesAppView(page([tv, printer]), { now }).unknown, []);
});

test("here now shows seven, with a show-more line naming the rest", () => {
  const many = Array.from({ length: 10 }, (_, i) => device(`bbbbbbbbbb${String(i).padStart(2, "0")}`, { name: `Device ${i}`, named: true }));
  const view = devicesAppView(page(many), { now });
  assert.equal(view.here.length, hereShown);
  assert.equal(view.moreLabel, "Show 3 more: Device 7, Device 8, Device 9");
});

test("away shows four and names the rest, but never hides just one", () => {
  const gone = (/** @type {number} */ count) => devicesAppView(page(Array.from({ length: count }, (_, i) => device(`cccccccccc${String(i).padStart(2, "0")}`, { name: `Old ${i}`, named: true, online: false }))), { now });
  assert.deepEqual([gone(12).away.length, gone(12).awayMore.length, gone(12).awayLabel], [4, 8, "Show 8 more: Old 4, Old 5, Old 6 and others"]);
  assert.deepEqual([gone(5).away.length, gone(5).awayLabel], [5, ""]);
});

test("one device's page: its day today and yesterday, first seen, address, and what the explorer found it offers", () => {
  const detail = deviceDetail(tv, page([tv]), heard, now);
  assert.deepEqual([detail.name, detail.kindLine, detail.seenText, detail.dayLabel, detail.yesterday, detail.firstSeen, detail.address], ["Living room TV", "A TV", "now · since 18:00", "Today: seen 18:00 to now", "Yesterday: 17:00 to 23:00", "First seen 29 days ago", "192.168.1.20 · 00:1a:2b:00:11:33"]);
  assert.deepEqual(detail.offers, [{ word: "Cast", note: "could use" }, { word: "TV launcher", note: "could use" }]);
  assert.equal(detail.offersNote, offersNote);
  const quiet = deviceDetail(printer, page([printer]), heard, now);
  assert.deepEqual([quiet.seenText, quiet.dayLabel, quiet.offers, quiet.offersNote], ["3 days ago", "Not seen today", [], "The explorer hasn't heard anything from it."]);
});

test("naming suggestions come from the name it gave the explorer and its kind, never the name it already has", () => {
  assert.deepEqual(nameSuggestions(fresh, heard), ["Kitchen-Speaker", "Speaker"]);
  assert.deepEqual(nameSuggestions(tv, heard), ["TV"]);
  assert.deepEqual(nameSuggestions(device("aaaaaaaaaaa9", { kind: "other" }), heard), []);
});

test("in guest mode no times, addresses, day strips or suggestions, and addresses come out of names", () => {
  const guest = { ...page([device("aaaaaaaaaaa5", { name: "Laptop 192.168.1.44", named: true, kind: "computer", firstSeen: null, lastSeen: null, today: null, days: [], ip: null, mac: null })]), guest: true };
  const view = devicesAppView(guest, { now });
  assert.deepEqual(view.here.map((row) => row.name), ["Laptop"]);
  assert.deepEqual(view.fresh, []);
  const detail = deviceDetail(guest.devices[0], guest, heard, now);
  assert.deepEqual([detail.name, detail.spans, detail.address, detail.firstSeen, detail.yesterday, detail.suggestions], ["Laptop", null, "", "", "", []]);
});

test("since when: the start of the run of hours it's been here up to now", () => {
  assert.equal(onSince(hours([3, 17, 18, 19]), 19), 17);
  assert.equal(onSince(hours([3]), 19), null);
});

test("the phone's card for every device has one look, on the Every device card", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /  devicesApp\.page = read\.page;\n  drawDevicesApp\(\);/);
  assert.match(app, /  devicesApp\.heard = page\.devices;/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<div id="home-devices-app" class="dva" hidden><\/div>/);
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(style, /\.dva\[hidden\] \{\n  display: none;/);
  assert.doesNotMatch(app, /dva[^\n]*innerHTML/);
});

test("with none known there are no counts, and it says what finds them and how to start it", () => {
  const none = page([]);
  assert.deepEqual([devicesAppView(none, { now }).counts, devicesAppView(none, { now }).empty], ["", noneSeenWords]);
  const failed = { ...none, scout: { ...none.scout, state: /** @type {const} */ ("failed"), why: "The scout hasn't run yet: see home-hub-scout@<user>.timer", at: null } };
  assert.deepEqual([devicesAppView(failed, { now }).counts, devicesAppView(failed, { now }).empty, houseLine(failed).text], ["", noneFoundWords, "No devices found yet"]);
  const unread = { ...failed, scout: { ...failed.scout, why: "The hub couldn't read the scout's file" } };
  assert.equal(devicesAppView(unread, { now }).empty, "No devices yet. The hub couldn't read the scout's file.", "a scout that's set up isn't told to set itself up");
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const about = readme.slice(readme.indexOf("\n### Every device\n"), readme.indexOf("\n### The house map\n"));
  assert.match(about, /every 5 minutes/);
  assert.match(about, /\nInstalling it: /);
});
