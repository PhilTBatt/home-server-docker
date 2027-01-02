// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fixture } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, replied } from "./page-rig.js";
import { lookFitChip } from "./wall-cards.js";
import { gettingNote, notBuiltNote } from "./wall-retry.js";
import { oldPlaces } from "./wall-look-places.js";
import * as drawnHome from "./wall-look-fixtures/home.js";
import { litMs } from "./wall-controls.js";
import { places } from "./wall-look-fixtures/places.js";
import { fitAsked } from "./wall-look-wall.js";
import { openWall, wallItem, wallPicture } from "./wall-rig.js";

/** @typedef {Awaited<ReturnType<typeof openWall>>} Wall */

const second = 1_000;
const minute = 60 * second;

/** @type {Record<string, { from: [string, string], shows: string }>} */
const ownPages = {
  server: { from: ["wall-city", "map"], shows: "mapped" },
  switches: { from: ["wall-switches", "board"], shows: "switched" },
  security: { from: ["wall-security", "page"], shows: "secured" },
  health: { from: ["wall-health", "page"], shows: "healthy" },
  code: { from: ["wall-code", "page"], shows: "coded" },
  brain: { from: ["wall-brain", "page"], shows: "starry" },
  timeline: { from: ["wall-timeline", "page"], shows: "traced" },
  roadmap: { from: ["wall-roadmap", "pasted"], shows: "rm-shown" },
  pages: { from: ["wall-pages", "map"], shows: "listed" },
  today: { from: ["wall-today", "page"], shows: "flowing" },
  phone: { from: ["wall-phone", "page"], shows: "hunting" },
  network: { from: ["wall-network", "page"], shows: "networked" },
  media: { from: ["wall-media", "page"], shows: "watching-media" },
  weather: { from: ["wall-weather", "page"], shows: "weathered" },
  github: { from: ["wall-github", "page"], shows: "gh-shown" },
  built: { from: ["wall-built", "fromTheApi"], shows: "built-shown" },
  remember: { from: ["wall-remember", "fromTheApi"], shows: "rem-shown" },
  memory: { from: ["wall-memory", "pasted"], shows: "mem-shown" },
  wifi: { from: ["wall-wifi", "fromTheApi"], shows: "wf-shown" },
  sky: { from: ["wall-sky", "fromTheApi"], shows: "ns-shown" },
  devices: { from: ["home-devices", "page"], shows: "dv-shown" },
  explorer: { from: ["wall-devices-view", "explorerPage"], shows: "ex-shown" },
  playtime: { from: ["wall-playtime", "fromTheApi"], shows: "pt-shown" },
  projects: { from: ["wall-projects-r9", "fromTheApi"], shows: "pj-shown" },
  calendar: { from: ["wall-calendar", "fixture"], shows: "cal-shown" },
  mail: { from: ["wall-mail", "fixture"], shows: "gm-shown" },
  connections: { from: ["wall-connections", "fixture"], shows: "cn-shown" },
  commute: { from: ["wall-commute", "fromTheApi"], shows: "cm-shown" },
  house: { from: ["wall-house", "page"], shows: "hm-shown" },
  daymap: { from: ["wall-daymap", "page"], shows: "dy-shown" },
  wrapped: { from: ["wall-wrapped", "fixture"], shows: "yw-shown" },
  diagnostics: { from: ["wall-diagnostics", "doneFixture"], shows: "dg-shown" },
  mission: { from: ["wall-mission", "pasted"], shows: "msn-shown" },
  notebook: { from: ["wall-notebook", "page"], shows: "nbw-shown" },
  shared: { from: ["wall-shared", "page"], shows: "sh-shown" },
  models: { from: ["wall-models", "page"], shows: "mdl-shown" },
  circuit: { from: ["wall-circuit", "page"], shows: "ccw-shown" },
  printer: { from: ["wall-printer", "page"], shows: "prw-shown" },
  sensors: { from: ["wall-sensors", "page"], shows: "wsn-shown" },
  timelapse: { from: ["wall-lapse", "page"], shows: "lps-shown" },
};

/** @type {Record<string, { from: [string, string], shows: string }>} */
const builtPages = {
  sets: { from: ["wall-sets", "page"], shows: "ps-shown" },
  growth: { from: ["wall-growth-view", "page"], shows: "cg-shown" },
  library: { from: ["wall-library", "shelves"], shows: "lb-shown" },
  dealwatch: { from: ["wall-dealwatch-view", "page"], shows: "dw-shown" },
  football: { from: ["wall-football", "watched"], shows: "fb-shown" },
  goodnight: { from: ["wall-goodnight", "samplePage"], shows: "gn-shown" },
  party: { from: ["wall-party", "page"], shows: "pz-shown" },
  departures: { from: ["wall-departures", "samplePage"], shows: "sbd-shown" },
  trams: { from: ["wall-tram-radar", "page"], shows: "tmr-shown" },
  trainrun: { from: ["wall-trainrun", "samplePage"], shows: "tx-shown" },
  railradar: { from: ["wall-railradar", "page"], shows: "rr-shown" },
  traindiagram: { from: ["wall-trainlines", "diagram"], shows: "tln-shown" },
};

/** @param {Record<string, { from: [string, string] }>} list */
function detailsFor(list) {
  return Object.fromEntries(Object.entries(list).map(([id, { from }]) => {
    const made = fixture(...from);
    return [id, typeof made === "function" ? made() : made];
  }));
}

/** @param {Wall} wall */
function orbit(wall) {
  return wall.byId("items").querySelectorAll(".item").filter((/** @type {any} */ one) => !one.classList.contains("gone")).map((/** @type {any} */ one) => one.querySelector(".item-label")?.textContent ?? one.textContent).sort();
}

/** @param {Wall} wall */
function pageNow(wall) {
  return wall.byId("stage").className.split(" ").filter((/** @type {string} */ name) => !["stage", "opened", ""].includes(name));
}

/**
 * @param {Wall} wall
 * @param {string} key
 */
async function walkTo(wall, key) {
  for (let step = 0; step < 40; step++) {
    await wall.key(key, { repeat: step > 1 });
    if (wall.byId("bubble").classList.contains("on")) return true;
  }
  return false;
}

/** @param {Wall} wall */
function cardNow(wall) {
  return wall.byId("card").classList.contains("shut") || !wall.shown("card") ? null : wall.text("card-title");
}

/** @param {Wall} wall */
function noteNow(wall) {
  return wall.shown("wr-note") ? wall.text("wr-note") : "";
}

/** @param {Wall} wall */
function fine(wall, words = "") {
  assert.deepEqual(wall.troubles, [], words);
}

test("the wall opens on its main page with the clock, the day, Jarvis and what's on the orbit, asks for nothing it isn't offered, and a quiet minute goes by", async () => {
  const wall = await openWall();
  assert.deepEqual([wall.text("clock"), wall.text("day"), wall.text("label")], ["08:05", "Monday 14 December", "Waiting"]);
  assert.deepEqual(orbit(wall), ["Deals", "Server"]);
  assert.deepEqual([pageNow(wall), cardNow(wall), wall.shown("login"), wall.shown("caption")], [[], null, false, false]);
  wall.hub.picture = { ...wall.hub.picture, day: "Tuesday 15 December", items: [wallItem({ value: "8/9", note: "a disk needs a look" })] };
  await wall.pass(minute);
  assert.equal(wall.text("clock"), "08:06");
  assert.equal(wall.text("day"), "Tuesday 15 December", "a new picture within half a minute");
  assert.deepEqual(orbit(wall), ["Server"]);
  assert.match(wall.text("items"), /8\/9.*a disk needs a look/);
  assert.deepEqual([...new Set(wall.asks.map((ask) => `${ask.method} ${ask.path.split("?")[0]}`))].sort(), ["GET /api/wall", "GET /api/wall/jarvis"]);
  assert.ok(wall.asks.length <= 9, `${wall.asks.length} asks in a minute: it waits to be told, it doesn't hammer`);
  fine(wall);
});

const timer = { text: "Pasta", from: "2026-12-14T08:04:00.000Z", due: "2026-12-14T08:15:00.000Z", timer: true };

/** @type {Record<string, { picture: Record<string, unknown>, looks?: string, asks?: string, says?: [string, RegExp] }>} */
const switches = {
  "the remote": { picture: { remote: true } },
  "the wand": { picture: { wand: true }, asks: "/api/wall/wand" },
  "the weather along the top": { picture: { weatherTop: "on" }, asks: "/api/wall/weather" },
  resting: { picture: { standby: 5 } },
  "the city at rest": { picture: { standby: 5, cityStandby: true } },
  notes: { picture: { notes: { count: 2, days: ["2026-12-14", null] } } },
  music: { picture: { music: { progressMs: 60_000, durationMs: 200_000, device: "Kitchen", next: [{ title: "Two", by: "Someone" }] }, musicBars: true, playing: { title: "Neon Harbour", by: "Paper Satellites" } }, looks: "music-on" },
  "the modes' looks": { picture: { modeLooks: { held: 2, sessions: { working: 1, waiting: 1 } } }, looks: "ml-normal" },
  "the big timer": { picture: { bigTimer: true, timers: [timer] }, looks: "big-timer" },
  "low power": { picture: { lowPower: true }, looks: "low-power" },
  "the shaped orbit": { picture: { shapedOrbit: true } },
  "his voice from the wall": { picture: { voice: true }, asks: "/api/wall/voice/next" },
  "the night sky": { picture: { sky: true } },
  "more than one surface": { picture: { surfaces: true } },
  casting: { picture: { cast: true, castTalk: true } },
  touching: { picture: { wand: true, touch: true, hands: true } },
  "the glow": { picture: { glow: "dim", glowStates: true }, asks: "/api/events/today" },
  "a train to catch": { picture: { phase: "morning", train: { leaves: "08:12", expected: "08:14", platform: "2", to: "Testing Town", cancelled: false, late: true, inMinutes: 9 } }, says: ["middle", /Your train.*08:12.*to Testing Town.*platform 2/] },
  "the morning alarm": { picture: { phase: "morning", morning: { phase: "sound", at: "08:05", snoozedUntil: null } }, looks: "morning-on" },
};

test("the wall starts with each of its switches on, one at a time and all together, shows what it's for, and throws nothing", async () => {
  const everything = Object.assign({}, ...Object.values(switches).map((one) => one.picture), { phase: "daytime", morning: null, train: null, music: null, playing: null, timers: [] });
  for (const [name, { picture, looks, asks, says }] of [...Object.entries(switches), /** @type {[string, (typeof switches)[string]]} */ (["everything", { picture: everything, looks: "low-power", asks: "/api/wall/wand" }])]) {
    const wall = await openWall({ picture });
    await wall.pass(6 * second);
    fine(wall, name);
    assert.notEqual(wall.text("label"), "Can't connect", name);
    if (looks !== undefined) assert.equal(wall.is(looks), true, `${name}: ${wall.page.body.className}`);
    if (asks !== undefined) assert.ok(wall.asked(asks) >= 1, name);
    if (says !== undefined) assert.match(wall.text(says[0]), says[1], name);
    await wall.see(() => wall.hub.open("deals", "Deals"));
    assert.equal(cardNow(wall), "2", name);
    fine(wall, name);
  }
});

test("with every switch off the wall looks like none of them and asks for nothing of theirs", async () => {
  const wall = await openWall();
  await wall.pass(30 * second);
  for (const [name, { looks, asks }] of Object.entries(switches)) {
    if (looks !== undefined) assert.equal(wall.is(looks), false, name);
    if (asks !== undefined) assert.equal(wall.asked(asks), 0, name);
  }
  fine(wall);
});

test("a running timer is big on the wall with its name and counts down by itself", async () => {
  const wall = await openWall({ picture: { bigTimer: true, timers: [timer] } });
  const first = wall.text("bt");
  await wall.pass(65 * second);
  assert.notEqual(wall.text("bt"), first);
  assert.match(first, /Pasta/);
  fine(wall);
});

test("the same wall starts on the phone for touching, on a cast screen, and where the Preact pages were never built", async () => {
  const touch = await openWall({ search: "?touch=1", picture: { wand: true, touch: true } });
  await touch.pass(5 * second);
  assert.equal(touch.is("tw-touch"), true);
  await touch.key("f");
  assert.equal(touch.shown("setup"), false, "the phone never opens the wall's set-up");
  fine(touch);
  const cast = await openWall({ search: "?cast=1", picture: { cast: true } });
  assert.equal(cast.shown("wcast"), true, "Start waits for a tap");
  fine(cast);
  const plain = await openWall({ search: "?cast=1" });
  assert.equal(plain.shown("wcast"), false, "not with WALL_CAST off");
  const bare = await openWall({ built: false, details: detailsFor(builtPages) });
  await bare.see(() => bare.hub.open("growth", "The city"));
  await bare.pass(2 * second);
  assert.deepEqual([pageNow(bare), cardNow(bare), noteNow(bare)], [[], "Reading the city", gettingNote]);
  fine(bare);
});

