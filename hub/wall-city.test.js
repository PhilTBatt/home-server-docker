// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { captionBox, cityBridges, cityHarbourBoats, cityPlots, cityView, harbourBox, inCaption, isCityFacts, isCityMap, memoryWords, mostSigns } from "./wall-city.js";

const ids = ["caddy", "api", "homepage", "mcp", "adguard", "jarvis", "kokoro", "piper", "ears", "whisper", "openwakeword", "jellyfin", "seerr", "qbittorrent", "sonarr", "radarr", "prowlarr", "byparr", "kuma", "beszel", "beszel-agent"];
const outside = ["rail data", "eBay", "Healthchecks.io", "ntfy.sh", "Spotify", "GitHub", "Claude"];
const links = [
  ["caddy", "api", true],
  ["jarvis", "kokoro", true],
  ["jarvis", "piper", false],
  ["jarvis", "ears", false],
  ["ears", "whisper", true],
  ["ears", "openwakeword", false],
  ["seerr", "sonarr", false],
  ["sonarr", "prowlarr", false],
  ["radarr", "prowlarr", false],
  ["radarr", "qbittorrent", false],
  ["beszel-agent", "beszel", false],
].map(([from, to, packets]) => ({ from: String(from), to: String(to), packets: packets === true, outside: false }));

/**
 * @param {Record<string, string>} [states]
 * @param {{ use?: { id: string, mb: number | null, cpu: number | null }[], disk?: number | null }} [city]
 * @returns {import("./wall-city.js").CityMap}
 */
function map(states = {}, city = {}) {
  return {
    kind: "server",
    host: "your-server",
    nodes: [...ids, ...outside].map((id, i) => ({ id, group: outside.includes(id) ? "outside" : "front", x: 100 + i * 10, y: 100, size: 10, fx: "plain", side: "right", note: "", state: states[id] ?? (outside.includes(id) ? "unchecked" : "ok") })),
    links,
    chips: [
      { text: "Everything looks fine.", tone: "good" },
      { text: "CPU 23%", tone: "plain" },
      { text: "Memory: fine", tone: "plain" },
      { text: "Disk: fine", tone: "plain" },
      { text: "Backups: fine", tone: "plain" },
    ],
    watched: 21,
    city: { use: city.use ?? ids.map((id) => ({ id, mb: 100, cpu: 10 })), disk: city.disk === undefined ? 61 : city.disk },
  };
}

test("the city has the handoff's districts: every container on the server map but caddy (the gate) has a plot, and nothing else does", () => {
  assert.deepEqual(cityPlots.map((plot) => plot.id).sort(), ids.filter((id) => id !== "caddy").sort());
  const district = (/** @type {string} */ name) => cityPlots.filter((plot) => plot.district === name).map((plot) => plot.id).sort();
  assert.deepEqual(district("voice"), ["ears", "jarvis", "kokoro", "openwakeword", "piper", "whisper"]);
  assert.deepEqual(district("media"), ["byparr", "jellyfin", "prowlarr", "qbittorrent", "radarr", "seerr", "sonarr"]);
  assert.deepEqual(district("watch"), ["beszel", "beszel-agent", "kuma"]);
  assert.deepEqual(district("civic"), ["adguard", "api", "homepage", "mcp"]);
  assert.deepEqual(cityHarbourBoats, outside);
});

test("the facts guard takes only numbers in range and short ids, and a city map is a server map with them", () => {
  assert.equal(isCityFacts({ use: [], disk: null }), true);
  assert.equal(isCityFacts({ use: [{ id: "api", mb: 120, cpu: 4 }], disk: 61 }), true);
  for (const bad of [null, [], {}, { use: [], disk: 101 }, { use: [], disk: "61" }, { use: [{ id: "api", mb: -1, cpu: 1 }], disk: null }, { use: [{ id: "api", mb: 1, cpu: 101 }], disk: null }, { use: [{ id: "x".repeat(41), mb: 1, cpu: 1 }], disk: null }, { use: [{ id: 3, mb: 1, cpu: 1 }], disk: null }, { use: Array.from({ length: 61 }, () => ({ id: "a", mb: 1, cpu: 1 })), disk: null }]) assert.equal(isCityFacts(bad), false, JSON.stringify(bad));
  assert.equal(isCityMap(map()), true);
  const { city, ...plain } = map();
  assert.equal(isCityMap(plain), false, "the plain server map, with WALL_CITY off, never draws the city");
  assert.equal(isCityMap({ ...map(), nodes: "x" }), false);
});

