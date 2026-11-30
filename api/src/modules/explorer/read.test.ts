import assert from "node:assert/strict";
import { test } from "node:test";
import { explorerWhys, mdnsUse, readMdns, readSsdp, ssdpUse, tidyText } from "./read.js";
import { useNotes, uses } from "./settings.js";

const at = "2026-11-29T12:00:00Z";
const mdns = { at, ok: true, asked: 3, types: 2, packets: 4, dropped: 1, ignored: 0, cut: false, heard: [{ ip: "192.168.50.40", services: [{ type: "_googlecast._tcp", name: "Front Room TV", port: 8009, txt: { md: "Example TV", fn: "Front Room TV" } }] }, { ip: "192.168.50.41", services: [{ type: "_spotify-connect._tcp", name: "Kitchen", port: null, txt: {} }] }] };
const ssdp = { at, ok: true, asked: 1, packets: 2, dropped: 0, ignored: 1, cut: false, heard: [{ ip: "192.168.50.40", server: "Linux UPnP/1.0", types: ["urn:dial-multiscreen-org:service:dial:1"] }] };

test("the scout's mdns part is read as it is, with the time made exact", () => {
  assert.deepEqual(readMdns(mdns), { ...mdns, at: "2026-11-29T12:00:00.000Z", left: 0 });
});

test("the scout's ssdp part is read as it is", () => {
  assert.deepEqual(readSsdp(ssdp), { ...ssdp, at: "2026-11-29T12:00:00.000Z", left: 0 });
});

test("a failed part gives the explorer's why in plain words, and an unknown why the plain failure", () => {
  assert.deepEqual(readMdns({ at, ok: false, why: "no-python" }), { at: "2026-11-29T12:00:00.000Z", ok: false, why: "python3 isn't installed on the server", asked: 0, packets: 0, dropped: 0, ignored: 0, cut: false, types: 0, heard: [], left: 0 });
  assert.equal((readSsdp({ at, ok: false, why: "no-home-network" }) as { why: string }).why, "The server couldn't find its home network");
  assert.equal((readSsdp({ at, ok: false, why: "<script>" }) as { why: string }).why, "The scout's look failed");
  for (const why of Object.values(explorerWhys)) assert.ok(why.length <= 80);
});

test("a device with a public, odd or repeated address, or no good service, is left out and counted", () => {
  const read = readMdns({ ...mdns, heard: [...mdns.heard, { ip: "8.8.8.8", services: mdns.heard[0].services }, { ip: "192.168.50.40", services: mdns.heard[0].services }, { ip: "192.168.50.42", services: [{ type: "googlecast", name: "x", port: 1, txt: {} }] }, { ip: "192.168.50.43", services: [{ ...mdns.heard[0].services[0], port: 70000 }] }, { ip: "192.168.50.44" }, "x"] });
  assert.deepEqual([read?.heard.length, read?.left], [2, 6]);
  const ss = readSsdp({ ...ssdp, heard: [...ssdp.heard, { ip: "300.1.1.1", types: [] }, { ip: "192.168.50.45", server: 3, types: [] }] });
  assert.deepEqual([ss?.heard.length, ss?.left], [1, 2]);
});

test("only the kept TXT keys survive, tidied and cut to 64 characters, and odd types are dropped", () => {
  const read = readMdns({ ...mdns, heard: [{ ip: "192.168.50.40", services: [{ type: "_IPP._tcp", name: "Prin\u202eter\u0007", port: 631, txt: { ty: "Example Printer " + "x".repeat(80), id: "secret", rp: "ipp/print" } }] }] });
  assert.deepEqual(read?.heard[0].services[0], { type: "_ipp._tcp", name: "Printer", port: 631, txt: { ty: ("Example Printer " + "x".repeat(80)).slice(0, 64) } });
  const long = readMdns({ ...mdns, heard: [{ ip: "192.168.50.40", services: [{ type: "_androidtvremote2._tcp", name: "", port: 6466, txt: {} }, { type: `_${"x".repeat(31)}._tcp`, name: "", port: 1, txt: {} }] }] });
  assert.deepEqual(long?.heard[0].services.map((service) => service.type), ["_androidtvremote2._tcp"], "a type over RFC 6763's 15 characters is kept, since real devices send them, up to 30");
  const ss = readSsdp({ ...ssdp, heard: [{ ip: "192.168.50.40", server: "", types: ["urn:ok:device:x:1", "uuid:1234", "bad type", 5, "urn:ok:device:x:1"] }] });
  assert.deepEqual(ss?.heard[0].types, ["urn:ok:device:x:1"]);
});

