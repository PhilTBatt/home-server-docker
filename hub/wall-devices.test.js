import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { agoWords, devicesView, isDevicesPage, kindWords, deviceKinds, readDevicesPage, scoutWords, seenWords, tilesShown } from "./wall-devices.js";

const fixture = {"kind":"devices","guest":false,"scout":{"state":"ok","why":null,"at":"2026-11-29T12:00:00.000Z","ping":"ok","pingWhy":null,"answered":1,"others":[]},"counts":{"known":3,"online":2,"newToday":3,"named":1},"devices":[{"id":"aaaaaaaaaaa2","name":"Xbox","named":true,"kind":"console","online":true,"firstSeen":"2026-11-29T08:00:00.000Z","lastSeen":"2026-11-29T12:00:00.000Z","today":"000000001000100000000000","days":[{"date":"2026-11-23","hours":"000000000000000000000000"},{"date":"2026-11-24","hours":"000000000000000000000000"},{"date":"2026-11-25","hours":"000000000000000000000000"},{"date":"2026-11-26","hours":"000000000000000000000000"},{"date":"2026-11-27","hours":"000000000000000000000000"},{"date":"2026-11-28","hours":"000000000000000000000000"},{"date":"2026-11-29","hours":"000000001000100000000000"}],"ip":"192.168.50.40","mac":"00:1a:2b:00:11:33","random":false},{"id":"aaaaaaaaaaa3","name":"living-room-tv","named":false,"kind":"tv","online":true,"firstSeen":"2026-11-29T12:00:00.000Z","lastSeen":"2026-11-29T12:00:00.000Z","today":"000000000000100000000000","days":[{"date":"2026-11-23","hours":"000000000000000000000000"},{"date":"2026-11-24","hours":"000000000000000000000000"},{"date":"2026-11-25","hours":"000000000000000000000000"},{"date":"2026-11-26","hours":"000000000000000000000000"},{"date":"2026-11-27","hours":"000000000000000000000000"},{"date":"2026-11-28","hours":"000000000000000000000000"},{"date":"2026-11-29","hours":"000000000000100000000000"}],"ip":"192.168.50.52","mac":"00:1a:2b:00:11:55","random":false},{"id":"aaaaaaaaaaa1","name":"Unnamed device","named":false,"kind":"other","online":false,"firstSeen":"2026-11-29T08:00:00.000Z","lastSeen":"2026-11-29T08:00:00.000Z","today":"000000001000000000000000","days":[{"date":"2026-11-23","hours":"000000000000000000000000"},{"date":"2026-11-24","hours":"000000000000000000000000"},{"date":"2026-11-25","hours":"000000000000000000000000"},{"date":"2026-11-26","hours":"000000000000000000000000"},{"date":"2026-11-27","hours":"000000000000000000000000"},{"date":"2026-11-28","hours":"000000000000000000000000"},{"date":"2026-11-29","hours":"000000001000000000000000"}],"ip":"192.168.50.31","mac":"da:a1:19:00:11:22","random":true}]};
const now = Date.parse("2026-11-29T12:00:30.000Z");

test("the API's real devices page is taken as it is", () => {
  const read = readDevicesPage(fixture);
  assert.ok(read !== null);
  assert.equal(read.dropped, 0);
  assert.deepEqual(read.page, fixture);
  assert.ok(isDevicesPage(fixture));
});

test("every kind has its words", () => {
  for (const kind of deviceKinds) assert.ok(kindWords[/** @type {keyof typeof kindWords} */ (kind)]);
});

test("the view counts who's here, shows names, kinds, addresses and today's hours, and marks a device first seen today", () => {
  const view = devicesView(fixture, { now });
  assert.deepEqual([view.online, view.onlineLabel, view.known, view.sub], ["2", "devices here now", "3 known", "1 named · 3 new today"]);
  assert.deepEqual(view.tiles.map((tile) => [tile.name, tile.kindWord, tile.online, tile.address]), [
    ["Xbox", "Console", "on", "192.168.50.40"],
    ["living-room-tv", "TV", "on", "192.168.50.52"],
    ["Unnamed device", "Device", "off", "192.168.50.31"],
  ]);
  assert.equal(view.tiles[0].hours?.length, 24);
  assert.equal(view.tiles[0].hours?.[12], true);
  assert.equal(view.tiles[0].fresh, true);
  assert.equal(view.tiles[2].seen, "Last seen 4 h ago");
  assert.equal(view.scout, "Looked just now. 1 answered the ping sweep.");
  assert.equal(view.guest, "");
});

test("in guest mode, or when guest mode starts while it's open, no address, time or timeline is shown", () => {
  for (const view of [devicesView({ ...fixture, guest: true }, { now }), devicesView(fixture, { now, guestNow: true })]) {
    assert.ok(view.tiles.every((tile) => tile.address === "" && tile.seen === "" && tile.hours === null && !tile.fresh));
    assert.equal(view.sub, "");
    assert.match(view.guest, /Guest mode/);
    assert.doesNotMatch(JSON.stringify(view), /192\.168|00:1a/);
  }
  const read = readDevicesPage({ ...fixture, guest: true });
  assert.ok(read !== null);
  assert.doesNotMatch(JSON.stringify(read.page), /192\.168|00:1a/, "a guest page keeps no address even if one was sent");
});

