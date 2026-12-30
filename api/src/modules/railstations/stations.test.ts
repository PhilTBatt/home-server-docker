import assert from "node:assert/strict";
import type { RttSettings } from "../rtt/settings.js";
import { mkdtemp, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { decodeXml, download, element, mostBlockChars, naptanUrl, readStations, readStopPoint, stationName, stopPointsOf } from "./naptan.js";
import { readBox, readRailStations } from "./settings.js";
import { standInPlaceList, standInPlaces, standInRadarCodes } from "./stand-in.js";
import { createRailStations, isStationsFile, stationsFile, stationsFolder } from "./stations.js";
import { standInStations } from "../rtt/stand-in.js";

const box = { west: -3, south: 52, east: -2.5, north: 52.3 };

function stopPoint(code: string, name: string, lon: number, lat: number, extra: { status?: string; type?: string } = {}): string {
  return `<StopPoint CreationDateTime="2025-01-01T00:00:00" Modification="revise" RevisionNumber="1" Status="${extra.status ?? "active"}"><AtcoCode>9100${code}X</AtcoCode><Descriptor><CommonName>${name} Rail Station</CommonName></Descriptor><Place><NptgLocalityRef>E0000000</NptgLocalityRef><Location><Translation><GridType>UKOS</GridType><Easting>1</Easting><Northing>2</Northing><Longitude>${lon}</Longitude><Latitude>${lat}</Latitude></Translation></Location></Place><StopClassification><StopType>${extra.type ?? "RLY"}</StopType><OffStreet><Rail><AnnotatedRailRef><TiplocRef>${code}TIP</TiplocRef><CrsRef>${code}</CrsRef><StationName>${name} Rail Station</StationName><Location><Translation><Easting>1</Easting><Northing>2</Northing></Translation></Location></AnnotatedRailRef></Rail></OffStreet></StopClassification><StopAreas><StopAreaRef>910G${code}</StopAreaRef></StopAreas></StopPoint>`;
}

const xml = `<?xml version="1.0" encoding="utf-8"?><NaPTAN xmlns="http://www.naptan.org.uk/" FileName="NaPTAN910.xml" SchemaVersion="2.1"><StopPoints>${[
  stopPoint("TQA", "Testford &amp; Sampleton", -2.8, 52.1),
  stopPoint("TQB", "Example Parkway", -2.7, 52.2),
  stopPoint("TQC", "Faraway Halt", -1.0, 54.0),
  stopPoint("TQD", "Closed Road", -2.75, 52.15, { status: "inactive" }),
  stopPoint("TQE", "Bus Stop Lane", -2.75, 52.15, { type: "BCT" }),
  stopPoint("TQA", "Testford Second", -2.81, 52.11),
].join("\n")}</StopPoints><StopAreas><StopArea><StopAreaCode>910GTQA</StopAreaCode></StopArea></StopAreas></NaPTAN>`;

async function* chunked(text: string, size: number): AsyncGenerator<string> {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}

test("the station places are there with the real train explorer and RAIL_RADAR_BOX, plainly off without either, and the box is four plain decimals inside Great Britain, not too big or too small", () => {
  const real: RttSettings = { standIn: false, token: "made-up-token-0123456789", tokenKind: "access" };
  const env = { RAIL_RADAR_BOX: "-3.00,52.00,-2.50,52.30" };
  assert.deepEqual(readRailStations({}, real), { settings: null, box: null, unread: [] });
  assert.deepEqual(readRailStations(env, real), { settings: { box }, box, unread: [] });
  assert.deepEqual(readRailStations(env, null), { settings: null, box, unread: [] }, "a box on its own downloads nothing");
  assert.deepEqual(readRailStations(env, { ...real, standIn: true, token: "" }).settings, null, "nor does the stand-in, which has made-up places");
  for (const left of ["on", "off", "yes"]) assert.deepEqual([readRailStations({ RAIL_STATIONS: left }, real), readRailStations({ ...env, RAIL_STATIONS: left }, real)], [readRailStations({}, real), readRailStations(env, real)], `a leftover line does nothing: ${left}`);
  assert.deepEqual(readRailStations({ RAIL_RADAR_BOX: "planted" }, real), { settings: null, box: null, unread: ["RAIL_RADAR_BOX"] });
  assert.deepEqual(readBox(" -3, 52 ,-2.5,52.3"), box);
  for (const bad of ["-3,52,-2.5", "-3,52,-2.5,52.3,1", "-2.5,52,-3,52.3", "-3,52.3,-2.5,52", "-3,52,-0.9,52.3", "-3,52,-2.5,53.6", "-3,52,-2.99,52.3", "-20,52,-19.5,52.3", "-3,62,-2.5,62.2", "a,52,-2.5,52.3", "-3,52,-2.5,52.3e0", "1e1,52,-2.5,52.3"]) assert.equal(readBox(bad), null, bad);
});

test("a station name built to stall the tidy is tidied in a moment, and odd names read as they did before", () => {
  const read: [string, string | null][] = [
    ["Testford   Rail   Station", "Testford"],
    ["Testford Train Station", "Testford"],
    ["Testford RAILWAY station", "Testford"],
    ["Testford\n Rail\t Station", "Testford"],
    ["Testford Rail Station Rail Station", "Testford Rail Station"],
    ["Testford Rail Stations", "Testford Rail Stations"],
    ["TestfordRail Station", "TestfordRail Station"],
    ["Testford Bus Station", "Testford Bus Station"],
    ["Café Road  Railway Station", "Café Road"],
    ["Rail Station", "Rail Station"],
    [" Rail Station", null],
    ["", null],
  ];
  for (const [name, plain] of read) assert.equal(stationName(name), plain, JSON.stringify(name));
  const started = performance.now();
  assert.equal(stationName(`a${" ".repeat(300_000)}b`), "a b");
  const took = performance.now() - started;
  assert.ok(took < 2_000, `${Math.round(took)} ms; 300,000 spaces took the old pattern over 20 seconds`);
});

test("NaPTAN's rail stops are read block by block: only active rail stations (RLY) with a three-letter code inside the box, named without 'Rail Station', each code once", async () => {
  assert.equal(decodeXml("A &amp; B &lt;&#65;&#x42;&gt; &quot;&apos;"), "A & B <AB> \"'");
  assert.equal(stationName("Testford Rail Station"), "Testford");
  assert.equal(stationName("Odd\u200bname   Railway Station"), "Odd name");
  assert.deepEqual(readStopPoint(stopPoint("TQB", "Example Parkway", -2.7, 52.2), box), { kind: "station", place: { code: "TQB", name: "Example Parkway", lon: -2.7, lat: 52.2 } });
  assert.deepEqual(readStopPoint(stopPoint("TQD", "Closed", -2.7, 52.2, { status: "inactive" }), box), { kind: "inactive" });
  assert.deepEqual(readStopPoint(stopPoint("TQE", "Bus", -2.7, 52.2, { type: "BCT" }), box), { kind: "other" });
  assert.deepEqual(readStopPoint(stopPoint("tqx", "Lower", -2.7, 52.2), box), { kind: "other" });
  assert.deepEqual(readStopPoint(stopPoint("TQF", "Far", -1, 54), box), { kind: "outside" });
  assert.deepEqual(readStopPoint(stopPoint("TQG", "Bad", Number.NaN, 52), box), { kind: "other" });
  for (const size of [7, 100, 100_000]) {
    const read = await readStations(chunked(xml, size), box, new Date("2026-03-10T12:00:00Z"));
    assert.deepEqual(read.stations, [{ code: "TQB", name: "Example Parkway", lon: -2.7, lat: 52.2 }, { code: "TQA", name: "Testford & Sampleton", lon: -2.8, lat: 52.1 }], `chunks of ${size}`);
    assert.deepEqual([read.read, read.rail, read.inactive, read.outside, read.kept], [6, 4, 1, 1, 2]);
    assert.ok(isStationsFile(read));
  }
  const blocks: string[] = [];
  for await (const block of stopPointsOf(chunked("<StopPoints><StopPoint>a</StopPoint><StopPointsX/><StopPoint Status=\"active\">b</StopPoint></StopPoints>", 3))) blocks.push(block);
  assert.deepEqual(blocks, ["<StopPoint>a</StopPoint>", "<StopPoint Status=\"active\">b</StopPoint>"]);
});

test("a stop's details are found by a scan that takes a moment on blocks built to stall the old pattern, with the same answers it gave", async () => {
  const pattern = (block: string, name: string) => {
    const match = new RegExp(`<(?:[A-Za-z][\\w.-]*:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:[A-Za-z][\\w.-]*:)?${name}>`).exec(block);
    return match === null ? null : decodeXml(match[1]).trim();
  };
  const names = ["StopType", "CrsRef", "Longitude", "Latitude", "StationName", "CommonName"];
  const real = [stopPoint("TQB", "Example Parkway", -2.7, 52.2), stopPoint("TQD", "Closed &amp; Gone", -2.7, 52.2, { status: "inactive", type: "BCT" }), stopPoint("TQA", "Testford", -2.8, 52.1).replace(/<(\/?)([A-Z])/g, "<$1n:$2")];
  for (const block of real) for (const name of names) assert.equal(element(block, name), pattern(block, name), `${name} in ${block}`);
  const read: [string, string | null][] = [
    ["<StopType>RLY</StopType>", "RLY"],
    ["<n:StopType Kind=\"a>\">RLY</n:StopType>", "\">RLY"],
    ["<StopType a=\"<\">RLY</x.y-z_1:StopType>", "RLY"],
    ["<x.y-z_1:StopType>RLY</StopType>", "RLY"],
    ["<StopType\n>  &amp;RLY </StopType>", "&RLY"],
    ["<StopType\u00a0x>RLY</StopType>", "RLY"],
    ["<StopType:StopType>RLY</StopType>", "RLY"],
    ["<StopType <StopType>RLY</StopType>", "RLY"],
    ["<StopType>BCT</StopType><StopType>RLY</StopType>", "BCT"],
    ["<StopType>R<b>LY</b></StopType><StopType>RLY</StopType>", "RLY"],
    ["<StopTypeX>RLY</StopTypeX>", null],
    ["<StopType/>RLY</StopType>", null],
    ["<StopType />RLY</StopType>", "RLY"],
    ["<a:b:StopType>RLY</StopType>", null],
    ["<1x:StopType>RLY</StopType>", null],
    ["<StopType>RLY</StopType >", null],
    ["<StopType>RLY</n:StopType >", null],
    ["<StopType>RLY</n:StopTypeX>", null],
    ["<StopType>RLY</1:StopType>", null],
    ["<StopType>RLY<StopType>", null],
    ["<StopType>RLY", null],
    ["StopType>RLY</StopType>", null],
  ];
  for (const [block, value] of read) assert.deepEqual([element(block, "StopType"), pattern(block, "StopType")], [value, value], JSON.stringify(block));
  const pieces = ["<", ">", "/", ":", " ", "\n", "\u00a0", "=", "\"", "x", "1", ".", "-", "RLY", "&amp;", "StopType", "StopTyp", "CrsRef", "n:", "</", "/>", "<StopType", "<StopType>", "</StopType>", "<n:StopType ", "</n:StopType>", "<CrsRef>", "</CrsRef>"];
  let seed = 0x2f6b1d;
  const random = (most: number) => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed % most;
  };
  let found = 0;
  for (let n = 0; n < 6000; n++) {
    const block = Array.from({ length: 1 + random(30) }, () => pieces[random(pieces.length)]).join("");
    for (const name of ["StopType", "CrsRef"]) {
      const value = pattern(block, name);
      assert.equal(element(block, name), value, JSON.stringify([block, name]));
      if (value !== null) found += 1;
    }
  }
  assert.ok(found > 1000, `${found} of the made-up blocks had something to find`);
  const fill = (head: string, unit: string) => `<StopPoint>${head}${unit.repeat(Math.floor((mostBlockChars - 100 - head.length) / unit.length))}</StopPoint>`;
  const stalling: [string, string][] = [
    ["an unclosed StopType tag", fill("", "<StopType ")],
    ["an unclosed StopType tag with a prefix", fill("", "<n:StopType ")],
    ["an unclosed CrsRef tag after a rail stop's type", fill("<StopType>RLY</StopType>", "<CrsRef ")],
    ["an unclosed StationName tag after the rest of a station", fill("<StopType>RLY</StopType><CrsRef>TQZ</CrsRef><Longitude>-2.7</Longitude><Latitude>52.2</Latitude>", "<StationName\t")],
    ["StopType tags that all end at one long closing tag that isn't theirs", `<StopPoint>${"<StopType ".repeat(3000)}>x</${"a".repeat(mostBlockChars - 30_100)}</StopPoint>`],
  ];
  const file = `<StopPoints>${stopPoint("TQB", "Example Parkway", -2.7, 52.2)}${Array.from({ length: 40 }, (_, n) => stalling[n % stalling.length][1]).join("")}</StopPoints>`;
  for (const [what, block] of stalling) {
    assert.ok(block.length < mostBlockChars, what);
    const started = performance.now();
    assert.equal(readStopPoint(block, box).kind, "other", what);
    const took = performance.now() - started;
    assert.ok(took < 2_000, `${what} took ${Math.round(took)} ms`);
  }
  const started = performance.now();
  const stations = await readStations(chunked(file, 64 * 1024), box, new Date("2026-03-10T12:00:00Z"));
  const took = performance.now() - started;
  assert.deepEqual([stations.read, stations.kept, stations.stations[0]?.code], [41, 1, "TQB"]);
  assert.ok(took < 2_000, `40 blocks built to stall it took ${Math.round(took)} ms; the old pattern took over 5 seconds`);
  const huge = `${"<StopType ".repeat(400_000)}>x</a>`;
  const begun = performance.now();
  assert.equal(element(huge, "StopType"), null);
  const lasted = performance.now() - begun;
  assert.ok(lasted < 2_000, `4 MB straight to the scan, far more than the file reader ever passes on, took ${Math.round(lasted)} ms`);
});

