// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { colourOf, hasSource, isColour, liveEveryMs, liveKinds, liveOf, liveRows, liveUnread, liveWords, makeLiveSays, notLive, readLooks, readRoomLive, readWallLooks, roomDoors, roomDoorTitles, sceneLive, sceneSky, shapeOf, usualRoom, withColour } from "./room-live.js";
import { itemKinds, newItem, readRoomTwinPage, readRoomWallPage, roomWallView, sceneOf } from "./room-twin.js";
import { pageOf, routeFrom } from "./sections.js";

/**
 * @typedef {import("./room-live.js").RoomLive} RoomLive
 * @typedef {import("./room-twin.js").Item} Item
 */

const read = (/** @type {string} */ file) => readFileSync(new URL(file, import.meta.url), "utf8");
const room = { width: 420, depth: 360, height: 250 };
const night = { light: 0.02, top: "#0a1230", bottom: "#1a2448", stars: true, words: "Night, clear" };
/** @type {RoomLive} */
const live = { guest: false, at: "2027-01-01T20:00:00.000Z", sky: night, tv: { state: "on", title: "Weather", under: "Example Song" }, server: { state: "good", words: "All good" }, printer: { state: "printing", percent: 42.4, words: "" } };
/** @type {RoomLive} */
const bare = { guest: false, at: live.at, sky: null, tv: null, server: null, printer: null };
/** @type {(kind: string, name?: string, more?: Partial<Item>) => Item} */
const item = (kind, name = "", more = {}) => ({ ...newItem(kind, room, []), name, ...more });
const inRoom = [item("screen", "TV", { id: "i1" }), item("box", "Server", { id: "i2" }), item("box", "Printer", { id: "i3" }), item("window", "", { id: "i4" }), item("desk", "", { id: "i5" })];

test("what's on is read strictly: the hub's own shape, or nothing", () => {
  assert.deepEqual(readRoomLive(live), live);
  assert.deepEqual(readRoomLive({ ...live, extra: 1 }), live, "only what's known is kept");
  assert.deepEqual(readRoomLive(bare), bare);
  /** @type {unknown[]} */
  const wrong = [null, [], "x", {}, { ...live, guest: "no" }, { ...live, at: "yesterday" }, { ...live, sky: undefined }, { ...live, tv: {} }, { ...live, server: "good" }];
  for (const sky of [{ ...night, light: 1.1 }, { ...night, light: NaN }, { ...night, top: "red" }, { ...night, bottom: "#12345" }, { ...night, stars: 1 }, { ...night, words: "x".repeat(61) }, { ...night, words: "a\u202eb" }]) wrong.push({ ...live, sky });
  for (const tv of [{ state: "asleep" }, { title: "x".repeat(41) }, { under: "a\u200bb" }, { title: null }]) wrong.push({ ...live, tv: { ...live.tv, ...tv } });
  for (const server of [{ state: "ok" }, { words: "a\nb" }]) wrong.push({ ...live, server: { ...live.server, ...server } });
  for (const printer of [{ state: "busy" }, { percent: -1 }, { percent: 101 }, { percent: "42" }, { words: 4 }]) wrong.push({ ...live, printer: { ...live.printer, ...printer } });
  for (const bad of wrong) assert.equal(readRoomLive(bad), null, JSON.stringify(bad));
  assert.equal(readRoomLive({ ...live, tv: { state: "on", title: "\u{1f916}".repeat(40), under: "" } })?.tv?.title.length, 80, "counted in characters, as the hub counts");
});

test("guests get the sky and nothing else, whatever the hub sent", () => {
  assert.deepEqual(readRoomLive({ ...live, guest: true }), { guest: true, at: live.at, sky: night, tv: null, server: null, printer: null });
  for (const kind of liveKinds) assert.equal(liveWords(kind, { ...live, guest: true }).short, kind === "window" ? "night, clear" : "hidden", kind);
});

