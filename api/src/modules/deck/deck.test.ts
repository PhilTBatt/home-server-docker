import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { createDeck, deckButtons, deckModels, deckShape, defaultDeckKeys, mostPressed, mostPresses, noPresses, readDeckFile, readDeckKeys, readPress, type DeckView } from "./deck.js";
import { deckOff, deckRoutes } from "./routes.js";

const at = new Date("2026-11-29T12:00:00.000Z");

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "b86deck-"));
}

test("the deck's sizes are real Stream Decks' key counts, 15 unless set, and nothing else is taken", () => {
  assert.deepEqual(deckModels.map((one) => [one.keys, one.name, one.columns * one.rows]), [[6, "Mini", 6], [8, "Neo", 8], [15, "MK.2", 15], [32, "XL", 32]]);
  assert.equal(defaultDeckKeys, 15);
  assert.equal(readDeckKeys(""), 15);
  for (const keys of [6, 8, 15, 32]) assert.equal(readDeckKeys(String(keys)), keys);
  for (const text of ["5", "16", "36", "15.0", " 15", "fifteen", "-6"]) assert.equal(readDeckKeys(text), null, text);
});

test("the buttons are a fixed list of ids, the same list the phone page lays out", () => {
  assert.deepEqual(deckButtons, ["back", "find-phone", "projector-on", "projector-off", "music-play-pause", "music-next", "timer-5", "timer-25", "mode-normal", "mode-bedtime", "mode-coding", "mode-gaming", "mode-guest", "mode-away", "page-today", "page-weather", "page-server", "page-music", "page-remember"]);
});

test("readPress takes only a known button and nothing else", () => {
  assert.equal(readPress({ button: "back" }), "back");
  for (const body of [null, [], "back", {}, { button: "Back" }, { button: "run-chore" }, { button: "back", extra: 1 }, { button: 1 }]) assert.equal(readPress(body), null, JSON.stringify(body));
  assert.match(deckShape, /^Send \{"button": one of back, find-phone, /);
});

test("readDeckFile takes counts for known buttons, drops buttons it no longer has, and refuses a bad shape, bad counts or a big file", () => {
  const good = readDeckFile(JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: { back: 3, "mode-coding": 2, gone: 4 } }));
  assert.deepEqual(good, { since: "2026-11-01T08:00:00.000Z", presses: { ...noPresses(), back: 3, "mode-coding": 2 } });
  const refused = ["", "nope", "[]", JSON.stringify({ presses: {} }), JSON.stringify({ since: "yesterday", presses: {} }), JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: { back: -1 } }), JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: { back: 1.5 } }), JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: { back: "1" } }), JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: { back: mostPresses + 1 } }), JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: {}, words: "hi" }), JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: { back: 1 }, pad: "x".repeat(5000) })];
  for (const text of refused) assert.equal(readDeckFile(text), null, text.slice(0, 60));
});

test("mostPressed gives up to five pressed buttons, most first, ties in the deck's own order", () => {
  assert.deepEqual(mostPressed(noPresses()), []);
  const presses = { ...noPresses(), "page-today": 2, back: 2, "music-next": 9, "timer-5": 1, "mode-gaming": 4, "mode-away": 1, "page-music": 1 };
  assert.deepEqual(mostPressed(presses), [{ button: "music-next", presses: 9 }, { button: "mode-gaming", presses: 4 }, { button: "back", presses: 2 }, { button: "page-today", presses: 2 }, { button: "timer-5", presses: 1 }]);
});

test("a deck starts at nothing, counts each press, saves numbers only with mode 600, and a new deck reads them back", async () => {
  const file = join(await folder(), "deck", "presses.json");
  const deck = createDeck({ keys: 8, file });
  const empty = await deck.view();
  assert.deepEqual(empty, { keys: 8, model: "Neo", columns: 4, rows: 2, buttons: deckButtons, presses: noPresses(), total: 0, most: [], since: null });
  assert.deepEqual(await deck.press("back", at), { button: "back", presses: 1, saved: true });
  assert.deepEqual(await deck.press("back", new Date(at.getTime() + 1000)), { button: "back", presses: 2, saved: true });
  await deck.press("timer-5", at);
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(saved, { since: "2026-11-29T12:00:00.000Z", presses: { ...noPresses(), back: 2, "timer-5": 1 } });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = await createDeck({ keys: 15, file }).view();
  assert.deepEqual([again.total, again.most, again.since, again.model], [3, [{ button: "back", presses: 2 }, { button: "timer-5", presses: 1 }], "2026-11-29T12:00:00.000Z", "MK.2"]);
});

