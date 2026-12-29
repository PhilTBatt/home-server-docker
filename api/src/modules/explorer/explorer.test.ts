import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Devices, DevicesPage } from "../devices/devices.js";
import { createExplorer, explorerPage, lookStale, notLookedYet, type ExplorerPage } from "./explorer.js";
import { scoutWhys } from "../devices/scout.js";

const now = Date.parse("2026-11-29T12:30:00.000Z");
const at = "2026-11-29T12:00:00.000Z";
const mdns = { at, ok: true, asked: 3, types: 2, packets: 4, dropped: 0, ignored: 0, cut: false, heard: [{ ip: "192.168.50.40", services: [{ type: "_googlecast._tcp", name: "Front Room TV", port: 8009, txt: { md: "Example TV", fn: "Front Room TV" } }] }, { ip: "192.168.50.41", services: [{ type: "_spotify-connect._tcp", name: "Kitchen", port: null, txt: {} }, { type: "_raop._tcp", name: "Kitchen", port: 7000, txt: { am: "Speaker1,1" } }] }, { ip: "192.168.50.60", services: [{ type: "_odd._tcp", name: "", port: 1, txt: {} }] }] };
const ssdp = { at, ok: true, asked: 1, packets: 3, dropped: 0, ignored: 0, cut: false, heard: [{ ip: "192.168.50.40", server: "Linux UPnP/1.0", types: ["urn:dial-multiscreen-org:service:dial:1"] }, { ip: "192.168.50.50", server: "Microsoft-Xbox UPnP/1.0", types: [] }] };
const read = { state: "ok" as const, at, parts: { neigh: {}, mdns, ssdp } };

const known = new Map([["192.168.50.40", { id: "aaaaaaaaaaa1", name: "Telly", named: true, kind: "tv" as const }], ["192.168.50.60", { id: "aaaaaaaaaaa2", name: "Unnamed device", named: false, kind: "other" as const }]]);

test("every device heard from is listed with its services, a use and a short name for each, Phil's own names first, useful ones first", () => {
  const page = explorerPage(read, known, false, now);
  assert.deepEqual(page.looks, { mdns: { state: "ok", why: null, at, asked: 3, heard: 3, cut: false }, ssdp: { state: "ok", why: null, at, asked: 1, heard: 2, cut: false } });
  assert.equal(page.lastLooked, at);
  assert.deepEqual(page.counts, { devices: 4, services: 6, couldUse: 3 });
  assert.deepEqual(page.devices.map((device) => [device.name, device.named, device.ip, device.uses, device.deviceId]), [
    ["Telly", true, "192.168.50.40", ["cast", "tv"], "aaaaaaaaaaa1"],
    ["Kitchen", false, "192.168.50.41", ["speaker", "spotify"], null],
    ["Unnamed device", false, "192.168.50.50", ["xbox"], null],
    ["Unnamed device", false, "192.168.50.60", ["other"], "aaaaaaaaaaa2"],
  ]);
  assert.deepEqual(page.devices[0].services, [
    { from: "mdns", type: "_googlecast._tcp", what: "Google Cast", use: "cast", name: "Front Room TV", detail: "Example TV" },
    { from: "ssdp", type: "urn:dial-multiscreen-org:service:dial:1", what: "DIAL app launcher", use: "tv", name: "", detail: "Linux UPnP/1.0" },
  ]);
  assert.equal(page.devices[1].services[1].detail, "Speaker1,1");
  assert.deepEqual(page.devices.map((device) => device.note), ["Could cast to it: Google Cast or AirPlay. Could open apps on it: a TV launcher", "Could play music on it. Could play Spotify on it, with Spotify Connect", "The Xbox: could show when it's on", "Heard from; no use known yet"]);
  assert.equal(page.more, 0);
});

test("in guest mode no address is sent, and names and uses stay", () => {
  const page = explorerPage(read, known, true, now);
  assert.equal(page.guest, true);
  assert.doesNotMatch(JSON.stringify(page), /192\.168/);
  assert.deepEqual(page.devices.map((device) => device.name), ["Telly", "Kitchen", "Unnamed device", "Unnamed device"]);
});

