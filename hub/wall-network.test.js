// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { centre, compactSpot, countsLine, fullSpot, shortCount, isAddress, isDomain, isNetworkPage, mainAddress, mapArea, networkNote, networkView, queriesLabel, readNetworkPage, siteRoom, sitesLine, sourceWord } from "./wall-network.js";

/**
 * @param {number} i
 * @returns {import("./wall-network.js").NetworkDevice}
 */
function device(i) {
  return {
    name: `Device number ${i} with a long name`.slice(0, 40),
    addresses: [`192.0.2.${10 + i}`, `100.64.0.${10 + i}`, `fd7a:115c:a1e0::${(i + 1).toString(16)}`],
    adguard: i % 3 !== 2,
    tailscale: i % 2 === 0,
    online: i % 2 === 0 ? i % 4 === 0 : null,
    lastSeen: i % 2 === 0 ? "2026-11-28T10:00:00Z" : null,
    os: i % 2 === 0 ? "android" : null,
    kind: /** @type {const} */ (["phone", "computer", "tv", "server", "other"])[i % 5],
    queries: i % 3 === 2 ? null : 1000 - i,
    blocked: i % 3 === 2 ? null : 50 + i,
    topBlocked: i % 3 === 2 ? [] : ["ads.example.com", "tracker.example.net", "telemetry.example.org"].slice(0, 1 + (i % 3)),
  };
}

/**
 * @param {number} count
 * @param {Partial<import("./wall-network.js").NetworkPage>} [extra]
 * @returns {import("./wall-network.js").NetworkPage}
 */
function page(count, extra = {}) {
  return {
    kind: "network",
    guest: false,
    adguard: { state: "ok", why: null, queries: 12345, blocked: 678, statsHours: 24, logCapped: false },
    tailscale: { state: "ok", why: null },
    devices: Array.from({ length: count }, (_, i) => device(i)),
    ...extra,
  };
}

/**
 * @param {{ left: number, top: number, width: number, height: number }} a
 * @param {{ left: number, top: number, width: number, height: number }} b
 * @returns {boolean}
 */
function overlaps(a, b) {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}

/**
 * @param {{ x1: number, y1: number, x2: number, y2: number }} line
 * @param {{ left: number, top: number, width: number, height: number }} box
 * @returns {boolean}
 */
function crosses(line, box) {
  for (let s = 0; s <= 200; s++) {
    const x = line.x1 + ((line.x2 - line.x1) * s) / 200;
    const y = line.y1 + ((line.y2 - line.y1) * s) / 200;
    if (x > box.left && x < box.left + box.width && y > box.top && y < box.top + box.height) return true;
  }
  return false;
}

/**
 * @param {import("./wall-network.js").NetworkView} view
 */
function assertLaidOut(view) {
  const inside = (/** @type {{ left: number, top: number, width: number, height: number }} */ box) => box.left >= mapArea.left && box.left + box.width <= mapArea.right && box.top >= mapArea.top && box.top + box.height <= mapArea.bottom;
  const core = { left: centre.x - centre.r, top: centre.y - centre.r, width: centre.r * 2, height: centre.r * 2 };
  const nodes = view.devices.map((one) => ({ left: one.x - one.r - 6, top: one.y - one.r - 6, width: (one.r + 6) * 2, height: (one.r + 6) * 2 }));
  view.devices.forEach((one, i) => {
    assert.ok(inside(one.label), `label ${i} inside the map: ${JSON.stringify(one.label)}`);
    assert.ok(inside(nodes[i]), `node ${i} inside the map`);
    assert.ok(!overlaps(one.label, core), `label ${i} clear of the server`);
    assert.ok(!overlaps(nodes[i], core), `node ${i} clear of the server`);
    view.devices.forEach((other, j) => {
      if (j === i) return;
      assert.ok(!overlaps(one.label, nodes[j]), `label ${i} clear of node ${j}`);
      if (j > i) {
        assert.ok(!overlaps(one.label, other.label), `labels ${i} and ${j} apart: ${JSON.stringify([one.label, other.label])}`);
        assert.ok(!overlaps(nodes[i], nodes[j]), `nodes ${i} and ${j} apart`);
      }
    });
    for (const line of [...view.links, ...view.trunks]) assert.ok(!crosses(line, one.label), `no line through label ${i}: ${JSON.stringify(line)}`);
  });
}