test("colours that aren't colours are dropped and the room still shows", () => {
  assert.deepEqual(["#a1B2c3", "#abc", "a1b2c3", "red", null, "#a1b2c3; x"].map(isColour), [true, false, false, false, false, false]);
  const paint = { floor: "#111111", walls: "#222222", ceiling: "#333333" };
  assert.deepEqual(readLooks({ room: paint, layouts: { "0a1b2c3d": { i1: "#8a2233" } } }), { room: paint, layouts: { "0a1b2c3d": { i1: "#8a2233" } } });
  for (const bad of [null, [], "x", {}, { room: { floor: "#111111" }, layouts: [] }, { room: 1, layouts: { nope: { i1: "#8a2233" }, "0a1b2c3d": { i1: "red" } } }]) assert.deepEqual(readLooks(bad), { room: null, layouts: {} }, JSON.stringify(bad));
  assert.deepEqual(readWallLooks({ room: paint, items: { i1: "#8a2233" } }), { room: paint, items: { i1: "#8a2233" } });
  for (const bad of [null, { room: null, items: { "I 1": "#8a2233" } }, { room: {}, items: null }]) assert.deepEqual(readWallLooks(bad), { room: null, items: {} });
  const looks = { room: null, layouts: { a: { i1: "#111111" }, b: { i1: "#222222" } } };
  assert.deepEqual(withColour(looks, "a", "i2", "#333333").layouts, { a: { i1: "#111111", i2: "#333333" }, b: { i1: "#222222" } });
  assert.deepEqual(withColour(looks, "a", "i1", null).layouts, { a: {}, b: { i1: "#222222" } });
  assert.deepEqual(withColour(looks, "c", "i1", "#333333").layouts.c, { i1: "#333333" });
  assert.deepEqual(looks.layouts.a, { i1: "#111111" }, "the old ones are left as they were");
});

test("a thing is live by its kind and its name, and never by half a word", () => {
  const cases = [["window", "", "window"], ["window", "TV window", "window"], ["screen", "TV", "tv"], ["box", "the telly", "tv"], ["desk", "Television", "tv"], ["box", "Server", "server"], ["box", "My printer", "printer"], ["box", "Serverless", null], ["box", "", null], ["bed", "", null], ["screen", "Projector screen", null], ["tv-stand", "TV stand", null], ["table", "Printer table", null], ["box", "Printer and drawers", "printer"], ["speaker", "TV speaker", null], ["lamp", "Server", null], ["door", "TV", null], ["rug", "Printer", null], ["box", "TV stand", null], ["box", "Server shelf", null], ["screen", "Printer table", null], ["bed", "TV bed", null], ["sofa", "TV sofa", null], ["chair", "Server chair", null], ["plant", "Server plant", null]];
  for (const [kind, name, want] of cases) assert.equal(liveOf(item(String(kind), String(name))), want, `${kind} ${name}`);
  const only = item("screen");
  assert.equal(liveOf(only, [only, item("bed")]), "tv", "a lone screen with no name");
  assert.equal(liveOf(only, [only, item("screen", "TV")]), null);
  assert.equal(liveOf(only), null);
});

test("a thing's shape is its kind, and a box or a screen is what it's called", () => {
  for (const kind of itemKinds) assert.equal(shapeOf(item(kind)), kind);
  const cases = { TV: "tv", Server: "server", "3D printer": "printer", Monitors: "monitor", "Pull-up bar": "pullup", "Home gym": "pullup", "Washing basket": "basket", "Shoe rack": "rack", Mirror: "mirror", "Coffee machine": "box" };
  for (const [name, shape] of Object.entries(cases)) assert.equal(shapeOf(item("box", name)), shape, name);
  assert.equal(shapeOf(item("screen", "Monitor")), "monitor");
  assert.equal(shapeOf(item("desk", "Monitor desk")), "desk", "other kinds keep theirs");
});

test("each thing says what it's doing in a sentence, and short for a chip", () => {
  assert.deepEqual(liveWords("tv", live), { now: "On. The wall is showing Weather.", more: "Playing: Example Song.", short: "on, Weather", tone: "on" });
  const tv = (/** @type {any} */ more) => liveWords("tv", { ...live, tv: { state: "on", title: "", under: "", ...more } });
  assert.deepEqual([tv({}).now, tv({}).more, tv({}).short], ["On.", "", "on"]);
  assert.deepEqual(tv({ state: "off", title: "Weather", under: "Example Song" }), { now: "Off.", more: "", short: "off", tone: "off" });
  assert.deepEqual([tv({ state: "unknown", title: "Weather" }).now, tv({ state: "unknown", title: "Weather" }).more], ["The wall is showing Weather.", "The TV hasn't told the hub itself that it's on."]);
  assert.equal(tv({ state: "unknown", title: "" }).now, "Whether it's on isn't known.");
  assert.deepEqual(sceneLive("tv", { ...live, tv: { state: "unknown", title: "Weather", under: "" } }), { is: "tv", state: "on", title: "Weather", under: "" });
  assert.deepEqual(sceneLive("tv", { ...live, tv: { state: "off", title: "Weather", under: "" } }), { is: "tv", state: "off", title: "Weather", under: "" });
  assert.deepEqual(liveWords("server", live), { now: "All good.", more: "", short: "all good", tone: "on" });
  assert.deepEqual(["warn", "bad", "unknown"].map((state) => liveWords("server", { ...live, server: { state: /** @type {any} */ (state), words: "" } }).tone), ["bad", "bad", "unknown"]);
  assert.equal(liveWords("server", { ...live, server: { state: "warn", words: "DNS needs a look" } }).short, "DNS needs a look", "initials keep their capitals");
  const printer = (/** @type {any} */ more) => liveWords("printer", { ...live, printer: { state: "idle", percent: null, words: "", ...more } });
  assert.deepEqual([printer({}).now, printer({}).short], ["Nothing printing.", "nothing printing"]);
  assert.deepEqual([printer({ state: "printing", percent: 42.4 }).now, printer({ state: "printing", percent: 42.4 }).more], ["Printing, 42%.", ""]);
  const busy = printer({ state: "printing", percent: 42, words: "Printing, done about 21:40" });
  assert.deepEqual([busy.now, busy.more, busy.short], ["Printing, done about 21:40.", "42% done.", "printing, 42%"]);
  assert.deepEqual(["paused", "problem", "off", "unknown"].map((state) => printer({ state }).short), ["paused", "needs a look", "off", "not known"]);
  assert.deepEqual([liveWords("window", live).now, liveWords("window", live).tone], ["Night, clear.", "off"]);
  assert.deepEqual([liveWords("window", { ...live, sky: { ...night, words: "" } }).now, liveWords("window", { ...live, sky: { ...night, light: 0.8, words: "" } }).now], ["Dark outside.", "Light outside."]);
});

