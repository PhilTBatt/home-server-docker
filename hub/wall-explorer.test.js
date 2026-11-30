import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { explorerUses, explorerView, heardTilesShown, isExplorerPage, lookedWords, readExplorerPage, serviceLine, useWords } from "./wall-explorer.js";

const fixture = {"kind":"explorer","guest":false,"everyMinutes":60,"lastLooked":"2026-11-29T12:00:00.000Z","looks":{"mdns":{"state":"ok","why":null,"at":"2026-11-29T12:00:00.000Z","asked":6,"heard":4,"cut":false},"ssdp":{"state":"ok","why":null,"at":"2026-11-29T12:00:00.000Z","asked":1,"heard":3,"cut":false}},"counts":{"devices":6,"services":8,"couldUse":4},"devices":[{"deviceId":"aaaaaaaaaaa1","name":"Telly","named":true,"kind":"tv","ip":"192.168.50.40","uses":["cast","tv"],"note":"Could cast to it: Google Cast or AirPlay. Could open apps on it: a TV launcher","services":[{"from":"mdns","type":"_googlecast._tcp","what":"Google Cast","use":"cast","name":"Front Room TV","detail":"Example TV"},{"from":"ssdp","type":"urn:dial-multiscreen-org:service:dial:1","what":"DIAL app launcher","use":"tv","name":"","detail":"Linux UPnP/1.0 Example/1.0"}]},{"deviceId":null,"name":"Kitchen","named":false,"kind":null,"ip":"192.168.50.41","uses":["speaker","spotify"],"note":"Could play music on it. Could play Spotify on it, with Spotify Connect","services":[{"from":"mdns","type":"_spotify-connect._tcp","what":"Spotify Connect","use":"spotify","name":"Kitchen","detail":""},{"from":"mdns","type":"_raop._tcp","what":"AirPlay audio","use":"speaker","name":"Kitchen","detail":"Speaker1,1"}]},{"deviceId":null,"name":"Office Printer","named":false,"kind":null,"ip":"192.168.50.44","uses":["printer"],"note":"Could print to it, or read its ink and paper","services":[{"from":"mdns","type":"_ipp._tcp","what":"Printer (IPP)","use":"printer","name":"Office Printer","detail":"Example Printer 200"}]},{"deviceId":"aaaaaaaaaaa2","name":"Xbox","named":true,"kind":"console","ip":"192.168.50.50","uses":["xbox"],"note":"The Xbox: could show when it's on","services":[{"from":"ssdp","type":"","what":"Answered the search","use":"xbox","name":"","detail":"Microsoft-Xbox UPnP/1.0"}]},{"deviceId":null,"name":"Unnamed device","named":false,"kind":null,"ip":"192.168.50.1","uses":["other"],"note":"Heard from; no use known yet","services":[{"from":"ssdp","type":"urn:schemas-upnp-org:device:InternetGatewayDevice:1","what":"The router (UPnP)","use":"other","name":"","detail":"Router UPnP/1.0"}]},{"deviceId":null,"name":"Lamp","named":false,"kind":null,"ip":"192.168.50.60","uses":["other"],"note":"Heard from; no use known yet","services":[{"from":"mdns","type":"_hap._tcp","what":"HomeKit accessory","use":"other","name":"Lamp","detail":""}]}],"more":0};
const now = Date.parse("2026-11-29T12:20:00.000Z");

test("the API's real explorer page is taken as it is", () => {
  const read = readExplorerPage(fixture);
  assert.ok(read !== null);
  assert.equal(read.dropped, 0);
  assert.deepEqual(read.page, fixture);
  assert.ok(isExplorerPage(fixture));
});

test("every use has its word", () => {
  for (const use of explorerUses) assert.ok(useWords[/** @type {keyof typeof useWords} */ (use)]);
});

test("the view counts who answered, and each tile has the name, its uses, the could-use note, its services and address", () => {
  const view = explorerView(fixture, { now });
  assert.deepEqual([view.found, view.foundLabel, view.sub], ["6", "devices answered", "4 the hub could use \u00b7 8 services"]);
  assert.deepEqual(view.tiles.map((tile) => [tile.name, tile.uses.map((chip) => chip.word), tile.address]), [
    ["Telly", ["Cast", "TV launcher"], "192.168.50.40"],
    ["Kitchen", ["Speaker", "Spotify Connect"], "192.168.50.41"],
    ["Office Printer", ["Printer"], "192.168.50.44"],
    ["Xbox", ["Xbox"], "192.168.50.50"],
    ["Unnamed device", ["Other"], "192.168.50.1"],
    ["Lamp", ["Other"], "192.168.50.60"],
  ]);
  assert.deepEqual(view.tiles[0].lines, ["Google Cast \u00b7 Example TV", "DIAL app launcher \u00b7 Linux UPnP/1.0 Example/1.0"]);
  assert.equal(view.tiles[0].note, "Could cast to it: Google Cast or AirPlay. Could open apps on it: a TV launcher");
  assert.equal(view.looked, "Looked 20 min ago. mDNS: 4 answered \u00b7 SSDP: 3 answered. It asks once an hour.");
  assert.equal(view.lookState, "ok");
  assert.deepEqual([view.guest, view.empty, view.more, view.dropped], ["", "", "", ""]);
});

test("in guest mode, or when guest mode starts while it's open, no address is shown", () => {
  for (const view of [explorerView({ ...fixture, guest: true }, { now }), explorerView(fixture, { now, guestNow: true })]) {
    assert.ok(view.tiles.every((tile) => tile.address === ""));
    assert.match(view.guest, /Guest mode/);
    assert.doesNotMatch(JSON.stringify(view), /192\.168/);
  }
  const read = readExplorerPage({ ...fixture, guest: true });
  assert.doesNotMatch(JSON.stringify(read?.page), /192\.168/, "a guest page keeps no address even if one was sent");
});

