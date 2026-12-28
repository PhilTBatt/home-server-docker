import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { explorerUses, isExplorerPage, lookedWords, readExplorerPage, serviceLine, useWords } from "./wall-explorer.js";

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

test("a guest page keeps no address even if one was sent", () => {
  const read = readExplorerPage({ ...fixture, guest: true });
  assert.ok(read !== null);
  assert.doesNotMatch(JSON.stringify(read.page), /192\.168/);
});

test("a look that hasn't happened, failed or is stale says so in its own words", () => {
  const waiting = { ...fixture, lastLooked: null, devices: [], counts: { devices: 0, services: 0, couldUse: 0 }, looks: { mdns: { state: "waiting", why: "The explorer hasn't looked yet: it asks once an hour", at: null, asked: 0, heard: 0, cut: false }, ssdp: { state: "failed", why: "python3 isn't installed on the server", at: "2026-11-29T12:00:00.000Z", asked: 0, heard: 0, cut: false } } };
  assert.equal(lookedWords(fixture, now), "Looked 20 min ago. mDNS: 4 answered \u00b7 SSDP: 3 answered. It asks once an hour.");
  assert.equal(lookedWords(waiting, now), "Not looked yet. mDNS: The explorer hasn't looked yet: it asks once an hour \u00b7 SSDP: python3 isn't installed on the server. It asks once an hour.");
  assert.match(lookedWords({ ...fixture, looks: { ...fixture.looks, mdns: { ...fixture.looks.mdns, cut: true } } }, now), /more than the hub keeps/);
  const both = (/** @type {string} */ state, /** @type {string} */ why, /** @type {string | null} */ at) => ({ ...fixture, lastLooked: at, looks: { mdns: { ...waiting.looks.mdns, state, why, at }, ssdp: { ...waiting.looks.ssdp, state, why, at } } });
  assert.equal(lookedWords(both("waiting", "The scout hasn't run yet: see home-hub-scout@<user>.timer", null), now), "The scout hasn't run yet: see home-hub-scout@<user>.timer.", "one reason for both is said once");
  assert.equal(lookedWords(both("stale", "The explorer hasn't looked for a while: see home-hub-scout@<user>.timer", "2026-11-28T00:20:00.000Z"), now), "The explorer hasn't looked for a while: see home-hub-scout@<user>.timer. It last looked a day ago.");
});

test("odd devices are dropped and counted, an odd page is refused whole", () => {
  const one = fixture.devices[0];
  const odd = { ...fixture, devices: [...fixture.devices, { ...one, name: "a\u0000b" }, { ...one, ip: "999.1.1.1" }, { ...one, uses: ["toaster"] }, { ...one, uses: [] }, { ...one, services: [] }, { ...one, services: [{ ...one.services[0], type: "googlecast" }] }, { ...one, services: [{ ...one.services[0], from: "bluetooth" }] }, { ...one, deviceId: "x" }, { ...one, kind: "toaster" }, { ...one, note: "" }] };
  const read = readExplorerPage(odd);
  assert.deepEqual([read?.page.devices.length, read?.dropped], [6, 10]);
  for (const bad of [null, [], { ...fixture, kind: "devices" }, { ...fixture, guest: "no" }, { ...fixture, looks: { ...fixture.looks, mdns: { ...fixture.looks.mdns, state: "great" } } }, { ...fixture, counts: { ...fixture.counts, devices: -1 } }, { ...fixture, devices: Array(41).fill(one) }, { ...fixture, lastLooked: "yesterday" }, { ...fixture, more: 1.5 }]) assert.equal(readExplorerPage(bad), null, JSON.stringify(bad).slice(0, 60));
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
  assert.ok(section.includes('id="ex-sweep"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^ex-/, one);
  const shown = js.slice(js.indexOf("function showExplorer"), js.indexOf("function showHouse("));
  assert.match(shown, /drawer\.drawSweep\(byId\("ex-sweep"\), view\);/);
  assert.doesNotMatch(shown, /innerHTML|srcdoc|https?:/);
  const before = css.slice(0, css.indexOf(".ex-page {"));
  assert.doesNotMatch(before, /\.ex-|ex-shown/, "nothing else in wall.css uses the ex- prefix");
  assert.equal((css.match(/\.ex-shown\b/g) ?? []).length, (css.match(/\.stage\.ex-shown\b/g) ?? []).length, "the stage word is used only on the stage");
  assert.doesNotMatch(css.slice(css.indexOf(".ex-page {")), /animation:\s*ex-|infinite/, "nothing on the page moves on its own");
});
