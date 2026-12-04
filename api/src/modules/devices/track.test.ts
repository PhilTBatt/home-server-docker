import assert from "node:assert/strict";
import { test } from "node:test";
import { mostNewPerLook, mostTracked } from "./settings.js";
import { dayBefore, emptyState, holdsAddress, hoursText, mergeSeen, readNames, readState, tidyDeviceName, withoutAddresses, type TrackState } from "./track.js";

function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(12, "0");
}

const phone = { ip: "192.168.50.31", mac: "aa:bb:cc:00:11:22", state: "reachable" as const };
const box = { ip: "192.168.50.40", mac: "aa:bb:cc:00:11:33", state: "reachable" as const };

test("the first look learns every device without counting any as new, so switching it on never buzzes the phone for the whole house", () => {
  const { state, added } = mergeSeen(emptyState, [phone, box], "2026-11-29T12:00:00.000Z", ids());
  assert.equal(added, 0);
  assert.equal(state.looked, true);
  assert.equal(state.scoutAt, "2026-11-29T12:00:00.000Z");
  assert.deepEqual(state.devices.map((device) => [device.id, device.mac, device.firstSeen, device.lastSeen]), [
    ["000000000001", phone.mac, "2026-11-29T12:00:00.000Z", "2026-11-29T12:00:00.000Z"],
    ["000000000002", box.mac, "2026-11-29T12:00:00.000Z", "2026-11-29T12:00:00.000Z"],
  ]);
});

test("after the first look a MAC never seen before counts as new; known ones keep their first sight and id and move their last", () => {
  const make = ids();
  const first = mergeSeen(emptyState, [phone], "2026-11-29T12:00:00.000Z", make).state;
  const { state, added } = mergeSeen(first, [{ ...phone, ip: "192.168.50.77" }, box], "2026-11-29T12:05:00.000Z", make);
  assert.equal(added, 1);
  const known = state.devices.find((device) => device.mac === phone.mac);
  assert.deepEqual([known?.id, known?.firstSeen, known?.lastSeen, known?.ip], ["000000000001", "2026-11-29T12:00:00.000Z", "2026-11-29T12:05:00.000Z", "192.168.50.77"]);
});

test("a device not seen keeps its last sight, and the newest are listed first", () => {
  const make = ids();
  const first = mergeSeen(emptyState, [phone, box], "2026-11-29T12:00:00.000Z", make).state;
  const { state } = mergeSeen(first, [box], "2026-11-29T13:00:00.000Z", make);
  assert.deepEqual(state.devices.map((device) => [device.mac, device.lastSeen]), [[box.mac, "2026-11-29T13:00:00.000Z"], [phone.mac, "2026-11-29T12:00:00.000Z"]]);
});

test("the timeline marks each London hour a device was seen, and keeps 14 days", () => {
  const make = ids();
  let state: TrackState = emptyState;
  state = mergeSeen(state, [phone], "2026-07-01T07:10:00.000Z", make).state;
  state = mergeSeen(state, [phone], "2026-07-01T07:40:00.000Z", make).state;
  state = mergeSeen(state, [phone], "2026-07-01T23:30:00.000Z", make).state;
  assert.deepEqual(Object.keys(state.devices[0].days), ["2026-07-01", "2026-07-02"]);
  assert.equal(hoursText(state.devices[0].days["2026-07-01"]), "000000001000000000000000");
  assert.equal(hoursText(state.devices[0].days["2026-07-02"]), "100000000000000000000000");
  state = mergeSeen(state, [phone], "2026-07-15T12:00:00.000Z", make).state;
  assert.deepEqual(Object.keys(state.devices[0].days), ["2026-07-02", "2026-07-15"]);
  state = mergeSeen(state, [phone], "2026-07-16T12:00:00.000Z", make).state;
  assert.deepEqual(Object.keys(state.devices[0].days), ["2026-07-15", "2026-07-16"]);
});