test("in guest mode MAC-like, 12-hex and IPv4-like text is taken out of every name, detail and short name, and a service whose type holds one is left out", () => {
  const leaky = {
    ...mdns,
    heard: [
      { ip: "192.168.50.70", services: [{ type: "_googlecast._tcp", name: "Chromecast-AABBCC001122", port: 8009, txt: { md: "TV aa:bb:cc:00:11:22", fn: "Den (192.168.50.70)" } }] },
      { ip: "192.168.50.71", services: [{ type: "_http._tcp", name: "printer-10-0-0-71", port: 80, txt: { ty: "Model aa-bb-cc-00-11-33 x" } }, { type: "_a1b2c3d4e5f6._tcp", name: "Odd", port: 1, txt: {} }] },
      { ip: "192.168.50.72", services: [{ type: "_aabbccddeeff._tcp", name: "", port: 1, txt: {} }] },
    ],
  };
  const leakySsdp = { ...ssdp, heard: [{ ip: "192.168.50.73", server: "Box/1.0 192.168.50.73 aabb.ccdd.eeff", types: ["urn:example-com:device:Thing001122334455:1", "roku:ecp"] }] };
  const named = new Map([["192.168.50.71", { id: "aaaaaaaaaaa3", name: "192-168-50-71", named: false, kind: "other" as const }]]);
  const page = explorerPage({ state: "ok", at, parts: { neigh: {}, mdns: leaky, ssdp: leakySsdp } }, named, true, now);
  const text = JSON.stringify(page.devices.map((device) => [device.name, device.note, device.services]));
  assert.doesNotMatch(text, /[0-9a-f]{2}([:-][0-9a-f]{2}){5}/i);
  assert.doesNotMatch(text, /[0-9a-f]{12}/i);
  assert.doesNotMatch(text, /\d{1,3}([._-]\d{1,3}){3}/);
  assert.doesNotMatch(text, /[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}/i);
  assert.deepEqual(page.devices.map((device) => [device.name, device.services.map((service) => [service.type, service.name, service.detail, service.what])]), [
    ["Unnamed device", [["roku:ecp", "", "Box/1.0", "Roku"]]],
    ["Den", [["_googlecast._tcp", "Chromecast", "TV", "Google Cast"]]],
    ["Unnamed device", [["_http._tcp", "printer", "Model x", "A web page"]]],
  ]);
  assert.equal(page.more, 1, "a device left with nothing to show is counted, not listed");
  assert.deepEqual(page.devices[2].uses, ["other"], "uses come from the services left");
  const open = explorerPage({ state: "ok", at, parts: { neigh: {}, mdns: leaky, ssdp: leakySsdp } }, named, false, now);
  assert.equal(open.devices.find((device) => device.ip === "192.168.50.70")?.services[0].name, "Chromecast-AABBCC001122", "outside guest mode nothing is taken out");
});

test("before the explorer has looked each look says so; a failed look says why; an old look is stale and its devices are left out", () => {
  const waiting = explorerPage({ state: "ok", at, parts: { neigh: {} } }, known, false, now);
  assert.deepEqual([waiting.looks.mdns.state, waiting.looks.mdns.why, waiting.devices, waiting.lastLooked], ["waiting", notLookedYet, [], null]);
  const failed = explorerPage({ state: "ok", at, parts: { mdns: { at, ok: false, why: "no-multicast" }, ssdp: { odd: true } } }, known, false, now);
  assert.deepEqual([failed.looks.mdns.state, failed.looks.mdns.why, failed.looks.ssdp.state], ["failed", "The server couldn't send to the home network", "failed"]);
  const old = explorerPage(read, known, false, Date.parse(at) + 3 * 3_600_000 + 1);
  assert.deepEqual([old.looks.mdns.state, old.looks.mdns.why, old.devices.length], ["stale", lookStale, 0]);
  const broken = explorerPage({ state: "failed", why: "The scout's file isn't JSON" }, known, false, now);
  assert.deepEqual([broken.looks.mdns.why, broken.looks.ssdp.state, broken.devices], ["The scout's file isn't JSON", "failed", []]);
  const never = explorerPage({ state: "failed", why: scoutWhys.notYet }, known, false, now);
  assert.deepEqual([never.looks.mdns.state, never.looks.ssdp.state, never.looks.mdns.why], ["waiting", "waiting", scoutWhys.notYet], "a scout that hasn't run yet hasn't failed");
});

test("at most 40 devices are listed and the rest counted", () => {
  const many = { ...mdns, heard: Array.from({ length: 50 }, (_, i) => ({ ip: `192.168.50.${100 + i}`, services: mdns.heard[0].services })) };
  const page = explorerPage({ state: "ok", at, parts: { mdns: many } }, new Map(), false, now);
  assert.deepEqual([page.devices.length, page.more, page.counts.devices], [40, 10, 50]);
});