test("a look that hasn't happened, failed or is stale says so in its own words", () => {
  const waiting = { ...fixture, lastLooked: null, devices: [], counts: { devices: 0, services: 0, couldUse: 0 }, looks: { mdns: { state: "waiting", why: "The explorer hasn't looked yet: it asks once an hour", at: null, asked: 0, heard: 0, cut: false }, ssdp: { state: "failed", why: "python3 isn't installed on the server", at: "2026-11-29T12:00:00.000Z", asked: 0, heard: 0, cut: false } } };
  const view = explorerView(waiting, { now });
  assert.equal(view.looked, "Not looked yet. mDNS: The explorer hasn't looked yet: it asks once an hour \u00b7 SSDP: python3 isn't installed on the server. It asks once an hour.");
  assert.equal(view.lookState, "failed");
  assert.match(view.empty, /asks once an hour/);
  assert.match(lookedWords({ ...fixture, looks: { ...fixture.looks, mdns: { ...fixture.looks.mdns, cut: true } } }, now), /more than the hub keeps/);
});

test("odd devices are dropped and counted, an odd page is refused whole", () => {
  const one = fixture.devices[0];
  const odd = { ...fixture, devices: [...fixture.devices, { ...one, name: "a\u0000b" }, { ...one, ip: "999.1.1.1" }, { ...one, uses: ["toaster"] }, { ...one, uses: [] }, { ...one, services: [] }, { ...one, services: [{ ...one.services[0], type: "googlecast" }] }, { ...one, services: [{ ...one.services[0], from: "bluetooth" }] }, { ...one, deviceId: "x" }, { ...one, kind: "toaster" }, { ...one, note: "" }] };
  const read = readExplorerPage(odd);
  assert.deepEqual([read?.page.devices.length, read?.dropped], [6, 10]);
  assert.match(explorerView(fixture, { now, dropped: 10 }).dropped, /10 devices left out/);
  for (const bad of [null, [], { ...fixture, kind: "devices" }, { ...fixture, guest: "no" }, { ...fixture, looks: { ...fixture.looks, mdns: { ...fixture.looks.mdns, state: "great" } } }, { ...fixture, counts: { ...fixture.counts, devices: -1 } }, { ...fixture, devices: Array(41).fill(one) }, { ...fixture, lastLooked: "yesterday" }, { ...fixture, more: 1.5 }]) assert.equal(readExplorerPage(bad), null, JSON.stringify(bad).slice(0, 60));
});

test("at most 12 tiles and 2 services each; the rest are counted", () => {
  const many = { ...fixture, more: 2, devices: Array.from({ length: 20 }, () => ({ ...fixture.devices[0], services: Array(5).fill(fixture.devices[0].services[0]) })) };
  const view = explorerView(many, { now });
  assert.equal(view.tiles.length, heardTilesShown);
  assert.equal(view.more, "and 10 more in the hub app");
  assert.deepEqual([view.tiles[0].lines.length, view.tiles[0].more], [2, "and 3 more"]);
});

test("a service line gives its short name and its model, server line or own name", () => {
  assert.equal(serviceLine({ from: "mdns", type: "_ipp._tcp", what: "Printer (IPP)", use: "printer", name: "Office", detail: "" }), "Printer (IPP) \u00b7 Office");
  assert.equal(serviceLine({ from: "ssdp", type: "", what: "Answered the search", use: "other", name: "", detail: "" }), "Answered the search");
});

test("the explorer page has details on the wall and is around the house on the board", () => {
  assert.ok(detailPages.includes("explorer"));
  assert.ok(pageGroups.find((group) => group.name === "Around the house")?.ids.includes("explorer"));
});

test("the page is wired into the wall: its own stage word, ex- classes only, nothing that moves on its own, no markup from the hub", () => {
  const folder = new URL(".", import.meta.url).pathname;
  const js = readFileSync(`${folder}/wall.js`, "utf8");
  const css = readFileSync(`${folder}/wall.css`, "utf8");
  const html = readFileSync(`${folder}/wall.html`, "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"ex-shown"/);
  assert.match(js, /stage\.classList\.toggle\("ex-shown", shown\)/);
  const section = html.slice(html.indexOf('<section id="explorer-page"'), html.indexOf('<section id="devices-page"'));
  assert.ok(section.includes('id="ex-tiles"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^ex-/, one);
  const shown = js.slice(js.indexOf("function showExplorer"), js.indexOf("function showDevices"));
  const classes = [...shown.matchAll(/(?:made\("[a-z]+", |line\()[`"]([^`"$]*)/g)].flatMap((one) => one[1].split(" ").filter((word) => word !== ""));
  assert.ok(classes.length > 6);
  for (const one of classes) assert.match(one, /^ex-/, one);
  assert.doesNotMatch(shown, /innerHTML|srcdoc|https?:/);
  const before = css.slice(0, css.indexOf(".ex-page {"));
  assert.doesNotMatch(before, /\.ex-|ex-shown/, "nothing else in wall.css uses the ex- prefix");
  assert.equal((css.match(/\.ex-shown\b/g) ?? []).length, (css.match(/\.stage\.ex-shown\b/g) ?? []).length, "the stage word is used only on the stage");
  assert.doesNotMatch(css.slice(css.indexOf(".ex-page {")), /animation:\s*ex-|infinite/, "nothing on the page moves on its own");
});