test("when the hub can't be read nothing is called on, and a thing with nothing behind it says how to make it live", () => {
  for (const kind of liveKinds) {
    assert.deepEqual([liveWords(kind, null).short, liveWords(kind, null).tone], ["not known", "unknown"], kind);
    assert.deepEqual([liveWords(kind, bare).now, liveWords(kind, bare).short], [notLive[kind].now, "not set up"]);
    assert.deepEqual([hasSource(kind, null), hasSource(kind, live), hasSource(kind, bare)], [true, true, false]);
  }
  assert.equal(notLive.tv.now, "The hub has no TV paired yet.");
  for (const words of [liveUnread, makeLiveSays, ...Object.values(notLive).flatMap((one) => [one.now, one.more])]) assert.doesNotMatch(words, /\u2014|\u2013/, words);
});

test("the scene gets each thing's live state, unknown when it can't be read, and a sky that only changes when it's worth drawing", () => {
  assert.deepEqual(liveKinds.map((kind) => sceneLive(kind, live)), [{ is: "tv", state: "on", title: "Weather", under: "Example Song" }, { is: "server", state: "good" }, { is: "printer", state: "printing", percent: 42 }, { is: "window" }]);
  assert.deepEqual(liveKinds.map((kind) => sceneLive(kind, null)), [{ is: "tv", state: "unknown", title: "", under: "" }, { is: "server", state: "unknown" }, { is: "printer", state: "unknown", percent: null }, null]);
  for (const kind of liveKinds) assert.deepEqual([sceneLive(kind, bare), sceneLive(kind, undefined), sceneLive(null, live)], [null, null, null], kind);
  assert.deepEqual(sceneSky(live), { light: 0, top: "#0a1230", bottom: "#1a2448", stars: true });
  assert.equal(sceneSky({ ...live, sky: { ...night, light: 0.51 } })?.light, 0.5);
  assert.deepEqual([sceneSky(null), sceneSky(undefined), sceneSky(bare)], [null, null, null]);
  const layout = /** @type {any} */ ({ id: "0a1b2c3d", items: inRoom.map((one) => ({ ...one, outside: false })), devices: [], projector: null, beam: null });
  const scene = sceneOf(room, layout, { live, looks: usualRoom, colours: { i5: "#8a2233" } });
  assert.deepEqual(scene.boxes.map((box) => [box.shape, box.live?.is ?? null, box.colour]), [["tv", "tv", null], ["server", "server", null], ["printer", "printer", null], ["window", "window", null], ["desk", null, "#8a2233"]]);
  assert.deepEqual([scene.looks, scene.sky?.stars], [usualRoom, true]);
});

const wall = { kind: "room", guest: false, room, layout: { id: "0a1b2c3d", name: "Example", by: "app", current: true, shown: true, items: inRoom.map((one) => ({ ...one, outside: false })), devices: [], projector: null, beam: null, beamWhy: null }, layouts: 1, devices: "off", live, looks: { room: null, items: { i1: "#8a2233" } } };
const wallPage = (/** @type {Record<string, unknown>} */ more = {}) => /** @type {import("./room-twin.js").RoomWallPage} */ (readRoomWallPage({ ...wall, ...more }));