test("a controller on the phone that's casting works the wall there: the highlight at once, his own buttons, the hub asked with the phone's login, and nothing before Start or with the page behind another", async () => {
  const names = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "ls", "rs", "dpad-up", "dpad-down", "dpad-left", "dpad-right", "xbox"];
  const held = (/** @type {string[]} */ ...down) => ({ id: "Example pad (STANDARD GAMEPAD Vendor: 0000)", mapping: "standard", connected: true, timestamp: 1, axes: [0, 0, 0, 0], buttons: names.map((name) => ({ pressed: down.includes(name), value: down.includes(name) ? 1 : 0 })) });
  const pads = { now: /** @type {unknown[]} */ ([null]) };
  /** @type {any[]} */
  const sent = [];
  const buttons = { a: { press: { move: "pick" } }, "dpad-right": { press: { move: "menu-right" } }, y: { press: { move: "music-next" } }, rb: { press: { move: "next-tab" } } };
  const wall = await openWall({ search: "?cast=1", picture: { ...newLook, cast: true }, looks, pads, replies: { "/api/controls/pad": (/** @type {any} */ ask) => (ask.method === "GET" ? { buttons, by: { kind: "pad", buttons: { a: { press: "pick" } }, names: {} } } : (sent.push(ask.body), { ok: true })) } });
  await wall.pass(second);
  const press = async (/** @type {string} */ name) => {
    pads.now = [held(name)];
    await wall.pass(50, 16);
    pads.now = [held()];
    await wall.pass(50, 16);
  };
  await press("dpad-right");
  assert.deepEqual([ringNow(wall), wall.asked("/api/controls/pad")], [null, 0], "nothing's read before Start");
  Object.defineProperty(wall.page, "fullscreenElement", { value: wall.page.documentElement, configurable: true });
  await wall.pass(3 * second);
  assert.equal(wall.shown("wcast"), false);
  assert.match(stripNow(wall), /while the wall's in front/);
  await press("dpad-right");
  assert.equal(ringNow(wall), ringAt(300));
  await press("a");
  assert.equal(frameNow(wall)?.tab.id, "server");
  await press("y");
  assert.deepEqual(sent, [{ ago: 0, run: "music-next" }]);
  await press("rb");
  assert.deepEqual(sent.length, 2, "with no tab further along the hub turns the page");
  assert.equal(sent[1].run, "next-page");
  pads.now = [null];
  await wall.pass(50, 16);
  assert.match(stripNow(wall), /gone quiet/);
  for (const pad of [held(), held("y")]) {
    pads.now = [{ ...pad, id: "Home Hub Nunchuk" }];
    await wall.pass(50, 16);
  }
  assert.equal(sent.length, 2, "a Nunchuk's buttons are the hub's to read, not a controller's");
  Object.defineProperty(wall.page, "hidden", { value: true, configurable: true });
  pads.now = [held("y")];
  await wall.pass(second);
  assert.equal(sent.length, 2);
  assert.equal(wall.asks.some((/** @type {any} */ ask) => ask.path.startsWith("/api/controls/pad?name=Example%20pad")), true, "asked for by the pad's own name, without the rest");
  fine(wall);
});