test("all awake: the headline counts every container with caddy, the districts add up their memory, and the legend says what height means", () => {
  const view = cityView(map(), { speaking: false, standby: false });
  assert.equal(view.headline, "21 containers, all awake");
  assert.equal(view.sub, "four districts · the city uses 2.1 GB");
  assert.deepEqual(view.districts.map((one) => [one.name, one.note]), [
    ["Voice quarter", "6 containers · 600 MB · all clear"],
    ["Media district", "7 containers · 700 MB · all clear"],
    ["Watchtowers", "3 containers · 300 MB · all clear"],
    ["Civic centre", "5 containers · 500 MB · all clear"],
  ]);
  assert.deepEqual(view.legend, ["Taller = more memory", "Lit windows = CPU", "Bridges = they talk"]);
  assert.equal(view.labels.length, 19, "every building but Jarvis's tower, whose ring is labelled instead");
  assert.equal(view.labels.find((one) => one.id === "api")?.note, "100 MB");
  assert.equal(view.orb?.note, "100 MB · 10% CPU");
  assert.equal(view.chips.length, 4, "at most four of the server check's chips");
  assert.deepEqual(view.signs, []);
  assert.equal(view.gate?.note, "the city gate");
});

test("taller means more memory and more lit windows mean more CPU, with Beszel's readings", () => {
  const use = ids.map((id) => ({ id, mb: id === "whisper" ? 1200 : 100, cpu: id === "whisper" ? 90 : 0 }));
  const view = cityView(map({}, { use }), { speaking: false, standby: false });
  const tower = (/** @type {string} */ id) => view.buildings.find((one) => one.id === id);
  assert.ok((tower("whisper")?.faces[0].h ?? 0) > (tower("ears")?.faces[0].h ?? 0) * 2);
  const lit = (/** @type {string} */ id) => tower(id)?.faces.reduce((sum, face) => sum + face.lit.length, 0) ?? 0;
  assert.ok(lit("whisper") > lit("ears") * 3, `${lit("whisper")} against ${lit("ears")}`);
  assert.ok(view.buildings.every((one) => one.faces.every((face) => face.lit.length <= 14)), "at most 14 windows a face, to keep the page light");
  assert.equal(view.labels.find((one) => one.id === "whisper")?.note, "1.2 GB");
});

test("without Beszel the city keeps its shape but claims no numbers", () => {
  const view = cityView(map({ piper: "unchecked" }, { use: [], disk: null }), { speaking: false, standby: false });
  assert.equal(view.headline, "21 containers");
  assert.equal(view.sub, "four districts · no memory or CPU readings without Beszel");
  assert.deepEqual(view.legend, ["Lit windows = awake", "Bridges = they talk"]);
  assert.ok(view.labels.every((one) => !/MB|GB/.test(one.note)));
  assert.ok(view.districts.every((one) => !/MB|GB|clear/.test(one.note)));
  assert.equal(view.harbour.level, null);
  assert.equal(view.harbour.words, "disk not read");
  assert.equal(view.orb?.note, "");
});

test("CityLife: a starting container gets scaffolding and Back in a moment, a broken one a Problem sign, and an off one goes dark", () => {
  const view = cityView(map({ radarr: "warn", seerr: "problem", piper: "off" }), { speaking: false, standby: false });
  assert.equal(view.headline, "21 containers, 1 with a problem");
  assert.deepEqual(view.signs.map((one) => [one.id, one.words, one.kind]), [
    ["seerr", "Problem", "problem"],
    ["radarr", "Back in a moment", "restart"],
  ]);
  const tower = (/** @type {string} */ id) => view.buildings.find((one) => one.id === id);
  assert.equal(tower("radarr")?.state, "warn");
  assert.equal(tower("piper")?.faces.every((face) => face.lit.length === 0), true);
  assert.equal(tower("seerr")?.faces.every((face) => face.lit.length === 0), true);
  assert.equal(view.labels.find((one) => one.id === "radarr")?.note, "100 MB", "the sign says it, so the label doesn't");
  assert.equal(view.labels.find((one) => one.id === "piper")?.note, "off · 100 MB");
  assert.equal(view.districts[1].note, "7 containers · 700 MB · 2 not right");
  assert.equal(cityView(map({ radarr: "warn" }), { speaking: false, standby: false }).headline, "21 containers, 1 needs a look");
  assert.equal(cityView(map({ piper: "off" }), { speaking: false, standby: false }).headline, "21 containers, 20 awake");
});