test("the wall has a short row for each live thing that's there, which page it opens, and nothing that ticks", () => {
  const view = roomWallView(wallPage(), { guestNow: false });
  assert.deepEqual(view.live.map((row) => [`${row.name}: ${row.words}`, row.tone, row.page]), [["TV: on, Weather", "on", null], ["Server: all good", "on", "server"], ["Printer: printing, 42%", "on", "printer"], ["Window: night, clear", "off", "weather"]]);
  const later = roomWallView(wallPage({ live: { ...live, at: "2027-01-01T20:05:00.000Z", sky: { ...night, light: 0.01 } } }), { guestNow: false });
  assert.equal(JSON.stringify(later), JSON.stringify(view), "a later read of the same things draws nothing again");
  assert.equal(view.scene?.boxes[0].colour, "#8a2233");
  assert.deepEqual(roomWallView(wallPage({ live: { ...live, tv: null } }), { guestNow: false }).live.map((row) => row.kind), ["server", "printer", "window"], "nothing behind it, no row");
  assert.deepEqual(roomWallView(wallPage({ live: "broken" }), { guestNow: false }).live.map((row) => row.words), ["not known", "not known", "not known", "not known"]);
  assert.deepEqual(liveRows([item("bed")], live), []);
});

test("with guests here the wall shows the sky and nothing else that's live, however it learned they came", () => {
  for (const view of [roomWallView(wallPage({ guest: true }), { guestNow: false }), roomWallView(wallPage(), { guestNow: true })]) {
    assert.deepEqual(view.live.map((row) => row.kind), ["window"]);
    assert.deepEqual(view.scene?.boxes.map((box) => box.live?.is ?? null), [null, null, null, "window", null]);
    assert.equal(view.scene?.sky?.stars, true);
    assert.doesNotMatch(JSON.stringify(view), /Example Song|All good/);
  }
  assert.deepEqual(roomWallView(wallPage({ live: "broken", guest: true }), { guestNow: false }).live, []);
});

test("a hub from before this still shows its room", () => {
  const { live: _live, looks: _looks, ...before } = wall;
  const old = /** @type {import("./room-twin.js").RoomWallPage} */ (readRoomWallPage(before));
  assert.deepEqual(old, before);
  assert.deepEqual(roomWallView(old, { guestNow: false }).live, []);
  const page = { kind: "room", guest: false, room, current: null, shown: null, layouts: [], devices: { state: "off", list: [] }, counts: { layouts: 0, drafts: 0 } };
  assert.deepEqual(readRoomTwinPage(page), page);
  assert.deepEqual(readRoomTwinPage({ ...page, looks: 4 })?.looks, { room: null, layouts: {} });
});

test("every door opens a page that's in the app, and the wall's are pages it has", () => {
  const cards = { tv: "tvs-card", server: "doctor-card", printer: "printer-card", window: "here-card" };
  const wallPages = read("../api/src/modules/wall/pages.ts");
  for (const kind of liveKinds) {
    const { href, words, wall: on } = roomDoors[kind];
    const route = routeFrom(href.slice(1));
    const page = pageOf(route.page);
    const views = route.view === null ? page?.views : page?.views.filter((view) => view.id === route.view);
    assert.ok(views?.some((view) => view.cards.includes(cards[kind])), href);
    assert.match(words, /^Open /);
    if (on === null) continue;
    assert.ok(wallPages.includes(`{ id: "${on}",`), on);
    assert.ok(roomDoorTitles[on] !== undefined, on);
  }
  assert.equal(liveEveryMs, 10_000);
});

test("the usual colours are the ones the room is drawn in, and the room's page loads the wall nothing it doesn't need", async () => {
  const scene = read("./src/room-scene.ts");
  assert.ok(scene.includes(`{ floor: "${usualRoom.floor}", walls: "${usualRoom.walls}", ceiling: "${usualRoom.ceiling}" }`), "keep usualRoom with plainLooks");
  assert.ok(existsSync(new URL("./room-file.js", import.meta.url)));
  assert.doesNotMatch(read("./room-twin.js") + read("./wall.js"), /room-file/, "only the phone's page reads files");
  const made = await build({ entryPoints: [new URL("./src/room-shapes.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent" });
  const { defaults } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
  for (const kind of itemKinds) assert.ok(isColour(defaults[kind]), kind);
});

test("a box that holds the TV keeps its own shape, and an id that's a word JavaScript objects have has no colour till it's given one", () => {
  assert.deepEqual([shapeOf(item("box", "TV stand")), shapeOf(item("box", "Printer and drawers"))], ["box", "printer"]);
  assert.deepEqual([colourOf({}, "constructor"), colourOf(undefined, "i1"), colourOf({ i1: "#112233" }, "i1")], [null, null, "#112233"]);
});
