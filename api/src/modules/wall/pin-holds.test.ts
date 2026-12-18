import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Page } from "../canvas/claude-pages.js";
import { createClaudePages } from "../canvas/claude-pages.js";
import type { Library } from "../library/library.js";
import type { Modes } from "../modes/modes.js";
import type { Reach } from "../reach/reach.js";
import { createStationBoards } from "../stations/board.js";
import { createPins } from "./pin.js";
import { createJarvisDesk } from "./jarvis.js";
import { pageShownMs } from "./pages.js";

const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "REMINDERS"];
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off", MODES: "on", ...Object.fromEntries(offs.map((name) => [name, "off"])), WALL_PREACT: "on", WALL_PINS: "on", WALL_FOLDERS: "on", WALL_MAP: "on", WALL_MAP_MARKS: "on", WALL_LIBRARY: "on", LIBRARY: "on", LIBRARY_JELLYFIN_USER: "a".repeat(32), LIBRARY_JELLYFIN_TOKEN: "b".repeat(32), CANVAS: "on", CANVAS_PAGES: "on", TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "on", REACH_MAP: "on" };
const auth = { authorization: `Bearer ${env.API_TOKEN}` };
const start = Date.parse("2026-12-18T16:00:00Z");
const anHour = 60 * 60_000;

function heldThing(calls: string[]) {
  return () => {
    calls.push("hold");
    return () => void calls.push("again");
  };
}