test("a controller on a phone that isn't logged in still moves the highlight, says to log in for the rest, and never loses the wall its place; one failed read of the buttons is tried again soon", async () => {
  const names = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "ls", "rs", "dpad-up", "dpad-down", "dpad-left", "dpad-right", "xbox"];
  const held = (/** @type {string[]} */ ...down) => ({ id: "Example pad", mapping: "standard", connected: true, timestamp: 1, axes: [0, 0, 0, 0], buttons: names.map((name) => ({ pressed: down.includes(name), value: down.includes(name) ? 1 : 0 })) });
  for (const [status, words] of /** @type {const} */ ([[401, /Log in to the hub app/], [502, /hasn't said what your buttons do yet/]])) {
    const pads = { now: /** @type {unknown[]} */ ([held()]) };
    const hub = { status: /** @type {number} */ (status) };
    const buttons = { "dpad-right": { press: { move: "menu-right" } } };
    const wall = await openWall({ search: "?cast=1", picture: { ...newLook, cast: true }, looks, pads, replies: { "/api/controls/pad": () => (hub.status === 200 ? { buttons } : replied(hub.status, { error: "no" })) } });
    Object.defineProperty(wall.page, "fullscreenElement", { value: wall.page.documentElement, configurable: true });
    await wall.pass(5 * second);
    pads.now = [held("dpad-right")];
    await wall.pass(50, 16);
    assert.match(stripNow(wall), words);
    assert.equal(wall.shown("login"), false);
    pads.now = [held()];
    hub.status = 200;
    await wall.pass(status === 401 ? 61 * second : 4 * second);
    pads.now = [held("dpad-right")];
    await wall.pass(50, 16);
    assert.equal(ringNow(wall), ringAt(300), String(status));
    fine(wall);
  }
});

test("Jarvis shows each thing he's doing, muted, asleep at bedtime, off, and with guests", async () => {
  const wall = await openWall();
  for (const [activity, words] of [["heard", "Heard you"], ["listening", "Listening"], ["thinking", "Thinking"], ["looking", "Looking it up"], ["speaking", "Speaking"], ["done", "Done"], ["needs", "Needs you"], ["waiting", "Waiting"]]) {
    await wall.see(() => wall.hub.say({ activity }));
    assert.equal(wall.text("label"), words);
    assert.equal(wall.byId("pose").getAttribute("aria-label"), `Jarvis: ${words}`);
    const pose = activity === "speaking" ? "pose-speaking" : `pose-${activity}`;
    if (wall.page.getElementById(pose) !== null) assert.ok(wall.byId("pose").children.length > 0, `${activity} has its drawing`);
  }
  await wall.see(() => wall.hub.say({ muted: true }));
  assert.equal(wall.text("label"), "Muted");
  await wall.see(() => wall.hub.say({ muted: false, running: false }));
  assert.equal(wall.text("label"), "Jarvis is off");
  const night = await openWall({ picture: { phase: "bedtime", mode: "bedtime" } });
  assert.equal(night.text("label"), "Sleepy");
  assert.equal(night.is("phase-bedtime"), true);
  fine(wall);
  fine(night);
});

test("what was heard and what he says are captions with whose words they are, and they go on their own", async () => {
  const wall = await openWall();
  await wall.see(() => wall.hub.say({ activity: "thinking", heard: { text: "what's the weather", voice: "owner", slot: null, ageMs: 0 } }));
  assert.deepEqual([wall.shown("caption"), wall.text("caption-who"), wall.text("caption-text"), wall.is("captioned")], [true, "You said", "“what's the weather”", true]);
  await wall.see(() => wall.hub.say({ activity: "speaking", heard: null, said: "Nine degrees and dry.", saidAgeMs: 0 }));
  assert.deepEqual([wall.text("caption-who"), wall.text("caption-text")], ["Jarvis", "Nine degrees and dry."]);
  await wall.see(() => wall.hub.say({ activity: "waiting" }));
  await wall.pass(12 * second);
  assert.deepEqual([wall.shown("caption"), wall.is("captioned")], [false, false]);
  fine(wall);
});

test("every page opens when the hub says so and goes when it says back, one after another, each drawn by its own page", async () => {
  for (const pages of [ownPages, builtPages]) {
    const wall = await openWall({ details: detailsFor(pages) });
    for (const [id, { shows }] of Object.entries(pages)) {
      await wall.see(() => wall.hub.open(id, id));
      await wall.pass(second);
      assert.ok(pageNow(wall).includes(shows), `${id}: ${pageNow(wall)}`);
      assert.equal(pageNow(wall).filter((/** @type {string} */ name) => name !== "ps-on").length, 1, `${id} is the only page up: ${pageNow(wall)}`);
      assert.equal(cardNow(wall), null, id);
      fine(wall, id);
    }
    await wall.see(() => wall.hub.back());
    assert.deepEqual([pageNow(wall), wall.byId("stage").classList.contains("opened")], [[], false]);
    if (pages === builtPages) assert.ok(wall.drawn.filter((one) => one.name.startsWith("draw")).length >= Object.keys(pages).length, "the Preact pages were each given something to draw");
    fine(wall);
  }
});

/** @returns {{ build: Promise<void>, arrive: () => void }} */
function slowBuild() {
  /** @type {() => void} */
  let arrive = () => {};
  const build = /** @type {Promise<void>} */ (new Promise((resolve) => (arrive = resolve)));
  return { build, arrive };
}

const drawnByPreact = ["server", "pages", "devices", "explorer", "playtime", "projects", "connections", "house", "diagnostics", "notebook", "circuit", ...Object.keys(builtPages)];

/** @type {Record<string, { picture: Record<string, unknown>, draws: string, shows: (wall: Wall) => boolean }>} */
const mainLooks = {
  "the morning": { picture: { phase: "morning", morning: { phase: "sound", at: "08:05", snoozedUntil: null }, morningDay: { office: true, weather: null, reminders: [], calendar: null } }, draws: "drawMorning", shows: (wall) => wall.is("morning-r9") },
  "leave now": { picture: { phase: "morning", leave: { ...fixture("wall-train-view", "leave"), due: "2026-12-14T08:25:00.000Z" } }, draws: "drawLeave", shows: (wall) => wall.is("ln-on") },
  "friends online": { picture: { mode: "gaming", friends: fixture("wall-gaming-view", "friends") }, draws: "drawGaming", shows: (wall) => wall.is("g9-on") },
};

test("a page whose file is slow to load says it's on its way, then draws by itself, with nothing reopened or reloaded", async () => {
  const details = detailsFor({ ...ownPages, ...builtPages });
  for (const [id, shows, draws, behind] of /** @type {const} */ ([["devices", "dv-shown", "drawDevicesMap", []], ["house", "hm-shown", "drawHouseMap", ["hm-shown"]]])) {
    const { build, arrive } = slowBuild();
    const wall = await openWall({ build, details });
    await wall.see(() => wall.hub.open(id, id, { shownMs: 10 * minute }));
    await wall.pass(2 * second);
    assert.deepEqual([noteNow(wall), pageNow(wall), cardNow(wall) === null, wall.drawn.length], [gettingNote, behind, behind.length > 0, 0], `${id}: a plain card holds its place, or its own title`);
    arrive();
    await wall.pass(second);
    assert.deepEqual([noteNow(wall), pageNow(wall), cardNow(wall)], ["", [shows], null], id);
    assert.equal(wall.drawn.filter((one) => one.name === draws).length, 1, id);
    fine(wall, id);
  }
});

test("every page Preact draws says it's on its way while its file is slow, whichever one it is", async () => {
  const { build } = slowBuild();
  const wall = await openWall({ build, details: detailsFor({ ...ownPages, ...builtPages }) });
  for (const id of drawnByPreact) {
    await wall.see(() => wall.hub.open(id, id));
    await wall.pass(1.5 * second);
    assert.deepEqual([noteNow(wall), wall.drawn.length], [gettingNote, 0], id);
  }
  fine(wall);
});

test("a server map with no facts for the city, or odd details for a page, leaves the plain card, with nothing to wait for", async () => {
  const wall = await openWall({ details: { server: fixture("wall-map", "map")(), devices: { kind: "devices" }, projects: fixture("wall-projects", "fromTheApi")() } });
  for (const id of ["server", "devices", "projects"]) {
    await wall.see(() => wall.hub.open(id, id));
    await wall.pass(2 * second);
    assert.deepEqual([pageNow(wall), cardNow(wall) !== null, noteNow(wall)], [[], true, ""], id);
  }
  fine(wall);
});

test("the main wall's own looks say the same while their file is slow, with the clock and Jarvis still up, and draw by themselves", async () => {
  for (const [name, { picture, draws, shows }] of Object.entries(mainLooks)) {
    const { build, arrive } = slowBuild();
    const wall = await openWall({ build, picture });
    await wall.pass(2 * second);
    assert.deepEqual([noteNow(wall), shows(wall), wall.text("clock"), wall.text("label")], [gettingNote, false, "08:05", "Waiting"], name);
    arrive();
    await wall.pass(second);
    assert.deepEqual([noteNow(wall), shows(wall), wall.drawn.some((one) => one.name === draws)], ["", true, true], name);
    fine(wall, name);
  }
});

test("a quick load never flashes the words", async () => {
  const wall = await openWall({ details: detailsFor(ownPages) });
  for (const id of ["devices", "pages", "server"]) {
    wall.hub.open(id, id);
    for (let step = 0; step < 12; step++) {
      await wall.pass(100);
      assert.equal(noteNow(wall), "", id);
    }
    assert.ok(pageNow(wall).includes(ownPages[id].shows), id);
  }
  fine(wall);
});

test("with the pages never built the wall says what to run, on a page and on the main wall, and once it's been run they come up by themselves", async () => {
  for (const [name, { picture, draws, shows }] of Object.entries(mainLooks)) {
    const wall = await openWall({ built: false, picture });
    await wall.pass(58 * second);
    assert.deepEqual([noteNow(wall), shows(wall), wall.text("label")], [notBuiltNote, false, "Waiting"], name);
    wall.built();
    await wall.pass(62 * second);
    assert.deepEqual([noteNow(wall), shows(wall), wall.drawn.some((one) => one.name === draws)], ["", true, true], name);
    fine(wall, name);
  }
  const wall = await openWall({ built: false, details: detailsFor(ownPages) });
  await wall.pass(58 * second);
  assert.equal(noteNow(wall), "", "the ordinary wall needs nothing that isn't there");
  await wall.see(() => wall.hub.open("devices", "Every device", { shownMs: 10 * minute }));
  await wall.pass(58 * second);
  assert.deepEqual([noteNow(wall), pageNow(wall), cardNow(wall) !== null], [notBuiltNote, [], true]);
  wall.built();
  await wall.pass(62 * second);
  assert.deepEqual([noteNow(wall), pageNow(wall)], ["", ["dv-shown"]]);
  fine(wall);
});

test("an achievement that comes before its drawing has loaded waits for it", async () => {
  const { build, arrive } = slowBuild();
  const wall = await openWall({ build, picture: { sparks: [] } });
  wall.hub.picture = { ...wall.hub.picture, sparks: [{ seq: 5, platform: "steam", game: "Test Fortress", name: "First light" }] };
  await wall.pass(40 * second);
  assert.equal(wall.shown("g9-sk"), false);
  arrive();
  await wall.pass(second);
  assert.deepEqual([wall.shown("g9-sk"), wall.drawn.filter((one) => one.name === "drawSpark").length], [true, 1]);
  fine(wall);
});

/** @param {string | null} open */
function folders(open) {
  const tile = (/** @type {string} */ id) => ({ id, title: `The ${id} page`, say: `show me the ${id}`, full: true, private: false, section: "Trains" });
  return {
    kind: "pages",
    guest: false,
    hidden: 0,
    open,
    folders: [{ id: "folderday", title: "Day", say: "show me the day pages", count: 2, sections: [{ name: "Trains", say: "show me the day pages", count: 2 }] }, { id: "folderserver", title: "Server", say: "show me the server pages", count: 1, sections: [{ name: "Trains", say: "show me the server pages", count: 1 }] }],
    pages: open === "folderday" ? [tile("train"), tile("weather")] : open === "folderserver" ? [tile("server")] : [],
  };
}

test("moving from one folder to another shows the new one as soon as the hub has it, keeps the old one up until then, and never goes back to it", async () => {
  const wall = await openWall({ details: { pages: folders("folderday") } });
  const up = () => (pageNow(wall).includes("listed") ? JSON.stringify(wall.drawn.findLast((one) => one.name === "drawPageMap")?.given[1]) : "");
  await wall.see(() => wall.hub.open("pages", "The pages"));
  await wall.pass(second);
  assert.match(up(), /The train page/);
  /** @type {() => void} */
  let send = () => {};
  wall.hub.details.pages = () => new Promise((resolve) => (send = () => resolve(folders("folderserver"))));
  await wall.see(() => wall.hub.open("pages", "The pages"));
  assert.match(up(), /The train page/, "the old folder stays up while the new one is read, so it never flashes");
  const asked = wall.asks.filter((ask) => ask.path === "/api/wall/pages/pages").length;
  await wall.see(() => send());
  assert.match(up(), /The server page/);
  assert.doesNotMatch(up(), /The train page/);
  wall.hub.details.pages = folders("folderserver");
  await wall.pass(5 * second);
  assert.equal(wall.asks.filter((ask) => ask.path === "/api/wall/pages/pages").length, asked, "and isn't read over and over");
  fine(wall);
});

test("a page goes back to the main page by itself after its two minutes even if the hub never says so, and one that's kept up stays", async () => {
  const wall = await openWall();
  await wall.see(() => wall.hub.open("deals", "Deals"));
  wall.hub.away = true;
  await wall.pass(118 * second);
  assert.equal(cardNow(wall), "2");
  await wall.pass(3 * second);
  assert.equal(cardNow(wall), null);
  const kept = await openWall({ details: detailsFor({ server: ownPages.server }) });
  kept.hub.say({ pin: { id: "server", how: "keep", by: "words", ageMs: 0, leftMs: null } });
  await kept.see(() => kept.hub.open("server", "The server", { shownMs: 12 * 60 * minute }));
  assert.equal(kept.shown("kp-pin"), true);
  await kept.pass(30 * minute, 5 * second);
  assert.deepEqual(pageNow(kept), ["mapped"]);
  fine(wall);
  fine(kept);
});

test("a page's words are read again while it's up, so it doesn't go stale, and a card says plainly when the hub can't be read", async () => {
  const wall = await openWall({ details: { server: fixture("wall-city", "map")() } });
  const reads = () => wall.asks.filter((ask) => ask.path === "/api/wall/pages/server").length;
  await wall.see(() => wall.hub.open("server", "The server"));
  assert.equal(reads(), 1);
  await wall.pass(95 * second);
  assert.ok(reads() >= 3, `${reads()} reads in a minute and a half`);
  await wall.see(() => wall.hub.open("weather", "The weather"));
  await wall.pass(second);
  assert.deepEqual([pageNow(wall), cardNow(wall)], [[], "Reading the weather"]);
  fine(wall);
});

test("with the hub away the wall keeps what it had, says so once it's sure, keeps trying, and comes back by itself with the page that's open", async () => {
  const wall = await openWall({ details: detailsFor({ server: ownPages.server }) });
  await wall.see(() => wall.hub.open("deals", "Deals"));
  wall.hub.away = true;
  await wall.see(() => wall.hub.changes.stir());
  assert.equal(wall.text("label"), "Waiting", "one missed look isn't news");
  await wall.pass(10 * second);
  assert.equal(wall.text("label"), "Can't connect");
  await wall.pass(10 * minute, 5 * second);
  assert.equal(wall.text("label"), "Can't connect");
  assert.deepEqual([orbit(wall), cardNow(wall)], [["Deals", "Server"], null]);
  wall.forget();
  await wall.pass(30 * second);
  assert.ok(wall.asked("/api/wall/jarvis") >= 8 && wall.asked("/api/wall/jarvis") <= 11, `${wall.asked("/api/wall/jarvis")} looks in half a minute, so it's neither stopped nor hammering`);
  assert.ok(wall.asked("/api/wall") >= 4 && wall.asked("/api/wall") <= 6);
  Object.assign(wall.hub, { away: false, seq: 1, opens: 0, backs: 0 });
  wall.hub.open("server", "The server");
  await wall.pass(7 * second);
  assert.equal(wall.text("label"), "Waiting");
  assert.deepEqual(pageNow(wall), ["mapped"], "the hub started again and counts from nothing, and its open page still shows");
  wall.hub.away = true;
  wall.hub.changes.stir();
  await wall.pass(10 * second);
  assert.equal(wall.text("label"), "Can't connect");
  wall.hub.away = false;
  await wall.pass(7 * second);
  assert.equal(wall.text("label"), "Waiting", "back within seconds even when nothing has changed on the hub, not when its next answer is due");
  fine(wall);
});

test("a hub that hangs instead of answering is given up on and tried again, and the wall doesn't stay stuck when it's back", async () => {
  const wall = await openWall();
  wall.hub.hung = true;
  wall.hub.changes.stir();
  await wall.pass(75 * second);
  assert.equal(wall.text("label"), "Can't connect");
  wall.hub.hung = false;
  wall.hub.say({ activity: "listening" });
  await wall.pass(45 * second);
  assert.equal(wall.text("label"), "Listening");
  fine(wall);
});

test("locked down, the wall shuts its page and rests with nothing on it but the clock at once, not at its next picture, and opens up again as fast", async () => {
  const wall = await openWall({ picture: { remote: true }, details: detailsFor({ mail: ownPages.mail }) });
  await wall.see(() => wall.hub.open("mail", "Your mail"));
  assert.deepEqual(pageNow(wall), ["gm-shown"]);
  await wall.see(() => wall.hub.lock(true));
  assert.deepEqual([wall.is("ld-on"), wall.is("resting"), pageNow(wall), wall.text("ld-title")], [true, true, [], "Locked down"]);
  assert.deepEqual(orbit(wall), [], "the next picture was asked for straight away");
  assert.equal(await walkTo(wall, "ArrowUp"), false, "the remote's pointer reaches nothing");
  await wall.key("Enter");
  assert.equal(cardNow(wall), null);
  await wall.pass(3 * minute, second);
  assert.equal(wall.is("ld-on"), true);
  await wall.see(() => wall.hub.lock(false));
  assert.deepEqual([wall.is("ld-on"), wall.is("resting"), wall.text("ld-title"), pageNow(wall)], [false, false, "", []]);
  assert.ok(orbit(wall).includes("Deals"));
  await wall.pass(10 * second);
  assert.deepEqual(orbit(wall), ["Deals", "Server"]);
  fine(wall);
});

test("a picture that was asked for before a lockdown was undone, or before guests came, is followed by another straight away", async () => {
  const wall = await openWall();
  const reply = /** @type {(ask: import("./page-rig.js").Ask) => Promise<unknown>} */ (wall.replies["/api/wall"]);
  wall.replies["/api/wall"] = async (/** @type {import("./page-rig.js").Ask} */ ask) => {
    const kept = await reply(ask);
    await new Promise((resolve) => setTimeout(resolve, 3 * second));
    return kept;
  };
  await wall.see(() => wall.hub.lock(true));
  await wall.see(() => wall.hub.lock(false));
  await wall.pass(12 * second);
  assert.equal(wall.is("ld-on"), false, "not locked for another half a minute");
  wall.forget();
  while (wall.asked("/api/wall") === 0) await wall.pass(second);
  await wall.see(() => {
    wall.hub.picture = { ...wall.hub.picture, mode: "guest", day: "Guests are here" };
    wall.hub.privateNow = ["mail"];
    wall.hub.moved();
  });
  await wall.pass(8 * second);
  assert.equal(wall.text("day"), "Guests are here");
  fine(wall);
});

test("with only the picture to go by the wall locks too, and shuts a page that was opened on the wall itself", async () => {
  const wall = await openWall({ picture: { remote: true } });
  await walkTo(wall, "ArrowUp");
  await wall.key("Enter");
  assert.notEqual(cardNow(wall), null);
  wall.replies["/api/wall/jarvis"] = () => replied(502, { error: "not now" });
  wall.hub.locked = true;
  await wall.pass(40 * second);
  assert.deepEqual([wall.is("ld-on"), cardNow(wall)], [true, null]);
  fine(wall);
});

test("locked down while the picture can't be read, the wall still locks and the remote reaches none of what it had, and a wall that starts locked says so", async () => {
  const wall = await openWall({ picture: { remote: true }, details: detailsFor({ mail: ownPages.mail }) });
  await wall.see(() => wall.hub.open("mail", "Your mail"));
  wall.replies["/api/wall"] = () => replied(502, { error: "no picture" });
  await wall.see(() => wall.hub.lock(true));
  assert.deepEqual([wall.is("ld-on"), pageNow(wall), orbit(wall)], [true, [], ["Deals", "Server"]]);
  assert.equal(await walkTo(wall, "ArrowUp"), false);
  await wall.pass(minute);
  assert.equal(wall.is("ld-on"), true);
  const from = await openWall({ locked: true });
  assert.deepEqual([from.is("ld-on"), from.text("ld-title"), orbit(from)], [true, "Locked down", []]);
  assert.ok(from.asked("/api/wall") <= 2, "and doesn't ask for picture after picture");
  fine(wall);
  fine(from);
});

test("guest mode takes a private page and what's private off the orbit at once, asks for guest mode's picture, and shows guests on Jarvis", async () => {
  const wall = await openWall({ details: detailsFor({ mail: ownPages.mail }) });
  await wall.see(() => wall.hub.open("mail", "Your mail"));
  assert.deepEqual(pageNow(wall), ["gm-shown"]);
  await wall.see(() => {
    wall.hub.picture = { ...wall.hub.picture, mode: "guest", items: [wallItem()] };
    Object.assign(wall.hub, { privateNow: ["mail", "deals"], page: null });
    wall.hub.moved();
  });
  assert.deepEqual([pageNow(wall), orbit(wall), wall.text("label")], [[], ["Server"], "Guest mode"], "within the same look, not up to half a minute later");
  assert.doesNotMatch(wall.text("stage"), /Reading mail/);
  fine(wall);
});

test("a page's details read before guest mode are never drawn in it", async () => {
  const shelf = fixture("wall-mail", "fixture");
  const wall = await openWall({ details: { mail: shelf } });
  await wall.see(() => wall.hub.open("mail", "Your mail"));
  assert.deepEqual(pageNow(wall), ["gm-shown"]);
  wall.hub.details.mail = () => replied(403, { error: "private in guest mode" });
  wall.hub.picture = { ...wall.hub.picture, mode: "guest" };
  await wall.pass(30 * second);
  assert.deepEqual(pageNow(wall), [], "what was read before is let go with the mode, whoever asks");
  fine(wall);
});

test("a wall that isn't logged in shows a pairing code, waits for the phone, then starts by itself", async () => {
  let state = "waiting";
  const wall = await openWall({ refused: true, replies: { "POST /api/wall/pair": { code: "123456", seconds: 300 }, "GET /api/wall/pair": () => new Promise((resolve) => setTimeout(() => resolve({ state, seconds: 280 }), 2 * second)) } });
  assert.deepEqual([wall.shown("login"), wall.text("pair-code")], [true, "123 456"]);
  const asked = wall.asked("/api/wall/pair", "POST");
  await wall.pass(6 * second);
  assert.equal(wall.asked("/api/wall/pair", "POST"), asked, "one code, not a new one at every look");
  wall.hub.refused = false;
  state = "paired";
  await wall.pass(3 * second);
  assert.deepEqual([wall.shown("login"), wall.text("pair-code"), orbit(wall)], [false, "", ["Deals", "Server"]]);
  fine(wall);
});

test("a screen that's no longer let in covers what was up at once and starts again with nothing, in either look and on the phone's copy, and only once", async () => {
  for (const [picture, search] of /** @type {[Record<string, unknown>, string][]} */ ([[newLook, ""], [{ remote: true }, ""], [{ wand: true, touch: true }, "?touch=1"]])) {
    const wall = await openWall({ picture, search, looks, replies: { "POST /api/wall/pair": { code: "123456", seconds: 300 } } });
    await wall.pass(second);
    assert.deepEqual([wall.is("lg-on"), wall.reloads()], [false, 0]);
    wall.hub.refused = true;
    await wall.see(() => wall.hub.changes.stir());
    assert.deepEqual([wall.is("lg-on"), wall.reloads()], [true, 1], search);
    await wall.pass(minute);
    assert.deepEqual([wall.reloads(), wall.asked("/api/wall/pair", "POST")], [1, 0], "the code is for the page that starts again to ask for");
    fine(wall);
  }
  const fresh = await openWall({ refused: true, replies: { "POST /api/wall/pair": { code: "123456", seconds: 300 } } });
  await fresh.pass(minute);
  assert.deepEqual([fresh.is("lg-on"), fresh.reloads(), fresh.shown("login"), fresh.text("pair-code")], [false, 0, true, "123 456"], "a screen that has read nothing has nothing to let go");
  assert.match(readFileSync(new URL("./wall.css", import.meta.url), "utf8"), /^body\.lg-on > :not\(#login\) \{\n  display: none !important;\n\}$/m);
});

test("pairing that's closed, or a code that runs out, is said and tried again", async () => {
  let closed = true;
  let codes = 0;
  const wall = await openWall({ refused: true, replies: { "POST /api/wall/pair": () => (closed ? replied(409, { error: "closed" }) : { code: `11111${++codes}`, seconds: 300 }), "GET /api/wall/pair": () => new Promise((resolve) => setTimeout(() => resolve({ state: "gone", seconds: 0 }), 20 * second)) } });
  assert.equal(wall.text("pair-code"), "");
  assert.notEqual(wall.text("login-message"), "");
  closed = false;
  await wall.pass(6 * second);
  assert.equal(wall.text("pair-code"), "111 111");
  await wall.pass(21 * second);
  assert.equal(wall.text("pair-code"), "111 112");
  fine(wall);
});

test("with the TV's remote the arrows bring up a pointer, OK opens what it's on, Back closes it, and none of it works with WALL_REMOTE off", async () => {
  const wall = await openWall({ picture: { remote: true } });
  assert.equal(wall.shown("pointer"), false);
  assert.deepEqual([await walkTo(wall, "ArrowUp"), wall.shown("pointer")], [true, true]);
  await wall.key("Enter");
  const title = cardNow(wall);
  assert.ok(title === "2" || title === "9/9", `${title}`);
  assert.equal(wall.byId("stage").classList.contains("opened"), true);
  await wall.key("Backspace");
  assert.equal(cardNow(wall), null);
  await wall.pass(10 * second);
  assert.equal(wall.shown("pointer"), false, "and the pointer goes when it's left alone");
  const without = await openWall();
  assert.equal(await walkTo(without, "ArrowUp"), false);
  assert.equal(without.shown("pointer"), false);
  fine(wall);
  fine(without);
});

test("the corners' set-up opens on F, Escape puts them back, and Save keeps them on this screen", async () => {
  const wall = await openWall();
  await wall.key("f");
  assert.deepEqual([wall.shown("setup"), wall.is("fitting")], [true, true]);
  await wall.click(wall.page.querySelectorAll(".handle")[0]);
  await wall.key("ArrowRight", { shiftKey: true });
  await wall.key("Escape");
  assert.deepEqual([wall.shown("setup"), wall.is("fitting"), wall.stored.size], [false, false, 0]);
  await wall.key("F");
  await wall.click(wall.page.querySelectorAll(".handle")[0]);
  await wall.key("ArrowRight", { shiftKey: true });
  await wall.click("fit-save");
  assert.equal(wall.shown("setup"), false);
  assert.equal(wall.stored.size, 1);
  const stored = Object.fromEntries(wall.stored);
  const again = await openWall({ stored });
  assert.notEqual(again.byId("stage").style.transform, (await openWall()).byId("stage").style.transform, "and the next time the wall opens it's fitted as it was left");
  fine(wall);
  fine(again);
});

test("Save says why when the main wall is folded and another surface is picked, and keeps nothing", async () => {
  const wall = await openWall({ picture: { surfaces: true } });
  const press = async (/** @type {string} */ words) => {
    const button = wall.page.querySelectorAll(".sf-bar button").find((/** @type {any} */ one) => one.textContent === words);
    assert.ok(button, words);
    await wall.click(button);
  };
  await wall.key("f");
  await press("Add a clock");
  await press("Main wall");
  await wall.click(wall.page.querySelectorAll(".handle")[0]);
  for (let step = 0; step < 200 && wall.text("setup-message") === ""; step++) await wall.key("ArrowRight", { shiftKey: true });
  assert.match(wall.text("setup-message"), /folds over itself/);
  await press("2: Clock");
  assert.equal(wall.text("setup-message"), "");
  await wall.click("fit-save");
  assert.match(wall.text("setup-message"), /^The main wall's shape folds over itself or is too small, so nothing's saved/);
  assert.deepEqual([wall.shown("setup"), wall.stored.size], [true, 0]);
  fine(wall);
});

test("something new on the orbit is welcomed once, and nothing is on the wall's first picture", async () => {
  const wall = await openWall();
  assert.equal(wall.shown("middle"), false);
  wall.hub.picture = { ...wall.hub.picture, items: [wallItem(), wallItem({ key: "deals", label: "Deals", value: "2" }), wallItem({ key: "reminder", label: "Reminder", value: "10:00", note: "bins" })] };
  await wall.pass(31 * second);
  assert.deepEqual(orbit(wall), ["Deals", "Server"]);
  assert.match(wall.text("middle"), /10:00/, "the new one is in the middle first");
  await wall.pass(20 * second);
  assert.deepEqual(orbit(wall), ["Deals", "Reminder", "Server"]);
  fine(wall);
});

test("answers that make no sense never stop the wall: it counts them as missed, keeps what it had and carries on", async () => {
  const wall = await openWall();
  for (const nonsense of [null, [], "x", 5, {}, { items: null }, { items: [], timers: 3 }]) {
    wall.replies["/api/wall"] = () => nonsense;
    await wall.pass(40 * second);
    assert.deepEqual(orbit(wall), ["Deals", "Server"], JSON.stringify(nonsense));
  }
  const wallReply = wall.hub.replies()["/api/wall"];
  wall.replies["/api/wall"] = wallReply;
  await wall.pass(7 * second);
  for (const id of Object.keys(ownPages)) {
    for (const nonsense of [{}, { kind: id }, [], "x", null]) {
      wall.hub.details[id] = nonsense;
      await wall.see(() => wall.hub.open(id, id));
      assert.deepEqual(pageNow(wall), [], `${id} ${JSON.stringify(nonsense)}`);
    }
  }
  await wall.see(() => wall.hub.back());
  assert.equal(wall.text("label"), "Waiting");
  fine(wall);
});

test("the wall stops asking while nobody's logged in, and a tab that's hidden and shown again goes on as before", async () => {
  const wall = await openWall();
  wall.page.hidden = true;
  wall.page.dispatchEvent(pageEvent("visibilitychange"));
  await wall.pass(minute);
  wall.page.hidden = false;
  wall.page.dispatchEvent(pageEvent("visibilitychange"));
  await wall.see(() => wall.hub.say({ activity: "listening" }));
  assert.equal(wall.text("label"), "Listening");
  wall.hub.refused = true;
  wall.replies["POST /api/wall/pair"] = () => replied(409, { error: "closed" });
  await wall.see(() => wall.hub.changes.stir());
  assert.equal(wall.shown("login"), true);
  wall.forget();
  await wall.pass(2 * minute);
  assert.equal(wall.asked("/api/wall") + wall.asked("/api/wall/jarvis"), 0);
  fine(wall);
});

test("while a page covers the wall the remote's pointer reaches nothing behind it, whichever page it is, and reaches it again once it's gone", async () => {
  const list = { ...ownPages, ...builtPages };
  const wall = await openWall({ picture: { remote: true }, details: detailsFor(list) });
  const reaching = () => wall.byId("bubble").classList.contains("on");
  assert.equal(await walkTo(wall, "ArrowUp"), true);
  for (const id of Object.keys(list)) {
    await wall.see(() => wall.hub.open(id, id));
    await wall.pass(second);
    await wall.key("ArrowUp");
    await wall.key("ArrowDown");
    assert.equal(reaching(), false, id);
    await wall.see(() => wall.hub.back());
    await wall.key("ArrowUp");
    await wall.key("ArrowDown");
    assert.equal(reaching(), true, `back from ${id}`);
  }
  fine(wall);
});

test("a card Claude puts up is drawn, goes when the wall goes back, and one that's private goes the moment guests are here", async () => {
  const card = { from: "claude-code", id: "test-card", title: "Test card", private: true, seconds: 120, ageMs: 0, body: { parts: [{ type: "text", text: "Milk and bread" }] } };
  let guests = false;
  const wall = await openWall({ replies: { "/api/wall/canvas": () => ({ id: "canvas", at: "", details: guests ? null : card }) } });
  const drawn = () => wall.drawn.filter((one) => one.name === "drawCanvas").length;
  await wall.see(() => wall.hub.open("canvas", "A card"));
  await wall.pass(second);
  assert.deepEqual([pageNow(wall), drawn() > 0], [["cv-shown"], true]);
  assert.match(JSON.stringify(wall.drawn.findLast((one) => one.name === "drawCanvas")?.given[1]), /Milk and bread/);
  await wall.see(() => wall.hub.back());
  assert.deepEqual(pageNow(wall), []);
  await wall.see(() => wall.hub.open("canvas", "A card"));
  await wall.pass(second);
  guests = true;
  wall.hub.picture = { ...wall.hub.picture, mode: "guest" };
  await wall.pass(30 * second);
  assert.deepEqual([pageNow(wall), wall.text("cv-box")], [["cv-shown"], "That card isn't on the wall any more."]);
  fine(wall);
});

/**
 * @param {string} id
 * @param {string[]} tabs
 * @returns {import("./wall-look-pen.js").LookPage}
 */
function lookPage(id, tabs) {
  return { kind: "look", id, title: `The ${id} page`, under: "Made up", bar: "tabs", at: "", opens: tabs[0], guest: false, tabs: tabs.map((tab) => ({ id: tab, name: tab, body: { kick: tab, big: tab, sub: "", rows: [["One", "1"]], state: "ok", tone: "watch", draw: null } })) };
}

/** @param {Record<string, unknown>} [more] */
function lookHome(more = {}) {
  return { kind: "home", home: lookPage("home", ["next", "server"]), notes: [], morning: null, leave: null, night: null, ...more };
}

const looks = { home: lookHome(), ...Object.fromEntries(Object.keys(oldPlaces).map((id) => [id, lookPage(id, [...new Set([id, ...Object.keys(oldPlaces[id]), ...(id === "sky" ? ["moon"] : [])])])])) };

/** @param {Wall} wall */
function frameNow(wall) {
  const last = wall.drawn.findLast((one) => one.name === "drawFrame" || one.name === "forgetFrame");
  return last?.name === "drawFrame" && wall.shown("look") ? last.given[1] : null;
}

const newLook = { look: "new", remote: true };

/** @param {Wall} wall @param {string} name @returns {any} */
function part(wall, name) {
  return wall.page.querySelector(`.${name}`);
}

/** @param {Wall} wall @returns {string | null} */
function ringNow(wall) {
  const ring = part(wall, "ct-ring");
  return ring === null || ring.hidden ? null : ring.style.transform;
}

/** @param {number} left @returns {string} */
function ringAt(left) {
  return `translate(${Math.round((left * 2) / 3 - 5)}px, 627px)`;
}

/** @param {Wall} wall @returns {string} */
function stripNow(wall) {
  const strip = part(wall, "ct-strip");
  return strip === null || strip.hidden ? "" : strip.textContent;
}

test("in the new look Home, every page of it and each of its tabs are drawn there with everything old put away, and what never got a new drawing opens in its old one", async () => {
  const old = { ...ownPages, ...builtPages };
  const wall = await openWall({ picture: newLook, details: detailsFor(old), looks });
  await wall.pass(second);
  assert.equal(frameNow(wall)?.page.id, "home");
  assert.deepEqual(pageNow(wall), ["lk-on"]);
  for (const [id, tabs] of Object.entries(oldPlaces)) {
    for (const tab of [undefined, ...Object.keys(tabs)]) {
      await wall.see(() => wall.hub.open(id, id, { tab }));
      await wall.pass(second);
      const frame = frameNow(wall);
      assert.deepEqual([frame?.page.id, frame?.tab.id, pageNow(wall), cardNow(wall)], [id, tab ?? id, ["lk-on"], null], `${id} ${tab}`);
    }
  }
  for (const [id, { shows }] of Object.entries(old)) {
    if (Object.hasOwn(oldPlaces, id)) continue;
    await wall.see(() => wall.hub.open(id, id));
    await wall.pass(second);
    assert.deepEqual([pageNow(wall).filter((/** @type {string} */ name) => name !== "ps-on"), frameNow(wall), wall.shown("look")], [[shows], null, false], id);
  }
  await wall.see(() => wall.hub.back());
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, pageNow(wall)], ["home", ["lk-on"]]);
  fine(wall);
});

test("a wall that was in the new look opens in it, before the hub has said a word, and nothing of the old one shows while the page loads", async () => {
  const kept = "home-hub-wall-look-last";
  const hung = { "/api/wall": () => new Promise(() => {}) };
  const again = await openWall({ picture: newLook, looks, stored: { [kept]: "new" }, replies: hung });
  await again.pass(second);
  assert.deepEqual([frameNow(again)?.page.id, pageNow(again), again.is("starting")], ["home", ["lk-on"], false], "the picture hasn't come and it's there already");
  fine(again);
  const first = await openWall({ picture: newLook, looks });
  await first.pass(second);
  assert.equal(first.stored.get(kept), "new", "the first time it's remembered");
  fine(first);
  const back = await openWall({ looks, stored: { [kept]: "new" } });
  await back.pass(second);
  assert.deepEqual([back.stored.has(kept), pageNow(back)], [false, []], "a hub set back to the old look has it from its first answer");
  fine(back);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<body class="phase-daytime starting">/);
  assert.match(readFileSync(new URL("./wall-look.css", import.meta.url), "utf8"), /body\.starting #stage > \* \{\s+visibility: hidden;/);
});

test("in the new look the old Home is never drawn behind a page that never got a new drawing: what was up stays, then One moment, then the page", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  for (const id of ["mail", "mission", "football", "built"]) {
    /** @type {(details: unknown) => void} */
    let answer = () => undefined;
    wall.hub.details[id] = () => new Promise((resolve) => (answer = resolve));
    await wall.see(() => wall.hub.open(id, `The ${id}`));
    await wall.pass(300);
    assert.deepEqual([frameNow(wall)?.page.id, wall.is("lk-behind"), wall.shown("card")], ["home", true, false], id);
    await wall.pass(second);
    assert.deepEqual([frameNow(wall)?.body.big, frameNow(wall)?.body.state, wall.text("wr-note")], ["One moment", "waiting", ""], id);
    await wall.see(() => answer(detailsFor({ ...ownPages, ...builtPages })[id]));
    await wall.pass(second);
    assert.deepEqual([pageNow(wall), wall.shown("look"), wall.is("lk-behind"), orbit(wall)], [[{ ...ownPages, ...builtPages }[id].shows], false, true, []], id);
    await wall.see(() => wall.hub.back());
    await wall.pass(second);
    assert.deepEqual([frameNow(wall)?.page.id, pageNow(wall), wall.is("lk-behind"), orbit(wall)], ["home", ["lk-on"], false, []], id);
  }
  wall.hub.details.mail = detailsFor(ownPages).mail;
  await wall.see(() => wall.hub.open("mail", "Your mail"));
  await wall.pass(second);
  await wall.see(() => wall.hub.say({ ringing: { state: "ringing", ms: 0, limit: 30, sends: 1, failed: 0, seconds: null } }));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, wall.shown("look")], ["phone", true], "his phone ringing goes over one of these too");
  await wall.see(() => wall.hub.say({ ringing: null }));
  await wall.pass(second);
  assert.deepEqual([pageNow(wall), wall.shown("look")], [["gm-shown"], false]);
  const css = readFileSync(new URL("./wall-look.css", import.meta.url), "utf8");
  const hidden = /body\.lk-behind #stage > :is\(([^)]+)\) \{\n  display: none !important;/.exec(css)?.[1].split(", ") ?? [];
  for (const one of ["top", "clock", "system", "jarvis", "middle", "music", "music-side", "lu", "standby", "standby-sweep", "quiet", "morning", "ln-page", "card", "g9-burst", "g9-layer", "wx-top", "ns-back"]) assert.ok(hidden.includes(`.${one}`), one);
  fine(wall);
});