test("signs are capped so a bad night stays light, and the rest are counted", () => {
  const states = Object.fromEntries(ids.slice(0, 8).map((id) => [id, "problem"]));
  const view = cityView(map(states), { speaking: false, standby: false });
  assert.equal(view.signs.length, mostSigns);
  assert.equal(view.moreSigns, 8 - mostSigns - 1, "caddy has no building, so no sign");
  assert.equal(view.headline, "21 containers, 8 with problems");
});

test("bridges join only the board's pairs that really talk, packets only on two live ones, dashed when one end is down", () => {
  const view = cityView(map(), { speaking: false, standby: false });
  assert.equal(view.bridges.length, 7);
  assert.equal(view.bridges.filter((one) => one.packet).length, 2);
  assert.ok(cityBridges.every((pair) => links.some((link) => `${link.from} ${link.to}` === pair)));
  const down = cityView(map({ kokoro: "off" }), { speaking: false, standby: false });
  assert.equal(down.bridges.filter((one) => one.dashed).length, 1);
  assert.equal(down.bridges.filter((one) => one.packet).length, 1);
});

test("CityHarbour: the outside services are boats, and the water is the disk filling", () => {
  const view = cityView(map({ "rail data": "problem", eBay: "ok", "ntfy.sh": "ok" }, { disk: 92.4 }), { speaking: false, standby: false });
  assert.deepEqual(view.boats.map((one) => [one.id, one.state]), outside.map((id) => [id, id === "rail data" ? "problem" : id === "eBay" || id === "ntfy.sh" ? "ok" : "unchecked"]));
  assert.equal(view.harbour.words, "2 of 3 outside services answering · disk 92% full");
  assert.equal(view.harbour.warm, true);
  const low = cityView(map({}, { disk: 20 }), { speaking: false, standby: false });
  assert.ok(low.harbour.surface > view.harbour.surface, "higher water when the disk is fuller");
  assert.equal(low.harbour.warm, false);
  assert.ok(view.boats.every((one) => one.x >= 900 && one.x <= harbourBox.x + harbourBox.w && one.y < 720), "the boats stay right of the caption");
  assert.match(view.harbour.water, /^polygon\(/);
});

test("Jarvis speaking: the beacon shows and the Voice quarter dims, but never while he's off", () => {
  assert.equal(cityView(map(), { speaking: false, standby: false }).beacon, null);
  const speaking = cityView(map(), { speaking: true, standby: false });
  assert.notEqual(speaking.beacon, null);
  assert.equal(speaking.speaking, true);
  assert.equal(cityView(map({ jarvis: "off" }), { speaking: true, standby: false }).beacon, null);
});

test("while Jarvis speaks or his caption shows, nothing of the city is left in the caption's place: the gate, its car and any label or sign there go", () => {
  const calm = cityView(map(), { speaking: false, standby: false });
  assert.ok(calm.gate !== null && calm.arch !== null && calm.pillars.length === 2 && calm.car !== null);
  assert.ok(calm.labels.some((label) => inCaption(label.x, label.y, 90)) || inCaption(calm.gate.x - 110, calm.gate.y + 40, 110), "the gate's words sit where the caption goes");
  const sorts = [map(), map({ homepage: "problem", api: "warn", mcp: "problem", adguard: "problem" }), map({}, { use: ids.map((id) => ({ id, mb: 1, cpu: 1 })), disk: 50 })];
  for (const one of sorts) {
    for (const options of [{ speaking: true, standby: false }, { speaking: false, captioned: true, standby: false }]) {
      const view = cityView(one, options);
      assert.deepEqual([view.gate, view.arch, view.pillars, view.car], [null, null, [], null]);
      for (const label of view.labels) assert.ok(!inCaption(label.x, label.y, 90), `${label.id} at ${label.x},${label.y}`);
      for (const sign of view.signs) assert.ok(!inCaption(sign.x, sign.y + 24, 80), `${sign.id}'s sign`);
      assert.ok(view.labels.length >= calm.labels.length - 3, "only the labels in the caption's place go");
    }
  }
  assert.deepEqual(captionBox, { left: 390, right: 890, top: 543 });
  assert.deepEqual([inCaption(640, 544, 90), inCaption(640, 543, 90), inCaption(300, 600, 90), inCaption(301, 600, 90), inCaption(980, 600, 90), inCaption(979, 600, 90)], [true, false, false, true, false, true], "a label 180 wide counts if any of it is over the caption");
  const tiny = cityView(map({}, { use: ids.map((id) => ({ id, mb: 1, cpu: 1 })), disk: 50 }), { speaking: false, standby: false });
  const low = tiny.labels.filter((label) => inCaption(label.x, label.y, 90)).map((label) => label.id);
  assert.deepEqual(cityView(map({}, { use: ids.map((id) => ({ id, mb: 1, cpu: 1 })), disk: 50 }), { speaking: false, captioned: true, standby: false }).labels.length, tiny.labels.length - low.length);
});

test("moving layers are counted: seven on a calm night, one more a sign or the beacon, none on standby", () => {
  assert.equal(cityView(map(), { speaking: false, standby: false }).moving, 7);
  assert.equal(cityView(map(), { speaking: true, standby: false }).moving, 7, "the beacon comes and the car leaves the gate");
  assert.equal(cityView(map({ seerr: "problem" }), { speaking: false, standby: false }).moving, 8);
  assert.equal(cityView(map({ jellyfin: "problem", kuma: "problem", caddy: "problem" }), { speaking: false, standby: false }).moving, 1 + 2 + 1 + 2, "the ring, two packets, beszel's beam and two signs");
  const asleep = cityView(null, { speaking: true, standby: true });
  assert.equal(asleep.moving, 0);
});

test("standby: the city asleep, with no words, numbers, states, ring or boats, whatever the server map last said", () => {
  const view = cityView(map({ seerr: "problem" }), { speaking: true, standby: true });
  assert.equal(view.standby, true);
  assert.deepEqual([view.headline, view.sub, view.labels, view.districts, view.chips, view.legend, view.signs, view.boats, view.orb, view.marquee, view.beacon, view.car], ["", "", [], [], [], [], [], [], null, null, null, null]);
  assert.ok(view.buildings.every((one) => one.state === "unchecked"));
  assert.ok(view.lighthouses.every((one) => !one.sweeping));
  assert.deepEqual(cityView(null, { speaking: false, standby: false }), view, "no map is the same as standby");
});

test("every number on the wall is one of the hub's own, and words come only from the map", () => {
  assert.equal(memoryWords(90), "90 MB");
  assert.equal(memoryWords(1536), "1.5 GB");
  const view = cityView(map(), { speaking: false, standby: false });
  const text = JSON.stringify([view.headline, view.sub, view.labels, view.districts, view.harbour.words]);
  assert.doesNotMatch(text, /1,284|The Long Night|6\.9 GB/, "none of the board's sample numbers");
});

test("the city's CSS keeps text at 14px or more and its classes to the cy- prefix, and pauses under low power and reduced motion", () => {
  const css = readFileSync(new URL("./wall-city.css", import.meta.url), "utf8");
  for (const [, size] of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size) >= 14, `${size}px`);
  for (const [, name] of css.matchAll(/^\.([a-z][a-z0-9-]*)/gm)) assert.ok(name.startsWith("cy-") || name === "map", name);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.cy-box \*,\n  \.cy-box \*::before \{\n    animation: none !important;/);
  for (const [, name] of css.matchAll(/@keyframes ([a-z-]+)/g)) assert.ok(name.startsWith("cy-"), name);
  const lowPower = readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8");
  assert.match(lowPower, /body\.low-power \*,[\s\S]*animation: none !important;/, "low power stills everything, the city too");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-city.css">/);
  assert.match(html, /<div id="map-city" class="cy-box"><\/div>/);
  assert.match(html, /<div id="standby-city" class="cy-box cy-standby" hidden><\/div>/);
});