test("a file that isn't NaPTAN's shape is refused rather than half-read: a stop over 64 KB, no stations at all, or too many stations in the box", async () => {
  await assert.rejects(readStations(chunked(`<StopPoint>${"x".repeat(70_000)}`, 4096), box, new Date()), /over 64 KB/);
  await assert.rejects(readStations(chunked("<html>not it</html>", 10), box, new Date()), /no stations/);
  const many = Array.from({ length: 401 }, (_, i) => stopPoint(`T${String.fromCharCode(65 + Math.floor(i / 26) % 26)}${String.fromCharCode(65 + (i % 26))}`, `Made ${i}`, -2.7, 52.2)).join("");
  await assert.rejects(readStations(chunked(many, 5000), box, new Date()), /over 400 stations/);
});

test("the download goes only to NaPTAN's fixed address for area 910, never follows a redirect, stops at its size limit and is written mode 600", async () => {
  assert.equal(naptanUrl, "https://naptan.api.dft.gov.uk/v1/access-nodes?dataFormat=xml&atcoAreaCodes=910");
  const dir = await mkdtemp(join(tmpdir(), "naptan-"));
  const asked: { url: string; redirect: string | undefined }[] = [];
  const ok: typeof fetch = async (input, init) => {
    asked.push({ url: String(input), redirect: init?.redirect });
    return new Response(xml, { status: 200 });
  };
  const bytes = await download(join(dir, "a.part"), ok);
  assert.equal(bytes, Buffer.byteLength(xml));
  assert.deepEqual(asked, [{ url: naptanUrl, redirect: "error" }]);
  assert.equal((await stat(join(dir, "a.part"))).mode & 0o777, 0o600);
  await assert.rejects(download(join(dir, "b.part"), ok, 1000, 100), /over/);
  await assert.rejects(download(join(dir, "c.part"), async () => new Response("no", { status: 503 })), /NaPTAN replied 503/);
  await assert.rejects(download(join(dir, "d.part"), async () => { throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") }); }), /redirected/);
});

test("the store downloads a minute after start and weekly, keeps only a small file mode 600 in a 700 folder, deletes the download, and fetches again when the box changes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stations-"));
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return new Response(xml);
  };
  const logs: Record<string, number | string>[] = [];
  const store = createRailStations({ settings: { box }, dir, fetcher, log: { info: (facts) => logs.push(facts), warn: (facts) => logs.push(facts) } });
  assert.equal(await store.places(), null);
  await assert.rejects(store.view(), /haven't been downloaded yet/);
  assert.equal(await store.refresh(new Date("2026-03-10T12:00:00Z")), true);
  assert.equal(await store.refresh(new Date("2026-03-12T12:00:00Z")), false, "not again within a week");
  assert.equal(calls, 1);
  const folder = join(dir, stationsFolder);
  assert.deepEqual(await readdir(folder), [stationsFile]);
  assert.equal((await stat(folder)).mode & 0o777, 0o700);
  assert.equal((await stat(join(folder, stationsFile))).mode & 0o777, 0o600);
  assert.ok((await stat(join(folder, stationsFile))).size < 2000);
  const places = await store.places();
  assert.deepEqual(places?.positionOf("TQA"), { code: "TQA", name: "Testford & Sampleton", lon: -2.8, lat: 52.1 });
  assert.equal(places?.positionOf("TQC"), null);
  const view = await store.view(new Date("2026-03-11T12:00:00Z"));
  assert.deepEqual(view.stations, [{ code: "TQB", name: "Example Parkway" }, { code: "TQA", name: "Testford & Sampleton" }]);
  assert.ok(!JSON.stringify(view).includes("52.1"), "the view gives no positions");
  assert.equal(view.stale, false);
  assert.deepEqual(logs[0], { step: "downloaded", bytes: Buffer.byteLength(xml), read: 6, rail: 4, inactive: 1, outside: 1, kept: 2, ms: logs[0].ms });
  assert.equal(await store.refresh(new Date("2026-03-17T12:00:01Z")), true, "a week on, again");
  const moved = createRailStations({ settings: { box: { ...box, west: -2.9 } }, dir, fetcher });
  assert.equal(await moved.places(), null, "another box's file isn't used");
  assert.equal(await moved.refresh(new Date("2026-03-17T12:00:02Z")), true);
  assert.equal(calls, 3);
});