test("in the new look a page that can't be opened says so there, whatever's wrong, keeps trying, comes up by itself, and Back works", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  const cant = () => [frameNow(wall)?.body.kick, frameNow(wall)?.body.big, frameNow(wall)?.body.state, wall.shown("card"), orbit(wall)];
  const said = ["Can’t open it yet", "Your email", "failed", false, []];
  const broken = { gone: () => replied(404, { error: "no" }), down: () => replied(502, null), odd: () => ({ id: "mail", at: "", details: { kind: "nonsense" } }), hung: (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, stop) => signal?.addEventListener("abort", () => stop(new Error("stopped waiting")))) };
  for (const [name, reply] of Object.entries(broken)) {
    wall.replies["/api/wall/pages/mail"] = /** @type {any} */ (reply);
    await wall.see(() => wall.hub.open("mail", "Your email"));
    await wall.pass(12 * second);
    assert.deepEqual(cant(), said, name);
    const asked = wall.asked("/api/wall/pages/mail");
    await wall.pass(50 * second);
    assert.deepEqual(cant(), said, `${name}, and it doesn't flicker back to One moment at each try`);
    assert.ok(wall.asked("/api/wall/pages/mail") > asked, name);
    delete wall.replies["/api/wall/pages/mail"];
    wall.hub.details.mail = detailsFor(ownPages).mail;
    await wall.pass(41 * second);
    assert.deepEqual([pageNow(wall), wall.shown("look")], [["gm-shown"], false], `${name}, mended`);
    await wall.see(() => wall.hub.back());
    await wall.pass(second);
    assert.deepEqual([frameNow(wall)?.page.id, wall.shown("look")], ["home", true], name);
    await wall.pass(minute + second);
  }
  wall.built(false);
  wall.hub.details.football = detailsFor(builtPages).football;
  await wall.see(() => wall.hub.open("football", "Football", { shownMs: 10 * minute }));
  await wall.pass(2 * second);
  assert.deepEqual([frameNow(wall)?.body.big, frameNow(wall)?.body.state, pageNow(wall)], ["Football", "failed", ["lk-on"]]);
  await wall.pass(2 * minute);
  assert.equal(noteNow(wall), notBuiltNote);
  wall.built();
  await wall.pass(62 * second);
  assert.deepEqual([pageNow(wall), noteNow(wall)], [["fb-shown"], ""]);
  fine(wall);
});