test("at most 300 devices are kept, the ones seen longest ago dropped first", () => {
  const make = ids();
  const many = Array.from({ length: mostTracked + 10 }, (_, i) => ({ ip: `10.0.${Math.floor(i / 250)}.${(i % 250) + 1}`, mac: `aa:bb:cc:00:${(i >> 8).toString(16).padStart(2, "0")}:${(i & 255).toString(16).padStart(2, "0")}`, state: "reachable" as const }));
  const first = mergeSeen(emptyState, many.slice(10), "2026-11-29T11:00:00.000Z", make).state;
  const { state } = mergeSeen(first, many.slice(0, 10), "2026-11-29T12:00:00.000Z", make);
  assert.equal(state.devices.length, mostTracked);
  assert.equal(state.devices.filter((device) => device.lastSeen === "2026-11-29T12:00:00.000Z").length, 10, "the newest are kept");
});

test("an id already used is never given again", () => {
  const given = ["000000000001", "000000000001", "000000000002"];
  const { state } = mergeSeen(emptyState, [phone, box], "2026-11-29T12:00:00.000Z", () => given.shift() ?? "fffffffffff0");
  assert.deepEqual(state.devices.map((device) => device.id), ["000000000001", "000000000002"]);
});

test("the saved state reads back as it was, and anything odd in it is refused whole", () => {
  const { state } = mergeSeen(emptyState, [phone, box], "2026-11-29T12:00:00.000Z", ids());
  assert.deepEqual(readState(JSON.stringify(state)), state);
  assert.deepEqual(readState(JSON.stringify(emptyState)), emptyState);
  const device = state.devices[0];
  for (const bad of [
    "",
    "[]",
    JSON.stringify({ ...state, looked: "yes" }),
    JSON.stringify({ ...state, scoutAt: "now" }),
    JSON.stringify({ ...state, devices: [{ ...device, id: "x" }] }),
    JSON.stringify({ ...state, devices: [{ ...device, mac: "aa" }] }),
    JSON.stringify({ ...state, devices: [{ ...device, ip: "8.8.8.8" }] }),
    JSON.stringify({ ...state, devices: [{ ...device, days: { "2026-11-29": 2 ** 24 } }] }),
    JSON.stringify({ ...state, devices: [{ ...device, days: { today: 1 } }] }),
  ]) assert.equal(readState(bad), null, bad);
});

test("names are Phil's own words, tidied and cut to 32 characters, with a kind from the list", () => {
  assert.equal(tidyDeviceName("  The\u0000 Xbox\u200b  "), "The Xbox");
  assert.equal(tidyDeviceName("x".repeat(40)).length, 32);
  assert.deepEqual(readNames(JSON.stringify({ "000000000001": { name: "Xbox", kind: "console" } })), { "000000000001": { name: "Xbox", kind: "console" } });
  for (const bad of ["[]", "{", JSON.stringify({ x: { name: "a", kind: "tv" } }), JSON.stringify({ "000000000001": { name: "", kind: "tv" } }), JSON.stringify({ "000000000001": { name: "a", kind: "toaster" } }), JSON.stringify({ "000000000001": { name: " a", kind: "tv" } })]) assert.equal(readNames(bad), null, bad);
});

test("days count back across months and years", () => {
  assert.equal(dayBefore("2026-03-01", 1), "2026-02-28");
  assert.equal(dayBefore("2026-01-03", 13), "2025-12-21");
});