test("the page's own shape is checked strictly, and a bad one isn't drawn", () => {
  const good = page(3);
  assert.equal(isNetworkPage(good), true);
  assert.equal(isNetworkPage(page(40)), true);
  assert.equal(isNetworkPage(page(0)), true);
  for (const bad of [
    null,
    [],
    "network",
    { ...good, kind: "health" },
    { ...good, guest: "no" },
    { ...good, devices: null },
    { ...good, devices: Array.from({ length: 41 }, (_, i) => device(i)) },
    { ...good, adguard: { ...good.adguard, state: "fine" } },
    { ...good, adguard: { ...good.adguard, why: 5 } },
    { ...good, adguard: { ...good.adguard, queries: -1 } },
    { ...good, adguard: { ...good.adguard, blocked: 1.5 } },
    { ...good, adguard: { ...good.adguard, statsHours: 0 } },
    { ...good, adguard: { ...good.adguard, statsHours: "24" } },
    { ...good, adguard: { ...good.adguard, logCapped: null } },
    { ...good, adguard: { state: "ok", why: null, queriesToday: 1, blockedToday: 1 } },
    { ...good, adguard: { state: "ok", why: null } },
    { ...good, tailscale: { state: "failed" } },
    { ...good, tailscale: null },
  ]) assert.equal(readNetworkPage(bad), null, JSON.stringify(bad)?.slice(0, 160));
  assert.equal(isNetworkPage({ ...good, adguard: { state: "failed", why: "AdGuard didn't answer", queries: null, blocked: null, statsHours: null, logCapped: false } }), true);
  assert.equal(isNetworkPage({ ...good, adguard: { ...good.adguard, statsHours: 2160 } }), true);
});

test("a device that fails its checks is dropped and counted, and the rest are still drawn", () => {
  const good = page(3);
  const one = good.devices[0];
  for (const change of [
    { name: "" },
    { name: "x".repeat(41) },
    { name: "a\u0007bell" },
    { name: "right\u202eleft" },
    { name: `${"x".repeat(38)}\ud83d` },
    { name: "\ude00 lone" },
    { addresses: ["192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4", "192.0.2.5"] },
    { addresses: ["192.0.2.256"] },
    { addresses: ["192.0.2.01"] },
    { addresses: ["example.com"] },
    { addresses: ["fd7a::1::2"] },
    { addresses: ["fe80::1%eth0"] },
    { addresses: ["::ffff:192.0.2.1"] },
    { addresses: ["::FFFF:192.0.2.1"] },
    { addresses: "192.0.2.1" },
    { adguard: "yes" },
    { tailscale: false, online: true },
    { online: "yes" },
    { lastSeen: "yesterday" },
    { os: "x".repeat(21) },
    { kind: "fridge" },
    { queries: -3 },
    { blocked: Number.NaN },
    { queries: "12" },
    { topBlocked: ["a.example", "b.example", "c.example", "d.example"] },
    { topBlocked: ["Ads.Example.com"] },
    { topBlocked: ["localhost"] },
    { topBlocked: ["ads.example.123"] },
    { topBlocked: [`${"a".repeat(60)}.example`] },
    { topBlocked: ["<b>.example"] },
    { topBlocked: "ads.example" },
  ]) {
    const read = readNetworkPage({ ...good, devices: [{ ...one, ...change }, ...good.devices.slice(1)] });
    assert.ok(read !== null, JSON.stringify(change));
    assert.equal(read.dropped, 1, JSON.stringify(change));
    assert.deepEqual(read.page.devices, good.devices.slice(1));
  }
  const read = readNetworkPage({ ...good, devices: [...good.devices, null, "phone"] });
  assert.deepEqual([read?.page.devices.length, read?.dropped], [3, 2]);
  const view = networkView(/** @type {NonNullable<typeof read>} */ (read).page, { dropped: 2 });
  assert.equal(view.devices.length, 3);
  assert.equal(view.dropped, "2 devices couldn't be shown.");
  assert.equal(networkView(page(3), { dropped: 1 }).dropped, "1 device couldn't be shown.");
  assert.equal(networkView(page(3)).dropped, "");
  assert.equal(readNetworkPage(good)?.dropped, 0);
});