test("in the new look a card or a page from Claude that's slow or can't be read is waited for there too, and what the wall says of one that's gone is still said", async () => {
  const card = { from: "claude-code", id: "test-card", title: "Test card", private: false, seconds: 120, ageMs: 0, body: { parts: [{ type: "text", text: "Milk and bread" }] } };
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  for (const [id, path] of [["canvas", "/api/wall/canvas"], ["claudepage", "/api/wall/claudepage"]]) {
    wall.replies[path] = () => new Promise(() => undefined);
    await wall.see(() => wall.hub.open(id, "From Claude"));
    await wall.pass(2 * second);
    assert.deepEqual([frameNow(wall)?.body.big, wall.shown("look")], ["One moment", true], id);
    await wall.see(() => wall.hub.back());
    wall.replies[path] = () => replied(502, null);
    await wall.see(() => wall.hub.open(id, "From Claude"));
    await wall.pass(2 * second);
    assert.deepEqual([frameNow(wall)?.body.kick, frameNow(wall)?.body.big, frameNow(wall)?.body.state], ["Can’t open it yet", "From Claude", "failed"], id);
    wall.replies[path] = () => ({ id, at: "", details: id === "canvas" ? card : null });
    await wall.pass(6 * second);
    assert.deepEqual([pageNow(wall), wall.shown("look"), wall.is("lk-behind")], [[id === "canvas" ? "cv-shown" : "cp-shown"], false, true], id);
    if (id === "claudepage") assert.equal(wall.text("cp-view"), "That page isn't on the wall any more.");
    await wall.see(() => wall.hub.back());
    await wall.pass(second);
    assert.equal(frameNow(wall)?.page.id, "home");
  }
  fine(wall);
});

test("a screen that has never been opened starts in the new look when the hub isn't there to say, never on the old Home, and goes to the old look if that's what the hub says", async () => {
  const wall = await openWall({ picture: newLook, looks, away: true });
  await wall.pass(5 * second);
  assert.deepEqual([frameNow(wall)?.body.kick, frameNow(wall)?.body.big, wall.is("starting"), wall.text("label")], ["No answer", "From the hub", false, "Jarvis is off"]);
  assert.equal(wall.is("lk-behind"), false);
  wall.hub.away = false;
  await wall.pass(10 * second);
  assert.equal(frameNow(wall)?.body.big, "next");
  const old = await openWall({ away: true });
  await old.pass(5 * second);
  old.hub.away = false;
  await old.pass(10 * second);
  assert.deepEqual([old.shown("look"), orbit(old)], [false, ["Deals", "Server"]]);
  const asked = await openWall({ away: true, search: "?look=old" });
  await asked.pass(5 * second);
  assert.equal(asked.shown("look"), false, "one that was asked for the old look has it from the start");
  for (const one of [wall, old, asked]) fine(one);
});

test("in the new look lockdown is on the new ground with the clock and the same words, whether it starts locked or a page was up, dimmed at bedtime, and empty again after", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  await wall.see(() => wall.hub.open("sky", "sky"));
  await wall.pass(second);
  assert.deepEqual([wall.shown("lk-locked"), wall.text("lk-locked-title"), wall.text("lk-locked-clock")], [false, "", ""]);
  await wall.see(() => wall.hub.lock(true));
  assert.deepEqual([wall.shown("lk-locked"), wall.text("lk-locked-title"), wall.text("lk-locked-hint"), wall.text("lk-locked-clock") === wall.text("clock"), wall.shown("look")], [true, "Locked down", "Only the phone can undo it", true, false]);
  assert.equal(wall.byId("lk-locked").classList.contains("lk-dim"), false);
  await wall.see(() => wall.hub.lock(false));
  await wall.pass(2 * second);
  assert.deepEqual([wall.shown("lk-locked"), wall.text("lk-locked-title"), frameNow(wall)?.page.id], [false, "", "home"]);
  fine(wall);
  const from = await openWall({ locked: true });
  await from.pass(second);
  assert.equal(from.shown("lk-locked"), false, "a wall in its old look keeps the old one");
  assert.equal(from.text("ld-title"), "Locked down");
  for (const phase of ["daytime", "bedtime"]) {
    const one = await openWall({ locked: true, replies: { "/api/wall": () => wallPicture({ ...newLook, items: [], lockdown: true, phase }) } });
    await one.pass(second);
    assert.deepEqual([one.shown("lk-locked"), one.byId("lk-locked").classList.contains("lk-dim"), one.stored.get("home-hub-wall-look-last")], [true, phase === "bedtime", "new"], phase);
    fine(one);
  }
  fine(from);
});

test("pairing is in the new look unless the screen was asked for the old one, says what to do with a code only while there's one, and shows nothing of the wall behind it", async () => {
  const paired = { "GET /api/wall/pair": () => new Promise((resolve) => setTimeout(() => resolve({ state: "waiting", seconds: 100 }), 20 * second)) };
  const wall = await openWall({ refused: true, picture: newLook, looks, stored: { "home-hub-wall-look-last": "new" }, replies: { "POST /api/wall/pair": { code: "123456", seconds: 300 }, ...paired } });
  assert.deepEqual([wall.byId("login").classList.contains("lk-login"), wall.is("pairing"), wall.shown("login-how"), wall.text("pair-code"), wall.text("login-message")], [true, true, true, "123 456", "This code works for 5 more minutes."]);
  const asked = wall.hub.lookAsks.length;
  await wall.pass(2 * second);
  assert.equal(wall.text("login-message"), "This code works for 4 more minutes.", "it counts down by itself, not once every answer");
  await wall.pass(90 * second);
  assert.equal(wall.hub.lookAsks.length, asked, "nothing else is asked for while it isn't let in");
  assert.match(readFileSync(new URL("./wall.css", import.meta.url), "utf8"), /^body\.pairing #stage \{\n  visibility: hidden;\n\}$/m);
  const old = await openWall({ refused: true, search: "?look=old", replies: { "POST /api/wall/pair": () => replied(409, {}) } });
  assert.deepEqual([old.byId("login").classList.contains("lk-login"), old.shown("login-how"), old.text("pair-code")], [false, false, ""], "with no code there's none to type");
  assert.match(old.text("login-message"), /^Pairing is closed/);
  for (const one of [wall, old]) fine(one);
});

test("with the hub gone while a code's up the screen says so, never goes on promising the code, and lets it go when its time's up", async () => {
  let gone = false;
  const wall = await openWall({ refused: true, picture: newLook, looks, replies: { "POST /api/wall/pair": () => (gone ? offline : { code: "123456", seconds: 300 }), "GET /api/wall/pair": () => new Promise((resolve, reject) => setTimeout(() => (gone ? reject(new Error("gone")) : resolve({ state: "waiting", seconds: 200 })), 2 * second)) } });
  await wall.pass(5 * second);
  assert.match(wall.text("login-message"), /^This code works for/);
  gone = true;
  await wall.pass(6 * second);
  assert.deepEqual([wall.text("pair-code"), wall.text("login-message")], ["123 456", "Couldn't reach the hub. Trying again in a moment."]);
  await wall.pass(4 * minute);
  assert.deepEqual([wall.text("pair-code"), wall.shown("login-how"), wall.text("login-message")], ["", false, "Couldn't reach the hub. Trying again in a moment."]);
  gone = false;
  await wall.pass(8 * second);
  assert.match(wall.text("login-message"), /^This code works for/);
  fine(wall);
});

test("asked for its picture, the wall's own page answers, once, and never with a camera or what's asked of Jarvis up", async () => {
  /** @type {any[]} */
  const sent = [];
  const wall = await openWall({ picture: newLook, looks, replies: { "/api/wall/picture/shot": (ask) => (sent.push(ask.body), replied(204, null)) } });
  await wall.pass(second);
  assert.deepEqual(sent, []);
  let n = 0;
  for (const [page, title, why] of [["drive", "Drive mode", "camera"], ["ask", "Ask Jarvis", "talk"]]) {
    await wall.see(() => wall.hub.open(page, title));
    await wall.pass(2 * second);
    const id = `0a1b2c3${n++}`;
    await wall.see(() => wall.hub.say({ picture: { id } }));
    await wall.see(() => wall.hub.say({ picture: { id } }));
    await wall.settle();
    assert.deepEqual(sent.splice(0), [{ id, why }], page);
  }
});

test("a speed check he starts on his phone runs on the wall's own page: it says it's there, how a press went and its pages, then stops", async () => {
  /** @type {any[]} */
  const sent = [];
  const wall = await openWall({ picture: newLook, looks, replies: { "/api/wall/speed": (ask) => (sent.push(ask.body), replied(204, null)) } });
  await wall.pass(second);
  assert.deepEqual([sent, wall.shown("sp-note")], [[], false], "nothing's sent while none is running");
  const id = "0a1b2c3d";
  const told = (/** @type {string} */ doing, /** @type {number} */ n) => wall.see(() => wall.hub.say({ speed: { id, doing, n } }));
  await told("press", 0);
  assert.deepEqual([Object.keys(sent[0]).sort(), sent[0].id, wall.text("sp-note")], [["here", "id", "screen"], id, "Speed check"]);
  await told("press", 1);
  await wall.pass(100);
  await wall.settle();
  assert.deepEqual(Object.keys(sent[1]).sort(), ["drawMs", "id", "n", "screen", "waitMs", "wallMs"]);
  await told("pages", 1);
  await wall.see(() => wall.hub.open("weather", "Weather"));
  await wall.pass(second);
  await wall.see(() => wall.hub.open("server", "Server"));
  await wall.pass(second);
  await told("send", 1);
  const last = sent.at(-1);
  assert.deepEqual(last.wall.pages.map((/** @type {any} */ one) => [one.page, one.openMs !== null]), [["weather", true], ["server", true]]);
  assert.deepEqual(Object.keys(last.wall).sort(), ["fps", "longestMs", "pads", "pages", "secure", "since", "step", "tall", "wide"]);
  assert.ok([last.wall.fps, last.wall.longestMs, last.wall.wide, ...last.wall.pages.flatMap((/** @type {any} */ one) => [one.openMs, one.fps, one.longestMs, one.drawMs])].every(Number.isInteger), JSON.stringify(last.wall));
  const { speed: _speed, ...rest } = wall.hub.jarvis;
  wall.hub.jarvis = rest;
  await wall.see(() => wall.hub.moved());
  assert.equal(wall.shown("sp-note"), false);
  const before = sent.length;
  await wall.pass(5 * second);
  assert.equal(sent.length, before);
  fine(wall);
});

test("in the old look a tab opens its old page, and one that never had an old page is drawn in the new look, then goes with it", async () => {
  const old = { ...ownPages, ...builtPages };
  const wall = await openWall({ details: detailsFor(old), looks });
  await wall.pass(second);
  assert.deepEqual([wall.shown("look"), wall.hub.lookAsks], [false, []], "the old look asks for nothing of the new one's");
  for (const [id, tabs] of Object.entries(oldPlaces)) {
    for (const [tab, page] of Object.entries(tabs)) {
      if (old[page] === undefined) continue;
      await wall.see(() => wall.hub.open(id, id, { tab }));
      await wall.pass(second);
      assert.ok(pageNow(wall).includes(old[page].shows), `${id} ${tab}: ${pageNow(wall)}`);
      assert.equal(wall.shown("look"), false, tab);
    }
  }
  await wall.see(() => wall.hub.open("sky", "sky", { tab: "moon" }));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.tab.id, pageNow(wall)], ["moon", ["lk-on"]]);
  await wall.see(() => wall.hub.open("ask", "ask"));
  await wall.pass(second);
  assert.equal(frameNow(wall)?.page.id, "ask");
  await wall.see(() => wall.hub.back());
  await wall.pass(second);
  assert.deepEqual([wall.shown("look"), pageNow(wall), orbit(wall)], [false, [], ["Deals", "Server"]]);
  fine(wall);
});