test("odd devices are dropped and counted, an odd page is refused whole", () => {
  const odd = { ...fixture, devices: [...fixture.devices, { ...fixture.devices[0], id: "x" }, { ...fixture.devices[0], name: "a\u0000b" }, { ...fixture.devices[0], ip: "999.1.1.1" }, { ...fixture.devices[0], kind: "toaster" }, { ...fixture.devices[0], today: "01" }] };
  const read = readDevicesPage(odd);
  assert.deepEqual([read?.page.devices.length, read?.dropped], [3, 5]);
  assert.match(devicesView(fixture, { now, dropped: 5 }).dropped, /5 devices left out/);
  for (const bad of [null, [], { ...fixture, kind: "network" }, { ...fixture, guest: "no" }, { ...fixture, scout: { ...fixture.scout, state: "great" } }, { ...fixture, scout: { ...fixture.scout, others: ["Bad"] } }, { ...fixture, counts: { ...fixture.counts, known: -1 } }, { ...fixture, devices: Array(61).fill(fixture.devices[0]) }]) assert.equal(readDevicesPage(bad), null, JSON.stringify(bad).slice(0, 60));
});

test("at most 24 tiles; the rest are counted", () => {
  const many = { ...fixture, counts: { ...fixture.counts, known: 40 }, devices: Array.from({ length: 30 }, (_, i) => ({ ...fixture.devices[0], id: i.toString(16).padStart(12, "0") })) };
  const view = devicesView(many, { now });
  assert.equal(view.tiles.length, tilesShown);
  assert.equal(view.more, "and 16 more in the hub app");
});

test("the scout's line says when it looked, and what the ping sweep did or why not", () => {
  assert.equal(scoutWords({ ...fixture.scout, ping: "off", answered: null }, now), "Looked just now. Ping sweep off: quiet devices show as away.");
  assert.equal(scoutWords({ ...fixture.scout, ping: "failed", pingWhy: "Ubuntu's ping_group_range doesn't let the scout ping", answered: null }, now), "Looked just now. Ubuntu's ping_group_range doesn't let the scout ping.");
  assert.equal(scoutWords({ ...fixture.scout, state: "failed", why: "The scout hasn't run yet: see home-hub-scout@<user>.timer" }, now), "The scout hasn't run yet: see home-hub-scout@<user>.timer");
  assert.match(scoutWords({ ...fixture.scout, state: "stale", why: "The scout hasn't written for a while" }, now), /^The scout hasn't written for a while\./);
  const view = devicesView({ ...fixture, scout: { ...fixture.scout, state: "stale" }, devices: fixture.devices.map((device) => ({ ...device, online: null })) }, { now });
  assert.equal(view.onlineLabel, "here now: not known");
  assert.ok(view.tiles.every((tile) => tile.online === "unknown"));
});

test("an empty page says why", () => {
  assert.equal(devicesView({ ...fixture, devices: [], scout: { ...fixture.scout, state: "failed" } }, { now }).empty, "No devices yet: the scout hasn't looked.");
  assert.equal(devicesView({ ...fixture, devices: [] }, { now }).empty, "No devices seen yet.");
});

test("times read in plain words", () => {
  assert.deepEqual([agoWords(100 * 60_000), agoWords(119 * 60_000), agoWords(120 * 60_000), agoWords(47 * 3_600_000), agoWords(48 * 3_600_000)], ["1 h ago", "1 h ago", "2 h ago", "yesterday", "2 days ago"], "rounded down, so it never says longer than it was");
  assert.deepEqual([agoWords(10_000), agoWords(5 * 60_000), agoWords(3 * 3_600_000), agoWords(30 * 3_600_000), agoWords(4 * 86_400_000)], ["just now", "5 min ago", "3 h ago", "yesterday", "4 days ago"]);
  assert.equal(seenWords({ ...fixture.devices[0], online: true, firstSeen: "2026-11-01T00:00:00.000Z" }, now), "Here now");
  assert.equal(seenWords({ ...fixture.devices[0], online: false, lastSeen: null }, now), "Not here");
});

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";

test("the page is wired into the wall: details read, around the house on the map of maps, its own stage word, dv- classes only, no motion when asked for less", () => {
  assert.ok(detailPages.includes("devices"));
  assert.deepEqual(pageGroups.find((group) => group.name === "Around the house")?.ids, ["phone", "network", "devices", "explorer", "house", "room", "media", "library", "football", "deals", "dealwatch", "wifi"]);
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"dv-shown"/);
  assert.match(js, /stage\.classList\.toggle\("dv-shown", shown\)/);
  const section = html.slice(html.indexOf('<section id="devices-page"'), html.indexOf('<section id="playtime"'));
  assert.ok(section.includes('id="dv-tiles"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^dv-/, one);
  const shown = js.slice(js.indexOf("function showDevices"));
  const classes = [...shown.matchAll(/(?:made\("[a-z]+", |line\()[`"]([^`"$]*)/g)].flatMap((one) => one[1].split(" ").filter((word) => word !== ""));
  assert.ok(classes.length > 8);
  for (const one of classes) assert.match(one, /^dv-/, one);
  assert.doesNotMatch(shown, /innerHTML|srcdoc|https?:/);
  const before = css.slice(0, css.indexOf(".dv-page {"));
  assert.doesNotMatch(before, /\.dv-|dv-shown/, "nothing else in wall.css uses the dv- prefix");
  assert.equal((css.match(/\.dv-shown\b/g) ?? []).length, (css.match(/\.stage\.dv-shown\b/g) ?? []).length, "the stage word is used only on the stage");
  assert.doesNotMatch(css.slice(css.indexOf(".dv-page {")), /animation:\s*dv-|infinite/, "nothing on the page moves on its own");
});