test("everything the API can send is let through", () => {
  const good = page(3);
  /** @param {Record<string, unknown>} change */
  const kept = (change) => readNetworkPage({ ...good, devices: [{ ...good.devices[0], ...change }] })?.page.devices.length === 1;
  const emoji = "\ud83d\udcf1".repeat(20);
  assert.equal(emoji.length, 40);
  assert.equal(kept({ name: emoji }), true);
  assert.equal(kept({ name: `${emoji}x` }), false);
  assert.equal(kept({ name: "x".repeat(40), os: "y".repeat(20) }), true);
  assert.equal(kept({ addresses: [], os: null, lastSeen: null, queries: null, blocked: null, topBlocked: [] }), true);
  assert.equal(kept({ addresses: ["100.64.0.1", "fd7a:115c:a1e0::1", "::1", "2001:db8::abcd:1"] }), true);
  assert.equal(kept({ addresses: ["2001:DB8::1", "::", "1:2:3:4:5:6:7::", "64:ff9b::192.0.2.1"] }), true);
  assert.equal(kept({ addresses: ["1111:2222:3333:4444:5555:6666:255.255.255.255"] }), true);
  const why = "w".repeat(80);
  assert.deepEqual(readNetworkPage({ ...good, tailscale: { state: "failed", why } })?.page.tailscale, { state: "failed", why });
});

test("a source whose reason is odd shows a plain couldn't check, without the reason", () => {
  for (const why of ["x".repeat(81), "", "bad\u0007why"]) {
    const read = readNetworkPage({ ...page(3), adguard: { ...page(3).adguard, why } });
    assert.ok(read !== null, why);
    assert.equal(read.page.devices.length, 3);
    assert.deepEqual(networkView(read.page).sources[0], { id: "adguard", name: "AdGuard", state: "failed", word: "couldn't check", why: "" });
  }
  const read = readNetworkPage({ ...page(3), tailscale: { state: "ok", why: "x".repeat(200) } });
  assert.deepEqual(read?.page.tailscale, { state: "failed", why: null });
});

test("sites and addresses are checked on their own too", () => {
  assert.equal(isDomain("ads.example.com"), true);
  assert.equal(isDomain(`${"a".repeat(56)}.example`), true);
  assert.equal(isDomain(`${"a".repeat(57)}.example`), false);
  assert.equal(isDomain("ads.example."), false);
  assert.equal(isDomain("ads example.com"), false);
  assert.equal(isAddress("192.0.2.1"), true);
  assert.equal(isAddress("192.0.2"), false);
  assert.equal(isAddress("2001:db8::1"), true);
  assert.equal(isAddress("2001:db8::1%eth0"), false);
  assert.equal(isAddress("::ffff:192.0.2.1"), false);
  assert.equal(isAddress("::192.0.2.1"), true);
  assert.equal(isAddress("1:2:3:4:5:6:7"), false);
  assert.equal(isAddress("1:2:3:4:5:6:7:8"), true);
  assert.equal(isAddress(":1::2"), false);
  assert.equal(isAddress("192.0.2.1::"), false);
});

test("each device says its main address, whether it's online and its counts", () => {
  const view = networkView(page(3));
  assert.equal(view.devices[0].address, "192.0.2.10 +2 · online");
  assert.equal(view.devices[1].address, "192.0.2.11 +2");
  assert.equal(view.devices[2].address, "192.0.2.12 +2 · offline");
  assert.equal(mainAddress(["100.64.0.3", "192.0.2.7"]), "192.0.2.7 +1");
  assert.equal(mainAddress(["fd7a:115c:a1e0::3", "100.64.0.3"]), "100.64.0.3 +1");
  assert.equal(mainAddress(["2001:db8::1"]), "2001:db8::1");
  assert.equal(mainAddress([]), "No address");
  assert.deepEqual(view.devices.map((one) => one.counts), ["1k queries · 50 blocked in 24 h", "999 queries · 51 blocked in 24 h", "Not using AdGuard"]);
  assert.equal(countsLine({ ...device(1), queries: 1, blocked: null }, true), "1 query");
  assert.equal(countsLine({ ...device(2), adguard: true }, true), "No counts yet");
  assert.equal(countsLine(device(0), true, true), "1k queries · 50+ blocked in 24 h");
  assert.deepEqual([0, 999, 1000, 1500, 12345, 999600, 1234567].map(shortCount), ["0", "999", "1k", "1.5k", "12k", "1m", "1.2m"]);
  assert.equal(countsLine({ ...device(0), queries: 98765432, blocked: 123456 }, true, true), "99m queries · 120k+ blocked in 24 h");
  assert.deepEqual(networkView(page(2, { adguard: { ...page(0).adguard, logCapped: true } })).devices.map((one) => one.counts), ["1k queries · 50+ blocked in 24 h", "999 queries · 51+ blocked in 24 h"]);
  assert.equal(countsLine(device(2), false), "No AdGuard counts");
  assert.deepEqual(view.devices.map((one) => [one.kind, one.online, one.adguard, one.tailscale]), [["phone", "on", true, true], ["computer", "unknown", true, false], ["tv", "off", false, true]]);
  assert.deepEqual(view.devices.map((one) => one.sites), [["ads.example.com"], ["ads.example.com", "tracker.example.net"], []]);
});