/** @param {Wall} wall */
function weatherAsks(wall) {
  return wall.asks.filter((/** @type {any} */ ask) => /\/api\/wall\/(weather|sky|pages)/.test(ask.path));
}

test("in the new look the remote moves one highlight between the tabs and the button, OK chooses it, and Back asks the hub to go back a page", async () => {
  const wall = await openWall({ picture: newLook, looks, replies: { "POST /api/controls/do": { ok: true, page: "home", said: "Home" } } });
  await wall.pass(second);
  assert.equal(ringNow(wall), null, "nothing's highlighted until the remote's picked up");
  await wall.key("ArrowRight");
  assert.deepEqual([frameNow(wall)?.tab.id, ringNow(wall)], ["next", ringAt(300)], "the highlight moves, and the tab waits for OK");
  await wall.key("Enter");
  assert.equal(frameNow(wall)?.tab.id, "server");
  assert.match(stripNow(wall), /Open|Menu/);
  await wall.key("ArrowRight");
  assert.equal(ringNow(wall), ringAt(1560));
  await wall.key("Enter");
  assert.equal(frameNow(wall)?.body.big, "server");
  assert.match(stripNow(wall), /That’ll do/);
  await wall.key("ArrowRight");
  assert.match(stripNow(wall), /Nothing that way/);
  assert.equal(wall.shown("pointer"), false);
  assert.ok(lookFitChip.top + lookFitChip.height < 632, "the fit chip is clear of the tabs and the button");
  await wall.see(() => wall.hub.open("server", "server", { tab: "memory" }));
  await wall.pass(10 * second);
  assert.equal(frameNow(wall)?.tab.id, "memory");
  await wall.key("Escape");
  await wall.settle();
  assert.deepEqual(wall.asks.filter((ask) => ask.path === "/api/controls/do").map((ask) => /** @type {any} */ (ask.body).back), [true]);
  await wall.pass(minute, 2_000);
  assert.deepEqual([ringNow(wall) !== null, stripNow(wall)], [true, ""], "the strip goes first");
  await wall.pass(litMs, 2_000);
  assert.equal(ringNow(wall), null, "and the highlight once it's been left alone");
  fine(wall);
});

test("a screen whose read of the hub has gone dead asks again at the next press, and one that's hidden says so at once, so it never takes the presses", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  const reads = () => wall.asks.filter((ask) => ask.path.startsWith("/api/wall/jarvis"));
  assert.match(reads().at(-1)?.path ?? "", /&screen=[a-z0-9]{12}/);
  wall.hub.hung = true;
  await wall.pass(21 * second);
  const before = reads().length;
  await wall.key("ArrowRight");
  assert.equal(reads().length, before + 1, "the TV's remote was used, so the hub hears which screen it was");
  assert.match(reads().at(-1)?.path ?? "", /&used=\d+/);
  await wall.pass(5 * second);
  wall.hub.hung = false;
  const quiet = reads().length;
  Object.defineProperty(wall.page, "hidden", { value: true, configurable: true });
  wall.page.dispatchEvent(pageEvent("visibilitychange"));
  await wall.settle();
  assert.equal(reads().length, quiet + 1);
  assert.match(reads().at(-1)?.path ?? "", /&hidden=yes/);
  fine(wall);
});

test("wherever the highlight goes the hub hears it within a second or so, even with the TV's own remote, and hears nothing while it stays put", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(5 * second);
  const reads = () => wall.asks.filter((ask) => ask.path.startsWith("/api/wall/jarvis")).map((ask) => /&(lit(?:page)?=[^&]*)/.exec(ask.path)?.[1] ?? null);
  assert.equal(reads().at(-1), null, "nothing's highlighted yet");
  wall.hub.hung = true;
  await wall.key("ArrowRight");
  await wall.pass(1.5 * second);
  const first = reads().at(-1);
  assert.match(first ?? "", /^lit=./);
  await wall.key("ArrowRight");
  await wall.pass(1.5 * second);
  assert.notEqual(reads().at(-1), first);
  const quiet = reads().length;
  await wall.pass(10 * second);
  assert.equal(reads().length, quiet);
  fine(wall);
});

test("a highlight that moves again while the last move's still waiting to be told is told too, though the hub spoke in between", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(5 * second);
  const last = () => wall.asks.filter((ask) => ask.path.startsWith("/api/wall/jarvis")).map((ask) => /&(lit(?:page)?=[^&]*)/.exec(ask.path)?.[1] ?? null).at(-1);
  await wall.key("ArrowRight");
  await wall.pass(300);
  await wall.key("ArrowRight");
  await wall.pass(200);
  await wall.see(() => wall.hub.say({ said: "Hello", saidAgeMs: 0 }));
  const then = last();
  await wall.key("ArrowLeft");
  await wall.pass(2.5 * second);
  assert.match(then ?? "", /^lit=./);
  assert.notEqual(last(), then);
  fine(wall);
});

test("the menu goes at once when the hub's locked down or guests arrive, and what guests may see is asked for afresh", async () => {
  const sections = [{ id: "pages", title: "Every page", tone: "civic", items: [{ id: "page-sky", title: "His own page", do: { open: "sky" } }] }];
  const wall = await openWall({ picture: newLook, looks, replies: { "/api/controls/menu": { sections } } });
  await wall.pass(second);
  const drawer = () => part(wall, "ct-drawer").hidden === false;
  await wall.key("ContextMenu");
  await wall.settle();
  assert.equal(drawer(), true);
  assert.match(part(wall, "ct-drawer").textContent, /Every page/);
  const asked = wall.asked("/api/controls/menu");
  wall.hub.picture = { ...wall.hub.picture, mode: "guest" };
  await wall.pass(31 * second);
  assert.equal(drawer(), false);
  await wall.key("ContextMenu");
  await wall.settle();
  assert.equal(wall.asked("/api/controls/menu"), asked + 1);
  assert.equal(drawer(), true);
  await wall.see(() => wall.hub.lock(true));
  await wall.pass(2 * second);
  assert.equal(drawer(), false);
  await wall.key("ContextMenu");
  await wall.settle();
  assert.equal(drawer(), false, "and it can't be opened while it's locked");
  fine(wall);
});

test("holding the remote's arrow at the edge asks the hub for no more than one read a second, and counts as one press that did nothing", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(5 * second);
  const reads = () => wall.asked("/api/wall/jarvis");
  const before = reads();
  for (let i = 0; i < 60; i++) {
    await wall.key("ArrowDown", { repeat: i > 0 });
    await wall.pass(50, 50);
  }
  assert.ok(reads() - before <= 5, `${reads() - before} reads in 3 seconds`);
  assert.equal(wall.asked("/api/controls/missed", "POST"), 1);
  await wall.pass(5 * second);
  await wall.key("ArrowDown");
  assert.equal(wall.asked("/api/controls/missed", "POST"), 2);
  fine(wall);
});

test("a page the hub sends with nothing on it waits in the new look, and a wall that has never been opened before shows nothing till the hub's first picture", async () => {
  const wall = await openWall({ picture: newLook, looks: { ...looks, sky: { ...lookPage("sky", ["sky"]), tabs: [] } } });
  await wall.pass(second);
  await wall.see(() => wall.hub.open("sky", "sky"));
  await wall.pass(3 * second);
  assert.deepEqual([wall.shown("look"), frameNow(wall)?.page.id], [true, "sky"]);
  fine(wall);
  const first = await openWall({ picture: newLook, looks, away: true });
  assert.equal(first.is("starting"), false, "a hub that isn't there is said");
  fine(first);
});

test("in the new look a question he's waiting on is up for as long as he waits: whole on Home, and over whatever page is open, with how to answer", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  const yes = { say: "“yes, go ahead”", counts: "only in your voice", ms: null, ageMs: 0, from: "room" };
  await wall.see(() => wall.hub.say({ activity: "needs", said: "I want to turn the projector on.", saidAgeMs: 0, yes }));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, frameNow(wall)?.body.sub], ["talk", "“I want to turn the projector on.”"]);
  await wall.see(() => wall.hub.open("weather", "weather"));
  await wall.pass(40 * second);
  assert.deepEqual([frameNow(wall)?.page.id, frameNow(wall)?.caption?.text, frameNow(wall)?.caption?.hint], ["weather", "I want to turn the projector on.", "Say “yes, go ahead”"]);
  await wall.see(() => wall.hub.say({ activity: "needs", said: "It’s dry until six.", saidAgeMs: 0, yes: { ...yes, say: "tap yes", counts: "only on your phone", from: "phone" } }));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.caption?.text, frameNow(wall)?.caption?.hint], ["Jarvis needs a yes or no.", "Tap yes or no on your phone"]);
  await wall.see(() => wall.hub.say({ activity: "waiting", said: null, saidAgeMs: null, yes: undefined }));
  await wall.pass(second);
  assert.equal(frameNow(wall)?.caption, null);
  fine(wall);
});

test("a question he's waiting on stays up over a page that never got a new drawing too, with how to answer, and a lockdown leaves none of his words behind it", async () => {
  const wall = await openWall({ picture: newLook, looks, details: detailsFor(ownPages) });
  await wall.pass(second);
  await wall.see(() => wall.hub.open("mail", "Your mail"));
  await wall.pass(second);
  const caption = () => [wall.shown("caption"), wall.text("caption-text"), wall.text("caption-say"), wall.shown("caption-say")];
  assert.deepEqual([pageNow(wall), caption()], [["gm-shown"], [false, "", "", false]]);
  const yes = { say: "“yes, go ahead”", counts: "only in your voice", ms: null, ageMs: 0, from: "room" };
  await wall.see(() => wall.hub.say({ activity: "needs", said: "I want to turn the projector on.", saidAgeMs: 0, yes }));
  await wall.pass(40 * second);
  assert.deepEqual([pageNow(wall), caption()], [["gm-shown"], [true, "I want to turn the projector on.", "Say “yes, go ahead”", true]]);
  await wall.see(() => wall.hub.say({ activity: "needs", said: "Something typed.", saidAgeMs: 0, yes: { ...yes, say: "tap yes", counts: "only on your phone", from: "phone" } }));
  await wall.pass(second);
  assert.deepEqual(caption(), [true, "Jarvis needs a yes or no.", "Tap yes or no on your phone", true]);
  await wall.see(() => wall.hub.say({ activity: "waiting", said: null, saidAgeMs: null, yes: undefined }));
  await wall.pass(second);
  assert.deepEqual([wall.shown("caption"), wall.shown("caption-say")], [false, false]);
  await wall.see(() => wall.hub.say({ activity: "speaking", said: "Two of them are from the garage.", saidAgeMs: 0 }));
  await wall.pass(second);
  assert.equal(wall.text("caption-text"), "Two of them are from the garage.");
  await wall.see(() => wall.hub.lock(true));
  assert.equal(wall.text("caption-text"), "");
  fine(wall);
});