test("presses made at once are all counted", async () => {
  const deck = createDeck({ keys: 15, file: join(await folder(), "presses.json") });
  await Promise.all(Array.from({ length: 20 }, () => deck.press("music-next", at)));
  assert.equal((await deck.view()).presses["music-next"], 20);
});

test("a bad or unreadable file is logged with fixed words and counts start again; a save that fails still counts and says so", async () => {
  const dir = await folder();
  const file = join(dir, "presses.json");
  await writeFile(file, "not json");
  const logged: string[] = [];
  const deck = createDeck({ keys: 15, file, log: (facts, line) => void logged.push(`${String(facts.event)}: ${line}`) });
  assert.equal((await deck.view()).total, 0);
  assert.deepEqual(logged, ["bad file: the deck's press counts file wasn't the right shape, so they start again from 0"]);
  const unreadable = createDeck({ keys: 15, file: dir, log: (facts) => void logged.push(String(facts.event)) });
  assert.equal((await unreadable.view()).total, 0);
  assert.equal(logged[1], "unreadable");
  const failing = createDeck({ keys: 15, file, log: (facts) => void logged.push(String(facts.event)), save: async () => Promise.reject(new Error("disk full")) });
  assert.deepEqual(await failing.press("back", at), { button: "back", presses: 1, saved: false });
  assert.deepEqual(logged.slice(2), ["bad file", "not saved"]);
  assert.equal((await failing.view()).presses.back, 1);
});

test("the routes: off is a 404 saying how to switch it on; on, GET /deck gives the view and POST /deck/press counts a known button and refuses anything else", async () => {
  const off = Fastify();
  await off.register(deckRoutes, { prefix: "/deck" });
  for (const [method, url] of [["GET", "/deck"], ["POST", "/deck/press"]] as const) {
    const reply = await off.inject({ method, url, payload: method === "POST" ? { button: "back" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, deckOff]);
  }
  assert.deepEqual(deckOff, { error: "The deck is switched off: set DECK to on in api/.env" });
  const app = Fastify();
  await app.register(deckRoutes, { prefix: "/deck", deck: createDeck({ keys: 6, file: join(await folder(), "presses.json") }), now: () => at });
  const pressed = await app.inject({ method: "POST", url: "/deck/press", payload: { button: "mode-coding" } });
  assert.deepEqual([pressed.statusCode, pressed.json()], [200, { button: "mode-coding", presses: 1, saved: true }]);
  for (const payload of [{ button: "nope" }, { button: "back", more: true }, {}]) {
    const refused = await app.inject({ method: "POST", url: "/deck/press", payload });
    assert.deepEqual([refused.statusCode, refused.json()], [400, { error: deckShape }]);
  }
  const big = await app.inject({ method: "POST", url: "/deck/press", payload: { button: "back", pad: "x".repeat(2000) } });
  assert.equal(big.statusCode, 413);
  const got = await app.inject({ method: "GET", url: "/deck" });
  assert.equal(got.headers["cache-control"], "no-store");
  const view: DeckView = got.json();
  assert.deepEqual([view.keys, view.model, view.columns, view.rows, view.total, view.most, view.since], [6, "Mini", 3, 2, 1, [{ button: "mode-coding", presses: 1 }], "2026-11-29T12:00:00.000Z"]);
});

test("GET /deck's shape is pinned: the phone page's fixture in hub/deck.test.js is this", async () => {
  const deck = createDeck({ keys: 15, file: join(await folder(), "presses.json") });
  await deck.press("music-next", at);
  await deck.press("music-next", at);
  await deck.press("back", at);
  const view = await deck.view();
  assert.deepEqual(Object.keys(view), ["keys", "model", "columns", "rows", "buttons", "presses", "total", "most", "since"]);
  assert.deepEqual(JSON.parse(JSON.stringify(view)), {
    keys: 15,
    model: "MK.2",
    columns: 5,
    rows: 3,
    buttons: ["back", "find-phone", "projector-on", "projector-off", "music-play-pause", "music-next", "timer-5", "timer-25", "mode-normal", "mode-bedtime", "mode-coding", "mode-gaming", "mode-guest", "mode-away", "page-today", "page-weather", "page-server", "page-music", "page-remember"],
    presses: { back: 1, "find-phone": 0, "projector-on": 0, "projector-off": 0, "music-play-pause": 0, "music-next": 2, "timer-5": 0, "timer-25": 0, "mode-normal": 0, "mode-bedtime": 0, "mode-coding": 0, "mode-gaming": 0, "mode-guest": 0, "mode-away": 0, "page-today": 0, "page-weather": 0, "page-server": 0, "page-music": 0, "page-remember": 0 },
    total: 3,
    most: [{ button: "music-next", presses: 2 }, { button: "back", presses: 1 }],
    since: "2026-11-29T12:00:00.000Z",
  });
});