test("sites sharing one line show as many as fit and count the rest", () => {
  assert.equal(sitesLine([], 36), "");
  assert.equal(sitesLine(["a.example", "b.example"], 36), "Blocked: a.example, b.example");
  assert.equal(sitesLine(["ads.example.com", "tracker.example.net", "telemetry.example.org"], siteRoom.full), "Blocked: ads.example.com +2");
  assert.equal(sitesLine(["ad.example", "t.example", "telemetry.example.org"], siteRoom.full), "Blocked: ad.example, t.example +1");
  assert.equal(sitesLine(["a-really-long-advertising-subdomain.tracking.example.com"], siteRoom.compact), "Blocked: a-really-long-advertising-subdomain.tracking.example.com");
  for (const room of [siteRoom.full, siteRoom.compact]) for (const sites of [["a.example", "b.example", "c.example"], ["ads.example.com", "x.example"], ["tracker.example.net", "ads.example.com", "b.example"]]) {
    const line = sitesLine(sites, room);
    assert.ok(line.length <= room || !line.includes(","), `${line} fits ${room}`);
  }
  const view = networkView(page(16));
  assert.ok(view.devices.every((one) => one.sitesLine === sitesLine(one.sites, siteRoom.full)));
  assert.ok(networkView(page(8)).devices.every((one) => one.sitesLine === ""));
  assert.ok(networkView(page(40)).devices.every((one) => one.sitesLine === sitesLine(one.sites, siteRoom.compact)));
});

test("in guest mode no blocked site is shown, even if one arrives", () => {
  const guest = networkView(page(16, { guest: true }));
  assert.ok(guest.devices.every((one) => one.sites.length === 0));
  assert.equal(guest.guest, "Guest mode: blocked sites aren't shown.");
  assert.equal(networkView(page(3)).guest, "");
  assert.ok(networkView(page(3)).devices.some((one) => one.sites.length > 0));
  const switched = networkView(page(16), { guestNow: true });
  assert.ok(switched.devices.every((one) => one.sites.length === 0 && one.sitesLine === ""), "the wall's own guest mode hides sites the details still carry");
  assert.equal(switched.guest, "Guest mode: blocked sites aren't shown.");
  assert.ok(networkView(page(40), { guestNow: true }).devices.every((one) => one.sites.length === 0 && one.sitesLine === ""));
  assert.ok(networkView(page(3), { guestNow: false }).devices.some((one) => one.sites.length > 0));
});

test("each source says ok, off or couldn't check, with its reason", () => {
  assert.deepEqual(["ok", "off", "failed"].map((state) => sourceWord({ state: /** @type {"ok" | "off" | "failed"} */ (state), why: null })), ["ok", "off", "couldn't check"]);
  const failed = networkView(page(3, { tailscale: { state: "failed", why: "Tailscale didn't answer" }, adguard: { state: "off", why: null, queries: null, blocked: null, statsHours: null, logCapped: false } }));
  assert.deepEqual(failed.sources, [
    { id: "adguard", name: "AdGuard", state: "off", word: "off", why: "" },
    { id: "tailscale", name: "Tailscale", state: "failed", word: "couldn't check", why: "Tailscale didn't answer" },
  ]);
  assert.deepEqual(failed.totals, [{ label: "DNS queries", value: "Not read" }, { label: "blocked", value: "Not read" }, { label: "Devices", value: "3" }]);
  assert.equal(failed.centreSub, "AdGuard not read");
  assert.deepEqual(networkView(page(3)).totals, [{ label: "DNS queries, last 24 h", value: "12,345" }, { label: "blocked", value: "678 · 5.5%" }, { label: "Devices", value: "3 · 1 online" }]);
  assert.deepEqual([queriesLabel(24), queriesLabel(168), queriesLabel(null), queriesLabel(1.5)], ["DNS queries, last 24 h", "DNS queries, last 168 h", "DNS queries", "DNS queries, last 2 h"]);
  assert.equal(networkView(page(3)).centreSub, "AdGuard");
});