test("a failed download keeps the last good file, says why in fixed words, waits 6 hours before trying again, and a bad file is never used", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stations-"));
  let fail = false;
  const store = createRailStations({ settings: { box }, dir, fetcher: async () => (fail ? new Response("x", { status: 500 }) : new Response(xml)) });
  await store.refresh(new Date("2026-03-10T12:00:00Z"));
  fail = true;
  assert.equal(await store.refresh(new Date("2026-03-18T12:00:00Z")), false);
  const view = await store.view(new Date("2026-03-18T12:00:00Z"));
  assert.equal(view.failed, "NaPTAN replied 500");
  assert.equal(view.kept, 2);
  assert.equal(await store.refresh(new Date("2026-03-18T17:00:00Z")), false, "not within 6 hours");
  assert.deepEqual(await readdir(join(dir, stationsFolder)), [stationsFile]);
  await writeFile(join(dir, stationsFolder, stationsFile), JSON.stringify({ version: 1, source: "naptan", built: "2026-03-10T12:00:00Z", box, read: 1, rail: 1, inactive: 0, outside: 0, kept: 1, stations: [{ code: "TQA", name: "X", lon: -2.8, lat: 52.1, extra: true }] }));
  assert.equal(await createRailStations({ settings: { box }, dir }).places(), null);
});

test("the stand-in's made-up stations have made-up places in a made-up area, and its radar stations are six of them", () => {
  assert.deepEqual(standInPlaceList.map((one) => one.code), standInStations.map((one) => one.code));
  assert.deepEqual(standInPlaceList.map((one) => one.name), standInStations.map((one) => one.name));
  const places = standInPlaces();
  assert.equal(places.source, "stand-in");
  for (const one of standInPlaceList) assert.ok(one.lon > places.box.west && one.lon < places.box.east && one.lat > places.box.south && one.lat < places.box.north, one.code);
  assert.ok(places.box.west > 1, "east of Great Britain's coast: in the sea, so it can't be anywhere real");
  assert.equal(standInRadarCodes.length, 6);
  for (const code of standInRadarCodes) assert.notEqual(places.positionOf(code), null);
});