test("at rest there's the big clock, and with the hub gone nothing says which day it was", async () => {
  const wall = await openWall({ picture: { ...newLook, standby: 5, day: "Tuesday morning" }, looks });
  await wall.pass(6 * minute);
  assert.deepEqual([frameNow(wall)?.page.id, frameNow(wall)?.page.under], ["standby", "Tuesday morning"]);
  assert.equal(frameNow(wall)?.clock, "", "the big one is drawn");
  wall.hub.away = true;
  await wall.pass(2 * minute);
  assert.deepEqual([frameNow(wall)?.page.id, frameNow(wall)?.page.under], ["standby", ""]);
  fine(wall);
});

test("in the new look what he says is the whole page with nothing else up and a caption over a page that is, Jarvis and the old orbit do nothing behind it, and nothing asks for the old weather or details", async () => {
  const wall = await openWall({ picture: { ...newLook, weatherTop: "on", sky: true, music: { progressMs: 1, durationMs: 2, device: null, next: [] }, playing: { title: "A song", by: "A band" } }, looks });
  await wall.pass(second);
  await wall.see(() => wall.hub.say({ activity: "speaking", said: "Dry, sir.", saidAgeMs: 0 }));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, frameNow(wall)?.body.big, frameNow(wall)?.caption], ["talk", "Dry, sir", null]);
  await wall.see(() => wall.hub.open("weather", "weather"));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, frameNow(wall)?.caption?.text], ["weather", "Dry, sir."]);
  assert.equal(wall.shown("caption"), false);
  assert.equal(wall.is("music-on"), false);
  assert.deepEqual(orbit(wall), []);
  await wall.pass(6 * minute);
  assert.deepEqual(weatherAsks(wall), []);
  fine(wall);
});

test("locked down in the new look, the drawing goes at once, nothing it read is kept, and it comes back by itself", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  await wall.see(() => wall.hub.lock(true));
  await wall.pass(second);
  assert.deepEqual([wall.shown("look"), frameNow(wall), wall.is("ld-on"), wall.text("ld-title")], [false, null, true, "Locked down"]);
  const asked = wall.hub.lookAsks.length;
  await wall.pass(2 * minute);
  assert.equal(wall.hub.lookAsks.length, asked, "and nothing's asked for while it's locked");
  await wall.see(() => wall.hub.lock(false));
  await wall.pass(5 * second);
  assert.equal(frameNow(wall)?.page.id, "home");
  fine(wall);
});

test("in the new look the wall rests and sleeps on one still page, and wakes for a page", async () => {
  const wall = await openWall({ picture: { ...newLook, standby: 5 }, looks });
  await wall.pass(second);
  await wall.pass(6 * minute, 2_000);
  const rest = frameNow(wall);
  assert.deepEqual([rest?.page.id, rest?.dim, rest?.moves, rest?.body.big], ["standby", true, false, "next"]);
  await wall.see(() => wall.hub.open("sky", "sky"));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, frameNow(wall)?.dim], ["sky", false]);
  const night = await openWall({ picture: { ...newLook, phase: "bedtime" }, looks });
  await night.pass(second);
  assert.deepEqual([frameNow(night)?.page.id, frameNow(night)?.dim, frameNow(night)?.moves, frameNow(night)?.body.big], ["standby", true, false, ""]);
  const told = await openWall({ picture: { ...newLook, phase: "bedtime" }, looks: { ...looks, home: lookHome({ night: lookPage("night", ["night"]) }) } });
  await told.pass(second);
  assert.equal(frameNow(told)?.page.id, "night");
  for (const one of [wall, night, told]) fine(one);
});

test("with the hub gone since last night the wall doesn't go on saying goodnight all day, or name a day that's over", async () => {
  const wall = await openWall({ picture: { ...newLook, phase: "bedtime", day: "Monday night", standby: 5 }, looks });
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.title, frameNow(wall)?.page.under], ["Goodnight", "Monday night"]);
  wall.hub.away = true;
  wall.hub.changes.stir();
  await wall.pass(10 * minute, 2_000);
  assert.deepEqual([frameNow(wall)?.page.title, frameNow(wall)?.page.under, frameNow(wall)?.dim], ["Goodnight", "", true], "still night, and still dim");
  const seen = new Map();
  for (let hour = 0; hour < 24; hour++) {
    await wall.pass(60 * minute, 3_000);
    seen.set(Number(wall.text("clock").slice(0, 2)), [frameNow(wall)?.page.title, frameNow(wall)?.page.under]);
  }
  for (const [hour, [title, under]] of seen) assert.deepEqual([title, under], [hour >= 12 && hour < 20 ? "Home Hub" : "Goodnight", ""], `at ${hour}`);
  assert.equal(seen.size, 24);
  wall.hub.away = false;
  await wall.pass(2 * minute);
  assert.equal(frameNow(wall)?.page.under, "Monday night");
  fine(wall);
});

test("resting before its drawing is in, the wall still has the clock, at the top, and only one once it is", async () => {
  const clocks = (/** @type {Wall} */ wall) => [frameNow(wall)?.page.id, frameNow(wall)?.clock === wall.text("clock"), frameNow(wall)?.clock];
  const wall = await openWall({ picture: { ...newLook, phase: "bedtime" }, looks, missing: "wall-look-standby" });
  await wall.pass(second);
  assert.deepEqual(clocks(wall).slice(0, 2), ["standby", true]);
  wall.found();
  await wall.pass(6 * second);
  assert.deepEqual(clocks(wall), ["standby", false, ""], "the drawing has it, big");
  fine(wall);
});

test("Good morning and Leave now come up by themselves in the new look, a page goes over them, and Good morning goes away once he's up and says so", async () => {
  const morning = { phase: "up", at: "08:05", snoozedUntil: null };
  const wall = await openWall({ picture: { ...newLook, morning }, looks: { ...looks, home: lookHome({ morning: lookPage("morning", ["today", "slept"]) }) } });
  await wall.pass(second);
  assert.equal(frameNow(wall)?.page.id, "morning");
  await wall.key("ArrowRight");
  await wall.key("Enter");
  assert.equal(frameNow(wall)?.tab.id, "slept");
  await wall.see(() => wall.hub.back());
  await wall.pass(second);
  assert.equal(frameNow(wall)?.page.id, "home", "back puts it away");
  const waking = await openWall({ picture: { ...newLook, morning: { ...morning, phase: "speaking" } }, looks: { ...looks, home: lookHome({ morning: lookPage("morning", ["today"]) }) } });
  await waking.pass(second);
  await waking.see(() => waking.hub.open("sky", "sky"));
  await waking.pass(second);
  assert.equal(frameNow(waking)?.page.id, "sky");
  await waking.see(() => waking.hub.back());
  await waking.pass(second);
  assert.equal(frameNow(waking)?.page.id, "morning", "but not while it's still waking him");
  waking.hub.looks.home = lookHome({ morning: lookPage("morning", ["today"]), leave: lookPage("leave", ["howlong"]) });
  await waking.pass(31 * second);
  assert.equal(frameNow(waking)?.page.id, "leave");
  fine(wall);
  fine(waking);
});

test("Back puts Leave now away for what it was for, by the remote or by word, and it comes up again for the next thing to leave for", async () => {
  /** @param {string} name @param {string} time */
  const leaveFor = (name, time) => {
    const page = lookPage("leave", ["howlong", "theway"]);
    return { ...page, tabs: page.tabs.map((tab) => (tab.id === "theway" ? { ...tab, body: { ...tab.body, draw: { kind: "way", end: "marker", name, time } } } : tab)) };
  };
  for (const back of [(/** @type {Wall} */ wall) => wall.key("Escape"), (/** @type {Wall} */ wall) => wall.see(() => wall.hub.back())]) {
    const wall = await openWall({ picture: newLook, looks: { ...looks, home: lookHome({ leave: leaveFor("Dentist", "12:30") }) } });
    await wall.pass(second);
    assert.equal(frameNow(wall)?.page.id, "leave");
    await back(wall);
    await wall.pass(second);
    assert.equal(frameNow(wall)?.page.id, "home", "back puts it away");
    await wall.pass(65 * second);
    assert.equal(frameNow(wall)?.page.id, "home", "and it stays away while it's for the same thing");
    wall.hub.looks.home = lookHome({ leave: leaveFor("Quiz night", "19:00") });
    await wall.pass(31 * second);
    assert.equal(frameNow(wall)?.page.id, "leave", "something else to leave for brings it up again");
    fine(wall);
  }
});

test("the workbench stays on the wall for as long as the hub keeps it up, and a tab picked on a page that came with an answer keeps that one too", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  await wall.see(() => wall.hub.open("bench", "The workbench", { by: "wand" }));
  const bench = /** @type {{ at: number, shownMs?: number }} */ (wall.hub.page);
  for (let gone = 0; gone < 5 * minute; gone += 10 * second) {
    bench.shownMs = Date.now() - bench.at + 2 * minute;
    await wall.pass(10 * second);
  }
  assert.equal(frameNow(wall)?.page.id, "bench");
  await wall.see(() => wall.hub.back());
  await wall.see(() => wall.hub.open("server", "The server", { by: "jarvis", shownMs: 20 * second, tab: "server" }));
  await wall.pass(10 * second);
  await wall.see(() => {
    Object.assign(/** @type {object} */ (wall.hub.page), { tab: "memory", at: Date.now(), shownMs: undefined });
    wall.hub.moved();
  });
  await wall.pass(minute);
  assert.equal(frameNow(wall)?.tab.id, "memory");
  await wall.pass(minute + 5 * second);
  assert.equal(frameNow(wall)?.page.id, "home");
  fine(wall);
});

test("the hub starting again never puts Leave now or Good morning away, and Back still does after it", async () => {
  const ups = { leave: { picture: newLook, home: { leave: lookPage("leave", ["howlong"]) } }, morning: { picture: { ...newLook, morning: { phase: "up", at: "08:05", snoozedUntil: null } }, home: { morning: lookPage("morning", ["today"]) } } };
  for (const [id, { picture, home }] of Object.entries(ups)) {
    const wall = await openWall({ picture, looks });
    await wall.pass(second);
    await wall.see(() => wall.hub.back());
    await wall.see(() => wall.hub.back());
    wall.hub.looks.home = lookHome(home);
    await wall.pass(31 * second);
    assert.equal(frameNow(wall)?.page.id, id);
    wall.hub.away = true;
    await wall.pass(15 * second);
    Object.assign(wall.hub, { away: false, seq: 1, opens: 0, backs: 0 });
    await wall.pass(40 * second);
    assert.equal(frameNow(wall)?.page.id, id, "its counts begin again at nothing, and that isn't a Back");
    await wall.see(() => wall.hub.back());
    await wall.pass(second);
    assert.equal(frameNow(wall)?.page.id, "home");
    fine(wall);
  }
});

test("on Leave now and Good morning, which come up by themselves, the strip says Back puts them away, and on Home it doesn't", async () => {
  for (const [id, picture, home] of [["leave", newLook, lookHome({ leave: lookPage("leave", ["howlong", "theway"]) })], ["morning", { ...newLook, morning: { phase: "up", at: "08:05", snoozedUntil: null } }, lookHome({ morning: lookPage("morning", ["today"]) })]]) {
    const wall = await openWall({ picture, looks: { ...looks, home } });
    await wall.pass(second);
    await wall.key("ArrowRight");
    assert.equal(frameNow(wall)?.page.id, id);
    assert.match(part(wall, "ct-strip").textContent, /BackBack/, id);
    await wall.key("Escape");
    await wall.key("ArrowRight");
    assert.equal(frameNow(wall)?.page.id, "home");
    assert.doesNotMatch(part(wall, "ct-strip").textContent, /BackBack/);
    fine(wall);
  }
});

test("Good morning put away stays away as the hour's window ends, by the remote or by word, and comes up again another day", async () => {
  const picture = (/** @type {string} */ phase) => ({ ...newLook, morning: { phase, at: "08:05", snoozedUntil: null } });
  const home = lookHome({ morning: lookPage("morning", ["today"]) });
  const wall = await openWall({ picture: picture("up"), looks: { ...looks, home } });
  await wall.pass(second);
  await wall.key("Escape");
  await wall.pass(second);
  assert.equal(frameNow(wall)?.page.id, "home");
  Object.assign(wall.hub.picture, picture("over"));
  await wall.pass(31 * second);
  assert.equal(frameNow(wall)?.page.id, "home");
  wall.hub.daysOn = 7;
  Object.assign(wall.hub.picture, picture("up"));
  await wall.pass(31 * second);
  assert.equal(frameNow(wall)?.page.id, "morning", "the same weekday a week on is another morning");
  fine(wall);
  const late = await openWall({ picture: picture("over"), looks: { ...looks, home } });
  await late.pass(second);
  assert.equal(frameNow(late)?.page.id, "morning");
  await late.see(() => late.hub.back());
  await late.pass(second);
  assert.equal(frameNow(late)?.page.id, "home", "a Back after the hour is one too");
  fine(late);
});

test("Leave now put away stays away while the station's name comes and goes, and comes up again for the same train the next day", async () => {
  const leaveFor = (/** @type {string} */ name) => {
    const page = lookPage("leave", ["howlong", "theway"]);
    return lookHome({ leave: { ...page, tabs: page.tabs.map((tab) => (tab.id === "theway" ? { ...tab, body: { ...tab.body, draw: { kind: "way", end: "train", name, time: "07:44" } } } : tab)) } });
  };
  const wall = await openWall({ picture: newLook, looks: { ...looks, home: leaveFor("Elmfield") } });
  await wall.pass(second);
  await wall.key("Escape");
  await wall.pass(second);
  assert.equal(frameNow(wall)?.page.id, "home");
  for (const name of ["The station", "Elmfield"]) {
    wall.hub.looks.home = leaveFor(name);
    await wall.pass(31 * second);
    assert.equal(frameNow(wall)?.page.id, "home", name);
  }
  wall.hub.looks.home = lookHome();
  wall.hub.daysOn = 1;
  await wall.pass(31 * second);
  wall.hub.looks.home = leaveFor("Elmfield");
  await wall.pass(31 * second);
  assert.equal(frameNow(wall)?.page.id, "leave");
  fine(wall);
});