test("no devices leaves the server alone with a plain line", () => {
  const view = networkView(page(0));
  assert.equal(view.mode, "empty");
  assert.deepEqual([view.devices, view.links, view.trunks], [[], [], []]);
  assert.equal(view.empty, "No devices seen yet.");
  assert.equal(networkView(page(0, { tailscale: { state: "failed", why: "Tailscale didn't answer" }, adguard: { state: "off", why: null, queries: null, blocked: null, statsHours: null, logCapped: false } })).empty, "Nothing to show: neither AdGuard nor Tailscale could be read.");
});

test("one device sits beside the server, joined to it", () => {
  const view = networkView(page(1));
  assert.equal(view.mode, "full");
  assert.equal(view.devices[0].y, centre.y);
  assert.equal(view.links.length, 1);
  assertLaidOut(view);
});

test("up to 16 devices sit round the server, each joined by its own line, with nothing overlapping", () => {
  for (let count = 1; count <= 16; count++) {
    const view = networkView(page(count));
    assert.equal(view.mode, "full", `${count}`);
    assert.equal(view.links.length, count);
    assert.equal(view.trunks.length, 0);
    assertLaidOut(view);
    for (const one of networkView(page(count, { devices: Array.from({ length: count }, (_, i) => ({ ...device(i), adguard: true, topBlocked: ["a.example", "b.example", "c.example"] })) })).devices) assert.equal(one.sites.length, 3);
    assertLaidOut(networkView(page(count, { devices: Array.from({ length: count }, (_, i) => ({ ...device(i), adguard: true, topBlocked: ["a.example", "b.example", "c.example"] })) })));
  }
  const view = networkView(page(16));
  assert.ok(view.devices.every((one) => one.joined), "past 8 devices the sites share one line");
  assert.ok(networkView(page(8)).devices.every((one) => !one.joined), "up to 8, each site has its own line");
  assert.deepEqual(view.links.map((link) => link.tailscale), view.devices.map((one) => one.tailscale), "Tailscale links are marked so they're drawn dashed");
});

test("past 16 devices they go compact in four columns off the server, up to 40, with nothing overlapping", () => {
  for (let count = 17; count <= 40; count++) {
    const view = networkView(page(count, { devices: Array.from({ length: count }, (_, i) => ({ ...device(i), topBlocked: ["a.example"] })) }));
    assert.equal(view.mode, "compact");
    assert.equal(view.links.length, count);
    assertLaidOut(view);
    assertLaidOut(networkView(page(count)));
  }
  const view = networkView(page(40));
  assert.deepEqual([...new Set(view.devices.map((one) => one.x))].length, 4);
  assert.equal(view.trunks.length, 6, "four trunks and one line each way from the server");
  assert.ok(view.devices.every((one) => one.sites.length <= 3 && one.joined));
  assert.deepEqual(compactSpot(40, 0), { x: 62, y: Math.round(centre.y - 4.5 * 55.6), column: 0 });
  assert.deepEqual(compactSpot(17, 16).column, 3);
});

test("the layout guards hold where they're tight", () => {
  assert.ok(fullSpot(16, 0).y - 32.5 >= mapArea.top, "the top full row's label fits under the title");
  assert.ok(fullSpot(16, 7).y + 32.5 <= mapArea.bottom, "the bottom full row's label fits over the footer");
  assert.equal(fullSpot(2, 0).side, "left");
  assert.equal(fullSpot(2, 1).side, "right");
  assert.equal(fullSpot(3, 2).y, centre.y);
});

test("the note says plainly what the hub can't see", () => {
  assert.match(networkNote, /Wi-Fi/);
  assert.match(networkNote, /booster/);
  assert.match(networkNote, /24 h/);
  assert.ok(networkNote.length <= 160);
});