test("createExplorer reads the scout's file and asks the devices for their names, never in guest form, and only when the explorer has heard something", async () => {
  const dir = await mkdtemp(join(tmpdir(), "explorer-"));
  const path = join(dir, "scout.json");
  await writeFile(path, JSON.stringify({ scout: 1, at, parts: read.parts }));
  const asked: boolean[] = [];
  const tracked = { kind: "devices", guest: false, devices: [{ id: "aaaaaaaaaaa1", name: "Telly", named: true, kind: "tv", ip: "192.168.50.40" }] } as unknown as DevicesPage;
  const devices: Pick<Devices, "page"> = { page: async (guest) => (asked.push(guest), tracked) };
  const explorer = createExplorer({ scoutPath: path, now: () => now, devices });
  const page: ExplorerPage = await explorer.page(true);
  assert.equal(page.devices[0].name, "Telly");
  assert.doesNotMatch(JSON.stringify(page), /192\.168/);
  assert.deepEqual(asked, [false]);
  await writeFile(path, JSON.stringify({ scout: 1, at, parts: { neigh: {} } }));
  await explorer.page(false);
  assert.deepEqual(asked, [false], "nothing heard, nothing asked");
  const missing = await createExplorer({ scoutPath: join(dir, "none.json"), now: () => now }).page(false);
  assert.match(missing.looks.mdns.why ?? "", /hasn't run yet/);
});

test("what was heard at an address goes to the device last seen there, never to one that had it before, whatever order they come in", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "explorer-")), "scout.json");
  await writeFile(path, JSON.stringify({ scout: 1, at, parts: read.parts }));
  const gone = { id: "aaaaaaaaaaa1", name: "Old laptop", named: true, kind: "computer", ip: "192.168.50.40", online: false, lastSeen: "2026-11-20T09:00:00.000Z" };
  const here = { id: "aaaaaaaaaaa2", name: "Unnamed device", named: false, kind: "other", ip: "192.168.50.40", online: false, lastSeen: "2026-11-29T12:05:00.000Z" };
  for (const listed of [[gone, here], [here, gone]]) {
    const devices: Pick<Devices, "page"> = { page: async () => ({ kind: "devices", guest: false, devices: listed }) as unknown as DevicesPage };
    const page = await createExplorer({ scoutPath: path, now: () => now, devices }).page(false);
    const found = page.devices.find((device) => device.ip === "192.168.50.40");
    assert.deepEqual([found?.deviceId, found?.name, found?.named, found?.kind], ["aaaaaaaaaaa2", "Front Room TV", false, "other"]);
  }
});

test("a scout file that isn't JSON, isn't the scout's, or is ahead of the clock is a failed look, never a guess", async () => {
  const dir = await mkdtemp(join(tmpdir(), "explorer-"));
  const path = join(dir, "scout.json");
  const whys: (string | null)[] = [];
  for (const text of ["{", JSON.stringify({ scout: 2, at, parts: {} }), JSON.stringify({ scout: 1, at: "2026-11-29T13:00:00.000Z", parts: { mdns } })]) {
    await writeFile(path, text);
    const page = await createExplorer({ scoutPath: path, now: () => now }).page(false);
    assert.deepEqual([page.looks.ssdp.state, page.devices], ["failed", []]);
    whys.push(page.looks.mdns.why);
  }
  assert.deepEqual(whys, ["The scout's file isn't JSON", "The scout's file wasn't what the hub expected", "The scout's file's time is ahead of the hub's clock"]);
});

test("in guest mode IPv6 text is taken out of names and details too, and a service whose type holds one is left out", () => {
  const leaky = { ...mdns, heard: [{ ip: "192.168.50.74", services: [{ type: "_http._tcp", name: "nas-fd00::74", port: 80, txt: { md: "Store [fe80::1a2b:3c4d]:5000", fn: "Loft 2001:db8::74" } }, { type: "_fd00::1._tcp", name: "Odd", port: 1, txt: {} }] }] };
  const page = explorerPage({ state: "ok", at, parts: { neigh: {}, mdns: leaky, ssdp: { ...ssdp, heard: [] } } }, new Map(), true, now);
  const text = JSON.stringify(page.devices);
  assert.doesNotMatch(text, /[0-9a-f]{0,4}::[0-9a-f]{0,4}/i);
  assert.deepEqual(page.devices.map((device) => [device.name, device.services.map((service) => [service.type, service.name, service.detail])]), [["Loft", [["_http._tcp", "nas", "Store"]]]]);
});