test("a page the hub has no new drawing for keeps its old one in the new look, and one with neither says it can't be read", async () => {
  const wall = await openWall({ picture: newLook, details: detailsFor(ownPages), looks: { home: looks.home } });
  await wall.pass(second);
  await wall.see(() => wall.hub.open("server", "server", { tab: "memory" }));
  await wall.pass(2 * second);
  assert.deepEqual([pageNow(wall), wall.shown("look")], [["mem-shown"], false]);
  await wall.see(() => wall.hub.open("ask", "ask"));
  await wall.pass(2 * second);
  assert.equal(frameNow(wall)?.body.state, "failed");
  fine(wall);
});

test("the look can be picked for one screen in its address, is kept there, and is let go again", async () => {
  const wall = await openWall({ picture: { remote: true }, search: "?look=new", looks });
  await wall.pass(second);
  assert.equal(frameNow(wall)?.page.id, "home");
  const kept = Object.fromEntries(wall.stored);
  const again = await openWall({ picture: { remote: true }, stored: kept, looks });
  await again.pass(second);
  assert.equal(frameNow(again)?.page.id, "home");
  const old = await openWall({ picture: newLook, search: "?look=old", stored: kept, looks });
  await old.pass(second);
  assert.equal(old.shown("look"), false);
  const usual = await openWall({ picture: {}, search: "?look=usual", stored: kept, looks });
  await usual.pass(second);
  assert.equal(usual.shown("look"), false);
});

test("the hub going back to the old look, and on to the new one again, changes a wall that's already up, with nothing to load again", async () => {
  const wall = await openWall({ picture: newLook, looks });
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, wall.shown("look")], ["home", true]);
  const { look: _look, ...older } = wall.hub.picture;
  wall.hub.picture = older;
  await wall.pass(40 * second);
  assert.deepEqual([wall.shown("look"), pageNow(wall), orbit(wall)], [false, [], ["Deals", "Server"]]);
  for (const id of ["bins-card", "dsr-card", "teach"]) wall.byId(id).hidden = false;
  wall.hub.picture = { ...older, look: "new" };
  await wall.pass(40 * second);
  assert.deepEqual([frameNow(wall)?.page.id, pageNow(wall)], ["home", ["lk-on"]]);
  assert.deepEqual(["bins-card", "dsr-card", "teach"].filter((id) => wall.shown(id)), [], "and no card of the old Home is left up behind a page in its old drawing");
  fine(wall);
});

test("where the new look was never built the old wall stays up and says what to run", async () => {
  const wall = await openWall({ picture: newLook, built: false, looks });
  await wall.pass(5 * minute, 2_000);
  assert.deepEqual([wall.shown("look"), noteNow(wall), orbit(wall)], [false, notBuiltNote, ["Deals", "Server"]]);
  fine(wall);
});

test("a hub too old to know the new look gets the old one by itself, even where this screen was told to try the new one, and the new one comes with the update", async () => {
  const wall = await openWall({ picture: { remote: true }, search: "?look=new" });
  await wall.pass(2 * second);
  assert.deepEqual([wall.shown("look"), pageNow(wall), orbit(wall)], [false, [], ["Deals", "Server"]]);
  await wall.pass(minute);
  assert.ok(wall.hub.lookAsks.length <= 4, "asked again now and then, not all the time");
  await wall.see(() => wall.hub.open("server", "server"));
  await wall.pass(2 * second);
  assert.equal(wall.shown("look"), false);
  await wall.see(() => wall.hub.back());
  Object.assign(wall.hub.looks, looks);
  await wall.pass(35 * second);
  assert.equal(frameNow(wall)?.page.id, "home");
  fine(wall);
});

test("each of the wall's switches on in the new look throws nothing", async () => {
  const every = { ...newLook, wand: true, touch: true, hands: true, standby: 20, glow: "on", glowStates: true, cityStandby: true, musicBars: true, voice: true, surfaces: true, cast: true, sky: true, weatherTop: "on", lowPower: true };
  for (const search of ["", "?touch=1", "?cast=1"]) {
    const wall = await openWall({ picture: every, search, looks });
    await wall.pass(5 * second);
    assert.equal(frameNow(wall)?.moves, false, search);
    fine(wall, search);
  }
});

test("the wall opened to touch keeps its screen awake, asks again when it's come back to, and the TV's own page never asks", async () => {
  /** @type {string[]} */
  const wakes = [];
  const wall = await openWall({ picture: { ...newLook, wand: true, touch: true }, search: "?touch=1", looks, wakes });
  await wall.pass(second);
  assert.deepEqual(wakes, ["screen"]);
  wall.page.hidden = true;
  wall.page.dispatchEvent(/** @type {any} */ ({ type: "visibilitychange" }));
  await wall.pass(second);
  assert.equal(wakes.length, 1, "not while it's out of sight");
  wall.page.hidden = false;
  wall.page.dispatchEvent(/** @type {any} */ ({ type: "visibilitychange" }));
  await wall.pass(second);
  assert.equal(wakes.length, 2);
  fine(wall);
  /** @type {string[]} */
  const none = [];
  const tv = await openWall({ picture: newLook, looks, wakes: none });
  await tv.pass(second);
  assert.deepEqual(none, []);
  fine(tv);
});

/** @param {number} seq @param {{ x: number, y: number }} spot @param {Record<string, unknown>[]} [gestures] */
function wandAt(seq, spot, gestures = []) {
  return { seq, at: new Date().toISOString(), x: spot.x / 640 - 1, y: spot.y / 360 - 1, active: true, gestures };
}

test("the phone's wand presses what it's on in the new look, a twist turns what's up, and the TV tells the hub the tab but the phone's own copy doesn't", async () => {
  for (const search of ["", "?touch=1"]) {
    let answer = wandAt(1, { x: 640, y: 360 });
    const wall = await openWall({ picture: { ...newLook, wand: true, touch: true }, search, looks: { ...looks, home: { ...drawnHome.guest, home: { ...drawnHome.guest.home, guest: false } } }, replies: { "/api/wall/wand": () => answer } });
    await wall.pass(3 * second);
    const card = { x: 1646 / 1.5, y: 425 / 1.5 };
    answer = wandAt(2, card);
    await wall.pass(2 * second);
    if (search === "") assert.ok(wall.asks.some((/** @type {any} */ ask) => ask.path.includes("pointing=spot%3Aspot")), "the hub is told it's on something");
    answer = wandAt(3, card, [{ seq: 3, kind: "tap" }]);
    await wall.pass(2 * second);
    assert.equal(frameNow(wall)?.tab.id, "next", search);
    const told = wall.asks.filter((/** @type {any} */ ask) => ask.path === "/api/wall/opened").map((/** @type {any} */ ask) => ask.body);
    assert.equal(told.length, search === "" ? 1 : 0, search);
    if (search === "") assert.deepEqual(typeof told[0] === "string" ? JSON.parse(told[0]) : told[0], { page: "home", tab: "next" });
    answer = wandAt(4, card, [{ seq: 4, kind: "twist", turns: 0.5 }]);
    await wall.pass(2 * second);
    fine(wall, search);
  }
});

test("a Nunchuk plugged into the screen the wall's on: with drive mode on, the wall says it's working the robot", async (t) => {
  t.mock.method(performance, "now", () => Date.now());
  const pads = /** @type {any} */ ({ now: [null] });
  const pad = { id: "Home Hub Nunchuk", index: 0, connected: true, mapping: "", axes: [0, 0, 0, 41 / 127], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  let set = "menus";
  const wall = await openWall({ picture: newLook, looks, pads, replies: { "/api/drive/hand": () => ({ v: 1, set }) } });
  Object.assign(wall.page, { visibilityState: "visible", hasFocus: () => true });
  await wall.pass(second);
  const beat = async () => {
    for (let i = 0; i < 30; i += 1) {
      pad.axes[3] = -(pad.axes[3] ?? 0);
      await wall.pass(40, 40);
    }
  };
  pads.now = [pad];
  wall.view.dispatchEvent(pageEvent("gamepadconnected"));
  await beat();
  pad.axes[3] = 56 / 127;
  await wall.pass(200, 40);
  pad.axes[3] = 41 / 127;
  await beat();
  assert.ok(wall.asked("/api/drive/hand", "POST") > 0);
  assert.doesNotMatch(stripNow(wall), /Drive mode/);
  set = "robot";
  await beat();
  assert.match(stripNow(wall), /Drive mode is on, so the Nunchuk works the robot/);
});

test("the wall tells the hub it has places as soon as they're drawn, without waiting for a press", async () => {
  /** @type {(given: unknown) => void} */
  let come = () => undefined;
  const late = new Promise((done) => void (come = done));
  const wall = await openWall({ picture: newLook, looks: { ...looks, places: () => late } });
  const told = () => wall.asks.filter((one) => one.path.startsWith("/api/wall/jarvis") && one.path.includes("&places=yes")).length;
  await wall.pass(3 * second);
  assert.equal(told(), 0);
  come(places);
  await wall.pass(2 * second);
  assert.equal(told(), 1);
  await wall.pass(5 * second);
  assert.ok(told() <= 2, "once is enough");
});

test("the canvas is asked to fit the screen only by fit=on in the wall's address", () => {
  for (const search of ["?fit=on", "fit=on", "?look=new&fit=on", "?fit=on&look=new", "?fit=on&fit=off"]) assert.equal(fitAsked(search), true, search);
  for (const search of ["", "?", "?fit", "?fit=", "?fit=off", "?fit=1", "?fit=true", "?fit=yes", "?fit=ON", "?fit=on1", "?fit=%20on", "?refit=on", "?fits=on", "?fit=off&fit=on", "?look=new", "?touch=1&cast=1", "#fit=on"]) assert.equal(fitAsked(search), false, search);
});

/** @param {Wall} wall */
function canvasNow(wall) {
  const canvas = wall.byId("look-canvas");
  return [Number(canvas.width ?? canvas.getAttribute("width")), Number(canvas.height ?? canvas.getAttribute("height")), wall.byId("look").classList.contains("lk-fit")];
}

test("a wall whose address doesn't ask to fit keeps its canvas at the drawing's own size, whatever the screen, with the sheet still enlarging it", async () => {
  for (const search of [undefined, "?look=new", "?fit=off", "?fit=1"]) {
    const wall = await openWall({ picture: newLook, looks: { ...looks, places }, search });
    await wall.pass(second);
    assert.deepEqual([frameNow(wall)?.page.id, wall.byId("look").classList.contains("lk-on-places")], ["home", true], String(search));
    assert.deepEqual(canvasNow(wall), [1920, 1080, false], String(search));
    assert.equal(wall.byId("look-canvas").width, undefined, "never set at all, since setting it wipes the canvas");
    Object.assign(wall.view, { innerWidth: 2560, innerHeight: 1440, devicePixelRatio: 2 });
    wall.view.dispatchEvent(pageEvent("resize"));
    await wall.pass(second);
    await wall.see(() => wall.hub.open("sky", "The sky"));
    await wall.pass(second);
    assert.deepEqual(canvasNow(wall), [1920, 1080, false], String(search));
    assert.equal(wall.byId("look-canvas").width, undefined, String(search));
    fine(wall, String(search));
  }
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<canvas id="look-canvas" class="lk-canvas" width="1920" height="1080"/);
});

test("a wall asked to fit makes its canvas the screen's own dots, by the smaller of its two sides and how fine its dots are, and again as soon as the screen changes", async () => {
  const wall = await openWall({ picture: newLook, looks: { ...looks, places }, search: "?fit=on" });
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, wall.byId("look").classList.contains("lk-on-places")], ["home", true]);
  assert.deepEqual(canvasNow(wall), [1280, 720, true]);
  const sized = async (/** @type {Record<string, unknown>} */ screen) => {
    Object.assign(wall.view, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 }, screen);
    wall.view.dispatchEvent(pageEvent("resize"));
    await wall.pass(100);
    return canvasNow(wall).slice(0, 2);
  };
  assert.deepEqual(await sized({ innerWidth: 1920, innerHeight: 1080 }), [1920, 1080]);
  assert.deepEqual(await sized({ innerWidth: 960, innerHeight: 540 }), [960, 540]);
  assert.deepEqual(await sized({ innerWidth: 2560, innerHeight: 540 }), [960, 540], "a wide window is only as big as its height lets the wall be");
  assert.deepEqual(await sized({ innerWidth: 960, innerHeight: 2000 }), [960, 540]);
  assert.deepEqual(await sized({ devicePixelRatio: 1.25 }), [1600, 900], "a screen with finer dots gets them");
  assert.deepEqual(await sized({ innerWidth: 640, innerHeight: 360, devicePixelRatio: 3 }), [1920, 1080]);
  assert.deepEqual(await sized({ devicePixelRatio: 4 }), [1920, 1080], "never more than the drawing has");
  assert.deepEqual(await sized({ devicePixelRatio: undefined }), [1280, 720], "a browser that doesn't say counts as one dot each");
  assert.deepEqual(await sized({ devicePixelRatio: 0 }), [1280, 720]);
  assert.deepEqual(await sized({ innerWidth: 200, innerHeight: 100 }), [640, 360], "and never a canvas too small to read");
  assert.deepEqual(await sized({}), [1280, 720]);
  await wall.see(() => wall.hub.open("sky", "The sky"));
  await wall.pass(second);
  assert.deepEqual([frameNow(wall)?.page.id, canvasNow(wall)], ["sky", [1280, 720, true]]);
  fine(wall);
});
