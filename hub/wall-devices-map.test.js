// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readDevicesPage } from "./wall-devices.js";
import { daySpans, devicesMapView, guestName, hoursWords, isDevicesR9, mapCentre, mapKindOrder, mapShown, mostPackets, nowPercent, slotAt } from "./wall-devices-map.js";

const now = Date.parse("2026-11-30T19:40:00.000Z");
const hours = (/** @type {number[]} */ lit) => Array.from({ length: 24 }, (_, hour) => (lit.includes(hour) ? "1" : "0")).join("");
const days = (/** @type {string} */ today, /** @type {string} */ yesterday) => [...Array.from({ length: 5 }, (_, i) => ({ date: `2026-11-2${4 + i}`, hours: hours([]) })), { date: "2026-11-29", hours: yesterday }, { date: "2026-11-30", hours: today }];

/**
 * @param {string} id
 * @param {Partial<import("./wall-devices.js").Device>} extra
 * @returns {import("./wall-devices.js").Device}
 */
function device(id, extra) {
  const today = extra.today ?? hours([18, 19]);
  return { id, name: "Unnamed device", named: false, kind: "other", online: true, firstSeen: "2026-11-01T08:00:00.000Z", lastSeen: "2026-11-30T19:35:00.000Z", today, days: days(today, hours([20, 21, 22])), ip: "192.168.1.20", mac: "00:1a:2b:00:11:33", random: false, ...extra };
}

/** @returns {import("./wall-devices.js").DevicesPage} */
function page() {
  const devices = [
    device("aaaaaaaaaaa1", { name: "My phone", named: true, kind: "phone" }),
    device("aaaaaaaaaaa2", { name: "Living room TV", named: true, kind: "tv", today: hours([18, 19]) }),
    device("aaaaaaaaaaa3", { name: "Printer", named: true, kind: "printer", online: false, lastSeen: "2026-11-27T19:40:00.000Z", today: hours([]) }),
    device("aaaaaaaaaaa4", { name: "Unnamed device", kind: "speaker", firstSeen: "2026-11-30T19:02:00.000Z", today: hours([19]) }),
    device("aaaaaaaaaaa5", { name: "home-server", named: true, kind: "server", today: hours([...Array(20).keys()]) }),
    device("aaaaaaaaaaa6", { name: "Laptop 192.168.1.44", named: false, kind: "computer", online: false, lastSeen: "2026-11-30T19:28:00.000Z" }),
  ];
  return { kind: "devices", guest: false, scout: { state: "ok", why: null, at: "2026-11-30T19:38:00.000Z", ping: "ok", pingWhy: null, answered: 4, others: [] }, counts: { known: 6, online: 4, newToday: 1, named: 4 }, devices };
}

test("the new look is wanted only when the picture says devicesR9 true", () => {
  assert.equal(isDevicesR9({ devicesR9: true, preact: true }), true);
  for (const picture of [null, undefined, [], {}, { devicesR9: "true" }, { devicesR9: 1 }, { preact: true }]) assert.equal(isDevicesR9(picture), false, JSON.stringify(picture));
});

test("the fixture is a page the wall takes as it is", () => {
  const read = readDevicesPage(page());
  assert.ok(read !== null);
  assert.equal(read.dropped, 0);
});

test("devices are laid out by kind round the house, the same way every time, whatever order they come in", () => {
  const one = devicesMapView(page(), { now });
  const other = devicesMapView({ ...page(), devices: [...page().devices].reverse() }, { now });
  assert.deepEqual(one.nodes, other.nodes);
  const ranks = one.nodes.map((node) => mapKindOrder.indexOf(node.kind));
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), "grouped by kind, in the kind order");
  assert.deepEqual(one.nodes.map((node) => node.kind), ["server", "computer", "phone", "tv", "speaker", "printer"]);
  assert.equal(new Set(one.nodes.map((node) => `${node.x},${node.y}`)).size, one.nodes.length, "no two in one place");
});

test("nothing is drawn under Jarvis's caption at the bottom middle, and every label stays on the stage", () => {
  for (let count = 1; count <= mapShown; count++) {
    for (let i = 0; i < count; i++) {
      const slot = slotAt(i, count);
      const labelTop = slot.above ? slot.y - 72 : slot.y;
      const labelBottom = slot.above ? slot.y : slot.y + 72;
      assert.ok(slot.x - 80 >= 0 && slot.x + 80 <= 1280 && labelTop >= 60 && labelBottom <= 545, `${i} of ${count} at ${slot.x},${slot.y}`);
      const inCaption = slot.x + 80 > 390 && slot.x - 80 < 890 && labelBottom > 540;
      assert.equal(inCaption, false, `${i} of ${count} clear of the caption`);
    }
  }
});