test("the address stripper sees through width, marks, other scripts' digits, odd separators, Cyrillic look-alikes and a trailing hex run", () => {
  const dodges: [string, string, string][] = [
    ["full-width letters and digits", "\uff23\uff41\uff4d\uff0d\uff21\uff21\uff22\uff22\uff23\uff23\uff10\uff10\uff11\uff11\uff12\uff12", "Cam"],
    ["full-width colons", "cam \uff41\uff41\uff1a\uff42\uff42\uff1a\uff43\uff43\uff1a\uff44\uff44\uff1a\uff45\uff45\uff1a\uff46\uff46", "cam"],
    ["combining marks inside a MAC", "cam-a\u0301a:b\u0308b:cc:dd:ee:ff", "cam"],
    ["combining marks inside an IPv4", "printer 1\u03009\u03002.168.50.41", "printer"],
    ["Arabic-Indic digits", "printer-\u0661\u0669\u0662.\u0661\u0666\u0668.\u0665\u0660.\u0664\u0661", "printer"],
    ["Devanagari digits", "tv \u0967\u0966-\u0966-\u0966-\u096d\u0967", "tv"],
    ["spaces between MAC parts", "esp aa bb cc dd ee ff", "esp"],
    ["no-break spaces between IPv4 parts", "nas 10\u00a00\u00a00\u00a071", "nas"],
    ["dots between MAC parts", "esp aa.bb.cc.dd.ee.ff", "esp"],
    ["underscores between MAC parts", "esp_aa_bb_cc_dd_ee_ff", "esp"],
    ["slashes between IPv4 parts", "nas 10/0/0/71", "nas"],
    ["middle dots between MAC parts", "esp aa\u00b7bb\u00b7cc\u00b7dd\u00b7ee\u00b7ff", "esp"],
    ["three-character separators", "esp aa : bb : cc : dd : ee : ff", "esp"],
    ["Cisco-dotted with spaces", "sw aabb . ccdd . eeff", "sw"],
    ["zero-width characters inside a run", "cam aabb\u200bcc\u200d001122", "cam"],
    ["Cyrillic a, c and e in a 12-hex run", "cam-\u0430\u0430bb\u0441c00112\u0435", "cam"],
    ["Cyrillic capitals in a MAC", "cam \u0410\u0410:\u0412\u0412:\u0421\u0421:00:11:\u0415\u0415", "cam"],
    ["mixed punctuation between IPv4 parts", "nas 10.0-0_71", "nas"],
    ["a version number just before an address", "Box/1.0 10.0.0.73", "Box/1.0"],
    ["a trailing 6-hex run", "Shelly-1A2B3C", "Shelly"],
    ["a trailing hex run straight after the name", "shellyplus1pm-a8032ab1", "shellyplus1pm"],
    ["a trailing full-width hex run", "ESP_\uff41\uff18\uff10\uff13\uff12\uff41", "ESP"],
  ];
  for (const [why, name, left] of dodges) {
    assert.equal(withoutAddresses(name), left, why);
    assert.equal(holdsAddress(name), true, why);
  }
  for (const kept of ["Den TV", "Living room facade", "\u041f\u0451\u0442\u0440's phone", "Café speaker", "Pixel 7", "Echo Dot 3rd gen", "TV 2"]) {
    assert.equal(withoutAddresses(kept), kept, kept);
    assert.equal(holdsAddress(kept), false, kept);
  }
});

test("the address stripper takes out IPv6 addresses too, whole or shortened, with a zone, a port or an IPv4 tail, and keeps times, versions and words joined by ::", () => {
  const stripped: [string, string, string][] = [
    ["a full address", "nas 2001:0db8:0000:0000:0000:ff00:0042:8329", "nas"],
    ["a shortened address", "printer 2001:db8::42", "printer"],
    ["a link-local address with a zone", "tv fe80::1a2b:3c4d:5e6f:7a8b%eth0 (living room)", "tv (living room)"],
    ["capitals", "TV FE80::1A2B:3C4D", "TV"],
    ["the loopback address", "agent ::1", "agent"],
    ["an address ending in ::", "router fd00:1234::", "router"],
    ["an IPv4 tail", "cam ::ffff:192.168.1.40", "cam"],
    ["brackets and a port", "Speaker [fd12:3456:789a::7]:8009", "Speaker"],
    ["full-width colons", "nas fd00：：12", "nas"],
    ["spaces between eight parts", "nas fd00 0 0 0 0 0 0 12", "nas"],
    ["Arabic-Indic digits", "tv fe٨٠::١", "tv"],
    ["in the middle", "Den 2001:db8::5 TV", "Den TV"],
    ["ratio colons", "nas fd00\u2236\u223612", "nas"],
    ["glued to a word", "Speakerfd00::1", "Speaker"],
  ];
  for (const [why, name, left] of stripped) {
    assert.equal(withoutAddresses(name), left, why);
    assert.equal(holdsAddress(name), true, why);
  }
  for (const kept of ["Alarm 07:30", "Box 12:30:45", "Lamp 1:2", "Bed :: Lamp", "Sonos v1.2.3", "Hall: TV", "Kitchen::Echo", "Bed::Lamp", "Cafe::Speaker", "A B C D E F A B"]) {
    assert.equal(withoutAddresses(kept), kept, kept);
    assert.equal(holdsAddress(kept), false, kept);
  }
});