async function heldApp(t: TestContext) {
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const folder = await mkdtemp(join(tmpdir(), "pin-holds-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const calls = { library: [] as string[], reach: [] as string[] };
  const boards = createStationBoards({ key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [], home: "HOM" }, { fetcher: (async () => new Response("{}", { status: 500 })) as typeof fetch });
  const pages = createClaudePages({ folder });
  const mode = { now: "normal" };
  const modes = { view: () => ({ mode: mode.now, since: "2026-12-18T08:00:00.000Z", until: null, by: "phone", held: 0 }) } as unknown as Modes;
  const library = { shown: () => null, hold: heldThing(calls.library) } as unknown as Library;
  const reach = { shownFrom: () => "home", hold: heldThing(calls.reach) } as unknown as Reach;
  const app = await buildApp({ logger: false, config: { ...readConfig(env), stationBoards: { key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [], home: "HOM" } }, stationBoards: boards, claudePages: pages, library, reach, modes });
  t.after(() => app.close());
  const post = async (url: string, payload: object) => {
    const reply = await app.inject({ method: "POST", url, headers: auth, payload });
    assert.ok(reply.statusCode < 300, `${url}: ${reply.statusCode} ${reply.body.slice(0, 200)}`);
    return reply.json();
  };
  const get = async (url: string) => (await app.inject({ method: "GET", url, headers: auth })).json();
  return {
    boards,
    pages,
    calls,
    mode,
    post,
    get,
    open: (page: string) => post("/wall/page", { page, by: "words" }),
    keep: () => post("/wall/pin", { how: "keep", by: "words" }),
    letGo: () => post("/wall/pin/off", { by: "words" }),
    async later(ms: number) {
      for (let left = ms; left > 0; left -= 60_000) {
        t.mock.timers.tick(Math.min(left, 60_000));
        await get("/wall/jarvis");
      }
    },
  };
}

const card = { version: 1, kind: "card", id: "shopping-list", title: "Shopping list", from: "claude-code", showOn: ["wall", "phone"], seconds: 60, private: false, body: { parts: [{ type: "list", items: ["Milk", "Bread"] }] } };

test("a folder that's kept up stays that folder, and so does the one he lets go, until the wall goes back", async (t) => {
  const hub = await heldApp(t);
  const openFolder = async () => (await hub.get("/wall/pages/pages")).details.open;
  await hub.open("folderday");
  await hub.keep();
  assert.equal(await openFolder(), "folderday", "kept as it was, not turned into the top map");
  await hub.later(anHour);
  assert.equal(await openFolder(), "folderday");
  await hub.letGo();
  assert.equal(await openFolder(), "folderday", "and still that folder for its last two minutes");
  await hub.open("pages");
  assert.equal(await openFolder(), null, "opening the map by name is the top map again");
});

test("another station that's kept up stays that station past its 15 minutes, and the mark goes the usual way once the wall's gone back", async (t) => {
  const hub = await heldApp(t);
  hub.boards.show("GGG");
  await hub.open("departures");
  await hub.keep();
  await hub.later(3 * anHour);
  assert.equal(hub.boards.shown(false), "GGG");
  await hub.post("/wall/page/back", { by: "words" });
  await hub.later(16 * 60_000);
  assert.equal(hub.boards.shown(false), "HOM");
});

test("a card that's kept up is still there hours later, past the hour a card is usually held for, and goes with its page when let go", async (t) => {
  const hub = await heldApp(t);
  await hub.post("/canvas", card);
  const shown = async () => (await hub.get("/wall/canvas")).details;
  assert.equal((await shown()).title, "Shopping list");
  await hub.keep();
  await hub.later(3 * anHour);
  assert.equal((await shown()).title, "Shopping list");
  assert.ok((await shown()).ageMs >= 3 * anHour, "its age carries on from when it was put up");
  assert.deepEqual((await hub.get("/canvas")).cards, [], "the phone's list still drops it after its hour");
  await hub.letGo();
  t.mock.timers.tick(pageShownMs - 1);
  assert.equal((await shown()).title, "Shopping list", "there for the whole two minutes a let-go page has");
  t.mock.timers.tick(1);
  assert.equal(await shown(), undefined, "the page has gone");
});

test("a kept card is never lost: not to the phone reading its cards while the wall is off the network, nor to more cards from the same sender", async (t) => {
  const hub = await heldApp(t);
  await hub.post("/canvas", card);
  await hub.keep();
  await hub.later(2 * anHour);
  t.mock.timers.tick(10 * 60_000);
  assert.deepEqual((await hub.get("/canvas")).cards, []);
  await hub.get("/wall/jarvis");
  assert.equal((await hub.get("/wall/canvas")).details?.title, "Shopping list", "still there when the wall is back");
  const phoneCard = (n: number) => hub.post("/canvas", { ...card, id: `phone-${n}`, showOn: ["phone"] });
  for (let n = 0; n < 7; n++) await phoneCard(n);
  const onPhone = async () => ((await hub.get("/canvas")).cards as { id: string }[]).map((one) => one.id);
  assert.equal((await hub.get("/wall/canvas")).details?.title, "Shopping list");
  assert.deepEqual(await onPhone(), ["phone-6", "phone-5", "phone-4", "phone-3", "phone-2", "phone-1"], "and the phone still has its newest six");
});

test("a card that isn't kept up any more is one of the sender's six like any other", async (t) => {
  const hub = await heldApp(t);
  await hub.post("/canvas", card);
  await hub.keep();
  await hub.post("/wall/page/back", { by: "words" });
  for (let n = 0; n < 6; n++) await hub.post("/canvas", { ...card, id: `phone-${n}`, showOn: ["phone"] });
  assert.deepEqual(((await hub.get("/canvas")).cards as { id: string }[]).map((one) => one.id), ["phone-5", "phone-4", "phone-3", "phone-2", "phone-1", "phone-0"]);
});

test("a page Claude made that's kept up is still showing hours later", async (t) => {
  const hub = await heldApp(t);
  const page = { version: 1, kind: "page", id: "how-it-works", title: "How it works", from: "claude-code", showOn: ["wall"], seconds: 60, private: false, body: { type: "explainer", summary: "How it works", messages: [], html: "<p>Hello</p>" } } as unknown as Page;
  assert.ok("key" in (await hub.pages.put(page, Date.now())));
  hub.pages.show("draft", "claude-code", "how-it-works", Date.now());
  const desk = createJarvisDesk();
  const pins = createPins({ desk, hold: (_id, at) => hub.pages.hold(at) });
  desk.openPage("claudepage", "jarvis", Date.now(), 60_000);
  pins.pin({ page: null, how: "keep", minutes: null, by: "words" }, Date.now());
  for (let minute = 0; minute < 180; minute++) {
    t.mock.timers.tick(60_000);
    pins.tick(Date.now());
  }
  assert.equal(hub.pages.showing(Date.now())?.id, "how-it-works");
  assert.equal(hub.pages.showing(Date.now())?.shownAt, start);
  t.mock.timers.tick(30 * 60_000);
  assert.equal(hub.pages.showing(Date.now()), null, "nothing asked for half an hour, so it lapsed");
  pins.tick(Date.now());
  assert.equal(hub.pages.showing(Date.now())?.id, "how-it-works", "and the next look brings the same one back");
  desk.closePage(Date.now());
  pins.tick(Date.now());
  t.mock.timers.tick(pageShownMs);
  assert.equal(hub.pages.showing(Date.now()), null, "not once the page has gone");
});

test("in the whole app a page Claude made stays with its own page while that's kept up, and lapses once it's gone", async (t) => {
  const hub = await heldApp(t);
  const page = { version: 1, kind: "page", id: "how-it-works", title: "How it works", from: "claude-code", showOn: ["wall"], seconds: 60, private: false, body: { type: "explainer", summary: "How it works", messages: [], html: "<p>Hello</p>" } } as unknown as Page;
  assert.ok("key" in (await hub.pages.put(page, Date.now())));
  await hub.post("/canvas/pages/show", { from: "claude-code", id: "how-it-works", state: "draft" });
  await hub.keep();
  await hub.later(anHour);
  assert.equal(hub.pages.showing(Date.now())?.id, "how-it-works");
  await hub.post("/wall/page/back", { by: "words" });
  await hub.later(pageShownMs + 60_000);
  assert.equal(hub.pages.showing(Date.now()), null);
});

test("marks on a map that's kept up stay with it", async (t) => {
  const hub = await heldApp(t);
  await hub.post("/wall/map/marks", { by: "claude", title: "Trip", seconds: 60, marks: [{ kind: "pin", at: { lat: 55.2, lon: 1.6 }, label: "There" }] });
  await hub.keep();
  await hub.later(anHour);
  assert.equal((await hub.get("/wall/pages/map")).details.marks.title, "Trip");
  await hub.post("/wall/map/marks/clear", { by: "claude" });
  await hub.later(60_000);
  assert.equal((await hub.get("/wall/pages/map")).details.marks, null, "clearing them while it's kept still clears them");
});

test("a title on the library page and the start of the map of an hour's travel are held too, only while their page is kept", async (t) => {
  const hub = await heldApp(t);
  for (const [page, calls] of [["library", hub.calls.library], ["reach", hub.calls.reach]] as const) {
    await hub.open(page);
    assert.deepEqual(calls, [], page);
    await hub.keep();
    assert.deepEqual(calls.slice(0, 2), ["hold", "again"], page);
    await hub.later(60_000);
    assert.ok(calls.filter((one) => one === "again").length >= 2, `${page} is held again at the next look`);
    await hub.post("/wall/page/back", { by: "words" });
    const held = calls.length;
    await hub.later(60_000);
    assert.equal(calls.length, held, `${page} isn't held once it's gone`);
  }
});

test("letting go of a page that was binned meanwhile holds nothing and opens nothing", () => {
  const binned = new Set<string>();
  const calls: string[] = [];
  const desk = createJarvisDesk();
  const pins = createPins({ desk, hidden: (id) => binned.has(id), hold: heldThing(calls) });
  desk.openPage("departures", "words", 0);
  pins.pin({ page: null, how: "keep", minutes: null, by: "words" }, 0);
  assert.deepEqual(calls, ["hold", "again"]);
  binned.add("departures");
  assert.equal(pins.letGo("words", 1_000), null);
  assert.deepEqual(calls, ["hold", "again"]);
  assert.equal(desk.view(1_000).page, null);
});