test("each device has its name, when it was last seen and its day as lit spans with now's tick", () => {
  const view = devicesMapView(page(), { now });
  const tv = view.nodes.find((node) => node.name === "Living room TV");
  assert.ok(tv !== undefined);
  assert.equal(tv.seen, "now");
  assert.equal(view.nowPct, 81.9);
  assert.deepEqual(tv.spans, [{ l: 75, w: 6.9 }]);
  assert.equal(tv.dayLabel, "Living room TV today: seen 18:00 to now");
  const printer = view.nodes.find((node) => node.name === "Printer");
  assert.deepEqual([printer?.seen, printer?.online, printer?.spans, printer?.dayLabel], ["3 days ago", "off", [], "Printer today: not seen"]);
  assert.deepEqual([view.here, view.away], ["4 here", "2 away"]);
});

test("a new device is interesting, not alarming: warm, with when it was first seen and that it isn't named yet", () => {
  const view = devicesMapView(page(), { now });
  assert.deepEqual(view.fresh, { key: "aaaaaaaaaaa4", name: "Unnamed device", line: "New · first seen 19:02 · not named yet", spans: [{ l: 79.2, w: 2.7 }], dayLabel: "Unnamed device today: seen 19:00 to now" });
  const node = view.nodes.find((one) => one.key === "aaaaaaaaaaa4");
  assert.deepEqual([node?.fresh, node?.seen], [true, "new"]);
  assert.equal(view.links.find((link) => link.key === "aaaaaaaaaaa4")?.fresh, true);
  assert.doesNotMatch(JSON.stringify(view), /warning|alert|unknown device|intruder|suspicious/i);
});

test("at most three links carry a moving packet, the moving layers are counted, and low power or reduced motion draws none", () => {
  const busy = { ...page(), devices: Array.from({ length: 12 }, (_, i) => device(`bbbbbbbbbb${String(i).padStart(2, "0")}`, { name: `Device ${i}` })) };
  const view = devicesMapView(busy, { now });
  assert.equal(view.links.filter((link) => link.packet !== null).length, mostPackets);
  assert.equal(view.moving, mostPackets + 1);
  assert.equal(devicesMapView(page(), { now }).moving, mostPackets + 2, "three packets, the wave and the new device's ring");
  const still = devicesMapView(page(), { now, still: true });
  assert.equal(still.still, true);
  assert.equal(still.moving, 0);
  assert.ok(still.links.every((link) => link.packet === null));
});

test("up to 14 on the map, the new and here-now ones first, and the rest counted", () => {
  const many = { ...page(), counts: { known: 30, online: 20, newToday: 0, named: 0 }, devices: Array.from({ length: 20 }, (_, i) => device(`cccccccccc${String(i).padStart(2, "0")}`, { name: `Device ${i}`, online: i % 2 === 0 })) };
  const view = devicesMapView(many, { now });
  assert.equal(view.nodes.length, mapShown);
  assert.equal(view.nodes.filter((node) => node.online === "on").length, 10);
  assert.equal(view.more, "and 16 more in the hub app");
});

test("guest mode strips addresses from every device name, even one the hub app gave, and shows no times, days or new card", () => {
  const guest = { ...page(), devices: page().devices.map((one, i) => (i === 0 ? { ...one, name: "Phone 10.0.0.4", named: true } : one)) };
  for (const view of [devicesMapView({ ...guest, guest: true }, { now }), devicesMapView(guest, { now, guestNow: true })]) {
    const names = view.nodes.map((node) => node.name);
    assert.ok(names.includes("Phone") && names.includes("Laptop"), names.join(", "));
    assert.doesNotMatch(JSON.stringify(view.nodes), /\d+\.\d+\.\d+\.\d+|00:1a:2b|first seen|ago/);
    assert.ok(view.nodes.every((node) => node.spans === null && node.dayLabel === "" && !node.fresh));
    assert.equal(view.fresh, null);
    assert.equal(view.nowPct, null);
    assert.equal(view.guest, "Guest mode: names and who's here only.");
  }
});

test("the guest name rule takes out addresses, MACs and long hex, and leaves ordinary names alone", () => {
  assert.equal(guestName("Laptop 192.168.1.44"), "Laptop");
  assert.equal(guestName("Speaker (192-168-1-9)"), "Speaker");
  assert.equal(guestName("aa:bb:cc:00:11:22"), "Unnamed device");
  assert.equal(guestName("TV-0011aabbccdd"), "TV");
  assert.equal(guestName("Chromecast-1a2b3c"), "Chromecast");
  assert.equal(guestName("Living room TV"), "Living room TV");
  assert.equal(guestName("Xbox"), "Xbox");
  assert.equal(guestName("Phone １９２.168.1.4"), "Phone");
});