function fakes(count: number, from = 0) {
  return Array.from({ length: count }, (_, n) => {
    const i = n + from;
    return { ip: `192.168.50.${(i % 250) + 2}`, mac: `02:00:00:00:${(i >> 8).toString(16).padStart(2, "0")}:${(i & 255).toString(16).padStart(2, "0")}`, state: "reachable" as const };
  });
}

test("a look adds at most 16 devices it hasn't seen before, in the order seen, and holds the rest back for later looks", () => {
  const make = ids();
  const first = mergeSeen(emptyState, [phone], "2026-11-29T12:00:00.000Z", make).state;
  const flood = fakes(40);
  const second = mergeSeen(first, [phone, ...flood], "2026-11-29T12:05:00.000Z", make);
  assert.equal(mostNewPerLook, 16);
  assert.deepEqual([second.added, second.heldBack, second.state.devices.length], [16, 24, 17]);
  assert.deepEqual(new Set(second.state.devices.map((device) => device.mac)), new Set([phone.mac, ...flood.slice(0, 16).map((entry) => entry.mac)]));
  const third = mergeSeen(second.state, [phone, ...flood], "2026-11-29T12:10:00.000Z", make);
  assert.deepEqual([third.added, third.heldBack, third.state.devices.length], [16, 8, 33]);
  assert.ok(third.state.devices.every((device) => device.lastSeen === "2026-11-29T12:10:00.000Z"), "devices already known are still updated when new ones are held back");
});

test("the first look learns every device whatever the count, since nothing is new then", () => {
  const { state, added, heldBack } = mergeSeen(emptyState, fakes(40), "2026-11-29T12:00:00.000Z", ids());
  assert.deepEqual([state.devices.length, added, heldBack], [40, 0, 0]);
});

test("named devices are kept first, so a flood of made-up devices can't push out one that's switched off, such as the console", () => {
  const make = ids();
  let state = mergeSeen(emptyState, [box, ...fakes(mostTracked - 1, 1000)], "2026-11-20T12:00:00.000Z", make).state;
  const xbox = state.devices.find((device) => device.mac === box.mac);
  assert.ok(xbox !== undefined);
  const named = new Set([xbox.id]);
  for (let look = 0; look < 30; look++) state = mergeSeen(state, fakes(mostNewPerLook, look * mostNewPerLook), `2026-11-29T12:${String(look).padStart(2, "0")}:00.000Z`, make, named).state;
  assert.equal(state.devices.length, mostTracked);
  assert.ok(state.devices.some((device) => device.id === xbox.id), "the named console is still there");
  let unnamed = mergeSeen(emptyState, [box, ...fakes(mostTracked - 1, 1000)], "2026-11-20T12:00:00.000Z", ids()).state;
  for (let look = 0; look < 30; look++) unnamed = mergeSeen(unnamed, fakes(mostNewPerLook, look * mostNewPerLook), `2026-11-29T12:${String(look).padStart(2, "0")}:00.000Z`, make).state;
  assert.ok(!unnamed.devices.some((device) => device.mac === box.mac), "without its name it would have gone");
});