test("every container on the API's server map has a plot in the city, apart from caddy, which is the gate", () => {
  const source = readFileSync(new URL("../api/src/modules/wall/server-map.ts", import.meta.url), "utf8");
  const containers = [...source.matchAll(/\{ id: "([^"]+)", group: "[a-z]+",[^}]*container: "(?:always|sometimes)" \}/g)].map((found) => found[1]);
  assert.ok(containers.length >= 20, String(containers.length));
  assert.deepEqual(containers.filter((id) => id !== "caddy").sort(), cityPlots.map((plot) => plot.id).sort());
  const outsideIds = [...source.matchAll(/\{ id: "([^"]+)", group: "outside"/g)].map((found) => found[1]);
  assert.deepEqual(outsideIds, cityHarbourBoats);
});

test("caddy counts in the Civic centre's line, though it's the gate and has no building", () => {
  const civic = (/** @type {Record<string, string>} */ states) => cityView(map(states), { speaking: false, standby: false }).districts.find((one) => one.district === "civic")?.note;
  assert.equal(civic({ caddy: "problem" }), "5 containers · 500 MB · 1 not right");
  assert.equal(civic({ caddy: "warn", api: "problem" }), "5 containers · 500 MB · 2 not right");
  assert.equal(civic({ caddy: "unchecked" }), "5 containers · 500 MB");
});