test("the guest name rule takes out IPv6 addresses too, short or full, and leaves names with colons alone", () => {
  assert.equal(guestName("fe80::1c2b:3aff:fe4d:5e6f"), "Unnamed device");
  assert.equal(guestName("2001:db8::42 printer"), "printer");
  assert.equal(guestName("Laptop (fe80::1c2b:3aff:fe4d:5e6f%eth0)"), "Laptop");
  assert.equal(guestName("Speaker 2001:0db8:0000:0000:0000:ff00:0042:8329"), "Speaker");
  assert.equal(guestName("TV ::1"), "TV");
  assert.equal(guestName("Bed: Kindle"), "Bed: Kindle");
  assert.equal(guestName("Cafe: dad's laptop"), "Cafe: dad's laptop");
  assert.equal(guestName("Speaker :: Lounge"), "Speaker :: Lounge");
});

test("day spans join lit hours, stop at now, and the words name them", () => {
  assert.deepEqual(daySpans(hours([0, 1, 2, 7, 23]), null), [{ l: 0, w: 12.5 }, { l: 29.2, w: 4.1 }, { l: 95.8, w: 4.2 }]);
  assert.deepEqual(daySpans(hours([19]), 80), [{ l: 79.2, w: 0.8 }]);
  assert.deepEqual(daySpans(hours([]), 50), []);
  assert.equal(hoursWords(hours([0, 1, 7, 23]), { now: false, hour: 0 }), "00:00 to 02:00, 07:00 to 08:00, 23:00 to midnight");
  assert.equal(nowPercent(Date.parse("2026-07-01T11:00:00.000Z")), 50, "London summer time");
});

test("a failed scout says so, and an empty page says nothing's been seen", () => {
  const failed = devicesMapView({ ...page(), scout: { ...page().scout, state: "failed", why: "The scout hasn't run yet" }, devices: [] }, { now });
  assert.deepEqual([failed.here, failed.empty, failed.scout, failed.scoutState], ["Here now: not known", "No devices yet: the scout hasn't looked.", "The scout hasn't run yet", "failed"]);
  assert.equal(devicesMapView(page(), { now, dropped: 2 }).dropped, "2 devices left out: the hub sent something the wall didn't expect.");
});

test("the map's centre is the middle of the stage's map area", () => {
  assert.deepEqual(mapCentre, { x: 640, y: 330 });
});

const hubFolder = new URL(".", import.meta.url);

test("the new pages' CSS is prefixed, at least 14px, linked from the wall, and the old pages' parts hide only while the new look draws", () => {
  const css = readFileSync(new URL("wall-devices.css", hubFolder), "utf8");
  const classes = [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((found) => found[1]);
  const allowed = /^(dm|es)-|^(dv|ex)-(page|head|tiles|empty|scout|more|guest|note|looked)$|^dv-map$|^ex-sweep$/;
  assert.deepEqual(classes.filter((name) => !allowed.test(name)), []);
  for (const found of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(found[1]) >= 14, found[0]);
  const others = ["wall.css", "wall-low-power.css", "wall-pong.css", "wall-sky.css", "style.css"].map((name) => readFileSync(new URL(name, hubFolder), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.(dm|es)-/);
  const html = readFileSync(new URL("wall.html", hubFolder), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-devices.css">/);
  assert.match(html, /<div id="dv-map" class="dv-map" hidden><\/div>/);
  assert.match(html, /<div id="ex-sweep" class="ex-sweep" hidden><\/div>/);
  assert.match(css, /\.dv-page\.dm-on > \.dv-tiles,/);
  assert.match(css, /\.dv-page\.dm-paused \*,\n\.ex-page\.es-paused \* \{\n  animation-play-state: paused !important;/);
});

test("the wall draws the new looks only with devicesR9 and the Preact views loaded, pauses them while hidden, and forgets them before the plain page draws", () => {
  const wall = readFileSync(new URL("wall.js", hubFolder), "utf8");
  assert.match(wall, /const views = isDevicesR9\(state\.picture\) \? preactPages\.viewsFor\(state\.picture, "wall-devices-view"\) : null;\n  if \(isDevicesMapDrawer\(views\)\) \{/);
  assert.match(wall, /const views = isDevicesR9\(state\.picture\) \? preactPages\.viewsFor\(state\.picture, "wall-explorer-view"\) : null;\n  if \(isSweepDrawer\(views\)\) \{/);
  assert.match(wall, /loaded\.forgetDevicesMap\(byId\("dv-map"\)\);\n    box\.classList\.remove\("dm-on"\);/);
  assert.match(wall, /loaded\.forgetSweep\(byId\("ex-sweep"\)\);\n    box\.classList\.remove\("es-on"\);/);
  assert.match(wall, /still: stillNow\(stillMotion\.matches, state\.picture\) \}\);\n    const drawn = `preact \$\{JSON\.stringify\(map\)\}`;/);
  assert.match(wall, /document\.addEventListener\("visibilitychange", \(\) => \{\n  if \(!isDevicesR9\(state\.picture\)\) return;\n  byId\("devices-page"\)\.classList\.toggle\("dm-paused", document\.hidden\);\n  byId\("explorer-page"\)\.classList\.toggle\("es-paused", document\.hidden\);/);
  assert.match(wall, /"dv-shown", "ex-shown"/, "both are full pages, so targets() leaves the main wall's items out while they show");
});