test("a part with the wrong shape is refused whole", () => {
  for (const bad of [null, [], { ...mdns, at: "today" }, { ...mdns, ok: "yes" }, { ...mdns, asked: -1 }, { ...mdns, heard: {} }, { ...mdns, cut: 1 }, { ...mdns, types: 1.5 }]) assert.equal(readMdns(bad), null, JSON.stringify(bad).slice(0, 60));
  for (const bad of [{ ...ssdp, packets: "2" }, { ...ssdp, heard: null }]) assert.equal(readSsdp(bad), null);
});

test("at most 64 devices and 24 services each are read", () => {
  const many = Array.from({ length: 70 }, (_, i) => ({ ip: `192.168.50.${100 + i}`, services: Array.from({ length: 30 }, () => mdns.heard[0].services[0]) }));
  const read = readMdns({ ...mdns, heard: many });
  assert.deepEqual([read?.heard.length, read?.left, read?.heard[0].services.length], [64, 6, 24]);
});

test("each service type has a use and a short name, the Xbox is found by name, and anything else is other", () => {
  assert.deepEqual(mdnsUse("_googlecast._tcp"), { use: "cast", what: "Google Cast" });
  assert.deepEqual(mdnsUse("_spotify-connect._tcp"), { use: "spotify", what: "Spotify Connect" });
  assert.deepEqual(mdnsUse("_ipps._tcp").use, "printer");
  assert.deepEqual(mdnsUse("_raop._tcp").use, "speaker");
  assert.deepEqual(mdnsUse("_androidtvremote2._tcp").use, "tv");
  assert.deepEqual(mdnsUse("_xboxlive._tcp").use, "xbox");
  assert.deepEqual(mdnsUse("_odd._tcp"), { use: "other", what: "_odd._tcp" });
  assert.deepEqual(ssdpUse("urn:dial-multiscreen-org:service:dial:1"), { use: "tv", what: "DIAL app launcher" });
  assert.deepEqual(ssdpUse("urn:schemas-upnp-org:device:MediaRenderer:1"), { use: "media", what: "Media player (UPnP)" });
  assert.deepEqual(ssdpUse("urn:schemas-upnp-org:device:ZonePlayer:1").use, "speaker");
  assert.deepEqual(ssdpUse("urn:schemas-upnp-org:device:Basic:1", "Microsoft-Xbox/10.0"), { use: "xbox", what: "Xbox" });
  assert.deepEqual(ssdpUse("urn:example-com:device:Thing:2"), { use: "other", what: "Thing" });
  assert.deepEqual(ssdpUse("roku:ecp").use, "tv");
  for (const use of uses) assert.ok(useNotes[use].length > 0 && useNotes[use].length <= 60, use);
});

test("tidy text takes out control and direction characters and cuts by code points", () => {
  assert.equal(tidyText(" a\u0000b\u202ec "), "abc");
  for (const hidden of ["\u0085", "\u00ad", "\u061c", "\u200b", "\u2029", "\u2066", "\u2069", "\ufeff", "\ufff9", "\u{e0041}", "\u{1d173}"]) assert.equal(tidyText(`A${hidden}B`), "AB", JSON.stringify(hidden));
  assert.equal(tidyText("Caf\u00e9 \u2014 TV \u{1F4FA}"), "Caf\u00e9 \u2014 TV \u{1F4FA}");
  assert.equal(tidyText(5), "");
  assert.equal([...tidyText("\u{1F600}".repeat(70))].length, 64);
});
